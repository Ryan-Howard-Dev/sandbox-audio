# F-Droid submission template

Application ID: `rd.sheepskin.sandboxmusic`

Source: `https://github.com/Ryan-Howard-Dev/sandbox-audio`

## Status: disabled private CI186 review candidate
Source commit: `e3280009b5b5c77ef465fa3e418925a6e9ad127d`; version `0.54.0` / code `534`. Historical CI175 source: `046a33a2ee790442fb0737937cb9030a8e9290cd`. No release tag, admission, clean F-Droid build or reproducibility result is established.

## Signing model (F-Droid vs Play Store)

| | F-Droid | Play Store |
|---|---------|------------|
| Build source | F-Droid server checks out the recipe source revision | You upload AAB/APK |
| Signing key | **F-Droid-managed APK signing** (default) | **Your upload keystore** (required) |
| Your keystore | Not needed for standard submission | Required (`keystore.properties`) |
| Reproducible builds | Upstream-signed reproducibility route requires equivalent APK | Not required |

Optional `android/keystore.properties` in this repo is for **local release APK testing** (`npm run build:android:release`) or [App Signing by Maintainer](https://f-droid.org/docs/Reproducible_Builds/#app-signing-by-maintainer). F-Droid does not use your Play Store upload key.

## Local commands (this repo)

```bash
# Debug sideload (no keystore)
npm run build:android:apk
# → android/app/build/outputs/apk/debug/app-<ABI>-debug.apk

# Mirror F-Droid prebuild + unsigned release APK (no keystore required)
npm run fdroid:local
# → android/app/build/outputs/apk/release/app-<ABI>-release-unsigned.apk (expected split pattern)
```

Local parity runs npm ci, Vite with VITE_SANDBOX_FDROID=true, Capacitor sync, and Gradle with sandboxFdroid=true. The disabled candidate separates installation (init) from asset compilation (build); it has not been tested with fdroidserver.

## F-Droid server toolchain (Linux)

Requires [fdroidserver](https://f-droid.org/docs/Build_Metadata_Reference/) and a fork of [fdroiddata](https://gitlab.com/fdroid/fdroiddata):

```bash
git clone https://gitlab.com/fdroid/fdroiddata.git
cd fdroiddata
# Copy metadata/rd.sheepskin.sandboxmusic.yml from metadata/fdroid/metadata.yml
# Copy metadata/fdroid/en-US/** into fdroiddata metadata locale tree

fdroid lint rd.sheepskin.sandboxmusic
fdroid readmeta rd.sheepskin.sandboxmusic
# Build command for a separately authorised enabled test fixture only:
# fdroid build rd.sheepskin.sandboxmusic:534 --verbose
```

## Before submitting

1. Retain the disabled exact commit candidate; any release tag or update mode change requires separate approval.
2. Confirm existing Android versionCode 534 / versionName 0.54.0; do not bump for this review.
3. Confirm GPL-3.0-only source licence and distribution eligibility of all dependencies.
4. Local parity is not a substitute for a clean scanner, fdroid lint/readmeta/build and independent reproducibility comparison.
5. Verify no committed secrets or proprietary dependency in the candidate; standard Android Cast is excluded in parity, and anti-feature classification remains under review.

## Files

| File | Purpose |
|------|---------|
| [docs/android-release.md](../../docs/android-release.md) | Signed GitHub Release APKs + CI secrets |
| `metadata.yml` | fdroiddata app metadata (builds, anti-features, source URL) |
| `build.gradle.snippet` | Reference version/applicationId for reviewers |
| `en-US/summary.txt`, `en-US/description.txt` | Store listing text |
| `en-US/antiFeatures/*.txt` | Network, NonFreeNet, NonFreeDep, TetheredNet explanations |

## Anti-features

- **Network** — catalog metadata, Cast, optional tier34 backend
- **NonFreeNet** — YouTube/yt-dlp (tier34), TheAudioDB, iTunes Search API
- **NonFreeDep** — standard Android Cast uses Play services; parity excludes Cast and this flag needs review for remaining dependencies.
- **TetheredNet** — self-hosted Tier 3/4 backend for Feed, acquire, Connect, etc.

## Checklist

- [ ] Public source revision verified; release tag not established
- [ ] Scanner and `fdroid build` succeed from clean checkout at exact authorised source
- [ ] `versionCode` monotonic; metadata matches `android/app/build.gradle`
- [ ] Review anti-feature text against parity behaviour and official definitions before copying
- [ ] Independent rebuild/ABI/dependency eligibility verified; release and merge request require owner approval

See: https://f-droid.org/docs/Submitting_to_F-Droid_Quick_Start_Guide/

Reproducible build details: [docs/fdroid.md](../../docs/fdroid.md)
