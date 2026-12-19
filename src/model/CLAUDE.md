# Model rules

Loads when Claude reads a file here. No UI imports in `model/`.

## Planning

- Blocks: `blocks()` = M4 (`cfg.m4len`, default `M4.len` = 10) + rotating `ROTATION` focus blocks of `LEN` (12) micros, `AHEAD` planned. A block's `tpl` freezes in `cfg.frozen` on its first session. Sessions store `blk` + `micro`. `slotAt()` resolves sets and per-set RIR (`setsAndRir()`).
- Reps: `REPS(ex)` = 4-6, except neck and abs 8-12.
- Rest after a set (set only in `slotAt()`, never stored): leg presses and hack squat 5 min (`LONG_REST_EXERCISES`), unilateral work 1 min (also between sides), everything else 2:30; a superset's first half none. Test: `progress.js`.
- Prescription: load × (1 + 0.025 × (reps + RIR)). RIR: +1=-1, 0-1=0.5, 1-2=1.5. At the top of the range last time, `prescribe` steps load up if reps stay in range; a step too big for that pushes reps above the range (up to +4) until it fits. Test: `progress.js`.
- Selection: `autoTpl()` fills each day's `ROLES` via `pickPair()` from `POOL[role]` (best first). A/B days use different `REG` regions/heads; avoid the previous block's picks. `VAR` = per-gym preference list. Order: neck last, then 1°, 2°, other; compounds (`c:1`) first in a tier. `VAR` substitutes follow the program's substitution sheet first; the incline DB front raise counts as upper chest.
- Sets & RIR (`setsAndRir`): 1-2 sets per exercise a day. Every block has an upper and a lower focus (`ROTATION` f1/f2); adductors, abs, forearms and neck are never a focus and stay at 1 set. Generated block = easy week + 11 build weeks; the dead week between blocks is the deload. f1 gets 2 sets from the first build week, f2 from 40% of the block, the rest for its last quarter. RIR ramps 1-2 to 0; free-weight compounds (bar, db, smith) stop at 0-1. Nothing prescribed past failure (+1 is for logging only, not a full rep). No adductor machine: the leg press gets its set.
- Unilateral (`EX[k].uni`): each set is done once per side, Left then Right (`slotAt` doubles `sets` and sets `sides`; `setSeq` keeps both sides in one turn). Workouts started before that rule (no `unilateralSetsPerSide`) keep one entry per set.
- Supersets: `SUPER` maps a role to the role it follows with no rest (traps after rowH; Meso 4 uses `sup:1`). `orderSlots` keeps the pair adjacent, `pagesOf(s)` = screens (pair = [A,B]), `setSeq` = A1, B1, A2…. Pair breaks only if a gym drops either. UI: ONE card (`.ssCard` Today/plan, `.ssHead` session) with an A/B `ssPicker`. Test: `superset.js`.
- Schedule: queue UA→LA→UB→LB. `cfg.days[dow]` = {g, s: pref | rest/off}; Lift = permitted day with its gym. Sessions land only on permitted days (+ `cfg.on`), NEVER 3 days in a row (forced dates too), one workout a day (`trainedOn`: `startSess` refuses a second, Today shows Done for today), at most 4 training days per calendar week (older saves with two on one day count once; forced may exceed). Earliest valid day wins; a missed day shifts the queue. 7-day dead week before each generated block. Calendar tap: workout → no lift (`cfg.skip`, that date) → auto; rest day → forced workout (`cfg.on`). Rest = planner may fill; No lift = never. Fixing a scheduling bug: add a case to `schedule.js`.

## Gyms

- `cfg.gyms` (≤3): `eq` ids from `EQ`, `db` = heaviest dumbbell. `EX[k].q` = needed equipment (inner array = any of; `CBL` = either tower, `cable2` = dual tower only). Each `EQ` id names an exercise that needs it in `EQUIPMENT_DEMO_EXERCISE` (its demo in the equipment list).
- `dayEx()`: first available preference (`VAR`), else a same-role fill-in (`ROLEX`) not repeated that day, else dropped. Logging pins the exercise in `s.ex`.
- `verOf(block, gym)` = per-gym exercises; fill-ins avoid the previous block's picks there. `freezeVer()` stores them in `cfg.ver` on first session.
- Only today's session can switch gym (`chooseGym`); locked after the first set. "Other gym" = one-off `cfg.visits['x_'+date]` (own equipment and history; first sets estimated 10% under your gyms). Test: `gym.js`.
- New users start at Mesocycle 1 after setup. `cfg.onboarding` hides the tab bar through gym setup and Schedule; `goTo` clears it. Saved cfg with data but no `gyms` → legacy two gyms (`legacy:1`, Meso 4, `SEED`, `BASE`). Empty cfg stays empty.

## Points

- `points.svelte.ts`: XP, levels, weekly target, streak, badges; all derived from finished sessions. XP never goes down and never reads load, reps or RIR. Set 10 (5 if its rest was skipped: `SetEntry.restSkipped`, set by the rest bar's Skip), finish 50, every set 25, week target 100, block 300, × streak bonus (+10%/week on target, max +50%).
- Week target = the training days (not workouts) the planner could fit, never fewer than the days already trained: lift days from the first workout, outside deload, never 3 in a row counting the days before and forced days just after (as `computePlan`), max `WEEK_TARGET` (4). A week's target is frozen in `cfg.weekTargets` when first seen and held; it changes only when the week's plan changes mid-week (`planSettings`: usual week, forced days, a deload starting), to the days trained plus what is still possible from today, never upwards; once it ends (`cfg.weeksFinal`) it is final. Result: hit (streak +1), held (short only by up to `SKIPS_EXCUSED` (1) `cfg.skip` days: streak stays), missed (streak 0). `settleWeeks()` (App effect, only after `ui.serverData`) freezes; a week that ended toasts how it went. Finishing pays once a day; `s.planned` keeps the "every set" count. Guide section `points` reads the numbers. Test: `points.js`.
