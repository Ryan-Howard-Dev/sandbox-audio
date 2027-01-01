# Setup and everyday controls: Windows, Linux, Android and TV

Windows desktop builds are configured for NSIS `.exe` and MSI; Linux is configured for DEB and AppImage. The application is displayed as Sandbox Audio. Existing Windows package, binary and Start Menu names retain Sandbox Music for upgrade compatibility. Current installer artwork and native first-launch behaviour must be verified against actual packaged builds; the private web redesign is not an installer result.

## What you see in `setup.exe`

Configured short flow (Welcome → Installing → Finish); exact click count and upgrade behaviour still need a native installer check:

1. **Welcome** — Sandbox Audio overview and first-launch checklist. Custom text in `src-tauri/nsis/English.nsh`.
2. **Installing** — file copy + silent WebView2 bootstrapper if needed.
3. **Finish** — optional desktop shortcut, launch app. Reminder that the locker and optional server are configured on first launch. The installer text describes automatic server startup; this depends on retaining Local device (anchor) mode.

**Skipped by design** (no white NSIS panels):

- Already-installed / maintenance chooser — re-runs **upgrade in place** automatically.
- Install location — `%LOCALAPPDATA%\Sandbox Music` (per-user, no UAC). Main app binary: `Sandbox Music.exe` (set via `mainBinaryName` in `src-tauri/tauri.conf.json`).
- Start Menu folder picker — shortcuts go to **Sandbox Music** in Start Menu.

To **fully remove** the app (not just upgrade), use Settings → Apps or run `uninstall.exe` from the install folder.

Installer art: `header.bmp`, `sidebar.bmp` (regenerate with `python scripts/generate-nsis-assets.py`).

## What you see on first app launch

After install, opening the app shows:

1. **Boot plate** — the current app entry sets a mineral-sage light plate or slate dark plate before React mounts. Native Windows/Linux host and Android splash configuration are distinct; actual cold-start appearance requires a packaged-device check.
2. **Short onboarding** (desktop, first run) — welcome plus functional setup; the separate profile-name, tastes and Done screens are skipped on desktop:
   - **Welcome** — what Sandbox Audio does (music, podcasts, audiobooks, locker and optional server)
   - **Locker** — folder picker for downloads/imports
   - **Server** — choose **Local device** (bundled server on this PC), **Local network** (another host on your LAN), **Remote / overlay** (a reachable remote server), or **Locker only** (no server). Local device is the default on a fresh desktop when no earlier mode is saved; only anchor mode enables automatic server startup at completion.
   - **Cast** — Sonos/UPnP in-app; Chromecast via browser
   - **Node** — device fingerprint for the mesh (copy optional)
3. **Enter Sandbox** — on the final Node step, this saves the setup and enters the default local **Operator** profile. The separate profile chooser appears if no active profile is available; enter a profile name and select Continue, or select an existing profile directly. This is local profile selection, not a required online account. If the app says it could not save your profile or setup, check available storage and retry; do not delete an existing profile or locker to get past the message.
4. **Home** — after successful setup/profile entry. For Locker only, import your own local audio; a Sandbox Server is not required for local playback. To connect to a server later, open Settings → Storage (Device Capacity in the tab layout) → Sandbox Server. For Local device, use the server status and Copy LAN URL control when the LAN address is available; the loopback address is for this PC only.

The above is the checked-in UI flow, not evidence of a clean native Windows/Linux install or restart. On Linux, use the DEB or AppImage built for Linux rather than the Windows NSIS/MSI instructions.

Mobile-layout web and non-TV Android use their own onboarding paths: mobile-layout web has welcome, name, taste, server, and finish; non-TV Android has welcome, name, taste, audio test, and finish, followed by dedicated server setup when needed. The full onboarding wizard is not shown on ordinary desktop-layout web or native TV. Native phones/tablets may enter a default profile after onboarding. Choose the offered platform-specific options; an actual clean-device restart is a separate acceptance check.

## Everyday controls

- **Music:** from Music (Locker), add your own tracks/folders, browse albums, artists or playlists and play. The idle record can open Search. Music can use the centred record player; spoken-word playback uses its own artwork, not vinyl.
- **Podcasts:** enable Podcasts in Settings → Add-ons if needed. Discover shows or use Library to subscribe by RSS URL.
- **Audiobooks:** enable Audiobooks if needed. Android has a permitted device audio scan; web does not have the prerecorded device scanner. Use Documents/Ebooks for supported files and narration.
- **Windows/Linux desktop:** choose a station from the dock, select a track or album, then use Now Playing and Queue. Set the locker folder or optional server in Settings → Storage. The internal Windows shortcut still says Sandbox Music; the visible window title says Sandbox Audio.
- **Android phone / portrait tablet:** tap or swipe up on mini-player metadata to open Now Playing, use the collapse control or drag down from the handle to return. Open Queue; dismiss with its non-scrolling header or close button. All enabled format pillars remain in More/Menu when unpinned, and resetting pins restores Home, Music, Podcasts and Audiobooks. Landscape tablets use the desktop rail.
- **Android TV / NVIDIA Shield:** use D-pad focus, Select and Back. Left at the row edge opens navigation. TV Home, Now Playing and Queue have dedicated remote-oriented controls; enabled Podcasts and Audiobooks are listed, but library/reading surfaces are not fully TV-optimised. A desktop viewport is not physical TV acceptance.

In-app reference: Settings → About & Help. This describes the implemented controls; it does not claim that current Windows/Linux installers, Android hardware or TV playback have completed acceptance.

## Rebuild Windows desktop installer

```bash
npm run prebuild:desktop:assets   # NSIS bitmaps + icons (first time or after theme change)
npm run build:desktop             # static client + Tauri bundle (.msi + .exe)
```

Output: `src-tauri/target/release/bundle/nsis/*.exe` and `msi/*.msi`.

## Verify the running Windows app (not stale build output)

After install, **launch from** `%LOCALAPPDATA%\Sandbox Music\Sandbox Music.exe` (Start Menu or desktop shortcut). Do not run `src-tauri/target/release/Sandbox Music.exe` directly — that folder is build output only and is easy to confuse with the installed copy.

Confirm you picked up the latest build: the window title includes a fresh **BUILD_ID** timestamp, e.g. `Sandbox Audio [sm-2025-06-12T17:43:00.000Z]`.

## Reset first-run (testing)

Use a fresh, isolated development/test profile. The existing first-run helper handles both durable and session fallback storage; clearing one localStorage key is not a reliable reset. Do not clear existing user profiles, preferences or locker data to simulate this test.
