---
name: change-program-rule
description: Change a Forma training rule (block length, focus rotation, sets or RIR ramp, rep ranges, rest, warm-ups, progression, schedule limits, supersets, XP). Use for any change to how the program plans, prescribes or scores workouts.
---

1. Find the constant in `src/model/program.ts` (training rules) or `src/model/points.svelte.ts` (`POINTS`, streaks, week target). Change it there; never copy its value elsewhere. If the rule is logic rather than a number, change the one function named in `src/model/AGENTS.md`.
2. Know what moves:
   - A started block keeps its length, focus (`cfg.blockShapes`) and workouts (`cfg.frozen`, `cfg.ver`). Every other rule applies at once, to the running block and to past sessions' derived numbers.
   - `ORDER` / `SESSIONS_PER_WEEK` re-read every past session's block and week: that needs a migration of saved sessions (see the change-saved-data skill).
   - Never edit `BLOCK_SHAPE_RULES_V1`: it is how older saves are backfilled.
   - XP never goes down: a points change must not lower what finished sessions already earned.
3. Guide: `src/ui/guide/content.ts` reads the numbers; read its sentences for the changed rule and fix wording that no longer fits. Other UI text that states the rule reads the same constant (grep `src/` for the old number to be sure).
4. Tests: add or update a case in the suite that owns the rule (`progress.js` sets/RIR/reps/rest/prescription, `schedule.js` scheduling, `points.js` XP and weeks, `superset.js` supersets, `guide.js` Guide text). Tests read constants via `T.*`, never copies.
5. Docs: update `src/model/AGENTS.md` if a rule's description changed. Then `npm run check` and `npm test`.
