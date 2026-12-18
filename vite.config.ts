import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { version as appVersion } from './package.json';

const UNUSED_JSPDF_OPTIONAL_DEPS = new Set(['html2canvas', 'canvg', 'dompurify']);

/**
 * jsPDF memiliki dynamic import internal untuk fitur `.html()` & `.svg()` (`html2canvas`, `canvg`, `dompurify`)
 * yang tidak digunakan di Kasbonin (kita hanya memakai primitive vector/text PDF).
 * Stub ringan ini memangkas ~394 KB chunk tidak terpakai dari bundle produksi & PWA precache.
 */
function stubUnusedJspdfOptionalDeps(): Plugin {
  return {
    name: 'stub-unused-jspdf-optional-deps',
    enforce: 'pre',
    resolveId(source) {
      if (UNUSED_JSPDF_OPTIONAL_DEPS.has(source)) {
        return `\0kasbonin-stub:${source}`;
      }
      return null;
    },
    load(id) {
      if (id.startsWith('\0kasbonin-stub:')) {
        return 'export default {}; export const Canvg = {};';
      }
      return null;
    },
  };
}

export default defineConfig({
  define: {
    // Sumber tunggal versi aplikasi: field `version` di package.json.
    // Dipakai oleh `APP_VERSION` di src/features/settings/settingsUtils.ts.
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (!normalized.includes('/node_modules/')) {
            return undefined;
          }
          if (
            normalized.includes('/node_modules/react/') ||
            normalized.includes('/node_modules/react-dom/') ||
            normalized.includes('/node_modules/scheduler/')
          ) {
            return 'vendor-react';
          }
          if (normalized.includes('/node_modules/dexie')) {
            return 'vendor-dexie';
          }
          if (normalized.includes('/node_modules/lucide-react/')) {
            return 'vendor-icons';
          }
          if (normalized.includes('/node_modules/jspdf')) {
            return 'vendor-pdf';
          }
          return undefined;
        },
      },
    },
  },
  plugins: [
    stubUnusedJspdfOptionalDeps(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'icon.svg',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'pwa-maskable-512x512.png',
        'apple-touch-icon.png',
      ],
      manifest: {
        id: '/',
        name: 'Kasbonin',
        short_name: 'Kasbonin',
        description: 'Catatan kasbon warung',
        theme_color: '#FAF8FC',
        background_color: '#FAF8FC',
        display: 'standalone',
        lang: 'id',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
        shortcuts: [
          {
            name: 'Catat Kasbon',
            short_name: 'Kasbon',
            description: 'Catat kasbon pelanggan baru atau lama',
            url: '/?action=catat-kasbon',
            icons: [
              {
                src: 'pwa-192x192.png',
                sizes: '192x192',
                type: 'image/png',
              },
            ],
          },
          {
            name: 'Pengaturan Akun',
            short_name: 'Pengaturan',
            description: 'Kelola profil warung, sinkronisasi, dan keamanan',
            url: '/?action=pengaturan',
            icons: [
              {
                src: 'pwa-192x192.png',
                sizes: '192x192',
                type: 'image/png',
              },
            ],
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        globIgnores: ['**/assets/admin-*.js', '**/assets/vendor-pdf-*.js'],
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/(admin|vendor-pdf)-.*\.js$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'kasbonin-optional-chunks',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 90,
              },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          },
        ],
      },
    }),
  ],
});
