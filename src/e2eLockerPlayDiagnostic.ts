/**
 * Narrow diagnostic for the generated CI Locker Tone fixture only.
 * Never include a URI, path, token, title, artist, raw error or real media metadata.
 */
export type LockerPlayDiagnosticPhase =
  | 'handler-gate' | 'handler-dispatch' | 'intent-start'
  | 'early-gate' | 'early-bitrate' | 'early-load'
  | 'cached-gate' | 'cached-bitrate' | 'cached-load'
  | 'seamless-gate' | 'seamless-bitrate' | 'seamless-load'
  | 'begin-resolve' | 'instant-gate' | 'instant-bitrate' | 'instant-load'
  | 'pipeline-locker' | 'pipeline-execute' | 'pipeline-identity' | 'pipeline-validate'
  | 'pipeline-load';

const PHASES = new Set<LockerPlayDiagnosticPhase>([
  'handler-gate', 'handler-dispatch', 'intent-start',
  'early-gate', 'early-bitrate', 'early-load',
  'cached-gate', 'cached-bitrate', 'cached-load',
  'seamless-gate', 'seamless-bitrate', 'seamless-load',
  'begin-resolve', 'instant-gate', 'instant-bitrate', 'instant-load',
  'pipeline-locker', 'pipeline-execute', 'pipeline-identity', 'pipeline-validate',
  'pipeline-load',
]);
const SAFE_ERRORS = new Set(['Error', 'TypeError', 'SyntaxError', 'RangeError', 'AbortError', 'NotAllowedError']);
const FIXTURE_ID = /^locker-[0-9]{13}-[a-z0-9]{1,16}$/;

type FixtureEnvelope = {
  provider?: string;
  title?: string;
  artist?: string;
  album?: string;
  sourceId?: string;
  envelopeId?: string;
};
function generationLabel(value: number | undefined): string {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? String(value) : 'none';
}
export function formatE2eLockerPlayDecision(input: {
  enabled: boolean;
  env: FixtureEnvelope;
  phase: LockerPlayDiagnosticPhase;
  result: boolean;
  generation?: number;
  currentGeneration?: number;
  sameActive: boolean;
  uiPlaying: boolean;
  error?: unknown;
}): string | null {
  const { enabled, env, phase } = input;
  const id = env.sourceId;
  if (!enabled || !PHASES.has(phase) || env.provider !== 'local-vault'
    || env.title !== 'Locker Tone' || env.artist !== 'Sandbox E2E'
    || env.album !== 'Sandbox E2E Fixtures' || !id || !FIXTURE_ID.test(id)
    || env.envelopeId !== `local-${id}`) return null;
  const name = input.error instanceof Error ? input.error.name : '';
  const errorKind = input.error === undefined ? 'none' : SAFE_ERRORS.has(name) ? name : 'Other';
  return `phase=${phase} fixtureId=${id} intent=${generationLabel(input.generation)} current=${generationLabel(input.currentGeneration)} sameActive=${input.sameActive === true} uiPlaying=${input.uiPlaying === true} decision=${input.result === true} errorKind=${errorKind}`;
}
