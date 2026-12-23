/* Progression: each station's history, the load, reps and RIR to aim for next, and how sets compare with last time. */
import {fmtL, plural} from '../lib/format.ts';
import {EX, rirLabel, STEP} from './catalog.ts';
import {exerciseOfStation, gymOfStation, logKey, slotIndexOfLogKey, stationKey, templateOfLogKey} from './keys.ts';
import {BASE} from './legacy.ts';
import {blockOf, phase, slotAt, templatesOf, type Phase} from './plan.svelte.ts';
import {
  FIRST_SET_MIN_RIR,
  FIRST_SET_REPS_ABOVE_BOTTOM,
  LATER_SET_STRENGTH,
  NEXT_SESSION_PUSH,
  REP_BRIDGE,
  STRENGTH_PER_REP,
  VISIT_ESTIMATE_STRENGTH,
} from './program.ts';
import {exAt, exerciseOfLoggedSlot, stations} from './select.svelte.ts';
import {sideOfSet} from './sets.ts';
import {gymById, gymName, gyms, isVisit, store} from './store.svelte.ts';
import type {PlannedSession, Prescription, Session, SetEntry} from './types.ts';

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
// every logged station, indexed once per change to the sessions rather than per row or keystroke
const stationIndex = $derived.by(() => {
  const index = new Map<string, HistoryEntry[]>();
  for (const s of Object.values(store.sess).sort((a, b) => a.date.localeCompare(b.date))) {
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
});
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
  const logged = (stationIndex.get(key) ?? []).filter((e) => e.sid !== excludedSessionId);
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
const logLabel = (e: SetEntry) => fmtL(e.load) + ' lb × ' + e.reps + ' @ ' + rirLabel(e.rir) + ' RIR';
const repsAdded = (n: number) => (n > 0 ? '+' + plural(n, 'rep') + ', ' : '');
/** the load, reps and RIR to aim for on a set, and why */
export function prescribe(sess: Session | PlannedSession, slotIdx: number, setIdx: number): Prescription {
  const slot = slotAt(sess, slotIdx),
    ex = exAt(sess, slotIdx),
    key = stationKey(ex, sess.gym);
  const t = slot.rir[setIdx] ?? slot.rir[slot.rir.length - 1];
  const [lo, hi] = slot.range;
  const step = stepOf(key),
    mx = EX[ex].eq === 'db' ? dbMax(sess.gym) : 1e9;
  const todayLog = sess.log?.[logKey(sess.tpl, slotIdx)] || [];
  const id = 'id' in sess ? sess.id : undefined;
  const prior = slot.sides ? (setIdx > 1 ? todayLog[setIdx - 2] : null) : setIdx > 0 ? todayLog[setIdx - 1] : null;
  const last = prevEntry(key, setIdx, id);
  if (prior) {
    // later sets follow today's: the one before (on this side, for a set done per side)
    return {
      ...fromSet(prior, LATER_SET_STRENGTH, t, lo, hi, step, mx),
      why: (slot.sides ? 'This side, last set ' : 'Last set ') + logLabel(prior),
    };
  }
  const bk = blockOf(sess),
    ph: Phase = bk.gen ? phase(bk, sess.micro || 1) : {};
  if (last) {
    const push = ph.acc ? 1 : NEXT_SESSION_PUSH;
    let p = fromSet(last, push, t, lo, hi, step, mx);
    const was = 'Last time ' + logLabel(last) + ' · ';
    if (ph.acc) return {...p, why: was + 'easy week, no push', last};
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
              (last.load > 0 ? 'weight step too big (Machine setup sets it)' : 'reps first')
            : was + 'beat it';
    if (t < last.rir && p.load === last.load && p.reps <= hi) why = was + 'harder RIR target this week';
    return {...p, why, last};
  }
  if (isVisit(sess.gym)) {
    // one-off gym: start a little under your latest set at one of your gyms, and let today's sets correct it
    const src = gyms()
      .map(({id}) => ({id, e: exHistory(stationKey(ex, id)).at(-1)}))
      .filter((x): x is {id: string; e: HistoryEntry} => !!x.e)
      .sort((a, b) => b.e.date.localeCompare(a.e.date))[0];
    if (src) {
      const x = setAt(src.e, setIdx) as SetEntry;
      return {
        ...fromSet(x, VISIT_ESTIMATE_STRENGTH, t, lo, hi, step, mx),
        why: 'Estimate: ' + Math.round((1 - VISIT_ESTIMATE_STRENGTH) * 100) + '% under ' + gymName(src.id),
      };
    }
  }
  return {
    load: null,
    reps: Math.min(hi, lo + FIRST_SET_REPS_ABOVE_BOTTOM),
    rir: Math.max(t, FIRST_SET_MIN_RIR),
    why: 'First set on this machine. Choose a starting weight.',
    feeler: 1,
  };
}
export function verdict(cur: SetEntry, prev: SetEntry | null): 'up' | 'down' | 'same' | null {
  if (!prev) return null;
  const a = strength(cur.load, cur.reps, cur.rir),
    b = strength(prev.load, prev.reps, prev.rir);
  const q = a / b;
  return q > 1.004 ? 'up' : q < 0.99 ? 'down' : 'same';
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
