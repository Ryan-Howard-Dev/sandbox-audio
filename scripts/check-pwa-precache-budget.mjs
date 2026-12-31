#!/usr/bin/env node
/**
 * Enforce CI PWA precache size budgets after `vite build`.
 * Workbox writes JS object literals (not JSON) in dist/sw.js — stat dist files instead.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = process.argv[2] ? resolve(process.argv[2]) : join(root, 'dist');
const swPath = join(dist, 'sw.js');

if (!existsSync(swPath)) {
  console.error('[pwa-precache] dist/sw.js not found — run npm run build:client first');
  process.exit(1);
}

const sw = readFileSync(swPath, 'utf8');
const match = sw.match(/precacheAndRoute\(\[(.*?)\],\{\}\)/s);
if (!match) {
  console.error('[pwa-precache] sw.js missing precacheAndRoute manifest');
  process.exit(1);
}

const urls = [...match[1].matchAll(/url:"([^"]+)"/g)].map((entry) => entry[1]);
if (urls.length === 0) {
  console.error('[pwa-precache] No precache URLs found in sw.js');
  process.exit(1);
}

let total = 0;
let max = 0;
const missing = [];

for (const url of urls) {
  const file = join(dist, url);
  if (!existsSync(file)) {
    missing.push(url);
    continue;
  }
  const size = statSync(file).size;
  total += size;
  max = Math.max(max, size);
}

if (missing.length > 0) {
  console.error(`[pwa-precache] Missing ${missing.length} precache file(s): ${missing.slice(0, 5).join(', ')}`);
  process.exit(1);
}

console.log(
  'PWA precache:',
  urls.length,
  'entries',
  (total / 1024 / 1024).toFixed(2),
  'MiB, max',
  (max / 1024).toFixed(0),
  'KiB',
);

const maxTotal = 3.5 * 1024 * 1024;
const maxChunk = 2.8 * 1024 * 1024;

if (total > maxTotal) {
  console.error('[pwa-precache] PWA precache exceeds 3.5 MiB budget');
  process.exit(1);
}

if (max > maxChunk) {
  console.error('[pwa-precache] Single precache chunk exceeds 2.8 MiB');
  process.exit(1);
}

// PDF support is deliberately warm-cache only. Preserve the install budget,
// while making the emitted extraction chunk and its exact worker a checked
// pair whose runtime caches are separately bounded.
function requirePdf(condition, message) {
  if (!condition) {
    console.error('[pwa-pdf-cache] ' + message);
    process.exit(1);
  }
}

const assetNames = readdirSync(join(dist, 'assets'));
const extraction = assetNames.filter((name) => /^pdfExtract-[A-Za-z0-9_-]+\.js$/.test(name));
const workers = assetNames.filter((name) => /^pdf\.worker\.min-[A-Za-z0-9_-]+\.mjs$/.test(name));
requirePdf(extraction.length === 1 && workers.length === 1, 'Expected exactly one hashed extraction chunk and legacy worker');
const extractionUrl = 'assets/' + extraction[0];
const workerUrl = 'assets/' + workers[0];
const extractionBytes = statSync(join(dist, extractionUrl)).size;
const workerBytes = statSync(join(dist, workerUrl)).size;
requirePdf(readFileSync(join(dist, extractionUrl), 'utf8').includes('/' + workerUrl),
  'Extraction chunk does not reference the emitted legacy worker URL');
requirePdf(!urls.includes(extractionUrl) && !urls.includes(workerUrl), 'PDF pair unexpectedly increases install precache');
requirePdf(extractionBytes <= 768 * 1024 && workerBytes <= 1536 * 1024,
  'PDF worker/chunk exceeds its 1.5 MiB / 0.75 MiB per-asset runtime budget');

// Inspect the generated Workbox registration without loading the worker or
// making any network request: only registration calls and inert strategies
// are captured in a VM, with no browser/service worker privileges.
const routes = [];
const strategy = (kind) => class { constructor(options) { this.kind = kind; this.options = options; } };
const plugin = (kind) => class { constructor(options) { this.kind = kind; this.options = options; } };
const wb = {
  clientsClaim() {}, precacheAndRoute() {}, cleanupOutdatedCaches() {},
  registerRoute(...args) { routes.push(args); },
  createHandlerBoundToURL() {},
  NavigationRoute: class {},
  CacheFirst: strategy('CacheFirst'), StaleWhileRevalidate: strategy('StaleWhileRevalidate'),
  NetworkFirst: strategy('NetworkFirst'),
  ExpirationPlugin: plugin('ExpirationPlugin'), CacheableResponsePlugin: plugin('CacheableResponsePlugin'),
};
const define = (_dependencies, factory) => factory(wb);
runInNewContext(sw, {self: {define, skipWaiting() {}}, define, URL}, {timeout: 1000});

const same = 'https://sandbox.invalid/';
for (const [name, path, wrongPath] of [
  ['pdf-extract-cache', extractionUrl, workerUrl],
  ['pdf-worker-cache', workerUrl, extractionUrl],
]) {
  const hits = routes.filter(([, handler]) => handler?.options?.cacheName === name);
  requirePdf(hits.length === 1, 'Missing or duplicate cached route: ' + name);
  const [match, handler, method] = hits[0];
  requirePdf(typeof match === 'function' && handler.kind === 'CacheFirst' && method === 'GET',
    'PDF route is not a same-origin GET CacheFirst callback: ' + name);
  const accepts = (url, sameOrigin) => match({url: new URL(url), sameOrigin});
  requirePdf(accepts(same + path, true), 'PDF hashed asset is not accepted: ' + name);
  requirePdf(!accepts('https://foreign.invalid/' + path, false), 'Cross-origin PDF request accepted: ' + name);
  // URL.search is empty both with and without a bare query marker. The
  // serialized URL can still carry a distinct runtime cache key ending '?'.
  requirePdf(!accepts(same + path + '?', true), 'PDF route accepts a bare query marker: ' + name);
  requirePdf(!accepts(same + path + '?variant=1', true) && !accepts(same + wrongPath, true) &&
    !accepts(same + 'other/' + path.split('/').pop(), true) &&
    !accepts(same + 'assets/pdf.worker.min.mjs', true) &&
    !accepts(same + 'assets/pdfExtract.js', true), 'PDF route accepts an unbounded or unrelated cache key: ' + name);
  const expiration = handler.options.plugins.find((p) => p.kind === 'ExpirationPlugin')?.options;
  const response = handler.options.plugins.find((p) => p.kind === 'CacheableResponsePlugin')?.options;
  requirePdf(expiration?.maxEntries === 2 && expiration.maxAgeSeconds === 30 * 24 * 60 * 60,
    'PDF runtime cache retention differs from two assets / 30 days: ' + name);
  requirePdf(response?.statuses?.length === 1 && response.statuses[0] === 200,
    'PDF runtime cache must accept only successful non-opaque HTTP 200: ' + name);
}
console.log('[pwa-pdf-cache] Matched both exact emitted assets, bounded two versions per cache:',
  extractionBytes, 'extraction bytes,', workerBytes, 'worker bytes;',
  2 * (extractionBytes + workerBytes), 'bytes retained if two builds have these sizes;',
  '4.5 MiB policy ceiling before cache metadata. Warm reopen runtime remains device-testable.');
