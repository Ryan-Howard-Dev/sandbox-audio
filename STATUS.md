# Status

> The former session log ended on 2026-07-08. The current evidence snapshot below is based on a named CI run, not a published release.

## Latest verified development snapshot — 2026-12-27

At [`2331057d`](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/2331057d2f761f711ba7426adf5103f4e39cab88), [CI run #129](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52095250003) completed with all eight jobs successful across the original attempt and one debug-APK retry after an HTTP 429 download failure. Evidence includes lint/typecheck, **[1,884 Vitest tests across 264 files](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52095250003/job/161092561869)**, web/PWA, Windows/Linux Tauri builds, Android emulator smoke/playback, debug APK and unsigned F-Droid parity.

The [Android smoke job](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52095250003/job/161092512781) verified that a deliberately saved nondefault hero-display preference survived force-stop and relaunch. The [playback job](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52095250003/job/161092551830) passed direct audio, the gapless boundary and full offline locker fixture (seed, play and progress). Commercial catalogue coverage remains unverified. Earlier [run #127](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51933348753), [run #124](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51927876703) and [run #123](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51852924721) remain historical evidence for their own revisions; these results do not automatically apply to subsequent commits.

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
