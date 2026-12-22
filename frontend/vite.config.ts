import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['brand-mark.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'PensionSetu — Digital Pension Onboarding',
        short_name: 'PensionSetu',
        description:
          'Join NPS in English, Telugu or Hindi. Keep filling in your form without internet; it is sent when you are back online.',
        lang: 'en',
        theme_color: '#083B3C',
        background_color: '#FFFAF0',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/',
        start_url: '/continue',
        categories: ['finance', 'government'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: '/brand-mark.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
        shortcuts: [
          { name: 'Continue my application', short_name: 'Continue', url: '/continue', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Help', short_name: 'Help', url: '/help', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        // Security requirement: cache ONLY public static assets. NEVER cache /api/* or sensitive KYC payloads.
        // The app itself (pages, fonts, icons) works offline. The citizen's data is NOT cached here:
        // it is kept encrypted by the app (src/lib/secureStore.ts) and only for the signed-in person.
        globPatterns: ['**/*.{js,css,html,svg,woff2,woff,png}'],
        globIgnores: ['**/tesseract/**'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/sanctum\//, /^\/up$/],
        runtimeCaching: [
          {
            urlPattern: /\/tesseract\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'pensionsetu-ocr-assets',
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
          {
            urlPattern: /\/api\//i,
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
      '/sanctum': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
