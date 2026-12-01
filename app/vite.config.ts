import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const DAY = 24 * 60 * 60;

// https://vite.dev/config/
export default defineConfig({
  // relative asset paths, so the build works at username.github.io/my-flight-log/ or on a custom domain
  base: './',
  plugins: [
    react(),
    // Installable app ("Add to Home Screen") with offline support
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // registered in main.tsx, which reloads into new versions right away
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: 'My Flight Log',
        short_name: 'Flight Log',
        description: 'Every flight in my logbook, on a 3D globe.',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#02040a',
        theme_color: '#02040a',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // the app itself (MapLibre, outlines, airport list) is stored on the phone so it opens offline
        globPatterns: ['**/*.{js,css,html,png,svg,json}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        // the calorie tracker is its own page, not part of the flight-log app shell
        navigateFallbackDenylist: [/\/calories\//],
        runtimeCaching: [
          {
            // the logbook: always try for the latest, fall back to the saved copy offline
            urlPattern: /MyFlightLog\.csv$/,
            handler: 'NetworkFirst',
            options: { cacheName: 'logbook', networkTimeoutSeconds: 4 },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://tiles.openfreemap.org',
            handler: 'CacheFirst',
            options: { cacheName: 'map-tiles', expiration: { maxEntries: 3000, maxAgeSeconds: 30 * DAY }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://server.arcgisonline.com',
            handler: 'CacheFirst',
            options: { cacheName: 'satellite-tiles', expiration: { maxEntries: 1500, maxAgeSeconds: 30 * DAY }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://s3.amazonaws.com' && url.pathname.startsWith('/elevation-tiles-prod/'),
            handler: 'CacheFirst',
            options: { cacheName: 'terrain-tiles', expiration: { maxEntries: 1000, maxAgeSeconds: 30 * DAY }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'font-css' },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.gstatic.com',
            handler: 'CacheFirst',
            options: { cacheName: 'font-files', expiration: { maxEntries: 30, maxAgeSeconds: 365 * DAY }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
  build: {
    // two pages: the flight log (index.html) and the calorie tracker (calories/index.html)
    rollupOptions: {
      input: { main: 'index.html', calories: 'calories/index.html' },
      output: { manualChunks: { maplibre: ['maplibre-gl'] } },
    },
    // MapLibre is ~1 MB on its own; keep it in a separate, long-cached chunk
    chunkSizeWarningLimit: 1100,
  },
});
