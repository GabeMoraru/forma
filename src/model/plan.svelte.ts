/* Training blocks (mesocycles), their phases, and each workout slot's sets and per-set RIR. */
import {add} from '../lib/dates.ts';
import {EX, LADDER, M4} from './data.ts';
import {DEAD, plan} from './schedule.svelte.ts';
import {autoTpl, exAt, primaryExercise} from './select.svelte.ts';
import {doneList, store} from './store.svelte.ts';
import type {Block, DateKey, MuscleGroup, PlannedSession, PrescribedSlot, Session, Slot, Templates} from './types.ts';

// auto plan: each block has an upper and a lower focus, primary (f1) and secondary (f2). Muscles without focus in one
// block get it in the next, so over three blocks each is primary once. Accessory muscles are never a focus.
// 12 micros = easy week + 11 build weeks; the dead week between blocks is the deload. A block's tpl freezes on its first session.
const ROTATION: {f1: MuscleGroup[]; f2: MuscleGroup[]}[] = [
  {f1: ['chest', 'back', 'quads'], f2: ['delts', 'triceps', 'hams']},
  {f1: ['delts', 'traps', 'hams'], f2: ['chest', 'biceps', 'calves']},
  {f1: ['triceps', 'biceps', 'calves'], f2: ['back', 'traps', 'quads']},
];
const ACCESSORY: MuscleGroup[] = ['adductors', 'abs', 'forearms', 'neck'];
// free-weight compounds stop at 0-1 RIR: failure there costs too much fatigue. Machines and isolations may reach 0.
const FREE_WEIGHT = ['bar', 'db', 'smith'];
const AHEAD = 3;
/** weeks in a generated block: an easy week, then build weeks */
export const LEN = 12;

function computeBlocks(): Block[] {
  const legacy = store.cfg.legacy;
  const m4 = {...M4, len: store.cfg.m4len || M4.len};
  const out: Block[] = legacy ? [m4] : [];
  let start = legacy ? (m4.len - m4.startMicro + 1) * 4 : 0;
  const done = doneList().length;
  for (let k = 0; k < 40; k++) {
    const r = ROTATION[k % ROTATION.length],
      id = 'a' + (k + 1);
    const tpl: Templates = store.cfg.frozen?.[id] || autoTpl(r.f1, r.f2, out.at(-1)?.tpl);
    out.push({
      id,
      name: 'Mesocycle ' + ((legacy ? 5 : 1) + k),
      gen: 1,
      len: LEN,
      f1: r.f1,
      f2: r.f2,
      start,
      startMicro: 1,
      tpl,
    });
    if (start > done && out.filter((b) => b.start > done).length >= AHEAD) break;
    start += LEN * 4;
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
export const microOf = (b: Block, n: number) => (b.startMicro || 1) + Math.floor((n - b.start) / 4);
export const microNo = () => microOf(curBlock(), doneList().length);
/** the last session number in a block */
export const blockEnd = (b: Block) => b.start + (b.len - b.startMicro + 1) * 4 - 1;

/* generated blocks: sets + per-set RIR from microcycle */
export interface Phase {
  /** easy first week */
  acc?: 1;
  /** progress through the build weeks, 0..1 */
  p?: number;
}
export function phase(b: Block, m: number): Phase {
  if (m <= 1) return {acc: 1};
  return {p: b.len > 2 ? Math.min(1, (m - 2) / (b.len - 2)) : 1};
}
function setsAndRir(b: Block, m: number, ex: string, extra = 0) {
  const ph = phase(b, m),
    p = ph.p ?? 0,
    e = EX[ex],
    focus = b.f1?.includes(e.g) ? 1 : b.f2?.includes(e.g) ? 2 : 0;
  // an exercise does 1 or 2 sets a day: primary focus gets 2 from the first build week, secondary from 40% of the
  // block, the rest for its last quarter; accessories stay at 1
  const n =
    ph.acc || ACCESSORY.includes(e.g)
      ? 1
      : Math.min(2, extra + (focus === 1 || (focus === 2 && p >= 0.4) || p >= 0.75 ? 2 : 1));
  const capped = e.c && FREE_WEIGHT.includes(e.eq);
  const rir = [...Array(n)].map((_, k) => {
    if (ph.acc) return 2;
    const top = 1 + Math.round(p * 3);
    let v = LADDER[Math.max(0, top - Math.min(1, n - 1 - k))];
    if (k === 0 && n > 1) v = Math.max(v, 1);
    return capped ? Math.max(v, 0.5) : v;
  });
  return {n, rir};
}
// reps: 4-6 for everything except neck and core, which stay at 8-12 (never that heavy)
export const REPS = (ex: string | null | undefined): [number, number] | null =>
  !ex || !EX[ex] ? null : EX[ex].g === 'neck' || EX[ex].g === 'abs' ? [8, 12] : [4, 6];
// rest after a set: leg presses and the hack squat (the most demanding lifts) 5 min, unilateral work 1 min
// (also between its two sides), everything else 2:30
const LONG_REST_EXERCISES = new Set(['legpress', 'legpressM', 'plateLP', 'hack']);
export const LONG_REST_SECONDS = 300,
  UNILATERAL_REST_SECONDS = 60,
  REST_SECONDS = 150;
const restAfter = (ex: string | null | undefined, sides: Slot['sides']) =>
  ex && LONG_REST_EXERCISES.has(ex)
    ? LONG_REST_SECONDS
    : sides || (ex && EX[ex]?.uni)
      ? UNILATERAL_REST_SECONDS
      : REST_SECONDS;
/** a session's slot with this week's sets, RIR targets, rep range and rest */
export function slotAt(s: Session | PlannedSession, i: number): PrescribedSlot {
  const sl = baseSlot(s, i);
  if (!sl) return sl;
  const ex = exAt(s, i),
    r = REPS(ex);
  return {...sl, rest: restAfter(ex, sl.sides), ...(r && {range: r})};
}
/** A planned workout, or one started since unilateral sets count per side. Older workouts keep the one set a side
    they were logged with. */
const unilateralSetsPerSide = (s: Session | PlannedSession) => {
  const stored = s as Partial<Session>;
  return !(stored.started || stored.done) || !!stored.unilateralSetsPerSide;
};
function baseSlot(s: Session | PlannedSession, i: number): Slot {
  const b = blockOf(s),
    sl = b.tpl[s.tpl].slots[i];
  if (!sl) return sl;
  const ex = exAt(s, i) || primaryExercise(sl),
    // each set is done once per side: Left, Right. A program slot marked sides already lists both.
    perSide = sl.sides ? !!b.gen : !!EX[ex]?.uni && unilateralSetsPerSide(s);
  let {sets, rir} = sl;
  if (b.gen) {
    const slots = b.tpl[s.tpl].slots,
      // no adductor machine: the leg press takes its set instead
      noAdductor = sl.role === 'quadC' && slots.some((x, j) => x.role === 'add' && !exAt(s, j));
    ({n: sets, rir} = setsAndRir(b, s.micro || microOf(b, doneList().length), ex, +noAdductor));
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
    return {b, a: at(b.start), z: end, dead: i < bl.length - 1 && end ? [add(end, 1), add(end, DEAD)] : null};
  });
}

/** a planned workout as a session, n workouts after the next one, for showing its exercises and targets */
export function preview(x: PlannedSession, n = 0): Session {
  const d = doneList().length + n,
    b = blockAt(d);
  return {id: 'preview', ...x, log: {}, blk: b.id, micro: microOf(b, d)};
}
