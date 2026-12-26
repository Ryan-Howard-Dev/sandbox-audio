# Status

> The former session log ended on 2026-07-08. The current evidence snapshot below is based on a named CI run, not a published release.

## Last fully verified development snapshot — 2026-12-25

At [`ef426689`](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/ef42668948a581546cde7451cba808ae97e6b199), [CI run #123](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51852924721) passed all 8 jobs, including lint/typecheck, **1,855 Vitest tests across 260 files**, web/PWA, Windows/Linux Tauri builds, Android emulator playback/smoke, debug APK and unsigned F-Droid parity.

[CI run #124](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51927876703) for the newer [`a65daa33`](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/a65daa3399260ed3865172b25bbe3b8eef9d8d5f) revision was in progress when this evidence was reviewed on 26 December 2026. Check that run for its final result; do not carry the previous pass forward to the newer revision.

The checked Android development source declares versionName `0.53.0` (versionCode 53). This is not a public release tag or signed installer. Native desktop onboarding/restart persistence, commercial streaming and broader manual device/TV coverage remain unverified by this snapshot.

For detailed project state, use:

| Document | Purpose |
|----------|---------|
| [CHANGELOG.md](./CHANGELOG.md) | Historical documented changelog (latest entry: **0.2.0-beta**, 2026-07-09; not the current development build) |
| [CODEBASE_HEALTH.md](./CODEBASE_HEALTH.md) | Dated CI evidence, historical line counts and the proposed `sandboxLayer3.tsx` split plan |
| [docs/CHRONICLE.md](./docs/CHRONICLE.md) | Long-form design history and session index |

**Quick build (Android):**

```bash
npm run build:android:apk
```

**Quick test (playback-focused):**

```bash
npx vitest run src/playbackSession.test.ts src/podcastPlayback.test.ts src/play/ensureLockerPlayable.test.ts
```
