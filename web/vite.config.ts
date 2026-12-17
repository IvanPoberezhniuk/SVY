import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Static site: host dist/ on any HTTPS server (GitHub Pages) or run
// `yarn dev` / `yarn preview` (localhost counts as a secure context, which
// Web Serial and Web Bluetooth require). `?mock` in dev builds connects to
// an in-browser fake payload.
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  css: {
    modules: { localsConvention: 'camelCaseOnly' },
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    target: 'es2020',
    sourcemap: false,
    // maplibre-gl (~1.1 MB, lazy-loaded only when the online map is reachable)
    // is the one chunk above this; the app chunk stays well under.
    chunkSizeWarningLimit: 1200,
  },
  server: {
    // The mock serves the Tests/vectors sessions from outside web/.
    fs: { allow: ['..'] },
  },
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    testTimeout: 60000,
  },
});
