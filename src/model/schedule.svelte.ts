/* The planner: which permitted days the next workouts land on. */
import {today} from '../lib/clock.svelte.ts';
import {add, dow, monday, weekdayAndDayOfMonth, WEEKDAYS} from '../lib/dates.ts';
import {DELOAD_DAYS, LAYOFF_LOADS, MAX_TRAINING_DAYS_IN_A_ROW, MAX_TRAINING_DAYS_PER_WEEK, ORDER} from './program.ts';
import {blockEnd, blocks, curBlock, microNo, preview, timeline, workoutName} from './plan.svelte.ts';
import {comeback, daysToKeepStreak, isDeadDay, points, POINTS} from './points.svelte.ts';
import {currentAbsence} from './progression.svelte.ts';
import {countSets} from './select.svelte.ts';
import {dayMode, doneList, gymFor, inBreak, isLiftDay, liveSession, nextTpl, store, trainedOn} from './store.svelte.ts';
import type {Config, DateKey, PlanMarks, PlannedSession, Session, TemplateId} from './types.ts';

// day modes: pref = lift; rest and off = no workout unless the date is turned on (cfg.on)
const allowed = (d: DateKey, marks: PlanMarks) => !marks.skip[d] && !isDeadDay(d) && isLiftDay(d, marks);

/** how far ahead the planner looks for a workout's day (a long holiday or a one-day week can leave weeks empty) */
const SEARCH_DAYS = 366;

function computePlan(n: number, marks: PlanMarks = store.cfg): (Session | PlannedSession)[] {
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
    // started before flying west: the next ones follow it
    if (live.date > cur) cur = live.date;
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
      if (!allowed(d, marks) || trained.has(d)) continue;
      const forced = !!marks.on[d]; // a forced date ignores the days-a-week limit, never the in-a-row one
      // forced dates still ahead (earlier unplaced ones could not be placed) count as workouts, so others shift around them
      const ahead = (x: DateKey) =>
        x > d && !!marks.on[x] && allowed(x, marks) && !trained.has(x) && !(lastOfBlock && x <= add(d, DELOAD_DAYS));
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
    t = store.cfg.chosenWorkouts?.[nd + k] ?? t;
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
    if (!hasExercisesCache.has(cacheKey)) hasExercisesCache.set(cacheKey, countSets(session) > 0);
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

/** Workouts the planner passed over before `nextTemplate` (none of their exercises fit the gym; the queue moved on):
    the queue from the one due (`nextTpl()`) up to it. */
export function passedOverTemplates(nextTemplate: TemplateId): TemplateId[] {
  const passedOver: TemplateId[] = [];
  let tpl = nextTpl();
  for (let step = 0; step < ORDER.length && tpl !== nextTemplate; step++) {
    passedOver.push(tpl);
    tpl = ORDER[(ORDER.indexOf(tpl) + 1) % ORDER.length];
  }
  return passedOver;
}

/* ---------- changing the plan: each change is a set of marks, tried on the planner before it is saved ---------- */
/** the plan these marks would make, a few workouts past the date `through` */
function planWith(marks: PlanMarks, through: DateKey) {
  // one more than now for a day turned on, two to see what follows
  return computePlan(planned.filter((x) => x.date <= through).length + 3, marks);
}
const without = <Value>(dates: Record<DateKey, Value>, d: DateKey) => {
  const rest = {...dates};
  delete rest[d];
  return rest;
};
/** what the user has marked now */
const savedMarks = (): PlanMarks => ({skip: store.cfg.skip, on: store.cfg.on, breaks: store.cfg.breaks});
/** the day skipped: a lift day is marked, an extra day simply goes */
export const skipMarks = (d: DateKey): PlanMarks => ({
  ...savedMarks(),
  on: without(store.cfg.on, d),
  skip: dayMode(d) === 'pref' ? {...store.cfg.skip, [d]: 1} : without(store.cfg.skip, d),
});
/** the day as the usual week has it */
export const clearedMarks = (d: DateKey): PlanMarks => ({
  ...savedMarks(),
  on: without(store.cfg.on, d),
  skip: without(store.cfg.skip, d),
});
const trainMarks = (d: DateKey): PlanMarks => ({...clearedMarks(d), on: {...store.cfg.on, [d]: 1}});
/** Marks that put a workout on a free day, or why it can't have one. */
export function marksToTrainOn(d: DateKey): PlanMarks | string {
  if (d > (lastPlannedDate() ?? d)) return 'Too far ahead to plan';
  const marks = trainMarks(d);
  return planWith(marks, d).some((x) => x.date === d)
    ? marks
    : `That would be ${MAX_TRAINING_DAYS_IN_A_ROW + 1} days in a row`;
}
/** a workout's place in the queue ahead (0 = the next one), by its date */
const placeOf = (d: DateKey) => planned.findIndex((x) => x.date === d);
/** Marks that move the workout of `from` to `to`; null when it can't land there (the queue keeps its order). */
export function marksToMove(from: DateKey, to: DateKey): PlanMarks | null {
  const place = placeOf(from),
    skipped = skipMarks(from),
    lands = (marks: PlanMarks) => {
      const x = planWith(marks, to > from ? to : from)[place];
      return x?.date === to && x.tpl === planned[place].tpl;
    };
  if (lands(skipped)) return skipped;
  const forced = {...skipped, skip: without(skipped.skip, to), on: {...skipped.on, [to]: 1 as const}};
  return lands(forced) ? forced : null;
}
/** the workouts a planned day can hold instead of its own: those with exercises at its gym */
export function otherWorkoutsFor(d: DateKey): Session[] {
  const place = placeOf(d),
    now = planned[place];
  if (!now) return [];
  return ORDER.filter((tpl) => tpl !== now.tpl)
    .map((tpl) => preview({tpl, date: d, gym: now.gym}, place))
    .filter((x) => countSets(x) > 0);
}
/** how far a workout can move, in days either way */
const MOVE_DAYS = 7;
/** the days the workout of `from` can move to */
export function daysToMoveTo(from: DateKey): DateKey[] {
  const out: DateKey[] = [],
    place = placeOf(from),
    // between its neighbors in the queue; past the next one, the workouts after it shift
    earliest = place ? add(planned[place - 1].date, 1) : today();
  for (let i = -MOVE_DAYS; i <= MOVE_DAYS; i++) {
    const d = add(from, i);
    if (d !== from && d >= earliest && d >= today() && !trainedOn(d) && marksToMove(from, d)) out.push(d);
  }
  return out;
}
/** where the workout of a day lands under these marks, or null when none does */
export const landsOn = (d: DateKey, marks: PlanMarks): DateKey | null =>
  computePlan(placeOf(d) + 1, marks)[placeOf(d)]?.date ?? null;

/** the workout a day would hold under these marks, and where it is planned now (null when none, or it is nowhere) */
export function workoutWith(d: DateKey, marks: PlanMarks): {name: string; nowOn: DateKey} | null {
  const would = planWith(marks, d),
    place = would.findIndex((x) => x.date === d);
  return place < 0 || !planned[place] ? null : {name: workoutName(would[place]), nowOn: planned[place].date};
}

/** training days the week of `date` can reach: finished ones and the planned ones these marks leave */
function reachableDays(date: DateKey, marks: PlanMarks) {
  const week = monday(date),
    days = new Set(
      [...doneList(), ...planWith(marks, add(week, 6))].map((x) => x.date).filter((d) => monday(d) === week),
    );
  return days.size;
}
const keepsStreak = (date: DateKey, marks: PlanMarks) => reachableDays(date, marks) >= daysToKeepStreak(date, marks);
/** What these marks would do to the streak in the week of `date`: 'safe' (also when it was lost already), 'saver' (it
    takes the streak saver) or 'lost'. */
export function streakOutcome(date: DateKey, marks: PlanMarks): 'safe' | 'saver' | 'lost' {
  const {streak, saver} = points();
  if (!streak || keepsStreak(date, marks) || !keepsStreak(date, store.cfg)) return 'safe';
  return saver && reachableDays(date, marks) ? 'saver' : 'lost';
}

/* ---------- time off ---------- */
/** the longest time off, in days */
export const MAX_BREAK_DAYS = 28;
/** the time off under way or ahead (one at a time) */
export const currentBreak = () => store.cfg.breaks?.find(({to}) => to >= today());
/** the first day time off can start: today, or tomorrow once today is trained */
export const firstBreakDay = () => (trainedOn(today()) ? add(today(), 1) : today());
/** Marks with time off from `from`, back on `back`, or why that can't be. */
export function marksForBreak(from: DateKey, back: DateKey): PlanMarks | string {
  if (!from || !back) return 'Pick both days';
  if (from < firstBreakDay()) return from < today() ? 'Time off can’t start in the past' : 'Today is trained already';
  if (back <= from) return 'Pick a later day to come back';
  if (back > add(from, MAX_BREAK_DAYS)) return `At most ${MAX_BREAK_DAYS} days`;
  const past = (store.cfg.breaks ?? []).filter(({to}) => to < today());
  return {...savedMarks(), breaks: [...past, {from, to: add(back, -1)}]};
}
/** the first workout after a day, under these marks */
export const firstWorkoutAfter = (d: DateKey, marks: PlanMarks) => planWith(marks, d).find((x) => x.date > d);
/** time off leaves the streak alone: this week can still keep it */
export const streakSafeWith = (from: DateKey, marks: PlanMarks) => points().streak > 0 && keepsStreak(from, marks);

/* ---------- a missed workout, and coming back ---------- */
/** The next planned workout, to keep in cfg.due; null when what is kept still holds. One whose day has passed stays
    until a workout is finished, or that day turns out skipped or time off. */
export function nextDue(): NonNullable<Config['due']> | null {
  const kept = store.cfg.due,
    n = doneList().length,
    next = planned[0];
  if (!next || liveSession() || (kept && missedWorkout())) return null;
  return kept?.date === next.date && kept.tpl === next.tpl && kept.n === n ? null : {date: next.date, tpl: next.tpl, n};
}
/** the workout whose day passed without it, while nothing has been finished since */
export function missedWorkout(): {date: DateKey; tpl: TemplateId} | null {
  const {due, skip} = store.cfg;
  if (!due || due.date >= today() || due.n !== doneList().length || liveSession()) return null;
  return skip[due.date] || inBreak(due.date) ? null : due;
}
/** where a missed workout went, or what is next when another one took its place */
export const afterMissed = (missed: {tpl: TemplateId}, next: Session | PlannedSession) =>
  `${next.tpl === missed.tpl ? 'It moved to' : `${workoutName(next)} is next,`} ${next.date === today() ? 'today' : weekdayAndDayOfMonth(next.date)}.`;
/** the first free day left this week that, trained, still reaches the week's target (what is left of it after time off
    and announced skips); null when none does or none is needed */
export function catchUpDay(): DateKey | null {
  const {excused: target} = points().week,
    sunday = add(monday(today()), 6);
  if (reachableDays(today(), store.cfg) >= target) return null;
  for (let d = today(); d <= sunday; d = add(d, 1)) {
    if (trainedOn(d) || store.cfg.skip[d] || placeOf(d) >= 0) continue;
    const marks = marksToTrainOn(d);
    if (typeof marks !== 'string' && reachableDays(d, marks) >= target) return d;
  }
  return null;
}
/** days without a workout after which Today welcomes you back */
export const WELCOME_BACK_AFTER_DAYS = LAYOFF_LOADS[0].afterDays;
/** Today's line about the plan: a workout missed this week and how to catch up, or coming back after missed weeks or a
    long absence. `add`: a day to offer. */
export function planNote(): {text: string; add?: DateKey} | null {
  const next = planned[0],
    last = doneList().at(-1);
  if (!next || liveSession() || trainedOn(today()) || inBreak(today())) return null;
  const missed = missedWorkout(),
    back = comeback(),
    bonus = `earns +${POINTS.comeback} XP`;
  if ((last && last.date <= add(today(), -WELCOME_BACK_AFTER_DAYS)) || (back && back.weeksMissed > 1)) {
    const parts = [`Welcome back. ${workoutName(next)} is ready.`];
    const lighterPercent = currentAbsence()?.lighterPercent;
    if (lighterPercent) parts.push(`Targets start about ${lighterPercent}% lighter.`);
    if (back)
      parts.push(back.streakEnded ? `Fresh streak, and your first workout ${bonus}.` : `Your first workout ${bonus}.`);
    return {text: parts.join(' ')};
  }
  if (missed && missed.date >= monday(today())) {
    const name = workoutName(missed),
      day = missed.date === add(today(), -1) ? 'yesterday' : WEEKDAYS[dow(missed.date)],
      catchUp = catchUpDay(),
      {excused, target} = points().week,
      saves = excused < target;
    if (catchUp === today())
      return {text: `${name} was due ${day}. Train today to ${saves ? 'save the week' : 'stay on target'}.`};
    if (catchUp)
      return {
        text: `${name} was due ${day}. One more day ${saves ? 'saves the week' : 'keeps you on target'}.`,
        add: catchUp,
      };
    return {text: `${name} was due ${day}. ${afterMissed(missed, next)}`};
  }
  return back && {text: `${back.streakEnded ? 'New week, fresh streak' : 'New week'}. Your next workout ${bonus}.`};
}
/** training days in a row right before a date */
export function daysInARowBefore(d: DateKey): number {
  let run = 0;
  while (trainedOn(add(d, -run - 1))) run++;
  return run;
}

/* ---------- a calendar day ---------- */
/** the last day the plan reaches: the calendar ends in its month */
export const lastPlannedDate = () => planned.at(-1)?.date;
const plannedByDate = $derived.by(() => {
  const out = new Map<DateKey, number>();
  planned.forEach((x, place) => {
    if (!out.has(x.date)) out.set(x.date, place);
  });
  return out;
});
const doneByDate = $derived.by(() => {
  const out = new Map<DateKey, Session>();
  for (const x of doneList()) if (!out.has(x.date)) out.set(x.date, x);
  return out;
});
// deload days: after each finished block (points.svelte.ts) and after each block still to come (timeline)
const upcomingDeloadDays = $derived.by(() => {
  const out = new Set<DateKey>();
  for (const {dead} of timeline()) if (dead) for (let d = dead[0]; d <= dead[1]; d = add(d, 1)) out.add(d);
  return out;
});
/** done: a workout finished that day; workout: the open or a planned one; missed: its workout was due and not done (the
    latest one, until the next workout is finished); break: time off; skipped: that date only (cfg.skip); deload: the
    dead week between blocks; liftDay: a lift day the planner left empty; rest: none of these */
export type DayStatusKind = 'done' | 'workout' | 'missed' | 'break' | 'skipped' | 'deload' | 'liftDay' | 'rest';
export interface DayStatus {
  kind: DayStatusKind;
  /** the finished, open or planned workout of that day */
  session?: Session | PlannedSession;
  /** that workout is the open one (liveSession) */
  open: boolean;
  /** a planned workout: how many come before it, finished ones included. It keeps this number when it moves. */
  number?: number;
}
/** What a date holds, first match wins, in the order of DayStatusKind. Schedule's calendar and the Progress sheet's week both read it. */
export function dayStatus(d: DateKey): DayStatus {
  const done = doneByDate.get(d);
  if (done) return {kind: 'done', session: done, open: false};
  const live = liveSession();
  if (live?.date === d) return {kind: 'workout', session: live, open: true};
  const place = plannedByDate.get(d);
  if (place !== undefined)
    return {kind: 'workout', session: planned[place], open: false, number: doneList().length + place};
  const kind: DayStatusKind =
    missedWorkout()?.date === d
      ? 'missed'
      : inBreak(d)
        ? 'break'
        : store.cfg.skip[d]
          ? 'skipped'
          : isOffWeekDay(d)
            ? 'deload'
            : dayMode(d) === 'pref' || store.cfg.on[d]
              ? 'liftDay'
              : 'rest';
  return {kind, open: false};
}
const isOffWeekDay = (d: DateKey) => isDeadDay(d) || upcomingDeloadDays.has(d);
/** the off week a date is in: its last day and the block that follows (null: none) */
export function offWeekOf(d: DateKey): {until: DateKey; blockName: string} | null {
  if (!isOffWeekDay(d)) return null;
  let until = d;
  while (isOffWeekDay(add(until, 1))) until = add(until, 1);
  const ahead = timeline(),
    before = ahead.findIndex(({dead}) => dead && dead[0] <= d && d <= dead[1]);
  return {until, blockName: (ahead[before + 1]?.b ?? curBlock()).name};
}
