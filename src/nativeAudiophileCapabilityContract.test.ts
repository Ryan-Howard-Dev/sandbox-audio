import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const commands = read('../src-tauri/src/commands.rs');
const devices = read('../src-tauri/src/audio/devices.rs');
const settings = read('./stations/SettingsView.tsx');
const locale = JSON.parse(read('./i18n/locales/en.json')).settings.playback;

describe('desktop native playback capability source guard (not device acceptance)', () => {
  it('reports Windows native playback but not exclusive output', () => {
    expect(commands).toMatch(/"windows"\s*=>\s*\(\s*true,\s*false,\s*"[^"]*CPAL shared output[^"]*",\s*"cpal",/);
  });
  it('does not advertise exclusive mode on enumerated devices', () => {
    expect(devices).toContain('exclusive_supported: false,');
  });
  it('does not advertise aggregate exclusive device capability', () => {
    expect(devices).toContain('let exclusive_available = false;');
  });
  it('gates the exclusive toggle on reported availability', () => {
    expect(settings).toContain('audiophilePlatform?.exclusiveAvailable ? (');
  });
  it('labels sample rate as decoder metadata, not output measurement', () => {
    expect(settings).toContain('decoder sample rate (reported/default):');
  });
  it('labels bit depth as coded metadata, not output measurement', () => {
    expect(settings).toContain('coded bit depth (reported/default):');
  });
  it('does not claim an unverified absence of output resampling', () => {
    expect(settings).toContain("output resampling: {nativePlaybackDiag.resampling ? 'reported' : 'not verified'}");
  });
  it('uses the desktop-only fallback instead of a Windows-only capability claim', () => {
    expect(settings).not.toContain("t('settings.playback.audiophileHintUnsupported')");
    expect(settings).toContain("t('settings.playback.audiophileDesktopOnly')");
  });
  it('describes shared output and unverified bit-perfect playback', () => {
    expect(locale.audiophileHintSupported).toContain('shared output; bit-perfect and exclusive output are not verified');
    expect(locale.audiophileExclusiveDesc).toContain('Exclusive output is unavailable in this build');
  });
});
