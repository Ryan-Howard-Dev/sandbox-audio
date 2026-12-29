import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const java = readFileSync(
  new URL('../android/app/src/main/java/rd/sheepskin/sandboxmusic/NativeExoPlaybackPlugin.java', import.meta.url),
  'utf8',
);

function methodBody(name: string): string {
  const match = java.match(new RegExp(
    '^    (?:private|public) [^\\n]*\\b' + name + '\\([^\\n]*\\) \\{\\n([\\s\\S]*?)^    \\}', 'm',
  ));
  expect(match, name).not.toBeNull();
  return match![1];
}

describe('Android bit-perfect status contract (source guard, not DAC verification)', () => {
  it.each([
    ['buildStatus', 'bitPerfectActive', 'bitPerfectEligible'],
    ['setBitPerfectEnabled', 'bitPerfectActive', 'bitPerfectEligible'],
    ['getUsbBitPerfectSupport', 'active', 'eligible'],
  ])('%s reports capability separately from verified output', (method, active, eligible) => {
    const body = methodBody(method);
    expect(body).toMatch(new RegExp('ret\\.put\\("' + active + '", false\\);'));
    expect(body).toMatch(new RegExp('ret\\.put\\("' + eligible + '", shouldBypassAppVolume\\(\\)\\);'));
  });
});
