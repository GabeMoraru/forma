---
name: add-screen-or-sheet
description: Add a Forma screen (tab or view) or a bottom sheet, wired the house way (navigation, sheet openers, lazy loading, motion, tests). Use when adding a new view, tab, sheet or dialog.
---

Screen:

1. Add the view to `View` (and `TABS` if it is a tab) in `src/app/ui.svelte.ts`; render it in `src/App.svelte`; navigate with `goTo` (`src/app/navigation.ts`), never by writing `ui.view` directly.
2. Component in `src/ui/screens/`, parts in `src/ui/parts/`. Rules it needs go in `src/model/`, state changes in `src/app/`; the component renders and wires events.

Sheet:

1. Component in `src/ui/sheets/` (friends: `src/ui/friends/`). Open it only through an opener in `src/ui/sheets/index.ts` calling `openSheet(title, Component, props, {arrival, onClose})`; components never import another sheet.
2. Heavy sheets load on first open: add a loader beside the others in `index.ts` (the service worker caches them once idle, so they open offline).

Both:

- Fit 320×568 and 390×844 with no sideways scroll; text short; screen-tall sizes use `var(--screen)`.
- Every tap that changes the UI animates (`lib/motion.ts` `animate`/`arrive`/`glide`, `ui/motion.ts` `use:pill`/`use:pulse`/`use:reveal`); reduced motion fades only. No hover styles: use `:active`.
- Give new elements stable ids/classes (tests read them). `test/taps.js` crawls every screen and sheet: run it (`node test/taps.js`). Add cases in the closest suite; check `mobile.js`.
