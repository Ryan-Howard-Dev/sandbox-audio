import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';

const source = readFileSync(new URL('./vinylGenreThemes.ts', import.meta.url), 'utf8');

describe('vinyl genre preset circular-import startup boundary', () => {
  it('defers imported official addon IDs until a migration actually needs them', () => {
    const lazy = /function getPresetIdToShadeId\(\): Record<string, string> \{\s*return \{([\s\S]*?)\n  \};\n\}/.exec(source);
    assert.ok(lazy, 'preset-ID mapping must be built on demand, not during module evaluation');
    assert.doesNotMatch(source.slice(0, lazy.index), /\[OFFICIAL_PRESET_IDS\./);
    assert.doesNotMatch(source.slice(lazy.index + lazy[0].length), /\[OFFICIAL_PRESET_IDS\./);
    assert.match(source, /const mapped = getPresetIdToShadeId\(\)\[raw\];/);
    assert.doesNotMatch(source, /^const PRESET_ID_TO_SHADE_ID/m);
  });

  it('preserves all eleven genre and legacy-addon migration aliases', () => {
    const lazy = /function getPresetIdToShadeId\(\): Record<string, string> \{\s*return \{([\s\S]*?)\n  \};\n\}/.exec(source);
    assert.ok(lazy);
    const entries = Array.from(lazy[1]!.matchAll(/\[(.+?)\]: '([^']+)',/g), m => [m[1], m[2]]);
    assert.deepEqual(entries, [
      ["OFFICIAL_GENRE_PRESETS['hip-hop'].id", 'warm-amber'],
      ['OFFICIAL_GENRE_PRESETS.electronic.id', 'neon-cyan'],
      ['OFFICIAL_GENRE_PRESETS.rock.id', 'classic-pulse'],
      ['OFFICIAL_GENRE_PRESETS.jazz.id', 'classic-orange'],
      ['OFFICIAL_GENRE_PRESETS.pop.id', 'subtle-bright'],
      ['OFFICIAL_GENRE_PRESETS.rnb.id', 'magenta-glow'],
      ['OFFICIAL_GENRE_PRESETS.default.id', 'void-black'],
      ['OFFICIAL_PRESET_IDS.classicVoid', 'void-black'],
      ['OFFICIAL_PRESET_IDS.neonTrip', 'neon-cyan'],
      ['OFFICIAL_PRESET_IDS.vinylWarmth', 'classic-orange'],
      ['OFFICIAL_PRESET_IDS.tvHypnosis', 'tv-hypnosis'],
    ]);
  });
});
