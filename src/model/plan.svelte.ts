/* Training blocks (mesocycles), their phases, and each workout slot's sets and per-set RIR. The rules: program.ts. */
import {add} from '../lib/dates.ts';
import {EX} from './catalog.ts';
import {generatedBlockId, sessionId} from './keys.ts';
import {M4} from './legacy.ts';
import {
  ACCESSORY_MUSCLES,
  ALL_MUSCLES_MAX_SETS_FROM,
  BLOCK_WEEKS,
  BLOCKS_PLANNED_AHEAD,
  DELOAD_DAYS,
  DROPPED_ROLE_SET_GOES_TO,
  EASY_WEEK_RIR,
  EASY_WEEKS,
  FIRST_OF_SEVERAL_SETS_MIN_RIR,
  FREE_WEIGHT_COMPOUND_MIN_RIR,
  FREE_WEIGHT_LOADINGS,
  LONG_REST_EXERCISES,
  LONG_REST_SECONDS,
  MAX_SETS_PER_EXERCISE,
  MIN_SETS_PER_EXERCISE,
  OPTIONAL_MUSCLES,
  REP_RANGE_DEFAULT,
  repRangeOf,
  REST_SECONDS,
  RIR_LADDER,
  ROTATION,
  blockShapeV1,
  SECONDARY_FOCUS_MAX_SETS_FROM,
  SESSIONS_PER_WEEK,
  TEMPLATE_DAYS,
  UNILATERAL_REST_SECONDS,
  type Role,
} from './program.ts';
import {plan} from './schedule.svelte.ts';
import {autoTpl, exAt, primaryExercise} from './select.svelte.ts';
import {doneList, gymFor, store} from './store.svelte.ts';
import type {
  Block,
  BlockShape,
  DateKey,
  PlannedSession,
  PrescribedSlot,
  Session,
  Slot,
  TemplateId,
  Templates,
} from './types.ts';

/** a generated block's shape under the current rules (a started block keeps the one saved in cfg.blockShapes) */
const currentBlockShape = (index: number): BlockShape => ({weeks: BLOCK_WEEKS, ...ROTATION[index % ROTATION.length]});
/** the k-th generated block's shape: saved when it started, else the current rules. A started block whose shape isn't
    here yet (norm() backfills it, but an account copy merged per top-level key can bring frozen without it) started
    under the old rules. */
const blockShapeAt = (index: number): BlockShape => {
  const id = generatedBlockId(index);
  return store.cfg.blockShapes?.[id] ?? (store.cfg.frozen?.[id] ? blockShapeV1(index) : currentBlockShape(index));
};

function computeBlocks(): Block[] {
  const legacy = store.cfg.legacy;
  const m4 = {...M4, len: store.cfg.m4len || M4.len};
  const out: Block[] = legacy ? [m4] : [];
  let start = legacy ? (m4.len - m4.startMicro + 1) * SESSIONS_PER_WEEK : 0;
  const done = doneList().length;
  for (let k = 0; k < 40; k++) {
    const shape = blockShapeAt(k),
      id = generatedBlockId(k);
    const tpl: Templates = store.cfg.frozen?.[id] || autoTpl(shape.f1, shape.f2, out.at(-1)?.tpl);
    out.push({
      id,
      name: 'Block ' + ((legacy ? 5 : 1) + k),
      gen: 1,
      len: shape.weeks,
      f1: shape.f1,
      f2: shape.f2,
      start,
      startMicro: 1,
      tpl,
    });
    if (start > done && out.filter((b) => b.start > done).length >= BLOCKS_PLANNED_AHEAD) break;
    start += shape.weeks * SESSIONS_PER_WEEK;
  }
  return out;
}
const allBlocks = $derived.by(computeBlocks);
/** the current block and the planned ones ahead (Meso 4 first for the legacy setup) */
export const blocks = (): Block[] => allBlocks;
/** the block a session number (count of finished sessions) falls in */
export function blockAt(n: number): Block {
  let b = blocks()[0];
  blocks().forEach((x) => {
    if (x.start <= n) b = x;
  });
  return b;
}
export const curBlock = () => blockAt(doneList().length);
export const blockOf = (s: {blk?: string}) => blocks().find((b) => b.id === s.blk) || blocks()[0];
export const templatesOf = (s: {blk?: string}) => blockOf(s).tpl;
/** a workout's name ("Upper A"): its block's templates name it (frozen with a started block); a planned workout not
    yet placed in a block goes by the program's name for its day (`TEMPLATE_DAYS`) */
export const workoutName = (s: {blk?: string; tpl: TemplateId}): string =>
  (s.blk ? templatesOf(s)[s.tpl]?.name : undefined) ?? TEMPLATE_DAYS[s.tpl].name;
export const microOf = (b: Block, n: number) => (b.startMicro || 1) + Math.floor((n - b.start) / SESSIONS_PER_WEEK);
export const microNo = () => microOf(curBlock(), doneList().length);
/** the last session number in a block */
export const blockEnd = (b: Block) => b.start + (b.len - b.startMicro + 1) * SESSIONS_PER_WEEK - 1;
/** Freezes a generated block on its first session: its workouts (cfg.frozen, which session logs index into) and its
    shape (cfg.blockShapes), so later rule changes leave it as it started. True if anything new was frozen. */
export function freezeBlock(b: Block): boolean {
  if (!b.gen) return false;
  let changed = false;
  if (!store.cfg.frozen?.[b.id]) {
    store.cfg.frozen = {...store.cfg.frozen, [b.id]: b.tpl};
    changed = true;
  }
  if (!store.cfg.blockShapes?.[b.id]) {
    if (!b.f1 || !b.f2) throw new Error('generated block ' + b.id + ' has no focus');
    store.cfg.blockShapes = {...store.cfg.blockShapes, [b.id]: {weeks: b.len, f1: [...b.f1], f2: [...b.f2]}};
    changed = true;
  }
  return changed;
}

/* generated blocks: sets + per-set RIR from microcycle */
export interface Phase {
  /** an easy week (the block's first `EASY_WEEKS`) */
  acc?: 1;
  /** progress through the build weeks, 0..1 */
  p?: number;
}
export function phase(b: Block, m: number): Phase {
  if (m <= EASY_WEEKS) return {acc: 1};
  const firstBuildWeek = EASY_WEEKS + 1;
  return {p: b.len > firstBuildWeek ? Math.min(1, (m - firstBuildWeek) / (b.len - firstBuildWeek)) : 1};
}
/** the session falls in its block's easy weeks */
export const isEasyWeek = (s: {blk?: string; micro?: number}): boolean => {
  const b = blockOf(s);
  return !!b.gen && !!phase(b, s.micro || 1).acc;
};
/** Where an exercise's last set stands on `RIR_LADDER` at build progress p (0..1). stagger (0..1, one per slot) spreads
    the exercises' steps over the block, so they don't all step down the same week: a higher stagger steps sooner. Only
    p = 1 (the last week) reaches the last step. */
export function rirStepFor(p: number, stagger: number) {
  const lastStep = RIR_LADDER.length - 1;
  return p >= 1 ? lastStep : Math.min(lastStep - 1, Math.floor(p * (lastStep - 1) + stagger));
}
function setsAndRir(b: Block, m: number, ex: string, extra = 0, stagger = 0) {
  const ph = phase(b, m),
    p = ph.p ?? 0,
    e = EX[ex],
    focus = b.f1?.includes(e.g) ? 1 : b.f2?.includes(e.g) ? 2 : 0;
  // primary focus gets the most sets from the first build week, secondary from part way, the rest near the end;
  // accessories stay at the least
  const reachedMaxSets =
    focus === 1 || (focus === 2 && p >= SECONDARY_FOCUS_MAX_SETS_FROM) || p >= ALL_MUSCLES_MAX_SETS_FROM;
  const n =
    ph.acc || ACCESSORY_MUSCLES.includes(e.g)
      ? MIN_SETS_PER_EXERCISE
      : Math.min(MAX_SETS_PER_EXERCISE, extra + (reachedMaxSets ? MAX_SETS_PER_EXERCISE : MIN_SETS_PER_EXERCISE));
  const capped = e.c && FREE_WEIGHT_LOADINGS.includes(e.eq);
  // the last set walks down the ladder over the build weeks; earlier sets a step behind
  const rir = [...Array(n)].map((_, k) => {
    if (ph.acc) return EASY_WEEK_RIR;
    const top = rirStepFor(p, stagger);
    let v = RIR_LADDER[Math.max(0, top - Math.min(1, n - 1 - k))];
    if (k === 0 && n > 1) v = Math.max(v, FIRST_OF_SEVERAL_SETS_MIN_RIR);
    return capped ? Math.max(v, FREE_WEIGHT_COMPOUND_MIN_RIR) : v;
  });
  return {n, rir};
}
const restAfter = (ex: string | null | undefined, sides: Slot['sides']) =>
  ex && (LONG_REST_EXERCISES as readonly string[]).includes(ex)
    ? LONG_REST_SECONDS
    : sides || (ex && EX[ex]?.uni)
      ? UNILATERAL_REST_SECONDS
      : REST_SECONDS;
/** a session's slot with this week's sets, RIR targets, rep range and rest */
export function slotAt(s: Session | PlannedSession, i: number): PrescribedSlot {
  const sl = baseSlot(s, i);
  if (!sl) return sl;
  const ex = exAt(s, i),
    known = ex ? EX[ex] : undefined;
  // a slot with no exercise at this gym is never shown; it still gets a range so every prescribed slot has one
  return {
    ...sl,
    rest: restAfter(ex, sl.sides),
    range: known ? repRangeOf(known.g) : (sl.range ?? REP_RANGE_DEFAULT),
    optional: !!known && OPTIONAL_MUSCLES.includes(known.g),
  };
}
/** A planned workout, or one started since unilateral sets count per side. Older workouts keep the one set a side
    they were logged with. */
const unilateralSetsPerSide = (s: Session | PlannedSession) => {
  const stored = s as Partial<Session>;
  return !(stored.started || stored.done) || !!stored.unilateralSetsPerSide;
};
/** each set of a slot is done once per side: Left, Right */
export function doneOncePerSide(s: Session | PlannedSession, i: number): boolean {
  const sl = blockOf(s).tpl[s.tpl].slots[i];
  return !!sl && (!!sl.sides || (!!EX[exAt(s, i) || primaryExercise(sl)]?.uni && unilateralSetsPerSide(s)));
}
function baseSlot(s: Session | PlannedSession, i: number): Slot {
  const b = blockOf(s),
    sl = b.tpl[s.tpl].slots[i];
  if (!sl) return sl;
  const ex = exAt(s, i) || primaryExercise(sl),
    // A program slot marked sides already lists both.
    perSide = sl.sides ? !!b.gen : doneOncePerSide(s, i);
  let {sets, rir} = sl;
  if (b.gen) {
    const slots = b.tpl[s.tpl].slots,
      // a role the gym can't fill hands its set to another (no adductor machine: the leg press takes it)
      takesDroppedSet = slots.some(
        (x, j) => !!x.role && !!sl.role && DROPPED_ROLE_SET_GOES_TO[x.role as Role] === sl.role && !exAt(s, j),
      );
    // slots step down the RIR ladder in turn, spread evenly across the workout (one added after the block started
    // steps with the last, so the others keep their weeks)
    const staggered = slots.filter((x) => !x.addedMidBlock).length,
      stagger = (Math.min(i, staggered - 1) + 0.5) / staggered;
    ({n: sets, rir} = setsAndRir(b, s.micro || microOf(b, doneList().length), ex, +takesDroppedSet, stagger));
  }
  return perSide ? {...sl, sides: 1, sets: sets * 2, rir: rir.flatMap((v) => [v, v])} : b.gen ? {...sl, sets, rir} : sl;
}

export interface TimelineEntry {
  b: Block;
  /** first and last session dates */
  a?: DateKey;
  z?: DateKey;
  /** the dead week after the block */
  dead: [DateKey, DateKey] | null;
}
/** the current and upcoming blocks with their dates, and the dead week after each */
export function timeline(): TimelineEntry[] {
  const d = doneList(),
    bl = blocks().filter((b) => blockEnd(b) >= d.length),
    p = plan(Math.max(1, blockEnd(bl.at(-1) as Block) - d.length + 1));
  const at = (i: number): DateKey | undefined => (i < d.length ? d[i].date : p[i - d.length]?.date);
  return bl.map((b, i) => {
    const end = at(blockEnd(b));
    return {b, a: at(b.start), z: end, dead: i < bl.length - 1 && end ? [add(end, 1), add(end, DELOAD_DAYS)] : null};
  });
}

/** A new session for the next planned workout on `date`, at that date's gym, in the current block and week. Each set
    of a unilateral exercise is done once per side. */
export function createSession(next: PlannedSession, date: DateKey): Session {
  const block = curBlock();
  return {
    id: sessionId(date, next.tpl),
    tpl: next.tpl,
    date,
    gym: gymFor(date),
    log: {},
    started: Date.now(),
    blk: block.id,
    micro: microNo(),
    unilateralSetsPerSide: 1,
  };
}

/** a planned workout as a session, n workouts after the next one, for showing its exercises and targets */
export function preview(x: PlannedSession, n = 0): Session {
  const d = doneList().length + n,
    b = blockAt(d);
  return {id: 'preview', ...x, log: {}, blk: b.id, micro: microOf(b, d)};
}
