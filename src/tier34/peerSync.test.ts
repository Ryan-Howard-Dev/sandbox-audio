import assert from 'node:assert/strict';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { ConnectClient } from './peerSync';

const settings = vi.hoisted(() => ({ enabled: true }));
vi.mock('../sandboxSettings', () => ({ loadNetworkSyncEnabled: () => settings.enabled }));
vi.mock('./client', () => ({ peerSyncWsUrl: () => 'ws://fixture.invalid' }));

class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static sockets: FakeSocket[] = [];
  readyState = FakeSocket.CONNECTING;
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  sent: string[] = [];
  constructor(_url: string) { FakeSocket.sockets.push(this); }
  open() { this.readyState = FakeSocket.OPEN; this.onopen?.(); }
  close() { this.readyState = FakeSocket.CLOSING; }
  finishClose() { this.readyState = FakeSocket.CLOSED; this.onclose?.(); }
  receive(message: object) { this.onmessage?.({ data: JSON.stringify(message) }); }
  send(message: string) { this.sent.push(message); }
}

let nextTimer = 0;
const timeouts = new Map<number, () => void>();
const intervals = new Map<number, () => void>();
function flushTimeouts() {
  const entries = Array.from(timeouts.entries());
  for (const [id, callback] of entries) {
    if (timeouts.delete(id)) callback();
  }
}
beforeEach(() => {
  settings.enabled = true;
  FakeSocket.sockets = [];
  timeouts.clear();
  intervals.clear();
  nextTimer = 0;
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('window', {
    setTimeout: (callback: () => void) => { const id = ++nextTimer; timeouts.set(id, callback); return id; },
    setInterval: (callback: () => void) => { const id = ++nextTimer; intervals.set(id, callback); return id; },
  });
  vi.stubGlobal('clearTimeout', (id: number) => { timeouts.delete(id); });
  vi.stubGlobal('clearInterval', (id: number) => { intervals.delete(id); });
});
afterEach(() => { vi.unstubAllGlobals(); });

const client = () => new ConnectClient({ role: 'host', deviceId: 'fixture-a', deviceName: 'Fixture' });
const state = { currentTrackId: null, currentTimeSeconds: 0, durationSeconds: 0,
  isPlaying: false, volume: 0.5, playQueue: [], queueIndex: -1 };
const wireState = { type: 'sync_state', payload: state };
const wireCommand = { type: 'command', deviceId: 'fixture-b', command: { cmd: 'PAUSE' } };
function messages(socket: FakeSocket) { return socket.sent.map((s) => JSON.parse(s).type); }

test('repeated connection while CONNECTING admits exactly one socket and one hello', () => {
  const c = client();
  c.connect(); c.connect(); c.connect();
  assert.equal(FakeSocket.sockets.length, 1);
  FakeSocket.sockets[0].open();
  c.connect();
  assert.deepEqual(messages(FakeSocket.sockets[0]), ['hello']);
  assert.equal(FakeSocket.sockets.length, 1);
});

test('explicit disconnect of an open socket never schedules an automatic reconnect', () => {
  const c = client();
  c.connect();
  const old = FakeSocket.sockets[0]; old.open();
  c.startHeartbeat(() => state);
  assert.equal(intervals.size, 1);
  c.disconnect();
  assert.equal(intervals.size, 0);
  old.finishClose();
  assert.equal(timeouts.size, 0);
  flushTimeouts();
  assert.equal(FakeSocket.sockets.length, 1);
});

test('explicit disconnect while CONNECTING ignores late open and inbound state/commands', () => {
  const c = client(); let count = 0;
  c.subscribeState(() => count++); c.subscribeCommand(() => count++);
  c.connect(); const old = FakeSocket.sockets[0];
  c.disconnect(); old.open();
  old.receive(wireState); old.receive(wireCommand); old.finishClose();
  assert.equal(count, 0);
  assert.deepEqual(messages(old), []);
  assert.equal(timeouts.size, 0);
});

test('late close from old socket after manual reconnect cannot clear new socket or schedule retry', () => {
  const c = client(); c.connect(); const old = FakeSocket.sockets[0]; old.open();
  c.disconnect(); c.connect(); const current = FakeSocket.sockets[1]; current.open();
  old.finishClose(); c.publishState(state);
  assert.deepEqual(messages(current), ['hello', 'sync_state']);
  assert.equal(timeouts.size, 0);
  flushTimeouts(); assert.equal(FakeSocket.sockets.length, 2);
});

test('stale old message ignored while current incoming state and command each delivered once', () => {
  const c = client(); let states = 0; let commands = 0;
  c.subscribeState(() => states++); c.subscribeCommand(() => commands++);
  c.connect(); const old = FakeSocket.sockets[0]; old.open();
  c.disconnect(); c.connect(); const current = FakeSocket.sockets[1]; current.open();
  old.receive(wireState); old.receive(wireCommand);
  current.receive(wireState); current.receive(wireCommand);
  assert.equal(states, 1); assert.equal(commands, 1);
});

test('unexpected close retries exactly once, while manual connect cancels pending retry', () => {
  const c = client(); c.connect(); const first = FakeSocket.sockets[0]; first.open();
  first.finishClose();
  assert.equal(timeouts.size, 1);
  flushTimeouts(); assert.equal(FakeSocket.sockets.length, 2);
  const second = FakeSocket.sockets[1]; second.open();
  assert.deepEqual(messages(second), ['hello']);
  second.finishClose(); assert.equal(timeouts.size, 1);
  c.connect();
  assert.equal(timeouts.size, 0);
  flushTimeouts(); assert.equal(FakeSocket.sockets.length, 3);
});

test('explicit disconnect while waiting for retry prevents retry but allows later manual connect', () => {
  const c = client(); c.connect(); FakeSocket.sockets[0].finishClose();
  assert.equal(timeouts.size, 1);
  c.disconnect(); flushTimeouts();
  assert.equal(FakeSocket.sockets.length, 1);
  c.connect(); FakeSocket.sockets[1].open();
  assert.deepEqual(messages(FakeSocket.sockets[1]), ['hello']);
});

test('disabled network sync ignores inbound events and cannot queue automatic retry', () => {
  const c = client(); let count = 0;
  c.subscribeState(() => count++); c.subscribeCommand(() => count++);
  c.connect(); const old = FakeSocket.sockets[0]; old.open();
  settings.enabled = false;
  old.receive(wireState); old.receive(wireCommand); c.publishState(state);
  old.finishClose();
  assert.equal(count, 0); assert.deepEqual(messages(old), ['hello']);
  assert.equal(timeouts.size, 0);
  c.connect(); assert.equal(FakeSocket.sockets.length, 1);
  settings.enabled = true;
  c.connect(); assert.equal(FakeSocket.sockets.length, 2);
});


test('disabled during CONNECTING detaches on late open; re-enable connects once with a fresh hello', () => {
  const c = client(); let count = 0;
  c.subscribeState(() => count++); c.subscribeCommand(() => count++);
  c.connect(); const old = FakeSocket.sockets[0];
  settings.enabled = false;
  old.open();
  assert.equal(old.readyState, FakeSocket.CLOSING);
  assert.deepEqual(messages(old), []);
  assert.equal(timeouts.size, 0);
  settings.enabled = true;
  c.connect(); c.connect();
  assert.equal(FakeSocket.sockets.length, 2);
  const current = FakeSocket.sockets[1]; current.open();
  old.receive(wireState); old.receive(wireCommand); old.finishClose();
  current.receive(wireState); current.receive(wireCommand);
  assert.equal(count, 2);
  assert.equal(timeouts.size, 0);
  c.publishState(state);
  assert.deepEqual(messages(current), ['hello', 'sync_state']);
});

test('late open while disabled and close before re-enable leave no retry or ghost connection', () => {
  const c = client(); c.connect(); const old = FakeSocket.sockets[0];
  settings.enabled = false; old.open(); old.finishClose();
  assert.deepEqual(messages(old), []);
  assert.equal(timeouts.size, 0);
  flushTimeouts(); assert.equal(FakeSocket.sockets.length, 1);
  settings.enabled = true; c.connect(); FakeSocket.sockets[1].open();
  assert.deepEqual(messages(FakeSocket.sockets[1]), ['hello']);
});
