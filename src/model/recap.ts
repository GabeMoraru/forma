/* Looking back: last week and each finished block. All derived from the log. */
import {add, daysBetween, monday} from '../lib/dates.ts';
import {today} from '../lib/clock.svelte.ts';
import {bestsOf, sessionBests, type PersonalBest} from './bests.ts';
import {exerciseOfStation, stationKey} from './keys.ts';
import {muscleSets, totalSets, type MuscleSets} from './muscles.ts';
import {blockEnd, blocks} from './plan.svelte.ts';
import {loggedEverySet, weeks, type Week} from './points.svelte.ts';
import {DELOAD_DAYS} from './program.ts';
import {exHistory, strengthTrendPercent, type HistoryEntry} from './progression.svelte.ts';
import {slotsOf} from './select.svelte.ts';
import {doneList, totalLogged, workoutMinutes} from './store.svelte.ts';
import type {Block, DateKey, MuscleGroup, Session} from './types.ts';

export interface WeekRecap {
  week: Week;
  /** the streak before it */
  streakBefore: number;
  workouts: number;
  sets: number;
  muscles: Map<MuscleGroup, MuscleSets>;
  bests: PersonalBest[];
  /** every set of every workout logged */
  everySet: boolean;
}
/** Last week, or null with no workout in it. */
export function weekRecap(): WeekRecap | null {
  const lastMonday = add(monday(today()), -7),
    all = weeks(),
    at = all.findIndex((w) => w.monday === lastMonday),
    sessions = doneList().filter((s) => monday(s.date) === lastMonday && totalLogged(s));
  if (at < 0 || !sessions.length) return null;
  const muscles = muscleSets(sessions);
  return {
    week: all[at],
    streakBefore: all[at - 1]?.streak ?? 0,
    workouts: sessions.length,
    sets: totalSets(muscles),
    muscles,
    bests: bestsOf(sessions),
    everySet: sessions.every(loggedEverySet),
  };
}

const sessionsOf = (b: Block) => doneList().slice(b.start, blockEnd(b) + 1);
/** the finished blocks with something logged, newest first */
export const finishedBlocks = (): Block[] =>
  blocks()
    .filter((b) => blockEnd(b) < doneList().length && sessionsOf(b).some(totalLogged))
    .reverse();
/** the block just finished, from its last workout through the off week after it */
export function blockJustFinished(): Block | null {
  const [last] = finishedBlocks(),
    end = doneList().at(-1);
  return last && end && blockEnd(last) === doneList().length - 1 && daysBetween(end.date, today()) <= DELOAD_DAYS
    ? last
    : null;
}

export interface StrengthGain {
  exercise: string;
  percent: number;
  history: HistoryEntry[];
}
/** days logged at a station in a block before its change in strength says something */
const STRENGTH_MIN_DAYS = 4;
export interface BlockRecap {
  block: Block;
  from: DateKey;
  to: DateKey;
  workouts: number;
  hours: number;
  sets: number;
  bests: number;
  muscles: Map<MuscleGroup, MuscleSets>;
  /** its calendar weeks */
  weeks: Week[];
  /** strength at each exercise's station over the block, most gained first; never a loss */
  gains: StrengthGain[];
  /** the block after it */
  next: Block | undefined;
}
export function blockRecap(blockId: string): BlockRecap {
  const all = blocks(),
    index = all.findIndex((b) => b.id === blockId),
    block = all[index];
  if (!block) throw new Error('No block "' + blockId + '"');
  const sessions = sessionsOf(block),
    ids = new Set(sessions.map((s) => s.id)),
    from = sessions[0].date,
    to = sessions[sessions.length - 1].date,
    muscles = muscleSets(sessions),
    gains = new Map<string, StrengthGain>();
  for (const station of new Set(sessions.flatMap((s) => slotsOf(s).map(({ex}) => stationKey(ex, s.gym))))) {
    const history = exHistory(station).filter((day) => day.sid && ids.has(day.sid)),
      percent = history.length < STRENGTH_MIN_DAYS ? null : strengthTrendPercent(history),
      exercise = exerciseOfStation(station);
    if (percent !== null && percent >= 0 && percent >= (gains.get(exercise)?.percent ?? 0))
      gains.set(exercise, {exercise, percent, history});
  }
  return {
    block,
    from,
    to,
    workouts: sessions.length,
    hours: Math.round(sessions.reduce((sum, s) => sum + (workoutMinutes(s) ?? 0), 0) / 60),
    sets: totalSets(muscles),
    bests: countBests(sessions),
    muscles,
    weeks: weeks().filter((w) => w.monday >= monday(from) && w.monday <= to),
    gains: [...gains.values()].sort((a, b) => b.percent - a.percent),
    next: all[index + 1],
  };
}
const countBests = (sessions: Session[]) => sessions.reduce((sum, s) => sum + sessionBests(s).length, 0);
/** what Today's card says of a finished block */
export const blockTotals = (b: Block) => ({workouts: sessionsOf(b).length, bests: countBests(sessionsOf(b))});
