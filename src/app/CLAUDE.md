# App rules

State changes and side effects. Sync, sign-in and friends: `src/services/CLAUDE.md`.

- An `app/` action returns its message ('' when it worked); the screen shows it.
- Wording used in several places: `app/messages.ts`.
- Today↔Session is a View Transition (`goTo`): `ui.view` changes a frame later.
- First run: `Welcome.svelte` (boot logo, else the pitch: Add to Home Screen in Safari, Google in the Home Screen app), then `beginSetup()` (`app/navigation.ts`), only once the account's data says there is no plan; its config stays unsaved until the gym step is passed, so an account's late settings still win.
  - Steps: Gym, Week (`cfg.onboarding`; a relaunch resumes there).

## Rest timer

- `startRest`/`endRest` (`app/session.ts`; `logSet` returns the rest to start) (no Undo; updating a set keeps the rest running).
- Its bar (`ui/parts/RestBar.svelte`) shows only on the screen of the next set (`ui.rest.page`), whose RIR and Log set wait while it runs, its weight and reps free to set (Skip ends it early; no added time).
- `app/restAlert.ts` asks the server for an alert as a rest starts and calls it off when it is skipped or Forma is open as it ends (`functions/`, README "Rest alerts"; hidden while `PUSH_KEY` is empty; test: `alerts.js`).
- Other screens show the countdown as a header chip (`#restChip`, tap: back) and stay ungated.
- iOS pauses a hidden app: timing reads `Date.now()` against `ends_at` and is measured again on `visibilitychange`; `ui.rest` is plain data so `app/resume.svelte.ts` can save the open workout (screen, drafts, rest) when hidden and reopen it after iOS closes the app.
- No vibration (iOS has none).

## Offline and new deploys

- `public/sw.js` (production only): offline launch; pages from the cached copy at once, refreshed behind it, a page kept only once all its code is, lazy chunks too, `assets/` cache-first, never `/__/`, `no-store` or other origins; lazy sheets cached once idle.
- A launch can open the last build: once the worker keeps the new one whole it tells the page (`keptPage`), and `app/update.ts` reloads into it when safe (as below; no tap since the launch), else the next launch opens it. Other reloads for a new build go past the kept page (`FROM_NETWORK_NEXT`).
- iOS keeps a Home Screen app paused: on each return `app/update.ts` fetches the page and reloads into a new deploy (only on Today or in a workout, no sheet open, no tap since the return); a lazy sheet whose code a deploy removed reloads too.
- Test: `build.js`.
