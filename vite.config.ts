import {svelte} from '@sveltejs/vite-plugin-svelte';
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';

export default defineConfig({
  plugins: [svelte()],
  // Firestore's regex engine (re2js, ~46 kB gzipped) serves only pipeline queries, which the app never runs
  resolve: {
    alias: [{find: /^re2js$/, replacement: fileURLToPath(new URL('./src/services/re2js-stub.ts', import.meta.url))}],
  },
  // relative URLs, so the build works under any Pages path
  base: './',
  // the SDK is imported lazily; pre-bundling it up front avoids a dev-server reload on first sign-in
  optimizeDeps: {include: ['firebase/app', 'firebase/auth', 'firebase/firestore']},
  // the live preview over Wi-Fi: http://<mac>.local (services/cloud.svelte.ts then uses the Firebase emulators)
  server: {allowedHosts: ['.local']},
  // the Firebase chunk (~146 kB gzipped) loads after the first screen
  build: {target: ['es2022', 'safari16', 'chrome111'], chunkSizeWarningLimit: 700, modulePreload: {polyfill: false}},
});
