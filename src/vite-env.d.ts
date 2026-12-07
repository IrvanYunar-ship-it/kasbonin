/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/**
 * Versi aplikasi dari `package.json`, diinjeksi saat build/test melalui
 * `define` di `vite.config.ts` (sumber tunggal: field `version`).
 */
declare const __APP_VERSION__: string;
