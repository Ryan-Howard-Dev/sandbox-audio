<div align="center">

<img src="./public/icon-desktop.svg" width="104" alt="Sandbox Audio">

# Sandbox Audio

**Music, podcasts and audiobooks — on hardware you own.**

[![License](https://img.shields.io/badge/License-GPL--3.0-C2410C?style=for-the-badge&labelColor=07080c)](./LICENSE)
[![Local first](https://img.shields.io/badge/Local–first-your%20library%2C%20your%20hardware-C2410C?style=for-the-badge&labelColor=07080c)](#why-this-exists)
[![Author-operated telemetry](https://img.shields.io/badge/Author--operated%20telemetry-not%20documented-6E758C?style=for-the-badge&labelColor=07080c)](#why-this-exists)
[![CI](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/workflows/ci.yml)

[![Platforms](https://img.shields.io/badge/Web·PWA-1C1C1E?style=flat-square&labelColor=07080c)](./BUILDING.md)
[![Desktop](https://img.shields.io/badge/Tauri%20desktop-Windows%20·%20Linux-1C1C1E?style=flat-square&labelColor=07080c)](./BUILDING.md)
[![Android](https://img.shields.io/badge/Android-phone%20·%20TV-1C1C1E?style=flat-square&labelColor=07080c)](./BUILDING.md)

</div>

---

**Sandbox Audio** is a beta self-hosted player built on three pillars — **music**, **podcasts** and
**audiobooks** — which share one playback engine, one queue and one library. It runs as a **web
application**, as **desktop software** for Windows and Linux, and on **Android**, including Android
TV. Media available locally is designed for offline playback; remote catalogues and optional online
integrations can require a connection.

## Browser development previews

These are actual captures from the private redesign verification, using original synthetic QA content. They show the browser interface during those development runs, not screenshots of a released native app, a physical-device test, or a store listing.

<p align="center">
  <img src="./docs/screenshots/browser-preview/podcast-playing.jpg" width="440" alt="Podcast player with a generic microphone image and synthetic episode playing">
  <img src="./docs/screenshots/browser-preview/epub-reading.jpg" width="440" alt="Audiobooks ebook tab showing the original synthetic Quiet Atlas passage and reading controls">
</p>
<p align="center"><em>Podcasts and the Audiobooks reading room — distinct spoken-word and reading presentations.</em></p>

<p align="center">
  <img src="./docs/screenshots/browser-preview/appearance-light.jpg" width="440" alt="Settings with Open Vinyl Light selected and font and text size controls">
  <img src="./docs/screenshots/browser-preview/appearance-dark.jpg" width="440" alt="Settings with Open Vinyl Dark selected and font and text size controls">
</p>
<p align="center"><em>Appearance — explicit Light and Dark preferences, with System mode also available.</em></p>

### Earlier Android beta screenshots

<p align="center">
  <img src="./fastlane/metadata/android/en-US/images/phoneScreenshots/1.png" width="230" alt="Sandbox Audio Android beta audiobook playback screen">
  <img src="./fastlane/metadata/android/en-US/images/phoneScreenshots/4.png" width="230" alt="Sandbox Audio Android beta audiobook discovery screen">
</p>

<p align="center"><em>Existing Android beta screenshots from this repository; not evidence of a published release.</em></p>

## Build and verification evidence

- Latest verified: [CI #189 (1 January 2027)](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/53154565529) passed all eight jobs at [191d2a0](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/191d2a025b6de52c233ae51405264ea04c9155ec). [Lint, typecheck and unit tests](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/53154565529/job/164601155156) reported **2,817 passed tests, one skipped, across 363 files**, including three new profile-entry feedback and retry tests. Web/PWA and server, Windows and Linux Tauri, Android debug APK, unsigned F-Droid parity, Android emulator smoke and [playback E2E](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/53154565529/job/164601839497) succeeded. The playback gate verified direct audio decoding and progress, one gapless boundary transition, and full offline Locker fixture playback on the emulator. Commercial catalogue resolution and playback URL handoff were reached, but upstream audio was unavailable on this runner; commercial decoding is not verified. Ten unexpired CI artifact records (883,239,238 bytes in total) with published SHA-256 digests were present; this is registry metadata, not independent inspection of CI #189 artifact bytes. Native clean-machine onboarding/restart, physical phone/tablet/TV acceptance, signed releases, commercial rights and F-Droid admission remain unverified.
- Earlier verified: [CI #182 (31 December 2026)](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/53037275134) passed all eight jobs at [30d3857](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/30d3857ac3e061d278ace0559c989c1cc081d6d0). [Lint, strict typecheck and unit tests](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/53037275134/job/164227914035) reported **2,806 passed tests, one skipped, across 360 files**. Web/PWA and server, Windows and Linux Tauri, Android debug APK, unsigned F-Droid parity, Android emulator smoke and [Locker playback E2E gate](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/53037275134/job/164228649029) jobs succeeded. All ten original workflow artifact ZIPs (883,209,474 bytes) independently matched GitHub’s published SHA-256 digests, byte sizes and ZIP integrity checks. The web output, Windows MSI and NSIS installers and Linux Debian package each matched all 50 source-pinned notice files byte-for-byte. The AppImage archive and container were checked, but internal notice-file membership remains unverified. The Android emulator report recorded offline Locker seed, playback and progress, plus direct URL and queue checks passing; upstream commercial catalogue playback was not reached. Actual ARM64 debug and unsigned release APK bytes matched their CI metadata and the respective full four-ABI bundles; the debug metadata reports signature verification, while the release is unsigned. These static checks do not establish installation or physical-device runtime acceptance. Physical-device playback, clean-machine desktop onboarding/restart, wider phone/tablet/TV acceptance, commercial catalogue rights, signed release and F-Droid admission remain unverified.
- Earlier verified: [CI #177 (31 December 2026)](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52877441459) passed all eight jobs at [7268595](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/7268595da74d94d7d956dfd70b8f9f4c72867dad). [Lint/typecheck and **2,164 automated tests across 294 files**](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52877441459/job/163697635216) passed, unchanged in count from CI #175. The Windows/Linux Tauri builds, web/PWA and server build, Android emulator smoke/playback gates, Android debug APK and unsigned F-Droid parity build jobs succeeded. The run lists ten workflow artifact records with GitHub-published SHA-256 digests; this is artifact metadata, not independent verification of every archive or installed package. Physical-device playback, clean-machine desktop onboarding/restart, wider device/TV acceptance, commercial catalogue rights, signed release and F-Droid admission remain unverified.
- Earlier verified: [CI #175 (29 December 2026)](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52626354119) passed all eight jobs at [046a33a](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/046a33a2ee790442fb0737937cb9030a8e9290cd). [Lint/typecheck and **2,164 automated tests across 294 files**](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52626354119/job/162853343457) passed, including all 12 first-run storage tests. The [strict Android emulator playback gate](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52626354119/job/162854232027) verified the gapless boundary and the full offline Locker fixture (seed, offline play and progress). Windows/Linux desktop, web, Android debug and unsigned F-Droid parity builds passed; [seven separate ReplayGain JVM tests](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52626354119/job/162861078320) passed and [four F-Droid ABI scans](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52626354119/job/162861078074) each reported 11,797 defined classes, zero blocked classes and no violations. Ten artifact metadata records were present; this does not constitute inspection of every artifact. This revision includes narrowly scoped idle-lyrics callback and first-run storage durability corrections, not a whole-app visual redesign. Physical-device playback, clean-machine desktop onboarding/restart, wider device/TV acceptance, commercial catalogue rights, signed release and F-Droid admission remain unverified.
- Historical CI #174 failure: [CI #174](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52620611558), revision [53975f2](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/53975f2bf6c909e1c09af182cf80fadda7cfc882), failed the lint/typecheck job with two of 2,164 tests failing in one of 294 files because the test fixture referenced an undefined sessionStorage global; seven dependent jobs were skipped. CI #175 corrected the test fixture to use isolated memory storage and clean it before restoring globals. Both the failed and passing runs remain distinct historical evidence.
- Earlier verified: [CI #172 (29 December 2026)](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52615228387) passed all eight jobs at [f7ae7c1](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/f7ae7c1b6eceaa5da755f849226c22397e2666f4). Lint/typecheck and **2,151 automated tests across 293 files** passed, including seven Locker intent-order regression tests. The [strict Android emulator playback gate](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52615228387/job/162816633386) passed fixture seed, offline play, progress and gapless playback at 21:30 UTC. Windows/Linux desktop builds, web build, Android debug and unsigned F-Droid parity builds passed; seven separate ReplayGain JVM tests passed, and four F-Droid ABI scans found zero blocked classes or violations (11,797 definitions). Ten artifact records were present; that metadata is not independent inspection of every current artifact. These results verify CI for this revision only, not physical-device playback, clean-machine desktop installation/restart, commercial catalogue rights, signed release, or F-Droid admission.
- Historical execution evidence: [CI #171 attempt 1](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52603371725/attempts/1) previously passed 8/8 with 2,144 tests across 292 files; [attempt 2](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52603371725/attempts/2) failed Maven Central HTTP 429 before playback (five carried-forward successes, one failure, two packaging skips; no fresh unit-test or APK result). CI #172 includes a bounded Maven 429 retry and a verified Locker source intent-order correction. Its passing playback gate does not prove the exact cause of the earlier intermittent [CI #170](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52597742791) failure, nor that the bounded retry was exercised.
- Earlier verified [CI run #167 (29 December 2026)](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52571229040), revision [`9a3d599`](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/9a3d59993fd50764e765adb036f67957d89740a5): all eight jobs succeeded, including [2,057 automated tests across 285 files](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52571229040/job/162663563658), Windows/Linux desktop and web builds, Android debug and unsigned F-Droid parity builds, and Android emulator checks. [Android smoke](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52571229040/job/162664763047) verified the nondefault hero-display preference across force-stop and relaunch; [playback E2E](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52571229040/job/162664762800) passed direct audio, the gapless boundary and the offline locker fixture. These results apply to this named revision only; native desktop onboarding, wider device/TV testing, commercial catalogue coverage and signed release remain unverified. The [Android debug JVM gate](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52571229040/job/162673748705) passed all seven named ReplayGain unit tests; these are separate from the 2,057 Vitest tests. The [unsigned F-Droid parity job](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52571229040/job/162673748594) found no blocked or unresolved runtime dependency and scanned four APKs with zero blocked classes or violations. This is CI evidence, not an fdroidserver lint/build/admission result, signed release, or F-Droid listing.
- Earlier verified [CI run #163 (29 December 2026)](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52533864476), revision [`910e235`](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/910e235b06befe1ac79187b3d7f81373065dbd59): all eight jobs succeeded, including [2,017 automated tests across 283 files](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52533864476/job/162533966447), Windows/Linux desktop and web builds, Android debug and unsigned F-Droid parity builds, and Android emulator checks. [Android smoke](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52533864476/job/162534907806) verified the nondefault hero-display preference across force-stop and relaunch; [playback E2E](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52533864476/job/162534907748) passed direct audio, the gapless boundary and the offline locker fixture. These results apply to this named revision only; native desktop onboarding, wider device/TV testing, commercial catalogue coverage and signed release remain unverified.
- The [locker album-art repair update](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/4fbcff8ae69a228e059c56b394a5e73e017bdb41) indexes repair rows once; a controlled 10,000-row synthetic fixture reduced row-ID reads from 9,500,500 to 20,000 with unchanged repair outputs. The [stored-profile startup correction](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/3d3899494a60f40822d6703e7cab66d7ed4e893d) ignores malformed identity rows while retaining valid profiles; controlled source checks improved from 3/7 to 7/7. The [core smart-playlist refresh update](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/21a7a14b9ff2ef31ee7299fe78d29ea7815e1e80) avoids repeat evaluations for unchanged time-independent core rules; a controlled 10,000-row fixture reduced evaluator calls from 12 to 7 and context-row visits from 120,000 to 70,000, with identical outputs and storage writes. The [smart-playlist event refresh correction](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/70091537b1019618fd77e299b6bf8bc048b94221) invalidates the refresh fingerprint on history or taste-feedback changes, including changes that preserve the history length; controlled source checks confirmed updated smart and Liked membership, unchanged locker-event suppression and coalesced event bursts. These are source-level tests, not measurements of physical startup performance or native desktop acceptance. The [play-history pagination correction](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/93035ed61658f6903deef0818f6519f0c79de24b) uses a bounded read-only IndexedDB cursor; all eight new pagination regression tests passed in CI #158. This is automated regression evidence, not a physical-device performance measurement. The [Sonic Locker genre matching correction](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/9b5f8bc30849320181bc22ac69229c667ed1eaf5) has eleven new automated regression tests passing in CI #159; this does not establish physical-device performance or native acceptance. The [native ReplayGain and queue admission update](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/910e235b06befe1ac79187b3d7f81373065dbd59) passed all twelve new TypeScript regression tests in CI #163, across three files; the dedicated Java unit-test gate subsequently passed all seven named tests in CI #164 and #165. [ARM64 debug APK verification](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52533864476/job/162543417997) confirmed Android version 0.54.0, versionCode 534 and a valid debug signature; [unsigned F-Droid parity](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52533864476/job/162543417924) confirmed the same manifest version and the correct versioned APK filename. This does not establish an installable signed release, F-Droid repository inclusion, native phone acceptance, or physical audio performance. Earlier [CI #160](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52518128769) and [CI #161](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52522088346) each passed seven of eight jobs (1,984 tests/278 files); the ARM64 debug metadata verifier failed. CI #161 showed the APK signature itself verified, but its signer-label parser rejected the actual output format. The correction and version-consistent packaging passed CI #162 and #163. The [mobile queue swipe and cancellation correction](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/9a3d59993fd50764e765adb036f67957d89740a5) adds 34 automated regression cases in one test file, covering the gesture and cancellation logic; the CI result is not physical touch-device or native UI acceptance.
- Earlier verified [run #165](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52552767969) (2,023 tests/284 files plus seven JVM tests), [run #162](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52530107865) (2,005 tests/280 files), [run #159](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52513889458) (1,969 tests/276 files), [run #158](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52509616510) (1,958 tests/275 files), [run #157](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52504664509) (1,950 tests/274 files), [run #155](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52475246863) (1,930 tests/273 files), [run #154](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52471041563), [run #153](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52412134215), [run #152](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52405497721), [run #151](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52374858232), [run #150](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52356115595), [run #149](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52345029614), [run #147](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52328616813), [run #146](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52320486672), [run #145](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52310794194), [run #144](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52303813207), [run #143](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52300602567) (1,918 tests/271 files), [run #142](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52300027879) (1,918 tests/271 files); all eight jobs succeeded in each named run.
- Earlier verified [CI run #141 (28 December 2026)](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52290602112), revision [`312471c`](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/312471cbea995cba980d9fa4a57a9770c01722b8): all eight jobs succeeded, including [1,918 automated tests across 271 files](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52290602112/job/161712941141), Windows/Linux desktop and web builds, Android debug and unsigned F-Droid parity builds, and Android emulator checks. [Android smoke](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52290602112/job/161713737485) verified the nondefault hero-display preference across force-stop and relaunch; [playback E2E](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52290602112/job/161713737404) passed direct audio, the gapless boundary and the offline locker fixture. These results apply to this named revision only; native desktop onboarding, wider device/TV testing, commercial catalogue coverage and signed release remain unverified.
- Earlier verified [run #140](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52285388940) (1,914 tests/271 files) and [run #139](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52278587892) (1,912 tests/271 files); all eight jobs succeeded in each named run.
- Earlier verified [CI run #138 (28 December 2026)](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52274146378), revision [`7858d7f`](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/7858d7f801365296dbb5b001c12aa2869c08544f): all eight jobs succeeded, including [1,912 automated tests across 271 files](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52274146378/job/161658121141), Windows/Linux desktop and web builds, Android debug and unsigned F-Droid parity builds, and Android emulator checks. [Android smoke](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52274146378/job/161658999989) verified the nondefault hero-display preference across force-stop and relaunch; [playback E2E](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52274146378/job/161658999997) passed direct audio, the gapless boundary and the offline locker fixture. These results apply to this named revision only; native desktop onboarding, wider device/TV testing, commercial catalogue coverage and signed release remain unverified.
- Earlier verified [CI run #135 (28 December 2026)](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52192731893), revision [`1132de4d`](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/1132de4df50cc92958d3f34f0eb6599d32d963e9): all eight jobs succeeded, including [1,884 automated tests across 264 files](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52192731893/job/161396031346), Windows/Linux desktop and web builds, Android debug and unsigned F-Droid parity builds, and Android emulator checks. [Android smoke](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52192731893/job/161396587155) verified the nondefault hero-display preference across force-stop and relaunch; [playback E2E](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52192731893/job/161396587205) passed direct audio, the gapless boundary and the offline locker fixture. These results apply to this named revision only; native desktop onboarding, wider device/TV testing, commercial catalogue coverage and signed release remain unverified.
- Earlier verified [CI run #129 (27 December 2026)](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52095250003), revision [`2331057d`](https://github.com/Ryan-Howard-Dev/sandbox-audio/commit/2331057d2f761f711ba7426adf5103f4e39cab88): all eight jobs succeeded across the original attempt and one debug-APK retry following an HTTP 429 download failure. [1,884 automated tests across 264 files](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52095250003/job/161092561869), Windows/Linux desktop and web builds, Android debug and unsigned F-Droid parity builds, and Android emulator checks passed.
- [Android smoke](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52095250003/job/161092512781) also verified that a deliberately saved nondefault hero-display preference survived force-stop and relaunch. [Emulator playback](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/52095250003/job/161092551830) passed direct audio, the gapless boundary and full offline locker fixture. Commercial catalogue coverage was not established. Earlier [run #127](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51933348753), [run #124](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51927876703) and [run #123](https://github.com/Ryan-Howard-Dev/sandbox-audio/actions/runs/51852924721) remain historical evidence for their own revisions; results do not automatically apply to subsequent commits.
- Read [build instructions](./BUILDING.md), [dated verification status](./STATUS.md) and [known limitations](#known-limitations). Automated CI and emulator evidence do not establish complete manual device testing, native desktop onboarding and restart persistence, commercial streaming coverage or a signed public release.

The audiobooks pillar is the broadest of the three, and covers reading as well as listening. It
handles spoken-word recordings, your ebook collection and your own documents, and it will narrate
any of them aloud: EPUB, PDF, DOCX, HTML, Markdown and plain text are extracted and spoken through
the device's own speech engine, so a book or a paper you hold only as a file becomes something you
can listen to on a commute. It reads the chapter marks embedded in M4B files, groups recordings
split across many files back into single books, imports a Calibre library from its folder tree
without touching its database, and recognises series so the next volume is offered when you finish
one. LibriVox, Project Gutenberg and the Internet Archive are searchable from inside it. Check each
item’s rights in the applicable jurisdiction; catalogue availability does not establish permission to reuse.

That combination is the unusual part. Players that handle music and podcasts well are common;
players that treat audiobooks as a first-class format are rarer; players that will also read your
own documents aloud, from one library, on your own hardware, with a server you run yourself, are
rarer still.

> **Beta software.** Expect rough edges in playback, mobile layout and search. It is not
> recommended as a daily driver without backups of your library.

## Why this exists

Streaming taught a generation to treat a library as something rented. When a subscription lapses
the shelf empties, and when a licence expires a recording disappears from a collection its owner
believed was theirs. The same arrangement has now reached podcasts and audiobooks, media that until
recently arrived as a file you kept. Behind it sits a second cost that is rarely stated: the
service is paid for by what it learns about the person using it, and a listening history is an
unusually revealing thing to surrender.

Sandbox Audio is built on the opposite assumption.

- **Your library is a set of files you hold.** They are stored on your own device, in ordinary
  formats, and nothing about them depends on this software continuing to exist. Leaving costs you
  nothing.
- **Your identity belongs to you.** An account is supported and is used across the Sandbox
  applications, so that settings, library and listening history follow you between devices. It is
  held on your own hardware and shared with nobody. There is no account on a server belonging to
  the author, because there is no such server.
- **No author-operated telemetry service is documented.** Catalogue and archive searches, and
  optional online integrations, can communicate with their respective services. This is not a
  claim that all outbound connections are blocked.
- **Local playback comes first.** Media already available on the device is designed for offline
  listening; remote catalogue access, online services and cross-device features may require a connection.
- **The licence protects you, not the author.** GPL-3.0 means the software you have come to depend
  upon cannot later be closed against you.

## Part of Sandbox

Sandbox Audio is one of three applications sharing a household server and a common principle —
that the software you rely on should run on hardware you control.

| Project | What it is | Status |
|---------|-----------|--------|
| **Sandbox OS** | A Debian-based operating system built around *stations* rather than a desktop of separate programs. | In development |
| **Sandbox Audio** | This repository. Music, podcasts, and an audiobooks pillar that also reads your ebooks and documents aloud. | Beta, builds on device |
| **Sandbox Builder** | The stations UI and compile toolchain (Conduit), with its own UI server and optional desktop shell. Application source is private; [operator docs are public](https://ryan-howard-dev.github.io/sandbox-builder-docs/). | In development |

### The Sandbox Server

The **Sandbox Server** (`tier34`) is a small server you run yourself, on a spare machine, a home
server or a single-board computer. It is optional: with no server at all each application works
entirely on its own, and only transfer between devices is lost. It performs three jobs.

- **It keeps your library consistent across your devices.** Files added on one device become
  available on the others, transferred directly between machines on your own network. Nothing is
  uploaded to an outside service along the way.
- **It searches your collection**, so a large library stays usable from a phone without that phone
  holding an index of everything in it.
- **It allows one device to take over from another.** A recording begun on a phone can be resumed
  on a desktop or a television at the point it had reached.

It is documented in [TIER34.md](./TIER34.md), and every capability it does and does not yet have is
recorded in [the capability matrix](https://github.com/Ryan-Howard-Dev/sandbox-os/blob/main/docs/TIER34-FOUNDER-BRIEF.md).
Today it ships inside this repository. Extracting it into a package of its own is planned but
**not started**: the trigger is a second application depending on it, and only Audio does today.

## In development — the media diary

A single record of everything you have listened to and read, held across all three pillars and the
ebooks alongside them, rather than four separate histories that never meet.

- **One event log.** Every play is recorded once, appended and never rewritten, whether it came
  from a track, an episode or a chapter. The same record answers "what did I finish last month"
  across every kind of media at once.
- **One shelf model.** Each work carries a state — intended, started, finished, abandoned, being
  revisited — so a part-read book and a part-heard series behave the same way.
- **Lists you arrange yourself**, for the backlog you mean to get to rather than the queue you are
  playing now.
- **An Insights station**, drawing on that record to show how listening actually falls across the
  week and across formats.
- **Synchronisation between your own devices** through the Sandbox Server, as an option rather than
  a requirement.
- **Export where you ask for it.** Last.fm and ListenBrainz can be mirrored to if you want that;
  neither is required, and in air-gapped mode no event leaves the device at all.

Comparable services keep this history on their own servers, where it is retained and analysed. Here
it stays on your hardware. The design is settled; implementation has not begun.

## Before you run it

**You supply your own credentials.** No third-party API keys ship with this project. Optional
integrations — TIDAL playlist import is the current example — read their credentials from your
build environment (`VITE_TIDAL_CLIENT_ID`, `VITE_TIDAL_CLIENT_SECRET`); see `.env.example`. Leave
them unset and that feature is simply absent. Register your own application with the provider
rather than reusing anyone else's: values compiled into a client are readable by anyone holding the
build, so a shared key is a key that gets rate-limited or banned for everybody.

**Extraction is off unless you turn it on.** The app can resolve audio through yt-dlp–style
extractors, including a native one on Android. It ships **disabled**: `VITE_ACQUISITION_DEFAULT_ON`
is unset in [.env.example](./.env.example), no build enables it, and there is no published release
at all. The resolver is still listed in Settings so you can see what it is before deciding — the
build flag sets the starting position, and your own per-resolver choice overrides it either way
(`src/mobileResolverRegistry.ts`). Turning it on is a deliberate act, twice over.

**You are responsible for what you point it at.** This is a player and a locker. It does not supply
music, and what is lawful to fetch, store or play depends on the source, the content and where you
live — not on this software. That judgement is yours to make, and so are the consequences.

**Licensed under GPL-3.0.** See [LICENSE](./LICENSE).

**Build targets (audit-verified):** Web/PWA, Tauri desktop (Windows + Linux), Android (Capacitor). These builds are configured and exercised in CI — they are **not published releases**. Earlier physical-device measurements do not establish acceptance of the current build. There is no tagged release, no GitHub release artifact, and no F-Droid or Play Store listing; `fastlane/` holds store listing text and Android screenshots. Build it yourself per [BUILDING.md](./BUILDING.md). iOS and macOS desktop are not build targets at all.

Catalog discovery uses an **iTunes metadata proxy plus your local locker** — not a Spotify-scale streaming catalog.

## What the app does

- **Local locker** — IndexedDB vault for imported audio; Android mirrors blobs to durable `filesDir` for native playback ([adr/002-native-filesdir-not-cache.md](./adr/002-native-filesdir-not-cache.md)).
- **Catalog browse** — iTunes and related metadata via UI server (port 3002); full-track playback beyond previews requires Sandbox Server tier resolve.
- **Sandbox Server (tier34)** — Self-hosted Node API on port **3001** for acquire, locker sync, search proxy, Feed, Connect, DLNA, and debrid resolve when configured.
- **Playback** — Hybrid tier-ordered resolve (locker → cache → tier34 → mobile → preview); Android defaults to native ExoPlayer outside WebView ([adr/004-exoplayer-native-android-path.md](./adr/004-exoplayer-native-android-path.md)).
- **Cross-device** — Phones connect to tier34 on LAN; desktop anchor mode can auto-start bundled tier34 ([adr/003-bundled-tier34-tauri-desktop.md](./adr/003-bundled-tier34-tauri-desktop.md)).

Locker metadata is **never auto-deleted** in production; user-confirmed deletes only ([adr/001-locker-never-auto-delete.md](./adr/001-locker-never-auto-delete.md)).

## Three-layer architecture

| Layer | File | Responsibility |
|-------|------|----------------|
| **Layer 1** | `src/sandboxLayer1.ts` | Audio FSM, native Exo poll, profiles |
| **Layer 2** | `src/sandboxLayer2.ts` | Providers, metadata, search orchestration |
| **Layer 3** | `src/sandboxLayer3.tsx` | Shell UI, stations, player, Connect |

Entry: `src/main.tsx` → `sandboxLayer3.tsx`.

See [docs/sandbox-architecture.md](./docs/sandbox-architecture.md) (note: Pass 3 documents drift on packaged tier34 — prefer [adr/003](./adr/003-bundled-tier34-tauri-desktop.md)).

## How to run

### Development (audit-verified)

```bash
npm install
npm run dev          # UI on http://localhost:3002
```

Full local stack (UI + Sandbox Server):

```bash
npm run dev:all      # UI :3002 + tier34 :3001
```

Separate terminals:

```bash
npm run dev:tier34   # Sandbox Server only (:3001)
npm run dev          # UI only (:3002)
```

### Production web (UI server only)

```bash
npm run build        # dist/ + dist/server.cjs
npm start            # UI server only — does NOT start tier34
```

### Docker self-host (tier34 + Meilisearch)

```bash
docker compose up -d
npm run dev          # UI in separate terminal; set Server URL to http://localhost:3001
```

See [SELF_HOST.md](./SELF_HOST.md).

### Desktop (Tauri)

**Prerequisites:** Node.js 20+, Rust, platform SDKs (per [BUILDING.md](./BUILDING.md)).

```bash
npm install
npm run tauri:dev    # Dev window → http://localhost:3002
npm run build:desktop   # Installers + bundled tier34-server.mjs
```

Packaged desktop bundles `dist/tier34-server.mjs`. Anchor mode auto-starts tier34 on shell mount when enabled. Windows and Linux are the documented desktop targets. Their CI jobs explicitly stage portable Node in `src-tauri/resources/node/` before building. The current `package.json` also defines `prebuild:desktop`, which normally runs before `npm run build:desktop` and invokes `prebuild:desktop:assets` (including the portable Node helper). Follow [BUILDING.md](./BUILDING.md) and the [CI workflow](./.github/workflows/ci.yml) for local prerequisites and explicit runtime staging. No new desktop build was run for this documentation review. The runtime helper also recognises Darwin, but that does not make macOS a supported or verified application target.

### Android

```bash
npm run build:android
cd android && ./gradlew assembleDebug   # Windows: gradlew.bat assembleDebug
```

APK output directory: `android/app/build/outputs/apk/debug/`. The build emits ABI-specific debug APKs (`app-<ABI>-debug.apk`), not a universal `app-debug.apk`. Choose the APK matching your Android device or emulator (for example, `app-arm64-v8a-debug.apk` for an arm64-v8a device or `app-x86_64-debug.apk` for an x86_64 emulator). Configure LAN tier34 URL on device (no bundled tier34 in APK).

## Key decisions

| ADR | Decision |
|-----|----------|
| [001-locker-never-auto-delete](./adr/001-locker-never-auto-delete.md) | Locker metadata never silently deleted |
| [002-native-filesdir-not-cache](./adr/002-native-filesdir-not-cache.md) | Android locker audio in `filesDir`, not cache |
| [003-bundled-tier34-tauri-desktop](./adr/003-bundled-tier34-tauri-desktop.md) | Tauri release bundles tier34 sidecar |
| [004-exoplayer-native-android-path](./adr/004-exoplayer-native-android-path.md) | Android default decode via native ExoPlayer |

## Documentation index

| Topic | Location |
|-------|----------|
| Audit artifacts (Pass 1–3) | [docs/audit/](./docs/audit/) |
| Executive summary | [docs/executive-summary.md](./docs/executive-summary.md) |
| Risk register | [docs/risk-register.md](./docs/risk-register.md) |
| Repository health | [docs/repository-health.md](./docs/repository-health.md) |
| Sandbox Server operator guide | [TIER34.md](./TIER34.md) |
| Setup and everyday controls (desktop, Android and TV) | [docs/desktop-setup.md](./docs/desktop-setup.md) |
| Architecture (with drift warnings) | [docs/sandbox-architecture.md](./docs/sandbox-architecture.md) |
| Codebase metrics **[Snapshot: 2026-07-09]** | [CODEBASE_HEALTH.md](./CODEBASE_HEALTH.md) |

## Known limitations

From [docs/audit/unknowns.md](./docs/audit/unknowns.md) and Pass 3:

- Tauri desktop native queue priming parity with Android Exo is **unverified**.
- Remote track tombstones: code does not delete local rows on sync pull; product docs disagree on intended semantics.
- Bundled tier34 storage path on end-user machines vs dev tree is **medium confidence** only.
- `scripts/spread-host.mjs` unified deploy orchestrator **does not exist** in the repository.
- **R-007 packaging correction:** `scripts/fetch-portable-node.mjs` now stages portable Node for Linux, and Windows/Linux CI explicitly invokes it before packaging. Its Darwin branch is a runtime-helper capability only; macOS application builds remain unsupported and unverified. The Tauri Linux build is documented as passing CI; no published release is claimed.
- Play Store publish automation from this repo is **unknown** (listing text and screenshots are present in `fastlane/`; no publishing automation is verified).
- Air-gap mode does not block all client-direct catalog/archive calls (`sandboxLayer2`).

See [docs/risk-register.md](./docs/risk-register.md) for prioritized risks.

## Credits

Created and directed by **Ryan Howard** — architecture, product decisions, and every call about
what this app is for.

Co-created with AI.

Implementation — these wrote code and appear as `Co-authored-by` trailers on the commits they
contributed to, so that record lives in `git log` rather than only here:

- **Cursor** (`cursoragent@cursor.com`)
- **Claude Code** (`Claude Opus 5`)

Research and architecture exploration — shaped decisions without writing commits, so no
trailers:

- **Google AI Studio** (Gemini)

Research output was treated as input, not instruction. Several proposals were adopted (WAL and
connection-pool design, `lofty`, envelope encryption, plugin sandboxing limits, Kokoro-82M for
local TTS); several were rejected after review (blockchain integration, residential proxy
pools, a Go control plane this project does not have).

## License

This project is licensed under the [GNU General Public License v3.0](./LICENSE) — Copyright (C) 2026 Sandbox Audio contributors.

GPL-3.0 is a deliberate choice, not a default. It means anyone who receives this software receives
the source with it, and any derivative stays open on the same terms. A tool people are asked to
trust with their library should not be closeable against them later.

See also [CHANGELOG.md](./CHANGELOG.md) and [CODEBASE_HEALTH.md](./CODEBASE_HEALTH.md).