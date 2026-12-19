import {svelte} from '@sveltejs/vite-plugin-svelte';
import {defineConfig} from 'vite';

export default defineConfig({
  plugins: [svelte()],
  // relative URLs, so the build works under any Pages path
  base: './',
  // the SDK is imported lazily; pre-bundling it up front avoids a dev-server reload on first sign-in
  optimizeDeps: {include: ['firebase/app', 'firebase/auth', 'firebase/firestore']},
  // the live preview over Wi-Fi: http://<mac>.local (services/cloud.svelte.ts then uses the Firebase emulators)
  server: {allowedHosts: ['.local']},
  // the Firebase chunk (~190 kB gzipped) loads after the first screen
  build: {target: ['es2022', 'safari16', 'chrome111'], chunkSizeWarningLimit: 700},
});
