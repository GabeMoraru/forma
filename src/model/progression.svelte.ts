/* Progression: each station's history, the load, reps and RIR to aim for next, and how sets compare with last time. */
import {today} from '../lib/clock.svelte.ts';
import {add, daysBetween} from '../lib/dates.ts';
import {fmtL, plural} from '../lib/format.ts';
import {EX, rirLabel, STEP} from './catalog.ts';
import {exerciseOfStation, gymOfStation, logKey, slotIndexOfLogKey, stationKey, templateOfLogKey} from './keys.ts';
import {BASE} from './legacy.ts';
import {isEasyWeek, slotAt, templatesOf} from './plan.svelte.ts';
import {
  FIRST_SET_MIN_RIR,
  FIRST_SET_REPS_ABOVE_BOTTOM,
  LATER_SET_STRENGTH,
  LAYOFF_COUNTS_FOR_DAYS,
  LAYOFF_LOADS,
  LAYOFF_MIN_RIR,
  NEXT_SESSION_PUSH,
  REP_BRIDGE,
  SAME_STRENGTH_MARGIN,
  STRENGTH_PER_REP,
  VISIT_ESTIMATE_STRENGTH,
  WARMUP_STEPS,
} from './program.ts';
import {plan} from './schedule.svelte.ts';
import {exAt, exerciseOfLoggedSlot, stations, warmupSets} from './select.svelte.ts';
import {sideOfSet} from './sets.ts';
import {doneList, gymById, gymName, gyms, isVisit, store} from './store.svelte.ts';
import type {DateKey, PlannedSession, Prescription, Session, SetEntry} from './types.ts';

/** weight step at a station (keys.ts `stationKey`) */
export const stepOf = (key: string): number => store.cfg.steps[key] ?? STEP[EX[exerciseOfStation(key)].eq];
const dbMax = (g: string) => gymById(g)?.db || 1e9;
/** estimated strength: load × (1 + STRENGTH_PER_REP × (reps + RIR)) */
export const strength = (l: number, r: number, i: number) => l * (1 + STRENGTH_PER_REP * (r + i));

/** one day's sets at a station */
export interface HistoryEntry {
  date: string;
  sets: SetEntry[];
  /** each set's place in the workout, when some were skipped or removed (`setAt`) */
  setIndexes?: number[];
  /** sets were done once per side: even places left, odd right */
  sides?: 1;
  sid?: string;
  /** a starting load from before the app */
  base?: 1;
}
function indexStations(sessions: Session[]) {
  const index = new Map<string, HistoryEntry[]>();
  for (const s of sessions) {
    const templates = templatesOf(s);
    for (const [k, arr] of Object.entries(s.log || {})) {
      const tpl = templateOfLogKey(k),
        si = slotIndexOfLogKey(k),
        sl = templates[tpl]?.slots[si],
        sets = arr.filter((x): x is SetEntry => !!x),
        setIndexes = arr.flatMap((x, setIndex) => (x ? [setIndex] : []));
      const ex = sl && exerciseOfLoggedSlot(s, tpl, si);
      if (!ex || !sets.length) continue;
      const station = stationKey(ex, s.gym);
      if (!index.has(station)) index.set(station, []);
      index.get(station)!.push({
        date: s.date,
        sets,
        setIndexes,
        ...(EX[ex].uni && s.unilateralSetsPerSide && {sides: 1 as const}),
        sid: s.id,
      });
    }
  }
  return index;
}
// Every logged station, indexed once per change to the sessions rather than per row or keystroke. Finished workouts
// apart from open ones: logging a set re-reads the open one, not years of history.
const finishedStations = $derived(indexStations(doneList()));
const openStations = $derived(indexStations(Object.values(store.sess).filter((s) => !s.done)));
const baseHistory = (key: string): HistoryEntry[] => {
  const ex = exerciseOfStation(key),
    g = gymOfStation(key);
  return BASE.filter((b) => store.cfg.legacy && !isVisit(g) && b[1] === ex).map((b) => ({
    date: b[2],
    sets: b[3].map(([load, reps, rir]) => ({load, reps, rir})),
    base: 1,
  }));
};
/** a station's history, oldest first, leaving out one session (today's, so it compares with earlier days) */
export function exHistory(key: string, excludedSessionId?: string): HistoryEntry[] {
  const logged = [...(finishedStations.get(key) ?? []), ...(openStations.get(key) ?? [])]
    .filter((e) => e.sid !== excludedSessionId)
    .sort((a, b) => a.date.localeCompare(b.date));
  return logged.length ? logged : baseHistory(key);
}
/** estimated strength change (percent) over a history, first set each day (like the sparkline); null for fewer than
    two days or a 0 lb start (bodyweight logged as 0 has no ratio) */
export function strengthTrendPercent(h: HistoryEntry[]): number | null {
  if (h.length < 2) return null;
  const [first, last] = [h[0].sets[0], h[h.length - 1].sets[0]];
  const percent = Math.round(
    (strength(last.load, last.reps, last.rir) / strength(first.load, first.reps, first.rir) - 1) * 100,
  );
  return Number.isFinite(percent) ? percent : null;
}
/** that day's set at the same place; if it wasn't logged, the first of the same side, else the day's first */
function setAt({sets, setIndexes, sides}: HistoryEntry, setIndex: number): SetEntry | undefined {
  if (!setIndexes) return sets[setIndex] || sets[0];
  const sameSet = setIndexes.indexOf(setIndex),
    sameSide = sides ? setIndexes.findIndex((x) => sideOfSet(x) === sideOfSet(setIndex)) : -1;
  return sets[sameSet >= 0 ? sameSet : Math.max(0, sameSide)];
}
export function prevEntry(key: string, setIdx: number, beforeSid?: string): SetEntry | null {
  const h = exHistory(key, beforeSid);
  for (let i = h.length - 1; i >= 0; i--) {
    const x = setAt(h[i], setIdx);
    if (x) return x;
  }
  return null;
}
function choose(
  S: number,
  t: number,
  lo: number,
  hi: number,
  step: number,
  L0: number,
  mx = 1e9,
): {load: number; reps: number; rir: number} {
  const repsAt = (L: number) => Math.floor((S / L - 1) / STRENGTH_PER_REP - t + 1e-6);
  let L = Math.min(L0, mx),
    r = repsAt(L),
    g = 0;
  while (r > hi && L + step <= mx && g++ < 20) {
    L += step;
    r = repsAt(L);
  }
  while (r < lo && L - step > 0 && g++ < 40) {
    L -= step;
    r = repsAt(L);
  }
  return {
    load: Math.round(L * 10) / 10,
    reps: Math.max(lo, Math.min(L + step > mx ? hi + REP_BRIDGE : hi, r)),
    rir: t,
  };
}
/* The target from one logged set, its strength scaled by `factor` (today's fatigue, a push, another gym). A set with
 no load (bodyweight) has no strength to read, so its reps carry the change at the same load. */
function fromSet(
  x: SetEntry,
  factor: number,
  t: number,
  lo: number,
  hi: number,
  step: number,
  mx: number,
): {load: number; reps: number; rir: number} {
  if (x.load > 0) return choose(strength(x.load, x.reps, x.rir) * factor, t, lo, hi, step, x.load, mx);
  const reps = Math.floor((factor * (1 + STRENGTH_PER_REP * (x.reps + x.rir)) - 1) / STRENGTH_PER_REP - t + 1e-6);
  return {load: 0, reps: Math.max(lo, Math.min(hi, reps)), rir: t};
}
/* ---------- coming back after a layoff ---------- */
/** days between two finished workouts in a row, of any kind, long enough to be a layoff */
interface Layoff {
  from: DateKey;
  to: DateKey;
  days: number;
}
const LAYOFF_DAYS = LAYOFF_LOADS[0].afterDays;
const finishedLayoffs = $derived.by(() => {
  const dates = doneList().map((s) => s.date);
  return dates
    .slice(1)
    .map((to, i): Layoff => ({from: dates[i], to, days: daysBetween(dates[i], to)}))
    .filter(({days}) => days >= LAYOFF_DAYS);
});
/** strength to aim for in a station's first session after `days` without a workout; null when too short to matter */
const layoffStrength = (days: number): number | null =>
  LAYOFF_LOADS.findLast(({afterDays}) => days >= afterDays)?.strength ?? null;
/** The layoff a station's first session back must allow for: the longest one that ended by `date`, no more than
    `LAYOFF_COUNTS_FOR_DAYS` before it, with the station not trained since. Null: none. */
function layoffFor(date: DateKey, stationLastTrained: DateKey): Layoff | null {
  const lastWorkout = doneList().findLast((s) => s.date < date)?.date,
    // a workout planned further ahead: the layoff ends with the next one
    nextWorkout = date > today() ? plan(1)[0]?.date : undefined,
    end = nextWorkout && nextWorkout < date ? nextWorkout : date,
    current =
      lastWorkout && lastWorkout < end ? [{from: lastWorkout, to: end, days: daysBetween(lastWorkout, end)}] : [];
  return [...finishedLayoffs, ...current]
    .filter(
      ({from, to, days}) =>
        days >= LAYOFF_DAYS && to <= date && add(to, LAYOFF_COUNTS_FOR_DAYS) >= date && stationLastTrained <= from,
    )
    .reduce<Layoff | null>((longest, x) => (longest && longest.days >= x.days ? longest : x), null);
}
/** How long since the last finished workout, and how much lighter (percent of strength) the next workout's targets will
    start because of it: 0 = as usual. Null before the first workout. */
export function currentAbsence(): {days: number; lighterPercent: number} | null {
  const lastWorkout = doneList().at(-1)?.date;
  if (!lastWorkout) return null;
  const next = plan(1)[0]?.date ?? today();
  return {
    days: Math.max(0, daysBetween(lastWorkout, today())),
    lighterPercent: Math.round((1 - (layoffStrength(daysBetween(lastWorkout, next)) ?? 1)) * 100),
  };
}

const logLabel = (e: SetEntry) => fmtL(e.load) + ' lb × ' + e.reps + ' @ ' + rirLabel(e.rir) + ' RIR';
const repsAdded = (n: number) => (n > 0 ? '+' + plural(n, 'rep') + ', ' : '');
const latestAtOwnGyms = (ex: string): {gym: string; day: HistoryEntry} | undefined =>
  gyms()
    .map(({id}) => ({gym: id, day: exHistory(stationKey(ex, id)).at(-1)}))
    .filter((x): x is {gym: string; day: HistoryEntry} => !!x.day)
    .sort((a, b) => b.day.date.localeCompare(a.day.date))[0];
/** the load, reps and RIR to aim for on a set, and why */
export function prescribe(sess: Session | PlannedSession, slotIdx: number, setIdx: number): Prescription {
  const slot = slotAt(sess, slotIdx),
    ex = exAt(sess, slotIdx),
    key = stationKey(ex, sess.gym);
  const [lo, hi] = slot.range;
  const step = stepOf(key),
    mx = EX[ex].eq === 'db' ? dbMax(sess.gym) : 1e9;
  const todayLog = sess.log?.[logKey(sess.tpl, slotIdx)] || [];
  const id = 'id' in sess ? sess.id : undefined;
  const prior = slot.sides ? (setIdx > 1 ? todayLog[setIdx - 2] : null) : setIdx > 0 ? todayLog[setIdx - 1] : null;
  const last = prevEntry(key, setIdx, id),
    // one-off gym with no history of its own: your latest day at one of your gyms
    source = !last && isVisit(sess.gym) ? latestAtOwnGyms(ex) : undefined,
    lastTrained = last ? exHistory(key, id).at(-1)?.date : source?.day.date,
    layoff = lastTrained ? layoffFor(sess.date, lastTrained) : null,
    t = Math.max(slot.rir[setIdx] ?? slot.rir[slot.rir.length - 1], layoff ? LAYOFF_MIN_RIR : 0);
  if (prior) {
    // later sets follow today's: the one before (on this side, for a set done per side)
    return {
      ...fromSet(prior, LATER_SET_STRENGTH, t, lo, hi, step, mx),
      why: (slot.sides ? 'This side, last set ' : 'Last set ') + logLabel(prior),
    };
  }
  if (last) {
    const was = 'Last time ' + logLabel(last) + ' · ';
    if (layoff)
      return {
        // never above last time's weight, whatever reps were left then
        ...fromSet(
          last,
          layoffStrength(layoff.days) ?? 1,
          t,
          lo,
          hi,
          step,
          last.load > 0 ? Math.min(mx, last.load) : mx,
        ),
        why: was + Math.floor(layoff.days / 7) + ' weeks off, start lighter',
        last,
      };
    const easyWeek = isEasyWeek(sess),
      push = easyWeek ? 1 : NEXT_SESSION_PUSH;
    let p = fromSet(last, push, t, lo, hi, step, mx);
    if (easyWeek) return {...p, why: was + 'easy week, no push', last};
    // reps, then load: once last time reached the top of the range, go up a step if the reps there still land in range.
    // A rep past failure (RIR +1) is not a full rep, so it doesn't count toward the top.
    const fullReps = last.reps + Math.min(0, last.rir),
      bridge = fullReps >= hi && p.load <= last.load;
    if (bridge) {
      const heavier = last.load + step,
        q =
          last.load > 0 ? choose(strength(last.load, last.reps, last.rir) * push, t, lo, hi, step, heavier, mx) : null;
      // a step too big to land in range (light weights, or none yet): add reps above the range, then take the step
      // from the bottom of the range
      p =
        q && q.load > last.load
          ? q
          : fullReps >= hi + REP_BRIDGE && heavier <= mx
            ? {load: heavier, reps: lo, rir: t}
            : fromSet(last, push, t, lo, hi + REP_BRIDGE, step, mx);
    }
    let why =
      p.load > last.load
        ? was + 'top of range, add weight'
        : p.load < last.load
          ? was + 'too heavy, go lighter'
          : bridge && p.reps > hi
            ? was +
              repsAdded(p.reps - last.reps) +
              (last.load > 0 ? 'weight step too big (Setup and notes sets it)' : 'reps first')
            : was + 'beat it';
    if (t < last.rir && p.load === last.load && p.reps <= hi) why = was + 'harder RIR target this week';
    return {...p, why, last};
  }
  // no history here, but the left side is done: the right side takes the same weight, for as many reps at its RIR
  const left = slot.sides && setIdx === 1 ? todayLog[0] : null;
  if (left)
    return {
      load: left.load,
      reps: Math.max(1, Math.floor(left.reps + left.rir - t)),
      rir: t,
      why: 'Left side ' + logLabel(left),
    };
  if (source) {
    // start a little under it, and let today's sets correct it
    const x = setAt(source.day, setIdx) as SetEntry;
    return {
      ...fromSet(x, VISIT_ESTIMATE_STRENGTH, t, lo, hi, step, mx),
      why: 'Estimate: ' + Math.round((1 - VISIT_ESTIMATE_STRENGTH) * 100) + '% under ' + gymName(source.gym),
    };
  }
  return {
    load: null,
    reps: Math.min(hi, lo + FIRST_SET_REPS_ABOVE_BOTTOM),
    rir: Math.max(t, FIRST_SET_MIN_RIR),
    why: 'First set on this machine. Choose a starting weight.',
    feeler: 1,
  };
}
/** The RIR already picked for a set: its target, while the weight and reps entered are still the target's. Undefined
    (the lifter must say) once either changes, and on a station with no earlier day. */
export function prePickedRir(
  sess: Session,
  slotIdx: number,
  setIdx: number,
  entered: {load: number; reps: number},
): number | undefined {
  if (!exHistory(stationKey(exAt(sess, slotIdx), sess.gym), sess.id).length) return undefined;
  const target = prescribe(sess, slotIdx, setIdx);
  return entered.load === target.load && entered.reps === target.reps ? target.rir : undefined;
}
/** What the logger says about last time for a set. */
export type LastTime =
  /** never trained at this station: `target` is a starting point */
  | {kind: 'firstTime'; target: Prescription}
  | {
      kind: 'lastTime';
      entry: SetEntry;
      date: DateKey;
      /** last time had no such set: `entry` is its first */
      isFirstSetInstead: boolean;
      /** the target comes from a set logged today, not from `entry` */
      targetFollowsToday: boolean;
    };
export function lastTime(sess: Session, slotIdx: number, setIdx: number): LastTime {
  const day = exHistory(stationKey(exAt(sess, slotIdx), sess.gym), sess.id).at(-1),
    target = prescribe(sess, slotIdx, setIdx);
  if (!day) return {kind: 'firstTime', target};
  return {
    kind: 'lastTime',
    entry: setAt(day, setIdx) as SetEntry,
    date: day.date,
    isFirstSetInstead: day.setIndexes ? !day.setIndexes.includes(setIdx) : !day.sets[setIdx],
    targetFollowsToday: !target.last,
  };
}
/** A slot's warm-up sets for a working weight (its target unless given), lightest first. Weights step down from the
    working weight by the station's step, so the machine can always be set to them. Empty when there is no weight to
    take a share of (unknown, or bodyweight) or no lighter step; `warmupSets` still says how many to do. */
export function warmupPlan(
  sess: Session | PlannedSession,
  slotIdx: number,
  workingLoad: number | null = prescribe(sess, slotIdx, 0).load,
): {load: number; reps: number}[] {
  if (!workingLoad) return [];
  const step = stepOf(stationKey(exAt(sess, slotIdx), sess.gym)),
    out: {load: number; reps: number}[] = [];
  for (const {share, reps} of WARMUP_STEPS[warmupSets(sess, slotIdx)] ?? []) {
    const stepsDown = Math.max(1, Math.round((workingLoad * (1 - share)) / step)),
      load = Math.round((workingLoad - stepsDown * step) * 10) / 10;
    if (load > (out.at(-1)?.load ?? 0)) out.push({load, reps});
  }
  return out;
}
export function verdict(cur: SetEntry, prev: SetEntry | null): 'up' | 'down' | 'same' | null {
  if (!prev) return null;
  const a = strength(cur.load, cur.reps, cur.rir),
    b = strength(prev.load, prev.reps, prev.rir);
  const q = a / b;
  return q > 1 + SAME_STRENGTH_MARGIN ? 'up' : q < 0.99 ? 'down' : 'same';
}

/** How a session's sets compare with the same set last time at each station (up, same or down by estimated strength;
    sets with nothing to compare count in none), and its volume (load × reps, lb). */
export function sessionComparison(s: Session): {up: number; same: number; down: number; volume: number} {
  let up = 0,
    same = 0,
    down = 0,
    volume = 0;
  Object.entries(s.log).forEach(([key, arr]) => {
    const station = stationKey(exAt(s, slotIndexOfLogKey(key)), s.gym);
    arr.forEach((x, j) => {
      if (!x) return;
      volume += x.load * x.reps;
      const result = verdict(x, prevEntry(station, j, s.id));
      if (result === 'up') up++;
      else if (result === 'down') down++;
      else if (result) same++;
    });
  });
  return {up, same, down, volume};
}
/** the gyms (stations) an exercise is planned or logged at, with their history: your own gyms first, then the most
    recently trained */
export function exerciseGyms(ex: string): {k: string; g: string; h: HistoryEntry[]}[] {
  const found = stations()
    .filter(([, o]) => o.ex === ex)
    .map(([k, o]) => ({k, g: o.g, h: exHistory(k)}));
  return found.sort(
    (a, b) => +isVisit(a.g) - +isVisit(b.g) || (b.h.at(-1)?.date || '').localeCompare(a.h.at(-1)?.date || ''),
  );
}
/** polyline points of estimated strength over a history */
export function sparkPts(h: HistoryEntry[], w = 90, hh = 34) {
  const ys = h.map((e) => {
    const x = e.sets[0];
    return strength(x.load, x.reps, x.rir);
  });
  if (ys.length < 2) return '';
  const mn = Math.min(...ys),
    mx = Math.max(...ys) || 1;
  return ys
    .map(
      (y, i) =>
        `${((i / (ys.length - 1)) * (w - 6) + 3).toFixed(1)},${(hh - 4 - (mx === mn ? 0.5 : (y - mn) / (mx - mn)) * (hh - 8)).toFixed(1)}`,
    )
    .join(' ');
}
