/* Direct sets per muscle group: done, and planned for a week. */
import {add} from '../lib/dates.ts';
import {EX} from './catalog.ts';
import {slotIndexOfLogKey, templateOfLogKey} from './keys.ts';
import {preview, slotAt} from './plan.svelte.ts';
import {plan} from './schedule.svelte.ts';
import {exerciseOfLoggedSlot, slotsOf} from './select.svelte.ts';
import {roundOfSet, setsPerSide} from './sets.ts';
import {doneList} from './store.svelte.ts';
import type {DateKey, MuscleGroup, Session} from './types.ts';

export interface MuscleSets {
  sets: number;
  /** exercise id -> its share of `sets` */
  exercises: Map<string, number>;
}
/** Logged sets per muscle trained directly (its exercise's group); a Left and Right pair is one set. */
export function muscleSets(sessions: Session[]): Map<MuscleGroup, MuscleSets> {
  const out = new Map<MuscleGroup, MuscleSets>();
  for (const s of sessions)
    for (const [key, entries] of Object.entries(s.log)) {
      const tpl = templateOfLogKey(key),
        slotIndex = slotIndexOfLogKey(key),
        exercise = exerciseOfLoggedSlot(s, tpl, slotIndex);
      if (!exercise || !EX[exercise]) continue;
      const perSide = !!slotAt({...s, tpl}, slotIndex)?.sides,
        sets = new Set(entries.flatMap((x, k) => (x ? [perSide ? roundOfSet(k) : k] : []))).size;
      if (!sets) continue;
      const muscle = EX[exercise].g,
        total = out.get(muscle) ?? {sets: 0, exercises: new Map<string, number>()};
      total.sets += sets;
      total.exercises.set(exercise, (total.exercises.get(exercise) ?? 0) + sets);
      out.set(muscle, total);
    }
  return out;
}
export const totalSets = (muscles: Map<MuscleGroup, MuscleSets>) =>
  [...muscles.values()].reduce((sum, {sets}) => sum + sets, 0);
/** How lit each trained muscle is on the body map (0-1): its sets against the most trained one's. */
export function muscleHeat(muscles: Map<MuscleGroup, MuscleSets>): Partial<Record<MuscleGroup, number>> {
  const most = Math.max(...[...muscles.values()].map(({sets}) => sets));
  return Object.fromEntries([...muscles].map(([muscle, {sets}]) => [muscle, 0.4 + (0.6 * sets) / most]));
}
/** A calendar week's sets per muscle: `done`, and `planned` over its finished, open and still to come workouts. An
    optional exercise is planned only as far as it was done, so skipping it never looks like a gap. */
export function weekMuscleSets(mondayDate: DateKey): Map<MuscleGroup, {done: number; planned: number}> {
  const inWeek = (s: {date: DateKey}) => s.date >= mondayDate && s.date < add(mondayDate, 7),
    ahead = plan(7)
      // the open workout is a session already; `preview` would drop its log
      .map((x, n) => ('started' in x ? x : preview(x, n)))
      .filter(inWeek),
    sessions = [...doneList().filter((s) => inWeek(s) && Object.keys(s.log).length), ...ahead],
    out = new Map<MuscleGroup, {done: number; planned: number}>(),
    of = (muscle: MuscleGroup) => {
      if (!out.has(muscle)) out.set(muscle, {done: 0, planned: 0});
      return out.get(muscle)!;
    };
  for (const s of sessions)
    for (const {sl, ex} of slotsOf(s)) if (!sl.optional) of(EX[ex].g).planned += setsPerSide(sl);
  for (const [muscle, {sets}] of muscleSets(sessions)) {
    const total = of(muscle);
    total.done = sets;
    total.planned = Math.max(total.planned, sets);
  }
  return out;
}
