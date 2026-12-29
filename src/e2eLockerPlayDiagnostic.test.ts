import { describe, expect, it } from 'vitest';
import { formatE2eLockerPlayDecision, type LockerPlayDiagnosticPhase } from './e2eLockerPlayDiagnostic';

const fixture = { provider: 'local-vault', title: 'Locker Tone', artist: 'Sandbox E2E',
  album: 'Sandbox E2E Fixtures', sourceId: 'locker-1798573267672-dixyot',
  envelopeId: 'local-locker-1798573267672-dixyot' };
const base = { enabled: true, env: fixture, phase: 'early-load' as LockerPlayDiagnosticPhase,
  result: false, generation: 4, currentGeneration: 5, sameActive: true, uiPlaying: false };
describe('Locker Tone decision diagnostics', () => {
  it('reports exact fixture ID, phase, generations and boolean decision only', () => {
    expect(formatE2eLockerPlayDecision(base)).toBe(
      'phase=early-load fixtureId=locker-1798573267672-dixyot intent=4 current=5 sameActive=true uiPlaying=false decision=false errorKind=none',
    );
  });
  it('returns null outside enabled generated fixture, including malformed ID', () => {
    expect(formatE2eLockerPlayDecision({ ...base, enabled: false })).toBeNull();
    for (const env of [
      { ...fixture, title: 'Other title' }, { ...fixture, artist: 'Other artist' },
      { ...fixture, album: 'Other album' }, { ...fixture, envelopeId: 'local-other' },
      { ...fixture, sourceId: 'locker-123-private/path' }, { ...fixture, provider: 'https' },
    ]) expect(formatE2eLockerPlayDecision({ ...base, env })).toBeNull();
  });
  it('sanitizes errors, numeric labels, and invalid phases without leaking details', () => {
    const raw = 'private/path?credential=not-a-real-token';
    expect(formatE2eLockerPlayDecision({ ...base, error: new SyntaxError(raw) })).toContain('errorKind=SyntaxError');
    const error = new Error(raw); error.name = raw;
    const result = formatE2eLockerPlayDecision({ ...base, generation: Infinity, currentGeneration: -1, error });
    expect(result).toContain('intent=none current=none');
    expect(result).toContain('errorKind=Other');
    expect(result).not.toContain(raw);
    expect(formatE2eLockerPlayDecision({ ...base, phase: raw as LockerPlayDiagnosticPhase })).toBeNull();
  });
});
