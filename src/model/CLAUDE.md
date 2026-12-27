# Model rules

Loads when Claude reads a file here. No UI imports in `model/`.

## Files

- `catalog.ts` (pure): exercises `EXERCISES` (typed id `ExerciseId`; `EX` = lookup by any saved string), equipment `EQ` (`EquipmentId`), `EQUIPMENT_DEMO_EXERCISE`, `MUSC`, `STEP`, `RIRS`.
- `program.ts` (pure): every training rule as a named constant: week (`ORDER`, `TEMPLATE_DAYS`, schedule limits), blocks, sets, RIR, reps, rest, warm-ups, progression, selection tables.
  - Change the program there; the Guide reads it.
- `legacy.ts`: the first user's carry-over (`cfg.legacy`): Meso 4 `TPL`/`M4`, `SEED`, `BASE`, `MYGYMS`/`MYDAYS`.
  - `TPL` slot order is frozen (log keys index into it; a new slot goes at the end).
- `keys.ts`: saved id formats (station, log key, visit gym, gym, session, generated block).
  - Build ids with it, never by hand.
- `select.svelte.ts`: which exercises a workout holds at a gym, and in what order.
- `progression.svelte.ts`: each station's history, the next target (`prescribe`), comparison with last time (`sessionComparison`).
- `sets.ts`: the logger's rules: per-side numbering (`setsPerSide`, `sideOfSet`, `roundOfSet`), the set counts the user sees (`setsAsked`, `setsIn`; `countSets` counts log entries), `readSetEntry`, `nextSetAfter`, `restAfterSet`.
  - `app/session.ts` `logSet` applies them.
  - Test: `superset.js`.
- `bests.ts`: personal bests, derived, never saved or shared.
  - The score leaves RIR out, so misreporting effort can't win one.
- `muscles.ts`: direct sets per muscle, done and planned for a week, and `muscleHeat` for the body map.
- `recap.ts`: last week (`weekRecap`) and finished blocks (`blockRecap`, never a loss in it), derived.
  - `app/recaps.ts` says which waits on Today (one card at most there, under Start: a missed workout's note, cheers, a recap, the friends invite); `cfg.recapSeen` / `cfg.blockRecapSeen` end it.
- `swap.ts`: what can replace an exercise today (`swapOptions`); `app/session.ts` `swapExercise` / `undoSwap` pin it in `s.ex` (undo pins the planned one: merging two copies takes in pins a copy lacks, so a pin is replaced, never dropped); no swap once a set is logged.
  - Tests of these three: `progress.js`.
- `sessions.ts` (pure): `readSession` (a saved document as a workout, repaired where an early version could read it; the rest `readSavedSession` in the store hides, and keeps in the device copy) and `mergeSessions`, two devices' copies made one: per set the newest `ts` wins, `done`/`finished`/`planned` stick, a gym changed before the first set yields to the copy with sets.
  - Set times come from `setLoggedAt` (always newer than what they replace).
- Removing a logged set: `app/session.ts` `removeSet` (open or finished workout, returns its undo; a finished one keeps its last set) over `removeLoggedSet` (`sets.ts`); correcting a finished one: `correctSet`.
  - It leaves a hole in `log`, as a skipped set does, so every reader of `log` already counts it as not logged; `s.removed["<tpl>:<slot>"][<set index>]` = when, read only by the merge, so the other device's copy can't bring it back (a set logged later than that does).
  - Never splice `log` arrays: the index is the set.
  - Test: `sync.js`, `progress.js`.
- `how.ts`: form notes, one per exercise (compile error if missing).

## Change the program

- Add an exercise: an `EXERCISES` entry (with `q`), `how.ts` notes (`HOW`: muscles, setup, cues; own words, repo is public), a `ui/demo/form.ts` preset (`group`), and a role that picks it (`POOL` or a `VAR` list).
  - `npm run typecheck` and `node test/catalog.js` name what is missing.
- Change a rule: edit its constant in `program.ts`.
  - Started blocks keep their length, focus and workouts (`cfg.blockShapes`, `cfg.frozen`); every other rule applies at once, to the running block too.
  - Changing `ORDER` re-reads past sessions' blocks and weeks: migrate saved sessions.
  - `BLOCK_SHAPE_RULES_V1` is history: never edit it.
  - Check that its Guide text (`ui/guide/content.ts`) still reads right.
- Persisted field names (`g`, `n`, `q`, `blk`, `ex`, …) and `keys.ts` formats are a data contract: changing one needs a migration in `norm()`.

## Planning

- Blocks: `blocks()` = M4 (`cfg.m4len`, default `M4.len`) + generated blocks (`ROTATION` focus, `BLOCK_WEEKS`, `BLOCKS_PLANNED_AHEAD` planned).
  - On its first session (`freezeBlock`) a block's `tpl` freezes in `cfg.frozen` and its weeks and focus in `cfg.blockShapes` (older saves: backfilled in `norm()` from `BLOCK_SHAPE_RULES_V1`).
  - Sessions store `blk` + `micro`.
  - `slotAt()` resolves sets, per-set RIR (`setsAndRir()`), rep range (`repRangeOf`) and rest.
- Rest after a set (set only in `slotAt()`, never stored): `LONG_REST_EXERCISES`, unilateral (also between sides), else `REST_SECONDS`.
  - A superset's first half has none (`restAfterSet`).
  - Test: `progress.js`.
- Prescription: strength = load × (1 + `STRENGTH_PER_REP` × (reps + RIR)).
  - RIR: Fail (a failed rep)=-1, 0-1=0.5, 1-2=1.5.
  - At the top of the range last time, `prescribe` steps load up if reps stay in range; a step too big for that pushes reps above the range (up to `REP_BRIDGE`), then adds the step at the bottom of the range.
  - Load 0 (bodyweight): reps carry the change, same bridge.
  - Layoff (`LAYOFF_LOADS`): days between finished workouts of any kind, not since this exercise (rotation rests exercises for weeks); a station not trained since starts lighter, `LAYOFF_MIN_RIR` or easier, for `LAYOFF_COUNTS_FOR_DAYS` after it ended.
  - Copy about time away reads `currentAbsence()`, so it says what the targets do.
  - Test: `progress.js`.
- Selection: `autoTpl()` fills each day's `ROLES` via `pickPair()` from `POOL[role]` (best first).
  - A/B days (`TEMPLATE_DAYS` variant) use different `REG` regions/heads; avoid the previous block's picks.
  - `VAR` = per-gym preference list.
  - Order: `LAST_IN_WORKOUT_MUSCLE` last, then 1°, 2°, other; compounds (`c:1`) first in a tier.
- Sets & RIR (`setsAndRir`): `MIN_SETS_PER_EXERCISE`-`MAX_SETS_PER_EXERCISE` a day.
  - Every block has an upper and a lower focus (f1/f2); `ACCESSORY_MUSCLES` are never a focus and stay at the minimum.
  - Block = `EASY_WEEKS` + build weeks; the dead week between blocks (`DELOAD_DAYS`) is the deload. f1 reaches the max from the first build week, f2 from `SECONDARY_FOCUS_MAX_SETS_FROM`, the rest from `ALL_MUSCLES_MAX_SETS_FROM`.
  - RIR walks `RIR_LADDER`, one exercise at a time (`rirStepFor`: each slot steps in a week of its own; the last step only in the last week); free-weight compounds stop at `FREE_WEIGHT_COMPOUND_MIN_RIR`.
  - Nothing prescribed past failure (Fail is for logging only).
  - A role the gym can't fill hands its set on (`DROPPED_ROLE_SET_GOES_TO`: no adductor machine, the leg press gets it).
- Optional exercises: muscles in `OPTIONAL_MUSCLES` (also accessories).
  - `slotAt` marks them (`sl.optional`), `slotsOf` puts them last, `countSets`/`countLoggedSets` leave them out, so Finish, the "every set" bonus and "has exercises at this gym" ask for the main work only; logged ones earn XP and progress as usual (`finish` adds them to `s.planned`, so they can't stand in for a main set skipped).
  - UI: `OptionalHead.svelte` in lists, `#optionalNote` and `.track .optional` in the logger, `#finish.ready` once the main work is done.
  - Lower-day blocks frozen before glutes get the slot at the end (`addGluteSlots` in `norm()`; `addedMidBlock` keeps the other slots' RIR weeks).
  - Test: `optional.js`.
- Unilateral (`EX[k].uni`): each set is done once per side, Left then Right (`slotAt` doubles `sets` and sets `sides`; `setSeq` keeps both sides in one turn).
  - Workouts started before that rule (no `unilateralSetsPerSide`) keep one entry per set.
- Supersets: `SUPER` maps a role to the role it follows with no rest (Meso 4 uses `sup:1`).
  - `orderSlots` keeps the pair adjacent, `pagesOf(s)` = screens (pair = [A,B]), `setSeq` = A1, B1, A2….
  - Both are on one machine: B takes its role's exercise for A's machine (`onPartnersMachine`), also after A is swapped or in a frozen version; `pagesOf` splits a pair on two machines (B swapped away, no match).
  - UI: ONE card on Today/plan (`.ssCard`) and in the slot sheet (A/B picker `SsPicker.svelte`); in a session the set tabs (A1, B1…) switch A and B, and the header shows the one picked (`.ssNote` names the other).
  - Test: `superset.js`.
- Schedule: queue `ORDER`.
  - `cfg.days[dow]` = {g, s: pref | rest/off}; Lift = permitted day with its gym (`isLiftDay`).
  - Sessions land only on permitted days (+ `cfg.on`), never more than `MAX_TRAINING_DAYS_IN_A_ROW` in a row (forced dates too), one workout a day (`trainedOn`: `startSess` refuses a second, Today shows the finished one), at most `MAX_TRAINING_DAYS_PER_WEEK` training days per calendar week (older saves with two on one day count once; forced may exceed).
  - Earliest valid day wins (searched up to a year ahead); a missed day shifts the queue.
  - A workout with no exercises at the day's gym is passed over (Today says why); if none has any, the queue stays.
  - Dead week before each generated block (forced dates in it are ignored; training in it leaves the rest off).
  - A date's status (`DayStatusKind`): `dayStatus` (Calendar and the Progress week).
  - Changes: a calendar day opens a sheet (`openDay`); each action is a set of `PlanMarks` (`skipMarks`, `marksToTrainOn`, `marksForBreak`) the planner tries before `app/planChanges.svelte.ts` saves it, says what moved and offers Undo (`ui.planChange`).
  - A planned day's sheet has one picker: its workouts (`workoutsFor`) and Rest.
  - Rest = a skip, `cfg.skip` (an extra day just loses its `cfg.on`); to move a workout to a chosen day, rest there and train on the other (`cfg.on`).
  - Another workout (`changeWorkout`) = `cfg.chosenWorkouts`, by workout number, so it moves with the day; the one replaced is dropped and the queue carries on from the new one.
  - Time off = `cfg.breaks` (up to `MAX_BREAK_DAYS`, one at a time, never in the past; past ones stay): no workouts, and the streak holds.
  - A missed workout: `cfg.due` (the next one as last seen) whose date passed; `planNote` words it on Today with the day that still saves the week, or welcomes back.
  - `startSess` resumes only `liveSession()`; a workout opened and never logged (`isUnloggedWorkout`) is removed, from the device and the account (`removeSess`), once another starts or today is skipped (Undo restores it); other devices drop it when the account's copy goes.
  - Fixing a scheduling bug: add a case to `schedule.js`.

## Gyms

- `cfg.gyms` (≤3): `eq` ids from `EQ`, `db` = heaviest dumbbell.
  - `EX[k].q` = needed equipment (inner array = any of; `CBL` = either tower, `cable2` = dual tower only).
  - Each `EQ` id names an exercise that needs it in `EQUIPMENT_DEMO_EXERCISE` (its demo in the equipment list).
- `cfg.gyms` changes: `newGym`, `addGym`, `removeGym`, `addVisitGym` (`store.svelte.ts`); new users: `newUserConfig()`.
- `dayEx()`: first available preference (`VAR`), else a same-role fill-in (`ROLEX`) not repeated that day, else dropped.
  - A swap or logging pins the exercise in `s.ex`.
  - `untrainedGroups(eq)` = muscles that equipment can't train (shown in the gym sheet).
- `verOf(block, gym)` = per-gym exercises; fill-ins avoid the previous block's picks there.
  - `freezeVer()` stores them in `cfg.ver` on first session; a frozen pick yields when the gym lacks it or now has a preference ranked above it.
- A date's gym (`chooseGym` → app `setGymOn`, `cfg.gym`): that date only; today's locks after the first set. "Other gym" = one-off `cfg.visits[visitGymId(date)]` (own equipment and history; `lastVisit` offers the last one again, on any date; first sets estimated at `VISIT_ESTIMATE_STRENGTH` of your gyms').
  - Test: `gym.js`.
- New users start at Block 1 after setup.
  - `cfg.onboarding` hides the tab bar through the gym and week steps; `goTo` clears it.
  - Saved cfg with data but no `gyms` → legacy two gyms (`legacy:1`, Meso 4, `SEED`, `BASE`).
  - Empty cfg stays empty.

## Points

- `points.svelte.ts`: XP, levels, weekly target, streak, badges; all derived from finished sessions.
  - XP never drops (except by removing a set) and never reads load, reps or RIR.
  - Badges: `BADGE_FAMILIES`, each one count with tiers; their ids are in shared profiles, so never rename one; none for load, bests or training more than planned.
  - XP per event in `POINTS` (a skipped rest earns less: `SetEntry.restSkipped`, set by the rest bar's Skip; a unilateral exercise's Left and Right are one set), × streak bonus (`STREAK_STEP` per week on target, up to `STREAK_MAX_WEEKS`; a workout dated after today keeps this week's).
- Week target = the training days (not workouts) the planner could fit, never fewer than the days already trained: plan days (lift days from the first workout, outside deload), the in-a-row limit counting the days before and forced days just after (as `computePlan`), max `WEEK_TARGET` (= `MAX_TRAINING_DAYS_PER_WEEK`).
  - Live, so a change of plan (usual week, forced days, a deload starting) re-judges this week at once, on any launch or device: days already past keep the plan they had (`cfg.weekLiftDays`, so a change never forgives a silent miss), and the target never rises above the lowest kept in `cfg.weekTargets`.
  - Announced skips (`cfg.skip`, up to `SKIPS_EXCUSED`, one more per extra day that week: a move is no skip) and time off lower only the week's `excused`, never its target (time off holds a streak, never grows it), live until the week ends.
  - Result: hit (streak +1), held (short only by excused skips or time off: streak stays; this week can still be hit), saved (a streak saver spent: one per `STREAK_SAVER_WEEKS` on target, one held, needs a workout that week), missed (streak 0; the next first workout earns `POINTS.comeback`).
  - `settleWeeks()` (App effect, only after `ui.serverData` and the first workout) keeps them; an ended week is sealed as `[target, excused, done]` (clock changes can't flip it; a week whose workout is still open, carried past midnight, waits for it) and Today says how it went, once (`ui.endedWeekSummary`).
  - Finishing pays once a day; `s.planned` keeps the "every set" count (optional sets skipped left out).
  - Guide section `points` reads the numbers.
  - Test: `points.js`.
