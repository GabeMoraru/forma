# UI rules

- Feedback goes where it happened, never in a toast: a failed or refused tap says why under its control (`<p class="note problem">` for a failure, `note refusal` for a rule or a wait, `transition:grow`); a confirmation is the control or row changing state with motion.
- Lasting states: sync (`ui.syncProblem`, worded by `syncProblemMessage()`: boot logo, the Gyms screen's account line) and saves that reached neither device nor account (`saveStatus.dataAtRisk`: `#saveWarning` above every screen).
- Class names, ids, `data-*` are the contract: tests read them; keep when editing markup.
- The rest bar and the header's rest chip: `src/app/CLAUDE.md`.
- The workout screen: `ui/screens/Session.svelte` holds which set is shown and moves between screens (`move`); its parts are in `ui/session/` (header, exercise, set entry, rows under it, rest countdown, swipe).
- No hover styles: use `:active`.

## Sheets

- `openSheet(title, Component, props, {arrival, onClose})`; a new one goes in `ui/sheets/moreSheets.ts` (or a file of its own), loaded by `loadLazySheet` (the last tap wins, and only on its screen), never in the first load.

## Motion

- Every tap that changes the UI animates.
- Reduced motion: no movement, opacity fades ≤150ms.
- Use `animate()`/`arrive()`/`glide()` (FLIP: what a change moves slides there; `glideFromHere` when a redraw moves it, as the calendar's workouts) (`lib/motion.ts`) or `use:pill` (choice group), `use:pulse={value}` (changing value), `use:reveal` (lists), `flySpark` (a logged set arcs into its track pill, a personal best's bigger and landing with `ringOut`; the finished hero's check into the week's pip) from `ui/motion.ts`; ticking digits: `ui/parts/RollingDigits.svelte`.
- Finishing (`CompleteSheet`) is one sequence with one big moment: `XpGain` keeps its time, `StrikeRow` strikes at most one medal; Done works throughout.
- `BodyMap` and `Medal` load by `import()` (warmed by `warmLazySheets`).
- A canvas loop drawn on the main thread holds still while `screenOrSheetMoving()` (`lib/motion.ts`), so screen changes and sheets get every frame.

## Guide

- Guide (header book icon): bullets in `ui/guide/content.ts`; numbers it states come from the model (`program.ts`, `points.svelte.ts`).
- Changing a training rule: check its Guide text still reads right.
- Test: `guide.js`.
