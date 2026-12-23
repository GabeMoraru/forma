/* Personal bests: a set that beats every earlier day at its station. Derived from the log, never saved, never shared. */
import {logKey, stationKey} from './keys.ts';
import {isEasyWeek} from './plan.svelte.ts';
import {BEST_MIN_EARLIER_DAYS, SAME_STRENGTH_MARGIN} from './program.ts';
import {exHistory, strength} from './progression.svelte.ts';
import {exAt, slotsOf} from './select.svelte.ts';
import {isVisit} from './store.svelte.ts';
import type {Session, SetEntry} from './types.ts';

export interface PersonalBest {
  exercise: string;
  slotIndex: number;
  setIndex: number;
  entry: SetEntry;
  /** the best before this session */
  previous: SetEntry;
  /** the share it went up by (0.05 = 5%): by score, or by reps at bodyweight */
  gain: number;
}

/** reps completed: a failed rep (Fail) isn't one */
const fullReps = (x: SetEntry) => x.reps + Math.min(0, x.rir);
/** load and reps only: with RIR in it, logging more reps left than there were would make a best */
const score = (x: SetEntry) => strength(x.load, fullReps(x), 0);
const higher = (a: SetEntry, b: SetEntry) => ((score(b) - score(a) || fullReps(b) - fullReps(a)) > 0 ? b : a);

/** the set to beat at an exercise's station: the best of the days before this session. Null where bests don't count:
    a one-off gym, an easy week, or too few earlier days. Both sides of a unilateral exercise share one best. */
function setToBeat(s: Session, exercise: string): SetEntry | null {
  if (isVisit(s.gym) || isEasyWeek(s)) return null;
  const earlier = exHistory(stationKey(exercise, s.gym), s.id).filter((day) => day.date < s.date);
  if (new Set(earlier.map((day) => day.date)).size < BEST_MIN_EARLIER_DAYS) return null;
  return earlier.flatMap((day) => day.sets).reduce(higher);
}
/** the share by which a set beats `previous`, or null. Weight added to a bodyweight exercise has no ratio: no best
    until a day with weight is there to beat. */
function gainOver(previous: SetEntry, x: SetEntry): number | null {
  if (x.rir < 0) return null;
  if (!x.load)
    return !previous.load && x.reps > fullReps(previous) ? x.reps / Math.max(1, fullReps(previous)) - 1 : null;
  const gain = score(x) / score(previous) - 1;
  return previous.load && gain > SAME_STRENGTH_MARGIN ? gain : null;
}
/** a slot's logged sets that beat every earlier day, in set order */
function bestsInSlot(s: Session, slotIndex: number): PersonalBest[] {
  const exercise = exAt(s, slotIndex),
    previous = exercise ? setToBeat(s, exercise) : null;
  if (!previous) return [];
  return (s.log[logKey(s.tpl, slotIndex)] ?? []).flatMap((entry, setIndex) => {
    const gain = entry ? gainOver(previous, entry) : null;
    return entry && gain !== null ? [{exercise, slotIndex, setIndex, entry, previous, gain}] : [];
  });
}
/** The best a logged set is, or null. Once per exercise per workout: only its first set that beats the earlier days. */
export const personalBest = (s: Session, slotIndex: number, setIndex: number): PersonalBest | null => {
  const first = bestsInSlot(s, slotIndex)[0];
  return first?.setIndex === setIndex ? first : null;
};
/** A session's bests, one per exercise (its top set), largest gain first. */
export const sessionBests = (s: Session): PersonalBest[] =>
  slotsOf(s)
    .flatMap(({i}) =>
      bestsInSlot(s, i)
        .sort((a, b) => b.gain - a.gain)
        .slice(0, 1),
    )
    .sort((a, b) => b.gain - a.gain);
/** Several sessions' bests, one per exercise, largest gain first. */
export function bestsOf(sessions: Session[]): PersonalBest[] {
  const top = new Map<string, PersonalBest>();
  for (const best of sessions.flatMap(sessionBests).sort((a, b) => b.gain - a.gain))
    if (!top.has(best.exercise)) top.set(best.exercise, best);
  return [...top.values()];
}
