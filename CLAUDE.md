# Notes for agents

Svelte 5 (runes) + strict TS + Vite.

**Audience: iPhone users only**, running the site from its Safari "Add to Home Screen" icon (standalone, no browser chrome). Design, test and fix for that first (320×568 and 390×844; `mobile.js`): fit and read well on a small touch screen, and keep load, taps and animation fast on a phone CPU/GPU and battery (small bundle, no layout thrash, lazy-load heavy code). Desktop still works but is out of scope: never trade iPhone quality for it.

Product and look: `PRODUCT.md`, `DESIGN.md` (a map; detail in `.impeccable/design-full.md`). Changing a token or a component's look: update them and `.impeccable/design.json` in the same change.

- Commands and layout: README.
- Gate: `npm run check` and `npm test` (CI runs both).
- Keep UI text short, one word per thing: workout (never session), gym (never location), rest day, off week (between blocks), time off (asked for), skip (one day), best, streak; a set done left and right is one set wherever the user sees a count (`setsAsked`, `setsIn` in `sets.ts`).
- Changing a path, name or rule documented here, in a folder's `CLAUDE.md` or README: fix the doc in the same change (`test/docs.js` fails on names that no longer exist).
- Delete lines the code now shows.
- One rule a line in these files, in the file of the folder it is about, so threads working at once don't edit the same lines.
- Saved field names (`g`, `n`, `s`, `blk`, `ex`, …) are short and a data contract: never rename them; new identifiers get verbose, self-explaining names.

## Rules by folder

Each loads when Claude reads a file in its folder. Read it first when the work reaches there another way:

- `src/model/CLAUDE.md`: planning, schedule, sets, gyms, supersets, points; adding an exercise or changing a training rule.
- `src/app/CLAUDE.md`: first run, navigation, rest timer, reload into a new deploy (`public/sw.js`).
- `src/services/CLAUDE.md`: sign-in, sync, friends (`src/app/friends.svelte.ts`, `src/app/sync.svelte.ts`, `firestore.rules`).
- `src/ui/CLAUDE.md`: feedback, sheets, motion, the Guide. `src/ui/demo/CLAUDE.md`: 3D demos. `src/styles/CLAUDE.md`: styles.
- `test/CLAUDE.md`: writing and running tests.

## Everywhere in src/

- Layers: rules in `model/` (pure functions, one place, testable via `T`); state changes and side effects in `app/` (`app/session.ts`: start, `logSet`, `removeSet`, `swapExercise`, rest, `finish`; `app/planChanges.svelte.ts`: skip, another workout, time off, a date's gym); components render and wire events (focus, messages, animation) and open sheets via the feature files in `src/ui/sheets/` (`workout.ts`, `friends.ts`, …).
  - A rule written in a component gets copied and drifts.
  - ESLint enforces who imports whom: `app/` never imports `ui/`, `model/` neither, `lib/` none of them.
  - Ids via `model/keys.ts`; counted words via `plural()` (`lib/format.ts`); UI text that states a rule's number reads its constant.
- Screens never import `services/`: sign-in via `app/auth.ts`, friends via `app/friends.svelte.ts`.
- `store` (`model/store.svelte.ts`) = `{cfg, sess}` deep `$state`.
  - A finished workout's `log` is plain as loaded: change it with `replaceSet` (`model/sets.ts`), never in place.
  - Mutate in place, then `saveCfg()` / `saveSess(id)`; every session change goes through `saveSess(id)` (a save writes the other sessions from their last saved JSON).
  - Persisted shapes: `model/types.ts`.
  - Old saves migrate in `norm()`.
- Runes only in `.svelte` / `.svelte.ts`.
- Never write state inside a `$derived` or template.
- Model caches are module-level `$derived` (or made in `$effect.root`: a derived first read by a screen dies with it).
- Unsaved UI state: `ui` (`app/ui.svelte.ts`).
- Date: `lib/clock.svelte.ts` (reactive).

## Deploy

- https://liftforma.com: push to `main` → `deploy.yml` → GitHub Pages (Source = GitHub Actions; DNS at Porkbun; `public/CNAME`).
- PRs by GabeMoraru auto-merge after CI (`auto-merge.yml`), only while `main` is what CI tested them with: a PR another merge got ahead of gets a comment instead (merge `main` in and push).
- It then runs `deploy.yml` as its own job (a `GITHUB_TOKEN` merge triggers no push workflows); it publishes CI's build (artifact `site-<tree>`) when main's tree is the one CI built, else builds main.
- Shared CI setup: `.github/actions/` (node_modules and Chromium caches, kept warm on main by `deploy.yml`).
