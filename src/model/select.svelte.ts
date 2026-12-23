/* Exercise selection, per-gym versions, history, and load prescription. */
import {fmtL, plural} from '../lib/format.ts';
import {EX, MUSC, STEP, rirLabel, type ExerciseId} from './catalog.ts';
import {exerciseOfStation, gymOfStation, logKey, slotIndexOfLogKey, stationKey, templateOfLogKey} from './keys.ts';
import {BASE} from './legacy.ts';
import {blockOf, blocks, phase, slotAt, templatesOf, type Phase} from './plan.svelte.ts';
import {
  COMPOUND_WARMUP_SETS,
  DROPPED_ROLE_SET_GOES_TO,
  FIRST_SET_MIN_RIR,
  FIRST_SET_REPS_ABOVE_BOTTOM,
  ISOLATION_WARMUP_SETS,
  LAST_IN_WORKOUT_MUSCLE,
  LATER_SET_STRENGTH,
  NEXT_SESSION_PUSH,
  OPTIONAL_MUSCLES,
  ORDER,
  POOL,
  REG,
  REP_BRIDGE,
  ROLES,
  STRENGTH_PER_REP,
  SUPER,
  TEMPLATE_DAYS,
  VAR,
  VISIT_ESTIMATE_STRENGTH,
  type PoolOption,
  type Role,
} from './program.ts';
import {gymById, gymName, gyms, isVisit, loggedSets, store} from './store.svelte.ts';
import type {
  Block,
  Gym,
  MuscleGroup,
  PlannedSession,
  Prescription,
  Requirement,
  Session,
  SetEntry,
  Slot,
  SlotExercise,
  SlotView,
  TemplateId,
  Templates,
} from './types.ts';

type AnySession = Session | PlannedSession;
/* ---------- prescription ---------- */
/* A slot's ex is one exercise, a preference list, or (older saves) {home,work}. The first one the gym's equipment
 allows wins; then another exercise for the same role; null if the gym can't train it. */
const candidates = (x: SlotExercise, g?: string): string[] =>
  typeof x === 'string' ? [x] : Array.isArray(x) ? x : [g ? x[g] : '', ...Object.values(x)].filter(Boolean);
/** a slot's first-choice exercise */
export const primaryExercise = (sl: Slot) => candidates(sl.ex)[0];
type Equipped = Pick<Gym, 'eq'>;
const hasEq = (G: Equipped, r: Requirement) =>
  typeof r === 'string' ? G.eq.includes(r) : r.some((x) => G.eq.includes(x));
const avail = (ex: string, G: Equipped) => EX[ex].q.every((r) => hasEq(G, r));
function fillIn(x: string, G: Equipped, used: Set<string | null>, avoid?: Set<string | null> | null): string | null {
  const e = EX[x],
    pool = [...(ROLEX[ROLEOF[x]] || []), ...Object.keys(EX).filter((k) => EX[k].g === e.g)],
    ok = (k: string) => !used.has(k) && avail(k, G) && !!EX[k].c === !!e.c;
  return pool.find((k) => ok(k) && !avoid?.has(k)) || pool.find(ok) || null;
}
// a day's slots resolve together so fill-ins never repeat an exercise already in that day
function dayEx(slots: Slot[], g: string, avoid?: Set<string | null> | null): (string | null)[] {
  const G = gymById(g),
    cs = slots.map((sl) => candidates(sl.ex, g));
  if (!G) return cs.map((c) => c[0]);
  const out = cs.map((c) => c.find((e) => avail(e, G as Gym)) || null),
    used = new Set(out);
  return out.map((x, i) => {
    if (x) return x;
    const f = fillIn(cs[i][0], G, used, avoid);
    used.add(f);
    return f;
  });
}
/* Each workout has one version per gym: what that gym's equipment allows. Fill-ins avoid what the previous block used
 at the same gym, so variation between mesocycles holds at every gym. A block's versions freeze on its first session;
 a frozen exercise the gym can no longer do, or one the slot now prefers less than an exercise the gym has again (a
 machine back in order), falls back to the live pick. One-off visits are never frozen. */
type Version = Partial<Record<TemplateId, (string | null)[]>>;
function verLive(b: Block, g: string): Version {
  const bs = blocks(),
    pb = bs[bs.indexOf(b) - 1],
    avoid = isVisit(g) ? null : new Set(pb ? Object.values(verOf(pb, g)).flat() : []);
  return Object.fromEntries(
    (Object.keys(b.tpl) as TemplateId[]).map((d) => [d, dayEx(b.tpl[d].slots, g, avoid)]),
  ) as Version;
}
function computeVersion(b: Block, g: string): Version {
  const frozen = isVisit(g) ? null : store.cfg.ver?.[b.id]?.[g],
    G = gymById(g);
  let live: Version | null = null;
  const L = () => (live ??= verLive(b, g));
  if (!frozen || !G) return L();
  // a preference ranked above the frozen pick (any, for a fill-in) that the gym has now takes the slot back
  const outranked = (x: string, slot: Slot) => {
    const preferences = candidates(slot.ex, g),
      rank = preferences.indexOf(x);
    return (rank < 0 ? preferences : preferences.slice(0, rank)).some((e) => EX[e] && avail(e, G));
  };
  return Object.fromEntries(
    (Object.keys(b.tpl) as TemplateId[]).map((d) => {
      const f = frozen[d] || [],
        slots = b.tpl[d].slots;
      return [
        d,
        // shorter: the block gained slots at the end since (norm()), which take the live pick
        f.length <= slots.length
          ? slots.map((slot, i) => {
              const x = f[i];
              return x && EX[x] && avail(x, G) && !outranked(x, slot) ? x : L()[d]![i];
            })
          : L()[d],
      ];
    }),
  ) as Version;
}
// One cached version per block and gym, recomputed only when what it read changes.
class CachedVersion {
  constructor(
    readonly blockId: string,
    readonly gym: string,
  ) {}
  value = $derived.by(() => {
    const b = blocks().find((x) => x.id === this.blockId);
    return b ? computeVersion(b, this.gym) : ({} as Version);
  });
}
const versionCache = new Map<string, CachedVersion>();
/** each workout's exercises in block b at gym g */
export function verOf(b: Block, g: string): Version {
  if (!blocks().includes(b)) return computeVersion(b, g);
  const k = b.id + '@' + g;
  let cached = versionCache.get(k);
  // created outside whatever component reads it first: a derived owned by a screen goes stale once that screen closes
  if (!cached)
    $effect.root(() => {
      versionCache.set(k, (cached = new CachedVersion(b.id, g)));
    });
  if (!cached) throw new Error('version cache not created for ' + k);
  return cached.value;
}
/** stores block b's version at every gym; true if anything new was frozen */
export function freezeVer(b: Block): boolean {
  let ch = false;
  store.cfg.ver ??= {};
  const v = (store.cfg.ver[b.id] ??= {});
  gyms().forEach(({id}) => {
    if (!v[id]) {
      v[id] = verLive(b, id);
      ch = true;
    }
  });
  return ch;
}
const sessEx = (s: AnySession) => verOf(blockOf(s), s.gym)[s.tpl] || dayEx(templatesOf(s)[s.tpl].slots, s.gym);
/** exercise a session actually used for a slot (pinned when the first set is logged) */
export const exAt = (s: AnySession, i: number): string => ('ex' in s && s.ex?.[i]) || (sessEx(s)[i] as string);
/** weight step at a station (keys.ts `stationKey`) */
export const stepOf = (key: string): number => store.cfg.steps[key] ?? STEP[EX[exerciseOfStation(key)].eq];
const dbMax = (g: string) => gymById(g)?.db || 1e9;
/** estimated strength: load × (1 + STRENGTH_PER_REP × (reps + RIR)) */
export const strength = (l: number, r: number, i: number) => l * (1 + STRENGTH_PER_REP * (r + i));

/** one day's sets at a station */
export interface HistoryEntry {
  date: string;
  sets: SetEntry[];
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
        sets = arr.filter((x): x is SetEntry => !!x);
      const ex = sl && (s.ex?.[si] || (tpl === s.tpl ? sessEx(s) : dayEx(templates[tpl].slots, s.gym))[si]);
      if (!ex || !sets.length) continue;
      const station = stationKey(ex, s.gym);
      if (!index.has(station)) index.set(station, []);
      index.get(station)!.push({date: s.date, sets, sid: s.id});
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
export function prevEntry(key: string, setIdx: number, beforeSid?: string): SetEntry | null {
  const h = exHistory(key, beforeSid);
  for (let i = h.length - 1; i >= 0; i--) {
    const x = h[i].sets[setIdx] || h[i].sets[0];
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
export function prescribe(sess: AnySession, slotIdx: number, setIdx: number): Prescription {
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
      const x = src.e.sets[setIdx] || src.e.sets[0];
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

/** where an exercise stands in a workout's order: 0 for the main work, then each optional muscle in turn */
const optionalRank = (ex: string) => OPTIONAL_MUSCLES.indexOf(EX[ex].g) + 1;
/** a session's slots that run at its gym (dropped ones left out), the optional ones last */
export function slotsOf(s: AnySession): SlotView[] {
  const {slots} = templatesOf(s)[s.tpl];
  return slots
    .map((_, i) => ({sl: slotAt(s, i), i, ex: exAt(s, i)}))
    .filter(({sl, ex}) => ex && !(sl.ask && store.cfg.keep[ex.replace(/[MC]$/, '')] === 'drop'))
    .sort((a, b) => optionalRank(a.ex) - optionalRank(b.ex));
}
type Station = [string, {ex: string; g: string}];
// once per change to the plan or the sessions, not per Library row
const allStations = $derived.by((): Station[] => {
  const out = new Map<string, {ex: string; g: string}>();
  blocks().forEach((b) =>
    gyms().forEach(({id: g}) =>
      Object.values(verOf(b, g))
        .flat()
        .forEach((ex) => {
          if (ex) out.set(stationKey(ex, g), {ex, g});
        }),
    ),
  );
  for (const s of Object.values(store.sess))
    for (const [, ex] of Object.entries(s.ex || {})) out.set(stationKey(ex, s.gym), {ex, g: s.gym});
  return [...out.entries()];
});
/** every station (keys.ts `stationKey`) planned or logged */
export const stations = (): Station[] => allStations;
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
const gOf = (sl: Slot) => EX[primaryExercise(sl)].g;
function orderSlots(slots: Slot[], f1: MuscleGroup[], f2: MuscleGroup[]): Slot[] {
  const pri = (sl: Slot) => (f1.includes(gOf(sl)) ? 1 : f2.includes(gOf(sl)) ? 2 : 0),
    rank = (p: number) => (p === 1 ? 0 : p === 2 ? 1 : 2);
  // a superset's second exercise rides along right after its partner, whatever the order
  const rides = (sl: Slot) => !!sl.sup && slots.some((x) => x.role === supersetPartnerRole(sl));
  return slots
    .filter((sl) => !rides(sl))
    .map((sl, i) => ({...sl, pri: pri(sl), i}))
    .sort(
      (a, b) =>
        +(gOf(a) === LAST_IN_WORKOUT_MUSCLE) - +(gOf(b) === LAST_IN_WORKOUT_MUSCLE) ||
        rank(a.pri) - rank(b.pri) ||
        +!!EX[primaryExercise(b)].c - +!!EX[primaryExercise(a)].c ||
        a.i - b.i,
    )
    .flatMap(({i, ...x}) => [
      x,
      ...slots.filter((y) => rides(y) && supersetPartnerRole(y) === x.role).map((y) => ({...y, pri: pri(y)})),
    ]);
}
/** the role a slot is done straight after (program.ts `SUPER`); saved slots hold their role as a plain string */
const supersetPartnerRole = (sl: Slot): Role | undefined => (sl.role ? SUPER[sl.role as Role] : undefined);
const supAt = (slots: Slot[], i: number) => {
  const sl = slots[i],
    p = slots[i - 1];
  return !!p && (sl.role ? supersetPartnerRole(sl) === p.role : !!sl.sup);
};
// a session's screens: one exercise, or a superset pair [A,B]
export function pagesOf(s: AnySession): SlotView[][] {
  const sl = templatesOf(s)[s.tpl].slots,
    out: SlotView[][] = [];
  slotsOf(s).forEach((x) => {
    const last = out.at(-1);
    if (last?.length === 1 && last[0].i === x.i - 1 && supAt(sl, x.i)) last.push(x);
    else out.push([x]);
  });
  return out;
}
// set order on a screen: A1, B1, A2, B2… for a pair
/** set order on a screen; e = which exercise of the page, k = its set */
export function setSeq(pg: {sl: Pick<Slot, 'sets' | 'sides'>}[]): {e: number; k: number}[] {
  const out: {e: number; k: number}[] = [],
    // a round is one set of each exercise; a set done per side takes both sides in its turn
    width = (x: (typeof pg)[number]) => (x.sl.sides ? 2 : 1),
    rounds = Math.max(...pg.map((x) => x.sl.sets / width(x)));
  for (let r = 0; r < rounds; r++)
    pg.forEach((x, e) => {
      for (let k = r * width(x); k < Math.min((r + 1) * width(x), x.sl.sets); k++) out.push({e, k});
    });
  return out;
}
/* Exercise selection for generated blocks: the tables and how they combine are in program.ts. */
/** an option's exercises, best first: a VAR preference list, or the one exercise */
const optEx = (v: PoolOption): readonly ExerciseId[] =>
  Object.hasOwn(VAR, v) ? VAR[v as keyof typeof VAR] : [v as ExerciseId];
const roles = Object.keys(POOL) as Role[];
// role of each exercise, for fill-ins when a gym lacks every listed option (lookups by saved strings)
export const ROLEX: Record<string, ExerciseId[]> = {},
  ROLEOF: Record<string, Role> = {};
for (const r of roles)
  for (const e of POOL[r].flatMap(optEx)) {
    (ROLEX[r] ??= []).includes(e) || ROLEX[r].push(e);
    ROLEOF[e] ??= r;
  }
/** the muscle a role trains (its first option's) */
const muscleOfRole = (r: Role) => EX[optEx(POOL[r][0])[0]].g;
function pickPair(r: Role, used: Set<string>): [PoolOption, PoolOption] {
  const c: readonly PoolOption[] = POOL[r],
    fresh = (v: PoolOption) => !optEx(v).some((x) => used.has(x));
  let best: [PoolOption, PoolOption] = [c[0], c[0]],
    bs = -1e9;
  c.forEach((a, i) =>
    c.forEach((b, j) => {
      const sc =
        (a === b ? -1 : REG[a] && REG[b] && REG[a] !== REG[b] ? 4 : 0) +
        (fresh(a) ? 2 : 0) +
        (a !== b && fresh(b) ? 2 : 0) -
        0.3 * (i + j);
      if (sc > bs) {
        bs = sc;
        best = [a, b];
      }
    }),
  );
  return best;
}
/** muscle groups no planned exercise can train with this equipment: every option of every role for them, and its
 same-muscle fill-in, needs something missing (as `dayEx` drops it). A role that takes a dropped role's set (the
 compound leg press, squat or hack squat takes the adductor set) covers that role's muscle. */
export function untrainedGroups(equipment: string[]): MuscleGroup[] {
  const G: Equipped = {eq: equipment},
    trained = new Set<MuscleGroup>();
  for (const role of roles)
    for (const option of POOL[role]) {
      const preferences = optEx(option);
      if (preferences.some((e) => avail(e, G)) || fillIn(preferences[0], G, new Set())) {
        trained.add(EX[preferences[0]].g);
        for (const [dropped, taker] of Object.entries(DROPPED_ROLE_SET_GOES_TO) as [Role, Role][])
          if (role === taker) trained.add(muscleOfRole(dropped));
      }
    }
  return (Object.keys(MUSC) as MuscleGroup[]).filter((group) => !trained.has(group));
}
/** a generated block's four workouts, focused on f1 (primary) and f2 (secondary), varied from the previous block */
export function autoTpl(f1: MuscleGroup[], f2: MuscleGroup[], prev?: Templates): Templates {
  const used = new Set<string>();
  Object.values(prev || {}).forEach((d) => d.slots.forEach((sl) => used.add(primaryExercise(sl))));
  const pairs = {} as Record<Role, [PoolOption, PoolOption]>;
  for (const r of Object.values(ROLES).flat()) pairs[r] = pickPair(r, used);
  const tpl = {} as Templates;
  ORDER.forEach((d) => {
    const {name, type, variant} = TEMPLATE_DAYS[d];
    // generated slots carry no sets, RIR or reps: slotAt() sets them per week and exercise
    const slots = ROLES[type].map((r) => {
      const v = pairs[r][variant === 'A' ? 0 : 1],
        ex = optEx(v);
      return {
        ex: ex.length > 1 ? [...ex] : ex[0],
        role: r,
        sup: SUPER[r] ? 1 : undefined,
        reg: REG[v],
      } as Slot;
    });
    tpl[d] = {name, type, slots: orderSlots(slots, f1, f2)};
  });
  return tpl;
}

/** warm-up sets before a slot's working sets: the session's first exercise of a muscle gets some (more for a
    compound), later ones none */
export function warmupSets(s: AnySession, i: number): number {
  const views = slotsOf(s),
    at = views.findIndex((x) => x.i === i);
  if (at < 0) return 0;
  const e = EX[views[at].ex];
  return views.slice(0, at).some((x) => EX[x.ex].g === e.g) ? 0 : e.c ? COMPOUND_WARMUP_SETS : ISOLATION_WARMUP_SETS;
}
const mainSlotsOf = (s: AnySession) => slotsOf(s).filter((x) => !x.sl.optional);
/** the sets a session asks for: optional exercises don't count */
export const countSets = (s: AnySession) => mainSlotsOf(s).reduce((sum, x) => sum + x.sl.sets, 0);
/** how many of those are logged */
export const countLoggedSets = (s: Session) => mainSlotsOf(s).reduce((sum, x) => sum + loggedSets(s, x.i), 0);
