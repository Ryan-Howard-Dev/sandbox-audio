# Status

> The former session log ended on 2026-07-08. The current evidence snapshot below is based on a named CI run, not a published release.

## Latest verified development snapshot — 2026-12-28

At [`3d38994`](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/3d3899494a60f40822d6703e7cab66d7ed4e893d), [CI run #144](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52303813207) completed with all eight jobs successful. Evidence includes lint/typecheck, **[1,918 Vitest tests across 271 files](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52303813207/job/161757010921)**, [web/PWA](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52303813207/job/161757889084), [Windows](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52303813207/job/161757889141)/[Linux](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52303813207/job/161757889081) Tauri builds, Android emulator smoke/playback, [debug APK](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52303813207/job/161763265601) and [unsigned F-Droid parity](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52303813207/job/161763265605).

The [Android smoke job](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52303813207/job/161757888990) verified that a deliberately saved nondefault hero-display preference survived force-stop and relaunch. The [playback job](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52303813207/job/161757888984) passed direct audio, the gapless boundary and full offline locker fixture (seed, play and progress). Commercial catalogue coverage remains unverified. Earlier [run #143](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52300602567) (1,918 tests/271 files), [run #142](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52300027879) (1,918 tests/271 files), [run #141](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52290602112) (1,918 tests/271 files), [run #140](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52285388940) (1,914 tests/271 files), [run #139](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52278587892) (1,912 tests/271 files), [run #138](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52274146378) (1,912 tests/271 files), [run #135](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52192731893), [run #129](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52095250003) (one debug-APK retry after an HTTP 429 download failure), [run #127](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51933348753), [run #124](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51927876703) and [run #123](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51852924721) remain historical evidence for their own revisions; these results do not automatically apply to subsequent commits.

The [locker album-art repair update](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/4fbcff8ae69a228e059c56b394a5e73e017bdb41) indexes repair rows once; a controlled 10,000-row synthetic fixture reduced row-ID reads from 9,500,500 to 20,000 with unchanged repair outputs. The [stored-profile startup correction](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/3d3899494a60f40822d6703e7cab66d7ed4e893d) ignores malformed identity rows while retaining valid profiles; controlled source checks improved from 3/7 to 7/7. These are source-level tests, not measurements of physical startup performance or native desktop acceptance.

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
