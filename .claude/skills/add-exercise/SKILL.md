---
name: add-exercise
description: Add, rename or retire an exercise in Forma end to end (catalog entry, equipment, form notes, demo preset, the role that picks it, tests). Use whenever an exercise is added to the program or its id changes.
argument-hint: [exercise-id]
---

Exercise ids are saved in users' data (`cfg.frozen`, `cfg.ver`, `Session.ex`, station keys `"<id>@<gym>"`, `cfg.steps`, `cfg.setup`). Never rename or delete an id: a renamed id loses its history and a deleted one breaks old sessions. Retire an exercise by taking it out of `POOL`/`VAR` instead.

1. `src/model/catalog.ts` `EXERCISES`: add `$ARGUMENTS` with `g` (muscle group: decides accessory status and rep range), `n` (full name), `eq` (loading: weight step), `m` (muscles as shown), `tempo` (4 digits), `q` (equipment it needs; inner array = any of; reuse `CBL`/`LP`/`FLAT`), and as needed `c: 1` (compound), `uni: 1` (unilateral), `delt`, `shortName`. New equipment: add it to `EQ` and name an exercise that shows it in `EQUIPMENT_DEMO_EXERCISE`.
2. `src/model/how.ts` `HOW`: muscles worked, setup lines, cues, in your own words (the repo is public). Typecheck fails until it exists.
3. `src/ui/demo/form.ts`: add the id to a `group('… $ARGUMENTS …', …)` preset of the same movement, or a new `group(...)`. `pose(key, u)` runs stretch (0) to contraction (1): check both endpoints and a full rep in both cameras (`node test/form.js`). Look for exercise-specific branches (`is('…')`, `key === '…'`) that a similar movement needs too.
4. `src/model/program.ts`: make a role pick it: add it to `POOL[role]` (best first) or to a `VAR` preference list, and give it a `REG` region if A/B days should split on it. Heavy compound with long rest: `LONG_REST_EXERCISES`.
5. Run `npm run typecheck` and `node test/catalog.js` (both name anything missing), then `node test/progress.js`, `node test/gym.js`, and `npm run check` + `npm test` before the PR.

Blocks already started keep their frozen workouts (`cfg.frozen`, `cfg.ver`), so a new exercise appears from the next block on, or where a gym's frozen pick is no longer available.
