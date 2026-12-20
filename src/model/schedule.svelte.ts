/* The planner: which permitted days the next workouts land on. */
import {today} from '../lib/clock.svelte.ts';
import {add, dow, monday} from '../lib/dates.ts';
import {DELOAD_DAYS, MAX_TRAINING_DAYS_IN_A_ROW, MAX_TRAINING_DAYS_PER_WEEK, ORDER} from './program.ts';
import {blockEnd, blocks, microNo, preview} from './plan.svelte.ts';
import {slotsOf} from './select.svelte.ts';
import {doneList, gymFor, isLiftDay, liveSession, nextTpl, store} from './store.svelte.ts';
import type {DateKey, PlannedSession, Session, TemplateId} from './types.ts';

// day modes: pref = lift; rest = rest, free for a make-up; off = rest, free only if turned on that week
const blocked = (d: DateKey) => store.cfg.days?.[dow(d)]?.s === 'off';
function allowed(d: DateKey) {
  if (store.cfg.skip[d]) return false;
  return !blocked(d) || !!store.cfg.on[d];
}
/** calendar tap: workout -> no lift (that date only, workouts shift) -> auto (planner decides); a plain rest day -> forced
 * workout. Returns false when that forced workout cannot fit (it would break MAX_TRAINING_DAYS_IN_A_ROW): the date stays as it was. */
export function toggleDay(d: DateKey, shown: 'workout' | 'off' | 'rest'): boolean {
  const c = store.cfg,
    wasForced = c.on[d];
  delete c.on[d];
  delete c.skip[d];
  if (shown === 'workout') c.skip[d] = 1;
  else if (shown === 'rest' && !wasForced) {
    c.on[d] = 1;
    const lastPlannedDate = planned.at(-1)?.date;
    if (lastPlannedDate && lastPlannedDate >= d && !planned.some((x) => x.date === d)) {
      delete c.on[d];
      return false;
    }
  }
  return true;
} // a forced date that cannot fit (past the in-a-row limit) shows as rest: a tap clears it

/** how far ahead the planner looks for a workout's day (a long holiday or a one-day week can leave weeks empty) */
const SEARCH_DAYS = 366;

function computePlan(n: number): (Session | PlannedSession)[] {
  const trained = new Set(doneList().map((s) => s.date));
  const live = liveSession();
  let t: TemplateId = nextTpl(),
    cur = today();
  const out: (Session | PlannedSession)[] = [];
  // training days per calendar week (by its Monday): finished ones, and planned ones as they are placed
  const doneDaysByWeek = new Map<DateKey, Set<DateKey>>();
  for (const x of doneList()) {
    const m = monday(x.date),
      days = doneDaysByWeek.get(m) ?? new Set<DateKey>();
    days.add(x.date);
    doneDaysByWeek.set(m, days);
  }
  const plannedCountByWeek = new Map<DateKey, number>();
  const place = (x: Session | PlannedSession) => {
    out.push(x);
    trained.add(x.date);
    const m = monday(x.date);
    plannedCountByWeek.set(m, (plannedCountByWeek.get(m) ?? 0) + 1);
  };
  if (live) {
    place(live);
    t = ORDER[(ORDER.indexOf(live.tpl) + 1) % ORDER.length];
  }
  if (trained.has(today())) cur = add(cur, 1);
  const nd = doneList().length,
    starts = new Set(
      blocks()
        .filter((b) => b.gen)
        .map((b) => b.start),
    );
  const micro = microNo(),
    hasExercisesCache = new Map<string, boolean>();
  for (let k = out.length; k < n; k++) {
    let best: DateKey | null = null;
    if (starts.has(nd + k)) {
      const last = k ? out[k - 1].date : doneList().at(-1)?.date;
      if (last && cur < add(last, DELOAD_DAYS + 1)) cur = add(last, DELOAD_DAYS + 1);
    }
    // the block's last workout: the dead week follows it, so forced dates in that week are never trained
    const lastOfBlock = starts.has(nd + k + 1);
    for (let j = 0; j < SEARCH_DAYS; j++) {
      const d = add(cur, j);
      if (!allowed(d) || trained.has(d) || !isLiftDay(d)) continue;
      const forced = !!store.cfg.on[d]; // a forced date ignores the days-a-week limit, never the in-a-row one
      // forced dates still ahead (earlier unplaced ones could not be placed) count as workouts, so others shift around them
      const ahead = (x: DateKey) =>
        x > d && !!store.cfg.on[x] && allowed(x) && !trained.has(x) && !(lastOfBlock && x <= add(d, DELOAD_DAYS));
      let before = 0;
      while (before < MAX_TRAINING_DAYS_IN_A_ROW && trained.has(add(d, -before - 1))) before++;
      let after = 0;
      while (after < MAX_TRAINING_DAYS_IN_A_ROW && ahead(add(d, after + 1))) after++;
      if (before + after >= MAX_TRAINING_DAYS_IN_A_ROW) continue;
      if (!forced) {
        const m = monday(d),
          week = [0, 1, 2, 3, 4, 5, 6].map((i) => add(m, i));
        // training days, not workouts: a second workout on one day leaves the week's other days open
        const days = (doneDaysByWeek.get(m)?.size ?? 0) + (plannedCountByWeek.get(m) ?? 0) + week.filter(ahead).length;
        if (days >= MAX_TRAINING_DAYS_PER_WEEK) continue;
      }
      best = d; // earliest valid day wins
      break;
    }
    if (!best) break;
    const gym = gymFor(best);
    place({tpl: trainableTpl(t, best, gym, k, hasExercisesCache), date: best, gym, micro});
    cur = add(best, 1);
    t = ORDER[(ORDER.indexOf(out[k].tpl) + 1) % ORDER.length];
  }
  return out;
}
/** t, or the first workout after it in the queue with exercises at the gym: one with none there is passed over.
 * If none has any, t stays (Today then asks to edit the gym's equipment). k = workouts after the next one. */
function trainableTpl(
  t: TemplateId,
  date: DateKey,
  gym: string,
  k: number,
  hasExercisesCache: Map<string, boolean>,
): TemplateId {
  for (let step = 0; step < ORDER.length; step++) {
    const candidate = ORDER[(ORDER.indexOf(t) + step) % ORDER.length],
      session = preview({tpl: candidate, date, gym}, k),
      cacheKey = session.blk + '|' + gym + '|' + candidate;
    if (!hasExercisesCache.has(cacheKey)) hasExercisesCache.set(cacheKey, slotsOf(session).length > 0);
    if (hasExercisesCache.get(cacheKey)) return candidate;
  }
  return t;
}
// The plan is greedy, so a shorter plan is a prefix of a longer one: plan once, far enough for the training timeline.
const horizon = $derived(Math.max(70, blockEnd(blocks()[blocks().length - 1]) - doneList().length + 1));
const planned = $derived.by(() => computePlan(horizon));
/** the next n workouts: a live session first, then planned ones */
export function plan(n = 8): (Session | PlannedSession)[] {
  return n <= planned.length || planned.length < horizon ? planned.slice(0, n) : computePlan(n);
}
