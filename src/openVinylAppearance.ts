import { prefsGetItem, prefsReadItemChecked, prefsWriteBatchChecked } from './prefsStorage';
import { normalizeThemeTone } from './themePresets';

export const OPEN_VINYL_APPEARANCE_KEY = 'sandbox_open_vinyl_appearance';
const THEME_KEY = 'sandbox_theme_tone';
export type OpenVinylAppearance = 'system' | 'light' | 'dark';
export type OpenVinylTone = 'auto' | 'day' | 'dark' | undefined;

/** No migration or writes: preserve existing Focus and Light Canvas defaults. */
export function resolveOpenVinylAppearance(tone: string | null | undefined, saved: string | null): OpenVinylAppearance | undefined {
  const theme = normalizeThemeTone(tone);
  if (theme !== 'Focus' && theme !== 'Light Canvas') return undefined;
  if (saved === 'system' || saved === 'light' || saved === 'dark') return saved;
  return theme === 'Light Canvas' ? 'light' : 'system';
}

export function resolveOpenVinylTone(tone: string | null | undefined, saved: string | null): OpenVinylTone {
  const mode = resolveOpenVinylAppearance(tone, saved);
  return mode === 'system' ? 'auto' : mode === 'light' ? 'day' : mode;
}

export function readOpenVinylAppearance(tone = prefsGetItem(THEME_KEY)): OpenVinylAppearance | undefined {
  return resolveOpenVinylAppearance(tone, prefsGetItem(OPEN_VINYL_APPEARANCE_KEY));
}

export function readOpenVinylTone(tone = prefsGetItem(THEME_KEY)): OpenVinylTone {
  return resolveOpenVinylTone(tone, prefsGetItem(OPEN_VINYL_APPEARANCE_KEY));
}

export function syncOpenVinylPaletteMarker(tone = prefsGetItem(THEME_KEY)): void {
  const marker = readOpenVinylTone(tone);
  if (marker) document.documentElement.setAttribute('data-ov-theme-palette', marker);
  else document.documentElement.removeAttribute('data-ov-theme-palette');
}

/** Change only the appearance preference, never the selected theme, accent, font, or vinyl. */
export function setOpenVinylAppearance(mode: OpenVinylAppearance): boolean {
  if (mode !== 'system' && mode !== 'light' && mode !== 'dark') return false;
  const theme = prefsReadItemChecked(THEME_KEY);
  if (!theme.ok || resolveOpenVinylAppearance(theme.value, null) === undefined) return false;
  const result = prefsWriteBatchChecked({ [OPEN_VINYL_APPEARANCE_KEY]: mode });
  if (!result.ok) return false;
  const saved = prefsReadItemChecked(OPEN_VINYL_APPEARANCE_KEY);
  if (!saved.ok || saved.value !== mode) return false;
  syncOpenVinylPaletteMarker(theme.value);
  window.dispatchEvent(new Event('sandbox-theme-change'));
  return true;
}
