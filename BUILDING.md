# Building Sandbox Audio

## Desktop (Windows / Linux)

Sandbox Audio and **Sandbox Server** install together via the Tauri desktop app.

1. Install a bundle built from source, or run `npm run tauri:dev` for development. No published release bundle is currently verified.
2. On first launch, complete the five desktop steps in [Setup and everyday controls](./docs/desktop-setup.md). **Local device** (anchor) enables automatic Sandbox Server startup; **Locker only** does not require a server. Local network or Remote / overlay can connect to a different server. Choose Enter Sandbox on the final Node step to enter the default local Operator profile.
3. **Share with phones (Local device):** Settings → Storage (Device Capacity in the tab layout) → Sandbox Server → use Copy LAN URL when available (e.g. `http://192.168.1.10:3001`). Check server status before connecting another device; the loopback URL is local to this PC.
4. Development server only: `npm run dev:tier34` (port 3001).

### Build desktop installers from source

Use Node.js 20+, Rust and the platform prerequisites in the [CI workflow](./.github/workflows/ci.yml). The documented application targets are Windows and Linux.

```bash
npm ci
node scripts/fetch-portable-node.mjs
npm run build:desktop
```

The explicit runtime step mirrors the Windows/Linux CI jobs and stages portable Node under `src-tauri/resources/node/` before packaging. With normal npm lifecycle scripts enabled, `prebuild:desktop` also invokes `prebuild:desktop:assets` (including the runtime helper). The latter is defined in `package.json`; if lifecycle hooks are disabled, do not assume the assets were generated. The helper recognises Darwin but macOS is not a documented application build target. The commands describe the configured build route, not a newly verified or published release.

## Android APK

### Requirements

- Node.js 20+
- JDK 17+ (set `JAVA_HOME`)
- Android SDK (via Android Studio or standalone)

### Build steps

From the repository root:

```bash
npm ci
npm run build:android:apk
```

This package script runs `npm run build:android` (including the Android-target client build and Capacitor sync) followed by `scripts/android-assemble-debug.mjs`, which invokes the Android Gradle wrapper's `assembleDebug` task on Windows or Linux. The equivalent explicit sequence in the README is `npm run build:android` followed by `assembleDebug` from the Android directory. Do not repeat the earlier generic client build and sync separately. These are source-verified instructions; no APK build was run for this documentation review.

APK output directory: `android/app/build/outputs/apk/debug/`. Gradle is configured for ABI-specific debug APKs (`app-<ABI>-debug.apk`) with no universal APK. Choose the matching ABI, such as `app-arm64-v8a-debug.apk` for an arm64-v8a device or `app-x86_64-debug.apk` for an x86_64 emulator. Check the generated `output-metadata.json` in that directory if unsure which outputs were built.

### Install on device

Enable "Install from unknown sources" in Android Settings.
Transfer APK via USB cable or shared folder.
Tap to install.

### First-time setup on phone

1. Open app and complete profile onboarding.
2. **Server setup** screen — scan LAN, enter your desktop/NAS Sandbox Server URL, or skip for locker-only.
3. Same Wi‑Fi as the server host (or use overlay URL from Settings → Vault).
4. Check **Settings → Diagnostics → System Status** for connection health.

### Features without Sandbox Server

- Locker playback works fully offline on the device.
- Catalog search uses network metadata (previews).
- Downloads, acquire, Connect, and locker sync require Sandbox Server running somewhere on your network.

## Honest sync note

- **Locker local play:** works on each device without any server.
- **Full catalog streams / downloads / mesh feed / Connect / locker file sync:** need Sandbox Server reachable on the network (can be this PC, another device, or NAS — not necessarily the same machine you are listening on).