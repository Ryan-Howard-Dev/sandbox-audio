# Codebase Health

## Latest verified CI snapshot — 2027-01-01

[CI #189 (1 January 2027)](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/53154565529) passed all eight jobs at [191d2a0](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/191d2a025b6de52c233ae51405264ea04c9155ec). [Lint, typecheck and unit tests](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/53154565529/job/164601155156) reported **2,817 passed tests, one skipped, across 363 files**, including three new profile-entry feedback and retry tests. Web/PWA and server, Windows and Linux Tauri, Android debug APK, unsigned F-Droid parity, Android emulator smoke and [playback E2E](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/53154565529/job/164601839497) succeeded. The playback gate verified direct audio decoding and progress, one gapless boundary transition, and full offline Locker fixture playback on the emulator. Commercial catalogue resolution and playback URL handoff were reached, but upstream audio was unavailable on this runner; commercial decoding is not verified. Ten unexpired CI artifact records (883,239,238 bytes in total) with published SHA-256 digests were present; this is registry metadata, not independent inspection of CI #189 artifact bytes. Native clean-machine onboarding/restart, physical phone/tablet/TV acceptance, signed releases, commercial rights and F-Droid admission remain unverified.

### Earlier verified CI #182

[CI #182 (31 December 2026)](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/53037275134) passed all eight jobs at [30d3857](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/30d3857ac3e061d278ace0559c989c1cc081d6d0). [Lint, strict typecheck and unit tests](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/53037275134/job/164227914035) reported **2,806 passed tests, one skipped, across 360 files**. Web/PWA and server, Windows and Linux Tauri, Android debug APK, unsigned F-Droid parity, Android emulator smoke and [Locker playback E2E gate](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/53037275134/job/164228649029) jobs succeeded. All ten original workflow artifact ZIPs (883,209,474 bytes) independently matched GitHub’s published SHA-256 digests, byte sizes and ZIP integrity checks. The web output, Windows MSI and NSIS installers and Linux Debian package each matched all 50 source-pinned notice files byte-for-byte. The AppImage archive and container were checked, but internal notice-file membership remains unverified. The Android emulator report recorded offline Locker seed, playback and progress, plus direct URL and queue checks passing; upstream commercial catalogue playback was not reached. Actual ARM64 debug and unsigned release APK bytes matched their CI metadata and the respective full four-ABI bundles; the debug metadata reports signature verification, while the release is unsigned. These static checks do not establish installation or physical-device runtime acceptance. Physical-device playback, clean-machine desktop onboarding/restart, wider phone/tablet/TV acceptance, commercial catalogue rights, signed release and F-Droid admission remain unverified.

### Earlier verified CI #177

[CI #177 (31 December 2026)](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52877441459) passed all eight jobs at [7268595](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/7268595da74d94d7d956dfd70b8f9f4c72867dad). [Lint/typecheck and **2,164 automated tests across 294 files**](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52877441459/job/163697635216) passed, unchanged in count from CI #175. The Windows/Linux Tauri builds, web/PWA and server build, Android emulator smoke/playback gates, Android debug APK and unsigned F-Droid parity build jobs succeeded. The run lists ten workflow artifact records with GitHub-published SHA-256 digests; this is artifact metadata, not independent verification of every archive or installed package. Physical-device playback, clean-machine desktop onboarding/restart, wider device/TV acceptance, commercial catalogue rights, signed release and F-Droid admission remain unverified.

### Earlier verified CI #175

[CI #175 (29 December 2026)](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52626354119) passed all eight jobs at [046a33a](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/046a33a2ee790442fb0737937cb9030a8e9290cd). [Lint/typecheck and **2,164 automated tests across 294 files**](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52626354119/job/162853343457) passed, including all 12 first-run storage tests. The [strict Android emulator playback gate](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52626354119/job/162854232027) verified the gapless boundary and the full offline Locker fixture (seed, offline play and progress). Windows/Linux desktop, web, Android debug and unsigned F-Droid parity builds passed; [seven separate ReplayGain JVM tests](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52626354119/job/162861078320) passed and [four F-Droid ABI scans](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52626354119/job/162861078074) each reported 11,797 defined classes, zero blocked classes and no violations. Ten artifact metadata records were present; this does not constitute inspection of every artifact. This revision includes narrowly scoped idle-lyrics callback and first-run storage durability corrections, not a whole-app visual redesign. Physical-device playback, clean-machine desktop onboarding/restart, wider device/TV acceptance, commercial catalogue rights, signed release and F-Droid admission remain unverified.

[CI #174](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52620611558), revision [53975f2](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/53975f2bf6c909e1c09af182cf80fadda7cfc882), failed the lint/typecheck job with two of 2,164 tests failing in one of 294 files because the test fixture referenced an undefined sessionStorage global; seven dependent jobs were skipped. CI #175 corrected the test fixture to use isolated memory storage and clean it before restoring globals. Both the failed and passing runs remain distinct historical evidence.

### Earlier verified CI #172

[CI #172 (29 December 2026)](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52615228387) passed all eight jobs at [f7ae7c1](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/f7ae7c1b6eceaa5da755f849226c22397e2666f4). Lint/typecheck and **2,151 automated tests across 293 files** passed, including seven Locker intent-order regression tests. The [strict Android emulator playback gate](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52615228387/job/162816633386) passed fixture seed, offline play, progress and gapless playback at 21:30 UTC. Windows/Linux desktop builds, web build, Android debug and unsigned F-Droid parity builds passed; seven separate ReplayGain JVM tests passed, and four F-Droid ABI scans found zero blocked classes or violations (11,797 definitions). Ten artifact records were present; that metadata is not independent inspection of every current artifact. These results verify CI for this revision only, not physical-device playback, clean-machine desktop installation/restart, commercial catalogue rights, signed release, or F-Droid admission.

[CI #171 attempt 1](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52603371725/attempts/1) previously passed 8/8 with 2,144 tests across 292 files; [attempt 2](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52603371725/attempts/2) failed Maven Central HTTP 429 before playback (five carried-forward successes, one failure, two packaging skips; no fresh unit-test or APK result). CI #172 includes a bounded Maven 429 retry and a verified Locker source intent-order correction. Its passing playback gate does not prove the exact cause of the earlier intermittent [CI #170](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52597742791) failure, nor that the bounded retry was exercised.

## Earlier verified CI snapshot — CI #167

**Source revision:** [`9a3d599`](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/9a3d59993fd50764e765adb036f67957d89740a5). [CI run #167](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52571229040) completed successfully (eight of eight jobs).

Earlier [run #165](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52552767969) (2,023 tests/284 files plus seven JVM tests), [run #164](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52548102314) (2,017 tests/283 files plus seven JVM tests), [run #163](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52533864476) (2,017 tests/283 files), [run #162](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52530107865) (2,005 tests/280 files), [run #159](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52513889458) (1,969 tests/276 files), [run #158](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52509616510) (1,958 tests/275 files), [run #157](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52504664509) (1,950 tests/274 files), [run #155](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52475246863) (1,930 tests/273 files), [run #154](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52471041563), [run #153](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52412134215), [run #152](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52405497721), [run #151](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52374858232), [run #150](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52356115595), [run #149](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52345029614), [run #147](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52328616813), [run #146](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52320486672), [run #145](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52310794194), [run #144](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52303813207), [run #143](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52300602567) (1,918 tests/271 files), [run #142](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52300027879) (1,918 tests/271 files), [run #141](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52290602112) (1,918 tests/271 files), [run #140](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52285388940) (1,914 tests/271 files), [run #139](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52278587892) (1,912 tests/271 files), [run #138](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52274146378) (1,912 tests/271 files), [run #135](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52192731893), [run #129](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52095250003) (one debug-APK retry after an HTTP 429 download failure), [run #127](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51933348753), [#124](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51927876703) and [#123](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51852924721) remain historical evidence for their own revisions. Results below apply to the named development revision, not automatically to subsequent commits.

| Check | Observed result |
|---|---|
| Lint, TypeScript and Vitest | [2,057 tests passed across 285 test files](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52571229040/job/162663563658); lint and typecheck job passed. |
| Web/PWA and server | Build job passed. |
| Windows and Linux desktop | Tauri build jobs passed; no clean-machine installation or complete native acceptance inferred. |
| Android | [Debug APK](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52571229040/job/162673748705), unsigned F-Droid parity build, [emulator smoke](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52571229040/job/162664763047) and [playback E2E](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52571229040/job/162664762800) passed. Smoke verified one nondefault display preference across force-stop/relaunch; playback recorded direct audio, a gapless boundary and full offline locker fixture (seed, play and progress). Commercial catalogue coverage remains unverified. |
| Android JVM and F-Droid parity | The [Android debug JVM gate](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52571229040/job/162673748705) passed all seven named ReplayGain unit tests; these are separate from the 2,057 Vitest tests. The [unsigned F-Droid parity job](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52571229040/job/162673748594) found no blocked or unresolved runtime dependency and scanned four APKs with zero blocked classes or violations. This is CI evidence, not an fdroidserver lint/build/admission result, signed release, or F-Droid listing. The historical CI #165 unsigned ARM64 parity APK SHA-256 was `5253bd58d097089db2ff4c7667850334233f1400009b7124a20fa837bd634691`. |
| Third-party notice inclusion | Independent archive inspection of CI #155 found all 27 notice files, including the two Capacitor MIT texts and updated index, byte-identical in web-dist, the Linux Debian package and each of four Android debug APK and four unsigned Android release APK architectures (216/216 APK comparisons; unsigned release SHA256SUMS 4/4 matched). All 27 texts were present in the Windows MSI CAB after line-ending normalization (26 CRLF-only differences; one exact raw match). Exact MSI installed-file mapping, NSIS and AppImage notice inclusion remain unverified; no signed distribution or native runtime acceptance is inferred, and this is not commercial distribution clearance. |

The [locker album-art repair update](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/4fbcff8ae69a228e059c56b394a5e73e017bdb41) indexes repair rows once; a controlled 10,000-row synthetic fixture reduced row-ID reads from 9,500,500 to 20,000 with unchanged repair outputs. The [stored-profile startup correction](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/3d3899494a60f40822d6703e7cab66d7ed4e893d) ignores malformed identity rows while retaining valid profiles; controlled source checks improved from 3/7 to 7/7. The [core smart-playlist refresh update](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/21a7a14b9ff2ef31ee7299fe78d29ea7815e1e80) avoids repeat evaluations for unchanged time-independent core rules; a controlled 10,000-row fixture reduced evaluator calls from 12 to 7 and context-row visits from 120,000 to 70,000, with identical outputs and storage writes. The [smart-playlist event refresh correction](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/70091537b1019618fd77e299b6bf8bc048b94221) invalidates the refresh fingerprint on history or taste-feedback changes, including changes that preserve the history length; controlled source checks confirmed updated smart and Liked membership, unchanged locker-event suppression and coalesced event bursts. These are source-level tests, not measurements of physical startup performance or native desktop acceptance. The [play-history pagination correction](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/93035ed61658f6903deef0818f6519f0c79de24b) uses a bounded read-only IndexedDB cursor; all eight new pagination regression tests passed in CI #158. This is automated regression evidence, not a physical-device performance measurement. The [Sonic Locker genre matching correction](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/9b5f8bc30849320181bc22ac69229c667ed1eaf5) has eleven new automated regression tests passing in CI #159; this does not establish physical-device performance or native acceptance. The [native ReplayGain and queue admission update](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/910e235b06befe1ac79187b3d7f81373065dbd59) passed all twelve new TypeScript regression tests in CI #163, across three files; the dedicated Java unit-test gate subsequently passed all seven named tests in CI #164 and #165. [ARM64 debug APK verification](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52533864476/job/162543417997) confirmed Android version 0.54.0, versionCode 534 and a valid debug signature; [unsigned F-Droid parity](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52533864476/job/162543417924) confirmed the same manifest version and the correct versioned APK filename. This does not establish an installable signed release, F-Droid repository inclusion, native phone acceptance, or physical audio performance. Earlier [CI #160](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52518128769) and [CI #161](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52522088346) each passed seven of eight jobs (1,984 tests/278 files); the ARM64 debug metadata verifier failed. CI #161 showed the APK signature itself verified, but its signer-label parser rejected the actual output format. The correction and version-consistent packaging passed CI #162 and #163. The [mobile queue swipe and cancellation correction](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/9a3d59993fd50764e765adb036f67957d89740a5) adds 34 automated regression cases in one test file, covering the gesture and cancellation logic; the CI result is not physical touch-device or native UI acceptance.

These are automated CI results for the identified revision, not a claim that every feature or manual device scenario has passed. Native desktop onboarding and restart persistence, commercial streaming coverage and broader device/TV acceptance remain outside this evidence. No signed or published release is claimed. See [STATUS.md](./STATUS.md) and [known limitations](./README.md#known-limitations).

## Historical snapshot — 2026-07-09

The July measurements and observations below are retained for provenance. They are not a current health report: the July risk entries predate the successful December CI run, and the later July 31 test count is separately dated. Historic line counts and recommendations have not been remeasured or independently accepted here.

Snapshot for **Sandbox Music** (`sovereign-music-console`). Documentation only; no refactor applied.

## Key file line counts

Measured with PowerShell `(Get-Content … | Measure-Object -Line).Lines` on 2026-07-09.

| File | Lines | Notes |
|------|------:|-------|
| `src/sandboxLayer3.tsx` | **8,040** | God-file — responsive shell, play handler, queue, search, JSX |
| `src/searchCatalog.ts` | 3,562 | Catalog search, artist discography, singles/albums partition |
| `src/lockerStorage.ts` | 3,084 | IndexedDB locker, hollow prune, sync helpers |
| `src/stations/PlaylistsView.tsx` | 2,955 | Playlists UI including system Liked playlist |
| `src/sandboxLayer1.ts` | 2,460 | Audio FSM, native poll, profile hooks |
| `src/e2eDevAction.ts` | 2,401 | Dev/E2E action registry and handlers |
| `src/sandboxLayer2.ts` | 1,790 | Providers & metadata layer |
| `android/.../NativeExoPlaybackPlugin.java` | 1,109 | Native ExoPlayer bridge |
| `src/components/PlayerBar.tsx` | 985 | Mini/full player chrome, scrub, controls |
| `src/stations/PodcastsView.tsx` | 679 | Podcast library, downloaded tab, filters |
| `src/unifiedSearch.ts` | 510 | Unified search orchestration |
| `src/lastPlayIntent.ts` | 303 | Play intent + native envelope matching |
| `src/playbackSession.ts` | 201 | Session type, display seed, preemption |
| `src/likedPlaylist.ts` | 123 | System Liked playlist sync |
| `src/podcastAdSkip.ts` | 96 | Skip Ad + chapter heuristics |
| `src/androidWiredDacPlayback.ts` | 103 | Wired DAC transition prefs |
| `src/play/exoQueueSync.ts` | 38 | Exo queue index reconciliation |
| `src/podcastPlayback.ts` | 147 | Podcast URL resolve helpers |
| `src/play/ensureLockerPlayable.ts` | 104 | Locker playback gate |
| `src/main.tsx` | 113 | App entry |

**Scale (approx.):** ~567 TS/Rust source files, ~120k LOC (per `docs/CHRONICLE.md`).

## Health assessment

### Strengths

- **Broad test coverage** — 233 Vitest files, 1,700 tests, 0 failures (measured 2026-07-31 via `npx vitest run`; vitest `include` is `src/**/*.test.ts` + `tier34-server/**/*.test.ts`). Strong coverage for playback, podcasts, locker, search, and catalog paths. Superseding figures of 124/544 (2026-07-09) and 224/1,545 (commit `2925782`) that are still quoted in dated audit records; those remain correct as of their own snapshot dates.
- **Partial shell extraction already done** — Hooks (`useMobileShell`, `usePlayerHomeNavigation`, `useAndroidShellBridges`, …) and lazy station chunks reduce initial bundle vs monolith baseline.
- **Playback logic modularizing** — `playbackSession.ts`, `podcastPlayback.ts`, `ensureLockerPlayable.ts`, `exoQueueSync.ts`, `play/*` policies extracted from the shell.

### Risks (historical July snapshot; not current CI failures)

| Area | Status |
|------|--------|
| **`sandboxLayer3.tsx` god-file** | 8k+ lines; single point for play, queue, search, Connect, downloads, and most JSX. Highest regression risk. |
| **TypeScript (`npm run lint`)** | **Fails** — 13 errors in `ensureLockerPlayable.ts`, `sovereignUpNext.ts`, `podcastTranscript.test.ts`, `tier34-server/routes/podcast*.ts`. |
| **Vitest** | **3 failing tests** — `lockerFuzzyMatch.test.ts`, `mobileAcquisition.test.ts`, `importPlaylistAcquisition.test.ts`. |
| **Phone E2E gate** | Scripts exist; not enforced on every release build. |
| **Safe-area / mobile layout** | User-reported overlaps; iterative fixes ongoing. |

### Recommendations (historical July snapshot; reassess before acting)

1. Fix the 13 `tsc` errors before the next tagged release.
2. Stabilize the 3 failing unit tests or quarantine with tracked issues.
3. Execute the **split plan below** incrementally — do not big-bang refactor.
4. Keep phone playback E2E (uncached streams) in the release checklist.

---

## Split plan: `sandboxLayer3.tsx` only

**Goal:** Reduce `SandboxLayer3` to a thin orchestrator (~800–1,200 lines) without behavior changes. **Do not start until playback E2E is green on device.**

### Proposed modules

| New module | ~Lines moved | Responsibility |
|------------|-------------:|----------------|
| `src/shell/useShellSearch.ts` | 900 | Search input state, unified/catalog fetch, dropdown, history, `handleSelectSuggestion`, debounce/generation refs |
| `src/shell/usePlaybackQueue.ts` | 700 | `playQueue`, shuffle/repeat, add/remove/reorder, up-next merge, `handlePlayNext`, queue persistence hooks |
| `src/shell/usePlayEnvelope.ts` | 750 | `handlePlayEnvelope` body — resolve paths, locker gate, podcast branch, prefetch side effects |
| `src/shell/useShellPodcastControls.ts` | 400 | Speed, smart speed, voice boost, Skip Ad, chapter nav, podcast settings listeners |
| `src/shell/useShellDownloads.ts` | 350 | `handleDownloadTrack/Album/SearchHit`, cache actions, cellular notices |
| `src/shell/useShellConnect.ts` | 250 | Connect command dispatch, remote mirror, `sendConnectCommand` wiring |
| `src/shell/useShellNavigation.ts` | 400 | Station routing, back stack (`handleShellBack`), mobile tab/browse items, drill refs |
| `src/shell/ShellStationRouter.tsx` | 600 | JSX `switch (station)` — lazy station mounts and prop plumbing |
| `src/shell/ShellPlayerChrome.tsx` | 500 | PlayerBar / mobile now-playing props assembly, scrub, thumbs, now-playing display |
| `src/shell/ShellOverlays.tsx` | 400 | Queue drawer, lyrics, cast picker, sleep timer, onboarding/server setup gates |

After extraction, `sandboxLayer3.tsx` retains: provider composition, hook wiring, top-level layout skeleton, error boundaries, and E2E handler registration.

### Migration order

1. **Pure hooks with no JSX** (lowest risk): `useShellConnect` → `useShellPodcastControls` → `usePlaybackQueue`.
2. **Play path** (highest value, test-heavy): extract `usePlayEnvelope`; run `playbackSession`, `podcastPlayback`, `ensureLockerPlayable`, `exoQueueSync` tests after each step.
3. **Search** (many refs): extract `useShellSearch`; run `searchCatalog.*`, `unifiedSearch`, `webCatalogSearch` tests.
4. **Downloads / navigation**: `useShellDownloads`, `useShellNavigation`.
5. **JSX extractions last**: `ShellStationRouter` → `ShellPlayerChrome` → `ShellOverlays`; verify visually on Android + desktop.
6. **Final pass**: delete dead imports; confirm bundle chunks unchanged; run full Vitest + `npm run lint`.

### Boundaries to preserve

- Do **not** move `useAudioFSM` / profile — stay in `sandboxLayer1.ts`.
- Keep E2E registration (`registerE2eHandlers`) in shell root so `e2eDevAction.ts` contract stays stable.
- Lazy station imports stay in router module to preserve code-splitting.
- Shared refs (`playEnvelopeRef`, `handleShellBackRef`) use explicit context or ref bags — avoid circular hook imports.

### Success criteria

- `sandboxLayer3.tsx` under 1,500 lines.
- Zero behavior change: same Vitest count, same E2E handlers, same public exports.
- No new circular dependencies (`madge` or manual import audit).

---

See also: [CHANGELOG.md](./CHANGELOG.md) · [docs/CHRONICLE.md](./docs/CHRONICLE.md)
