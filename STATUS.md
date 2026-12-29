# Status

> The former session log ended on 2026-07-08. The current evidence snapshot below is based on a named CI run, not a published release.

## Latest verified development snapshot — 2026-12-29

At [`94b53e4`](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/94b53e424f5ba6e5680ffab19ae0bbe9d6024260), [CI run #155](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52475246863) completed with all eight jobs successful. Evidence includes lint/typecheck, **[1,930 Vitest tests across 273 files](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52475246863/job/162336302653)**, [web/PWA](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52475246863/job/162337161219), [Windows](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52475246863/job/162337161147)/[Linux](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52475246863/job/162337161302) Tauri builds, Android emulator smoke/playback, [debug APK](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52475246863/job/162341377858) and [unsigned F-Droid parity](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52475246863/job/162341377810).

The [Android smoke job](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52475246863/job/162337161204) verified that a deliberately saved nondefault hero-display preference survived force-stop and relaunch. The [playback job](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52475246863/job/162337161243) passed direct audio, the gapless boundary and full offline locker fixture (seed, play and progress). Commercial catalogue coverage remains unverified. Earlier [run #154](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52471041563), [run #153](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52412134215), [run #152](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52405497721), [run #151](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52374858232), [run #150](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52356115595), [run #149](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52345029614), [run #147](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52328616813), [run #146](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52320486672), [run #145](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52310794194), [run #144](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52303813207), [run #143](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52300602567) (1,930 tests/273 files), [run #142](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52300027879) (1,930 tests/273 files), [run #141](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52290602112) (1,930 tests/273 files), [run #140](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52285388940) (1,914 tests/273 files), [run #139](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52278587892) (1,912 tests/273 files), [run #138](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52274146378) (1,912 tests/273 files), [run #135](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52192731893), [run #129](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52095250003) (one debug-APK retry after an HTTP 429 download failure), [run #127](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51933348753), [run #124](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51927876703) and [run #123](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51852924721) remain historical evidence for their own revisions; these results do not automatically apply to subsequent commits.

The [locker album-art repair update](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/4fbcff8ae69a228e059c56b394a5e73e017bdb41) indexes repair rows once; a controlled 10,000-row synthetic fixture reduced row-ID reads from 9,500,500 to 20,000 with unchanged repair outputs. The [stored-profile startup correction](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/3d3899494a60f40822d6703e7cab66d7ed4e893d) ignores malformed identity rows while retaining valid profiles; controlled source checks improved from 3/7 to 7/7. The [core smart-playlist refresh update](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/21a7a14b9ff2ef31ee7299fe78d29ea7815e1e80) avoids repeat evaluations for unchanged time-independent core rules; a controlled 10,000-row fixture reduced evaluator calls from 12 to 7 and context-row visits from 120,000 to 70,000, with identical outputs and storage writes. The [smart-playlist event refresh correction](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/70091537b1019618fd77e299b6bf8bc048b94221) invalidates the refresh fingerprint on history or taste-feedback changes, including changes that preserve the history length; controlled source checks confirmed updated smart and Liked membership, unchanged locker-event suppression and coalesced event bursts. These are source-level tests, not measurements of physical startup performance or native desktop acceptance.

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
