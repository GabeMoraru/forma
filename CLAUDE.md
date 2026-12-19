# Notes for agents

Svelte 5 (runes) + strict TS + Vite.

**Audience: iPhone users only**, running the site from its Safari "Add to Home Screen" icon (standalone, no browser chrome). Design, test and fix for that first (320×568 and 390×844; `mobile.js`): fit and read well on a small touch screen, and keep load, taps and animation fast on a phone CPU/GPU and battery (small bundle, no layout thrash, lazy-load heavy code). Desktop still works but is out of scope: never trade iPhone quality for it.

Commands and layout: README. Gate: `npm run check` and `npm test` (CI runs both). Keep UI text short. Changing a path, name or rule documented here, in `src/model/CLAUDE.md` or in README: fix the doc in the same change. Delete lines the code now shows.

## State and UI

- `store` (`model/store.svelte.ts`) = `{cfg, sess}` deep `$state`. Mutate in place, then `saveCfg()` / `saveSess(id)`. Persisted shapes: `model/types.ts`. Old saves migrate in `norm()`.
- Runes only in `.svelte` / `.svelte.ts`. Never write state inside a `$derived` or template. Model caches are module-level `$derived` (or made in `$effect.root`: a derived first read by a screen dies with it).
- Unsaved UI state: `ui` (`app/ui.svelte.ts`). Date: `lib/clock.svelte.ts` (reactive).
- Today↔Session is a View Transition (`goTo`): `ui.view` changes a frame later.
- Sheets: `openSheet(title, Component, props, {arrival, onClose})`. Rest timer: `startRest`/`endRest` (`app/session.ts`) (no Undo; updating a set keeps the rest running). Its bar shows only on the screen of the next set (`ui.rest.page`), whose fields are inert and Log set disabled while it runs (Skip ends it early; no added time); other screens show the countdown as a header chip (`#restChip`, tap: back) and stay ungated. iOS pauses a hidden app: timing reads `Date.now()` against `ends_at` and is measured again on `visibilitychange`; `ui.rest` is plain data so `app/resume.svelte.ts` can save the open workout (screen, drafts, rest) when hidden and reopen it after iOS closes the app. No vibration (iOS has none).
- Screen-tall sizes use `var(--screen)`, never `svh`/`dvh`: on the Home Screen iOS can report a viewport short by the top inset (`app.css`, WebKit bug 301108).
- Class names, ids, `data-*` are the contract: tests read them; keep when editing markup. No hover styles: use `:active`.
- Motion: every tap that changes the UI animates. Reduced motion: no movement, opacity fades ≤150ms. Use `animate()`/`arrive()`/`glide()` (FLIP: what a change moves slides there) (`lib/motion.ts`) or `use:pill` (choice group), `use:pulse={value}` (changing value), `use:reveal` (lists) from `ui/motion.ts`.

Guide (header book icon): bullets in `ui/guide/content.ts`, numbers read from the model. Changing a training rule: update its Guide text too. Test: `guide.js`.

Planning, schedule, gym and superset rules: `src/model/CLAUDE.md` (loads when a model file is read).

## Exercises

Every `EX` key needs `HOW` (muscles, setup, cues; own words, repo is public) and a preset in `ui/demo/form.ts` (registered via `group`). `pose(key,u)`: stretch (0) → contraction (1). Check both endpoints and the full rep in both cameras.

## Tests

`test/*.js`, one suite per file, no shared state. Launch Chromium with `launch()` and open the app with `open()` from `test/support/app.js` (animations play 10× fast so taps don't wait on them; `setAnimationSpeed(p, 1)` where motion is measured; prefer `p.clock` over long real waits): a test build (`--mode test`, built once per `npm test` by `test/support/setup.js`) on 127.0.0.1, stays on device. No GPU (CI has none): demos take the 2D renderer; only `form.js` asks for WebGL. Dev and test builds expose every module's exports as `window.T` (`T.store`, `T.plan(4)`): export a name to reach it. `build.js` boots the production bundle. Legacy gyms: `test/support/gyms.js`. Also `motion.js`, `session.js`, `web.js`, `taps.js` (crawls every screen and sheet: everything a tap changes on screen must be in, around or pushed along by something that animates; a toast sliding in while the list behind it jumps fails).

## Deploy and accounts

- https://liftforma.com: push to `main` → `deploy.yml` → GitHub Pages (Source = GitHub Actions; DNS at Porkbun; `public/CNAME`). PRs by GabeMoraru auto-merge after CI (`auto-merge.yml`), which then runs `deploy.yml` as its own job (a `GITHUB_TOKEN` merge triggers no push workflows); it publishes CI's build (artifact `site-<tree>`) when main's tree is the one CI built, else builds main. Shared CI setup: `.github/actions/` (node_modules and Chromium caches, kept warm on main by `deploy.yml`).
- `public/sw.js` (production only): offline launch; pages network-first (cached copy after 2.5 s), `assets/` cache-first, never `/__/`, `no-store` or other origins; lazy sheets cached once idle. iOS keeps a Home Screen app paused: on each return `app/update.ts` fetches the page and reloads into a new deploy (only on Today or in a workout, no sheet open, no tap since the return); a lazy sheet whose code a deploy removed reloads too. Test: `build.js`.
- Firebase SDK only in `services/firebase.ts`. Empty `FIREBASE` config (`services/cloud.svelte.ts`) or an unknown host = device-only saves. Dev server on a `*.local` host (the live preview over Wi-Fi) = the Firebase emulators on that Mac (`firebase.json`, project `demo-forma`, never production); `?fresh` in dev wipes the address's saved data. Google sign-in on our own domain: `authDomain` liftforma.com, helper in `public/__/` (copied from `forma-44da8.firebaseapp.com/__/auth/*`; refresh if sign-in breaks after an SDK update), redirect URI `https://liftforma.com/__/auth/handler` in the Google OAuth client.
- Firestore `data/users/<uid>/<doc>` = `{j: JSON}`; `firestore.rules` (deploy: `firebase deploy --only firestore:rules`) = own account only, plus friends: `share/<uid>` (shared profile, activity only, never loads/reps/RIR) readable by `share/<uid>/friends/<friend>`, `requests` (friend requests under the sender's username, live 30 days, only to someone sharing; accepted in one batch, or declined, which adds the sender to `blocked`) and `cheers` beside it, `handles/<username>` (exact lookup, never listed; names that pass for the app reserved) with `handleOf/<uid>` (one per account, written in the same batch). Access in `services/social.ts`, state and publishing in `app/friends.svelte.ts`. Test: `friends.js`; `firestore.rules` itself: `npm run test:rules` (emulator; Java), or `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node test/rules.js` against one already running (`npm test` skips it). Refused writes stay on the device (never rolled back), retried next visit; say so once per visit. Device copy `wp1` belongs to account `wp1u`: shown at boot before Firebase loads, cleared on sign out or account change. Docs saved but not confirmed (`wp1q`, cleared with it) survive an app kill, are sent once the account connects, and are never replaced by the account's copy; cfg waits for `ui.serverData` and merges per top-level key (`model/store.svelte.ts`). No device copy: the boot logo stays until the account's data comes (never setup). Sign out asks first if changes are unsent and clears Firestore's cache.
- Tests use stand-in `window.firebaseStandIn` (`test/support/firebase.js`). Test: `web.js`.
