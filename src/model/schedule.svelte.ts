/* The planner: which permitted days the next workouts land on. */
import {today} from '../lib/clock.svelte.ts';
import {add, dow, monday} from '../lib/dates.ts';
import {ORDER} from './data.ts';
import {blockEnd, blocks, microNo} from './plan.svelte.ts';
import {dayMode, doneList, gymFor, liveSession, nextTpl, store} from './store.svelte.ts';
import type {DateKey, PlannedSession, Session, TemplateId} from './types.ts';

// day modes: pref = lift; rest = rest, free for a make-up; off = rest, free only if turned on that week
const blocked = (d: DateKey) => store.cfg.days?.[dow(d)]?.s === 'off';
function allowed(d: DateKey) {
  if (store.cfg.skip[d]) return false;
  return !blocked(d) || !!store.cfg.on[d];
}
/** calendar tap: workout -> no lift (that date only, workouts shift) -> auto (planner decides); a plain rest day -> forced workout */
export function toggleDay(d: DateKey, shown: 'workout' | 'off' | 'rest') {
  const c = store.cfg,
    wasForced = c.on[d];
  delete c.on[d];
  delete c.skip[d];
  if (shown === 'workout') c.skip[d] = 1;
  else if (shown === 'rest' && !wasForced) c.on[d] = 1;
} // a forced date that cannot fit (3rd in a row) shows as rest: a tap clears it
/** rest days between mesocycles */
export const DEAD = 7;

function computePlan(n: number): (Session | PlannedSession)[] {
  const trained = new Set(doneList().map((s) => s.date));
  const live = liveSession();
  let t: TemplateId = nextTpl(),
    cur = today();
  const out: (Session | PlannedSession)[] = [];
  if (live) {
    out.push(live);
    trained.add(live.date);
    t = ORDER[(ORDER.indexOf(live.tpl) + 1) % ORDER.length];
  }
  if (trained.has(today())) cur = add(cur, 1);
  const nd = doneList().length,
    starts = new Set(
      blocks()
        .filter((b) => b.gen)
        .map((b) => b.start),
    );
  const inWeek = (x: DateKey, m: DateKey) => x >= m && x < add(m, 7),
    lift = (e: DateKey) => dayMode(e) === 'pref' || !!store.cfg.on[e];
  const micro = microNo();
  for (let k = out.length; k < n; k++) {
    let best: DateKey | null = null,
      score = 1e9;
    if (starts.has(nd + k)) {
      const last = k ? out[k - 1].date : doneList().at(-1)?.date;
      if (last && cur < add(last, DEAD + 1)) cur = add(last, DEAD + 1);
    }
    for (let j = 0; j < 8; j++) {
      const d = add(cur, j);
      if (!allowed(d) || trained.has(d)) continue;
      const forced = !!store.cfg.on[d]; // a forced date ignores the 4-a-week limit, never the 2-in-a-row one
      // forced dates still ahead (earlier unplaced ones could not be placed) count as workouts, so others shift around them
      const ahead = (x: DateKey) => x > d && !!store.cfg.on[x] && allowed(x) && !trained.has(x);
      let before = 0;
      while (before < 2 && trained.has(add(d, -before - 1))) before++;
      let after = 0;
      while (after < 2 && ahead(add(d, after + 1))) after++;
      if (before + after >= 2) continue;
      {
        const m = monday(d),
          week = [0, 1, 2, 3, 4, 5, 6].map((i) => add(m, i));
        if (
          !forced &&
          // training days, not workouts: a second workout on one day leaves the week's other days open
          new Set(
            doneList()
              .filter((x) => inWeek(x.date, m))
              .map((x) => x.date),
          ).size +
            out.filter((x) => inWeek(x.date, m)).length +
            week.filter(ahead).length >=
            4
        )
          continue;
      }
      if (!lift(d)) continue;
      if (j < score) {
        score = j;
        best = d;
      }
    }
    if (!best) break;
    out.push({tpl: t, date: best, gym: gymFor(best), micro});
    trained.add(best);
    cur = add(best, 1);
    t = ORDER[(ORDER.indexOf(t) + 1) % 4];
  }
  return out;
}
// The plan is greedy, so a shorter plan is a prefix of a longer one: plan once, far enough for the training timeline.
const horizon = $derived(Math.max(70, blockEnd(blocks()[blocks().length - 1]) - doneList().length + 1));
const planned = $derived.by(() => computePlan(horizon));
/** the next n workouts: a live session first, then planned ones */
export function plan(n = 8): (Session | PlannedSession)[] {
  return n <= planned.length || planned.length < horizon ? planned.slice(0, n) : computePlan(n);
}
