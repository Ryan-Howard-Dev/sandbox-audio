// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLyricsPlaybackClock } from './useLyricsPlaybackClock';

let now = 0;
let scheduled = 0;
let executed = 0;
let nextFrame = 0;
const frames = new Map<number, FrameRequestCallback>();
let host: HTMLDivElement;
let root: Root;

function Probe({ time, playing, enabled }: { time: number; playing: boolean; enabled: boolean }) {
  const ms = useLyricsPlaybackClock(time, playing, enabled);
  return createElement('span', null, String(ms));
}

function render(time: number, playing: boolean, enabled: boolean) {
  act(() => root.render(createElement(Probe, { time, playing, enabled })));
}
function frame(delta = 16) {
  now += delta;
  const queued = [...frames.entries()];
  act(() => {
    for (const [id, callback] of queued) {
      if (frames.delete(id)) { executed++; callback(now); }
    }
  });
}
function observedMs() { return Number(host.textContent); }

beforeEach(() => {
  now = 0; scheduled = 0; executed = 0; nextFrame = 0; frames.clear();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    const id = ++nextFrame; frames.set(id, callback); scheduled++; return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.restoreAllMocks(); vi.unstubAllGlobals();
});

describe('visible active lyrics clock', () => {
  it('does no frame work while mounted hidden, including updated playhead', () => {
    render(12, true, false);
    for (let i = 0; i < 600; i++) frame();
    render(24, true, false);
    expect(observedMs()).toBe(24000);
    expect([scheduled, executed, frames.size]).toEqual([0, 0, 0]);
  });

  it('does no frame work while paused and reads exact paused seek position', () => {
    render(12, false, true);
    for (let i = 0; i < 600; i++) frame();
    render(24.5, false, true);
    expect(observedMs()).toBe(24500);
    expect([scheduled, executed, frames.size]).toEqual([0, 0, 0]);
  });

  it('interpolates when enabled and resets anchor on authoritative host update', () => {
    render(10, true, true);
    frame(250);
    expect(observedMs()).toBeCloseTo(10250);
    render(20, true, true);
    frame(125);
    expect(observedMs()).toBeCloseTo(20125);
    expect(frames.size).toBe(1);
  });

  it('closes and restarts visible playback without stale frame chains or a stale anchor', () => {
    render(10, true, true);
    frame(250);
    const stale = [...frames.values()][0];
    render(11, true, false);
    expect(observedMs()).toBe(11000);
    expect(frames.size).toBe(0);
    const before = scheduled;
    act(() => stale(now));
    expect(scheduled).toBe(before);
    frame(500);
    render(30, true, true);
    expect(observedMs()).toBeCloseTo(30000);
    expect(frames.size).toBe(1);
    frame(100);
    expect(observedMs()).toBeCloseTo(30100);
  });

  it('pausing stops work and resume creates just one frame chain', () => {
    render(5, true, true);
    frame(300);
    render(5.3, false, true);
    expect(observedMs()).toBe(5300);
    expect(frames.size).toBe(0);
    const before = scheduled;
    frame(1000);
    expect(scheduled).toBe(before);
    render(8, true, true);
    expect(observedMs()).toBe(8000);
    frame(400);
    expect(observedMs()).toBe(8400);
    expect(frames.size).toBe(1);
  });
});
