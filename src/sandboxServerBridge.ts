/**
 * Tauri bridge for embedded Sandbox Server sidecar (start/stop).
 * Spawns bundled `tier34-server.mjs` (packaged) or `npx tsx tier34-server/index.ts` (dev).
 */

import { tier34HealthOk } from './tier34/client';
import { canHostSandboxServerAnchor } from './platformEnv';
import {
  loadSandboxServerAutoStart,
  loadSandboxServerMode,
  getSandboxServerSelectionEpoch,
  getSandboxServerEndpointChecked,
  SANDBOX_SERVER_ANCHOR_URL,
  syncTier34BackendUrlFromServerMode,
} from './sandboxSettings';

export type Tier34StartPhase = 'starting' | 'waiting' | 'ready' | 'failed';

let lastTier34StartError: string | null = null;

export function getLastTier34StartError(): string | null {
  return lastTier34StartError;
}

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke: tauriInvoke } = await import('@tauri-apps/api/core');
  return tauriInvoke<T>(cmd, args);
}

export function isSandboxServerDesktop(): boolean {
  return canHostSandboxServerAnchor();
}

export async function isLocalSandboxServerManaged(): Promise<boolean> {
  if (!isSandboxServerDesktop()) return false;
  try {
    return await invoke<boolean>('local_server_managed_running');
  } catch {
    return false;
  }
}

export async function waitForTier34Health(timeoutMs = 20_000): Promise<boolean> {
  if (loadSandboxServerMode() !== 'anchor' || syncTier34BackendUrlFromServerMode() !== SANDBOX_SERVER_ANCHOR_URL) return false;
  const epoch = getSandboxServerSelectionEpoch();
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!anchorSelectionCurrent(epoch)) return false;
    const healthy = await tier34HealthOk();
    if (!anchorSelectionCurrent(epoch)) return false;
    if (healthy) return true;
    await new Promise((r) => window.setTimeout(r, 400));
  }
  return false;
}

function anchorSelectionCurrent(epoch: number): boolean {
  return getSandboxServerSelectionEpoch() === epoch &&
    loadSandboxServerMode() === 'anchor' &&
    getSandboxServerEndpointChecked() === SANDBOX_SERVER_ANCHOR_URL;
}

export async function startLocalSandboxServer(requireAutoStart = false): Promise<void> {
  if (!isSandboxServerDesktop()) {
    throw new Error('desktop-only');
  }
  if (loadSandboxServerMode() !== 'anchor' || syncTier34BackendUrlFromServerMode() !== SANDBOX_SERVER_ANCHOR_URL) {
    throw new Error('Sandbox Server settings could not be confirmed');
  }
  const epoch = getSandboxServerSelectionEpoch();
  lastTier34StartError = null;
  try {
    const { invoke: tauriInvoke } = await import('@tauri-apps/api/core');
    // Dynamic import yields. Revalidate the exact committed selection at the
    // actual IPC call boundary, not merely before loading the bridge.
    if (!anchorSelectionCurrent(epoch) || (requireAutoStart && !loadSandboxServerAutoStart())) {
      throw new Error('Sandbox Server settings changed before start');
    }
    await tauriInvoke('start_local_server', undefined);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    lastTier34StartError = msg;
    throw err;
  }
}

export async function stopLocalSandboxServer(): Promise<void> {
  if (!isSandboxServerDesktop()) {
    throw new Error('desktop-only');
  }
  await invoke('stop_local_server');
}

/** Honor Settings → Vault auto-start when mode is anchor (Tauri desktop only). */
export async function maybeAutoStartLocalSandboxServer(): Promise<boolean> {
  if (!isSandboxServerDesktop()) return false;
  if (!loadSandboxServerAutoStart()) return false;
  if (loadSandboxServerMode() !== 'anchor') return false;
  if (syncTier34BackendUrlFromServerMode() !== SANDBOX_SERVER_ANCHOR_URL) return false;
  const epoch = getSandboxServerSelectionEpoch();
  const healthy = await tier34HealthOk();
  if (!anchorSelectionCurrent(epoch) || !loadSandboxServerAutoStart()) return false;
  if (healthy) return true;
  try {
    await startLocalSandboxServer(true);
    return anchorSelectionCurrent(epoch) && await waitForTier34Health();
  } catch {
    return false;
  }
}

/** Attempt tier34 start on anchor desktop before catalog playback resolve. */
export async function ensureTier34ForPlayback(options?: {
  onPhase?: (phase: Tier34StartPhase) => void;
}): Promise<boolean> {
  const synced = syncTier34BackendUrlFromServerMode();
  if (isSandboxServerDesktop() && !synced) return false;
  const epoch = getSandboxServerSelectionEpoch();
  const healthy = await tier34HealthOk();
  if (getSandboxServerSelectionEpoch() !== epoch) return false;
  if (healthy) {
    options?.onPhase?.('ready');
    return true;
  }
  if (!isSandboxServerDesktop()) return false;
  if (!anchorSelectionCurrent(epoch)) return false;
  try {
    options?.onPhase?.('starting');
    if (!anchorSelectionCurrent(epoch)) return false;
    await startLocalSandboxServer();
    if (!anchorSelectionCurrent(epoch)) return false;
    options?.onPhase?.('waiting');
    const ok = anchorSelectionCurrent(epoch) && await waitForTier34Health();
    options?.onPhase?.(ok ? 'ready' : 'failed');
    return ok;
  } catch {
    options?.onPhase?.('failed');
    return false;
  }
}
