# Forma

Hypertrophy planner and workout logger (Upper/Lower ×2), live at https://liftforma.com (GitHub Pages).

- Web app for iPhone, run from Safari's Add to Home Screen icon (desktop works, out of scope), built with [Svelte 5](https://svelte.dev) and TypeScript, bundled by [Vite](https://vite.dev). Served from an unknown host it saves to `localStorage` only.
- On GitHub Pages and `localhost` it signs in with Google (Firebase) and syncs to Firestore (one doc `cfg`, one per session `s_<date>_<tpl>`).

## Exercise demonstrations

`src/ui/demo/form.ts` owns the exercise poses, camera presets, orbit controls and movement guides. `src/ui/demo/studio.ts` poses the athlete and builds the equipment. The main view uses `src/ui/demo/gpu.ts` for WebGL when available. A software renderer draws small previews and handles browsers without WebGL. `src/ui/demo/bodyMap.ts` turns the same athlete into the body map; it and the medals (`src/ui/art/medal.ts`) share one more WebGL canvas (`src/ui/art/surface.ts`). All assets ship with the app.

The anatomical model, grip inset, equipment and movement guides share 3D exercise landmarks in both presets and during rotation. Each demonstration loops automatically at the exercise’s programmed tempo. No model downloads or asset generation are required.

## Development

```sh
npm install && npm run test:install   # deps + Playwright Chromium
npm run dev                           # dev server with hot reload (localhost signs in with Google)
firebase emulators:start --project demo-forma   # Auth + Firestore emulators, used by the dev server on http://<mac>.local (needs Java)
npm run check                         # ESLint, Prettier check, svelte-check types, production build (at once)
npm test                              # the next two (at once on 8 cores or more); or one: node test/form.js
npm run test:quick                    # every test but taps.js (the slowest)
npm run test:taps                     # taps.js alone
npm run test:rules                    # firestore.rules against the Firestore emulator (needs Java)
npm run format                        # apply Prettier
```

| Path                            | What                                                                                                                           |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `src/main.ts`, `src/App.svelte` | entry and app shell (header, tabs, save warning, screen, sheet)                                                                |
| `src/model/`                    | domain: exercise catalog, program rules, store and saving, blocks, schedule, selection, prescription                           |
| `src/app/`                      | UI state, navigation, sheets, starting and finishing a workout, sync, reload onto a new deploy                                 |
| `src/ui/`                       | `screens/`, `sheets/`, `parts/` components; `session/` the workout screen's parts; `demo/` 3D exercise demos; icons and motion |
| `src/styles/`                   | one stylesheet per region, imported by `app.css` in cascade order; tokens in `base.css`                                        |
| `src/services/`                 | sign-in and sync (`cloud.svelte.ts`), friends (`social.ts`), Firebase SDK (`firebase.ts`), re2js stub                          |
| `src/lib/`                      | dates, clock, formatting, motion, feedback, Firebase errors (`errors.ts`), platform helpers                                    |
| `public/`                       | manifest, icons, CNAME, service worker (`sw.js`) and Firebase's sign-in helper, copied as-is                                   |
| `functions/`                    | Firebase Cloud Functions: the alert when a rest ends (below)                                                                   |
| `scripts/`                      | `parallel.js`: runs `npm run check`'s and `npm test`'s steps at once                                                           |

Merging to `main` builds `dist/` and publishes it to GitHub Pages (`.github/workflows/deploy.yml`).

## Rest alerts

iOS pauses a hidden app, so the server tells the phone when a rest ends: the app asks for an alert as the rest starts (`functions/index.js`), Cloud Tasks waits, and Web Push delivers it to the Home Screen app (iOS 16.4 and up). Late alerts are dropped. Nothing is stored. The switch is on the Gyms screen, and shows only once `PUSH_KEY` (`src/services/cloud.svelte.ts`) is filled in.

Set up for `forma-44da8` already (Blaze plan, the key pair); only the deploy is repeated. From scratch:

```sh
npm install --prefix functions
npx web-push generate-vapid-keys                                          # never replace the pair: every phone would go silent
firebase functions:secrets:set PUSH_PRIVATE_KEY --project forma-44da8     # paste the private key
firebase deploy --only functions --project forma-44da8                    # again after each change in functions/
```

Then put the public key in `PUSH_KEY` and merge. Merging deploys the site only, never `functions/`.
