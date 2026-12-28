# Status

> The former session log ended on 2026-07-08. The current evidence snapshot below is based on a named CI run, not a published release.

## Latest verified development snapshot — 2026-12-28

At [`312471c`](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/312471cbea995cba980d9fa4a57a9770c01722b8), [CI run #141](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52290602112) completed with all eight jobs successful. Evidence includes lint/typecheck, **[1,918 Vitest tests across 271 files](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52290602112/job/161712941141)**, [web/PWA](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52290602112/job/161713737470), [Windows](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52290602112/job/161713737484)/[Linux](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52290602112/job/161713737523) Tauri builds, Android emulator smoke/playback, [debug APK](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52290602112/job/161721104691) and [unsigned F-Droid parity](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52290602112/job/161721104753).

The [Android smoke job](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52290602112/job/161713737485) verified that a deliberately saved nondefault hero-display preference survived force-stop and relaunch. The [playback job](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52290602112/job/161713737404) passed direct audio, the gapless boundary and full offline locker fixture (seed, play and progress). Commercial catalogue coverage remains unverified. Earlier [run #140](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52285388940) (1,914 tests/271 files), [run #139](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52278587892) (1,912 tests/271 files), [run #138](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52274146378) (1,912 tests/271 files), [run #135](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52192731893), [run #129](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52095250003) (one debug-APK retry after an HTTP 429 download failure), [run #127](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51933348753), [run #124](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51927876703) and [run #123](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51852924721) remain historical evidence for their own revisions; these results do not automatically apply to subsequent commits.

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
