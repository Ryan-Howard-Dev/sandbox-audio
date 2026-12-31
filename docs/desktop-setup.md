# Setup and everyday controls: Windows, Linux, Android and TV

Windows desktop builds are configured for NSIS `.exe` and MSI; Linux is configured for DEB and AppImage. The application is displayed as Sandbox Audio. Existing Windows package, binary and Start Menu names retain Sandbox Music for upgrade compatibility. Current installer artwork and native first-launch behaviour must be verified against actual packaged builds; the private web redesign is not an installer result.

## What you see in `setup.exe`

Short flow — **3 clicks** after launch (Welcome → Installing → Finish):

1. **Welcome** — Sandbox Music overview and first-launch checklist. Custom text in `src-tauri/nsis/English.nsh`.
2. **Installing** — file copy + silent WebView2 bootstrapper if needed.
3. **Finish** — optional desktop shortcut, launch app. Reminder that locker + server are configured on first launch.

**Skipped by design** (no white NSIS panels):

- Already-installed / maintenance chooser — re-runs **upgrade in place** automatically.
- Install location — `%LOCALAPPDATA%\Sandbox Music` (per-user, no UAC). Main app binary: `Sandbox Music.exe` (set via `mainBinaryName` in `src-tauri/tauri.conf.json`).
- Start Menu folder picker — shortcuts go to **Sandbox Music** in Start Menu.

To **fully remove** the app (not just upgrade), use Settings → Apps or run `uninstall.exe` from the install folder.

Installer art: `header.bmp`, `sidebar.bmp` (regenerate with `python scripts/generate-nsis-assets.py`).

## What you see on first app launch

After install, opening the app shows:

1. **Boot plate** — the current app entry sets a mineral-sage light plate or slate dark plate before React mounts. Native Windows/Linux host and Android splash configuration are distinct; actual cold-start appearance requires a packaged-device check.
2. **Short onboarding** (desktop only, once) — welcome plus functional setup; profile name, taste seeds, and finish screens are skipped on desktop:
   - **Welcome** — what Sandbox Audio does (music, podcasts, audiobooks, locker and optional server)
   - **Locker** — folder picker for downloads/imports
   - **Server** — off / remote URL / anchor mode
   - **Cast** — Sonos/UPnP in-app; Chromecast via browser
   - **Node** — device fingerprint for the mesh (copy optional)
3. **Home** — main console after completing the desktop steps and choosing or creating a profile when prompted.

Web and Android use their own onboarding paths: web has welcome, name, taste, server, and finish; Android has welcome, name, taste, audio test, and finish. Native phones/tablets may enter a default profile after onboarding. Choose the offered platform-specific options; an actual clean-device restart is a separate acceptance check.

## Everyday controls

- **Music:** from Music (Locker), add your own tracks/folders, browse albums, artists or playlists and play. The idle record can open Search. Music can use the centred record player; spoken-word playback uses its own artwork, not vinyl.
- **Podcasts:** enable Podcasts in Settings → Add-ons if needed. Discover shows or use Library to subscribe by RSS URL.
- **Audiobooks:** enable Audiobooks if needed. Android has a permitted device audio scan; web does not have the prerecorded device scanner. Use Documents/Ebooks for supported files and narration.
- **Windows/Linux desktop:** choose a station from the dock, select a track or album, then use Now Playing and Queue. Set the locker folder or optional server in Settings → Storage. The internal Windows shortcut still says Sandbox Music; the visible window title says Sandbox Audio.
- **Android phone / portrait tablet:** tap or swipe up on mini-player metadata to open Now Playing, use the collapse control or drag down from the handle to return. Open Queue; dismiss with its non-scrolling header or close button. All enabled format pillars remain in More/Menu when unpinned, and resetting pins restores Home, Music, Podcasts and Audiobooks. Landscape tablets use the desktop rail.
- **Android TV / NVIDIA Shield:** use D-pad focus, Select and Back. Left at the row edge opens navigation. TV Home, Now Playing and Queue have dedicated remote-oriented controls; enabled Podcasts and Audiobooks are listed, but library/reading surfaces are not fully TV-optimised. A desktop viewport is not physical TV acceptance.

In-app reference: Settings → About & Help. This describes the implemented controls; it does not claim that current Windows/Linux installers, Android hardware or TV playback have completed acceptance.

## Rebuild desktop installer

```bash
npm run prebuild:desktop:assets   # NSIS bitmaps + icons (first time or after theme change)
npm run build:desktop             # static client + Tauri bundle (.msi + .exe)
```

Output: `src-tauri/target/release/bundle/nsis/*.exe` and `msi/*.msi`.

## Verify the running app (not stale build output)

After install, **launch from** `%LOCALAPPDATA%\Sandbox Music\Sandbox Music.exe` (Start Menu or desktop shortcut). Do not run `src-tauri/target/release/Sandbox Music.exe` directly — that folder is build output only and is easy to confuse with the installed copy.

Confirm you picked up the latest build: the window title includes a fresh **BUILD_ID** timestamp, e.g. `Sandbox Audio [sm-2025-06-12T17:43:00.000Z]`.

## Reset first-run (testing)

In dev tools console: `localStorage.removeItem('sandbox_onboarding_complete')` then reload, or use Settings if a reset control is exposed.
