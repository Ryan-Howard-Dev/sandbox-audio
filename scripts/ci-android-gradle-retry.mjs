/** CI playback gate only: one conservative retry for the exact Maven Central classpath HTTP 429. */
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const BACKOFF_MS = 180_000;
const MAX_DIAGNOSTIC = 512 * 1024;
export function isTransientMavenClasspath429(text) {
  const clean = text.replace(/\x1b\[[0-9;]*m/g, '');
  const starts = clean.match(/^\* What went wrong:\s*$/gm);
  if (starts?.length !== 1 || /\b(?:task failed|compilation failed|cancelled|canceled)\b/i.test(clean)) return false;
  const block = clean.match(/^\* What went wrong:\s*\n([\s\S]*?)^\* Try:/m)?.[1];
  if (!block) return false;
  const lines = block.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  if (lines[0] !== "A problem occurred configuring root project 'android'." ||
      lines[1] !== "> Could not resolve all artifacts for configuration 'classpath'.") return false;
  const rateLimited = /^> Could not GET 'https:\/\/repo\.maven\.apache\.org\/maven2\/[^']+'. Received status code 429 from server: Too Many Requests$/;
  const recognised = [
    /^> Could not resolve .+\.$/, /^Required by:$/, /^root project : .+$/,
    /^> Could not get resource 'https:\/\/repo\.maven\.apache\.org\/maven2\/[^']+'\.$/,
    rateLimited, /^> There are \d+ more failures with identical causes\.$/,
  ];
  if (!lines.slice(2).some(x => rateLimited.test(x)) ||
      lines.slice(2).some(x => !recognised.some(re => re.test(x)))) return false;
  // Refuse mixed causes, nonmatching HTTP failures or evidence of task execution anywhere in output.
  return !clean.split(/\r?\n/).some(x => /Could not (GET|HEAD)|Received status code/.test(x) && !rateLimited.test(x.trim()))
    && !/^> Task .*FAILED\s*$/m.test(clean);
}

async function runOnce() {
  return new Promise(resolve => {
    const child = spawn(process.execPath, ['scripts/android-assemble-debug.mjs'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '', truncated = false, spawnFailed = false;
    const capture = (chunk, stream) => {
      if (stream === 'stdout') process.stdout.write(chunk); else process.stderr.write(chunk);
      if (stream === 'stdout') out += chunk.toString('utf8'); else err += chunk.toString('utf8');
      if (Buffer.byteLength(out) + Buffer.byteLength(err) > MAX_DIAGNOSTIC) {
        truncated = true; out = ''; err = '';
      }
    };
    child.stdout.on('data', x => capture(x, 'stdout'));
    child.stderr.on('data', x => capture(x, 'stderr'));
    child.on('error', e => { spawnFailed = true; console.error('[gradle-retry] assembly spawn failed:', e.message); });
    child.on('close', (code, signal) => resolve({ code, signal, spawnFailed, truncated, text: out + '\n' + err }));
  });
}
export async function assembleWithOneBackoff({run = runOnce, wait = sleep, log = console.log} = {}) {
  const first = await run();
  if (first.code === 0 && !first.signal && !first.spawnFailed) return 0;
  if (first.code !== 1 || first.signal || first.spawnFailed || first.truncated ||
      !isTransientMavenClasspath429(first.text)) return first.code || 1;
  log('[gradle-retry] Maven Central classpath HTTP 429; waiting 180s and retrying once with normal Gradle cache.');
  await wait(BACKOFF_MS);
  const second = await run();
  return second.code === 0 && !second.signal && !second.spawnFailed ? 0 : (second.code || 1);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await assembleWithOneBackoff();
}
