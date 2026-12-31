import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';
import { transformFdroidIndex } from './scripts/fdroid-index-boundary';

export default defineConfig(() => {
  // E2E bridge is opt-in only (SANDBOX_ANDROID_E2E=true). Never on release/user APKs.
  const androidDebugE2e = process.env.SANDBOX_ANDROID_E2E === 'true';
  const fdroidDistribution = process.env.VITE_SANDBOX_FDROID === 'true';
  const distributionIndexPlugin: Plugin = { name: 'sandbox-distribution-index-boundary', transformIndexHtml: { order: 'pre', handler: (html) => transformFdroidIndex(html, fdroidDistribution) } };
  // App-level Last.fm API key baked in at build time so every user gets similar-artist radio
  // with zero setup. Read-only endpoints (getSimilar) need only a key — no user OAuth. Set
  // SANDBOX_LASTFM_API_KEY=<key> when building; leave empty to require a per-user key instead.
  const lastfmAppApiKey = process.env.SANDBOX_LASTFM_API_KEY?.trim() ?? '';
  return {
    define: {
      __SANDBOX_ANDROID_E2E__: androidDebugE2e,
      'import.meta.env.VITE_E2E_BRIDGE': JSON.stringify(androidDebugE2e ? 'true' : ''),
      __LASTFM_APP_API_KEY__: JSON.stringify(lastfmAppApiKey),
      'import.meta.env.VITE_SANDBOX_FDROID': JSON.stringify(fdroidDistribution ? 'true' : ''),
    },
    plugins: [
      distributionIndexPlugin,
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: 'auto',
        includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png'],
        manifest: {
          name: 'Sandbox Audio',
          short_name: 'Sandbox Audio',
          description: 'Self-hosted player and library for music, podcasts and audiobooks',
          theme_color: '#d6e1d9',
          background_color: '#d6e1d9',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
        },
        workbox: {
          // Main bundle exceeds default 2 MiB precache limit after station growth.
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,svg,woff2}'],
          manifestTransforms: [
            (entries) => ({
              manifest: entries.filter(
                (entry) =>
                  !/\/(?:zh|es|pt|ar|ru|de|fr|ja|ko|hi|id|tr|it|nl|pl|vi|th|bn)-[A-Za-z0-9_-]+\.js$/.test(
                    entry.url,
                  ) &&
                  // PDF extraction and its separately emitted legacy .mjs worker are loaded
                  // on demand. Precaching the pair would exceed the 3.5 MiB install budget.
                  // Both hashed assets have bounded same-origin runtime caches below.
                  !/\/pdfExtract-[A-Za-z0-9_-]+\.js$/.test(entry.url),
              ),
              warnings: [],
            }),
          ],
          navigateFallback: 'index.html',
          runtimeCaching: [
            {
              // CacheFirst, not StaleWhileRevalidate: the filename is content-hashed, so a given
              // URL never changes contents and revalidating it only costs a request. A new build
              // produces a new hash and misses the cache on its own.
              urlPattern: ({url, sameOrigin}) =>
                sameOrigin && !url.href.split('#', 1)[0].includes('?') && /^\/assets\/pdfExtract-[A-Za-z0-9_-]+\.js$/.test(url.pathname),
              handler: 'CacheFirst',
              options: {
                cacheName: 'pdf-extract-cache',
                expiration: {maxEntries: 2, maxAgeSeconds: 60 * 60 * 24 * 30},
                cacheableResponse: {statuses: [200]},
              },
            },
            {
              // The ?url import emits the legacy worker separately as a hashed .mjs asset.
              // Without this route a completed online extraction does not cache its worker.
              // Separate two-entry caches retain up to two build versions of each asset.
              urlPattern: ({url, sameOrigin}) =>
                sameOrigin && !url.href.split('#', 1)[0].includes('?') && /^\/assets\/pdf\.worker\.min-[A-Za-z0-9_-]+\.mjs$/.test(url.pathname),
              handler: 'CacheFirst',
              options: {
                cacheName: 'pdf-worker-cache',
                expiration: {maxEntries: 2, maxAgeSeconds: 60 * 60 * 24 * 30},
                cacheableResponse: {statuses: [200]},
              },
            },
            {
              urlPattern: /\/(?:zh|es|pt|ar|ru|de|fr|ja|ko|hi|id|tr|it|nl|pl|vi|th|bn)-[A-Za-z0-9_-]+\.js$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'locale-cache',
                expiration: {maxEntries: 19, maxAgeSeconds: 60 * 60 * 24 * 7},
                cacheableResponse: {statuses: [0, 200]},
              },
            },
            {
              urlPattern: /^https:\/\/itunes\.apple\.com\/.*/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'catalog-cache',
                expiration: {maxEntries: 64, maxAgeSeconds: 86_400},
              },
            },
          ],
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) {
              if (id.includes('/src/e2eDevAction')) return 'e2e-bridge';
              if (id.includes('/src/i18n/locales/')) return undefined;
              if (id.includes('/src/i18n/') || id.includes('/src/languageSettings')) {
                return 'i18n';
              }
              if (id.includes('/src/stations/FeedView')) return 'discover-feed';
              if (id.includes('/src/stations/ExploreView')) return 'discover-explore';
              if (id.includes('/src/stations/PlaylistsView')) return 'discover-playlists';
              if (id.includes('/src/stations/MobileDiscoverView')) return 'discover-mobile';
              if (id.includes('/src/stations/DiscoverStationView')) return 'discover-shell';
              if (id.includes('/src/stations/SettingsView')) return 'station-settings';
              if (id.includes('/src/stations/SearchResultsView')) return 'station-search';
              if (id.includes('/src/stations/CollectionView')) return 'station-locker';
              if (id.includes('/src/stations/DJStationView')) return 'station-dj';
              if (id.includes('/src/stations/PodcastsView')) return 'station-podcasts';
              if (id.includes('/src/stations/AudiobooksView')) return 'station-audiobooks';
              if (
                id.includes('/src/audiobookScrapeClient') ||
                id.includes('/tier34-server/lib/audiobookScrapeCore')
              ) {
                return 'audiobook-scrape';
              }
              if (id.includes('/src/stations/ArtistDetailView')) return 'station-artist';
              if (id.includes('/src/stations/SonicLockerStationView')) return 'station-sonic';
              if (id.includes('/src/stations/ListeningStatsView')) return 'station-insights';
              if (id.includes('/src/tier34/')) return 'tier34-client';
              return undefined;
            }
            if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/')) {
              return 'vendor-react';
            }
            if (id.includes('node_modules/lucide-react')) return 'vendor-icons';
            if (id.includes('node_modules/motion')) return 'vendor-motion';
            return undefined;
          },
        },
      },
    },
    server: {
      port: 3002,
      strictPort: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify - file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      proxy: {
        '/musicbrainz': {
          target: 'https://musicbrainz.org',
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/musicbrainz/, ''),
        },
        '/coverart': {
          target: 'https://coverartarchive.org',
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/coverart/, ''),
        },
      },
    },
  };
});
