/**
 * Network-aware playback policy — cellular warnings, Wi‑Fi prefetch, aggressive cache gating.
 */

import type { MediaEnvelope } from './sandboxLayer1';

type NetworkConnection = {
  type?: string;
  effectiveType?: string;
  saveData?: boolean;
};

function readConnection(): NetworkConnection | undefined {
  if (typeof navigator === 'undefined') return undefined;
  const nav = navigator as Navigator & {
    connection?: NetworkConnection;
    mozConnection?: NetworkConnection;
    webkitConnection?: NetworkConnection;
  };
  return nav.connection ?? nav.mozConnection ?? nav.webkitConnection;
}

export type NetworkPlayPolicy = 'offline' | 'unmetered' | 'metered' | 'unknown';

/** Connection hints must not turn an unavailable or unclassified link into Wi-Fi. */
export function getNetworkPlayPolicy(): NetworkPlayPolicy {
  if (typeof navigator === 'undefined') return 'unknown';
  if (navigator.onLine === false) return 'offline';
  const conn = readConnection();
  if (!conn) return 'unknown';
  const type = (conn.type ?? '').trim().toLowerCase();
  if (type === 'none') return 'offline';
  if (conn.saveData || type === 'cellular' || type === 'wimax') return 'metered';
  if (type === 'wifi' || type === 'ethernet') return 'unmetered';
  // effectiveType describes speed, not the physical transport or metering.
  return 'unknown';
}

export function isCellularNetwork(): boolean {
  return getNetworkPlayPolicy() === 'metered';
}

export function isWifiNetwork(): boolean {
  return getNetworkPlayPolicy() === 'unmetered';
}

/** Automatic aggressive full-track cache requires a positively identified unmetered link. */
export function shouldRunAggressiveCacheOnNetwork(): boolean {
  return isWifiNetwork();
}

/** ~128 kbps AAC estimate when Content-Length is unknown. */
export function estimateStreamDownloadMb(
  env: MediaEnvelope,
  bitrateKbps = 128,
): number {
  const seconds = env.durationSeconds;
  if (seconds > 0 && Number.isFinite(seconds)) {
    return Math.max(0.3, (seconds * bitrateKbps) / 8 / 1024);
  }
  return 3.5;
}

export function formatCellularDownloadNotice(mb: number): string {
  const rounded = mb < 10 ? mb.toFixed(1) : Math.round(mb).toString();
  return `Streaming ~${rounded} MB on cellular`;
}

export function needsUncachedRemoteResolve(env: MediaEnvelope): boolean {
  if (env.provider === 'local-vault' || env.provider === 'stream-cache') return false;
  if (env.provider === 'indexeddb' || env.provider === 'blob') return false;
  const url = env.url?.trim() ?? '';
  return !url;
}
