# F-Droid reproducible build

Application ID: `rd.sheepskin.sandboxmusic`

Disabled CI186 source candidate: `e3280009b5b5c77ef465fa3e418925a6e9ad127d`, version `0.54.0` / code `534`. Historical CI175: `046a33a2ee790442fb0737937cb9030a8e9290cd`. Reproducibility and admission are unverified.

This doc complements [metadata/fdroid/README.md](../metadata/fdroid/README.md) with reproducible-build steps and anti-feature rationale.

## Quick local verify

From repo root (mirrors F-Droid `prebuild` + Gradle release):

```bash
npm run fdroid:local
# → android/app/build/outputs/apk/release/app-<ABI>-release-unsigned.apk (expected split pattern)
```

Debug sideload (no F-Droid recipe):

```bash
npm run build:android:apk
# → android/app/build/outputs/apk/debug/app-<ABI>-debug.apk
```

## Current candidate workflow

1. Preserve Android version and application ID and the historical disabled recipe source.
2. Verify the CI186 exact commit against `metadata/fdroid/metadata.yml`.
3. Review candidate scanner ordering, explicit ARM64 output and dependency eligibility.
4. Keep disabled until clean verification and separate release approval; no tag or publishing action is part of this candidate.

## Full F-Droid server build (Linux)

Requires [fdroidserver](https://f-droid.org/docs/Build_Metadata_Reference/) and a fork of [fdroiddata](https://gitlab.com/fdroid/fdroiddata):

```bash
git clone https://gitlab.com/fdroid/fdroiddata.git
cd fdroiddata

# Copy from this repo:
#   metadata/fdroid/metadata.yml → metadata/rd.sheepskin.sandboxmusic.yml
#   metadata/fdroid/en-US/**     → metadata/rd.sheepskin.sandboxmusic/en-US/

fdroid lint rd.sheepskin.sandboxmusic
fdroid readmeta rd.sheepskin.sandboxmusic
# For a separately authorised enabled test fixture only:
# fdroid build rd.sheepskin.sandboxmusic:534 --verbose
```

Standard distribution uses F-Droid-managed APK signing — your Play upload keystore is not required for standard submission.

### Reproducibility checklist

- [ ] Clean git checkout at exact authorised source commit
- [ ] Locked dependency preparation before scanning; Vite build and Capacitor sync in build phase (disabled candidate, not verified)
- [ ] No committed secrets (`google-services.json`, keystore passwords)
- [ ] `versionCode` monotonic vs prior F-Droid build
- [ ] Independently compare clean rebuild outputs before any publication decision

## Anti-features (declared in metadata)

| Flag | Why |
| --- | --- |
| **Network** | Catalog metadata, Cast, optional tier34 backend |
| **NonFreeNet** | YouTube/yt-dlp (tier34), TheAudioDB, iTunes Search API |
| **NonFreeDep** | Standard Android uses Google Cast; parity excludes Cast; remaining eligibility and label unresolved |
| **TetheredNet** | Self-hosted Tier 3/4 for Feed, acquire, Connect, Meilisearch, DLNA |

Localized explanations: `metadata/fdroid/en-US/antiFeatures/*.txt`

Core locker import/playback and local playlists work without tier34. **Air-Gap Mode** blocks outbound client requests; tier34 backend traffic is separate.

## Blockers before acceptance

1. Scanner-compliant dependency preparation and source/licence audit; explicit ABI output and compatibility
2. Successful clean lint/readmeta/build and independent rebuild comparison from exact source
3. Owner approval and maintainer review of remaining anti-features before any merge request
4. Optional: [App Signing by Maintainer](https://f-droid.org/docs/Reproducible_Builds/#app-signing-by-maintainer) if you want your own signing key on F-Droid

## Files in this repo

| Path | Purpose |
| --- | --- |
| `metadata/fdroid/metadata.yml` | fdroiddata template (build recipe, anti-features) |
| `metadata/fdroid/build.gradle.snippet` | Version/applicationId reference |
| `scripts/fdroid-prebuild.mjs` | Local prebuild mirror |
| `scripts/fdroid-assemble-release.mjs` | Unsigned release APK |
| `metadata/fdroid/en-US/` | Summary, description, anti-feature copy |

See also [README.md](../README.md#android--f-droid).
