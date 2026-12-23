/* You and your friends, week by week, from shared profiles alone: this week's board, weeks together, workouts to cheer.
   Pure functions; `week` is the Monday of this week. */
import {add, daysBetween} from '../lib/dates.ts';
import type {Week} from '../model/points.svelte.ts';
import type {SharedProfile} from '../services/social.ts';
import type {DateKey} from '../model/types.ts';

/** finished weeks a profile shares at most: a year */
export const MAX_SHARED_WEEKS = 52;
/** The finished weeks since the last missed one, newest last: h = on target, k = kept (excused, saved, no target). A
    missed week is never shared: the letters just start after it. `weeks` ends with the one still running. */
export function weeksSinceMissed(weeks: Week[]): string {
  const finished = weeks.slice(0, -1),
    lastMissed = finished.findLastIndex((w) => w.result === 'missed');
  return finished
    .slice(lastMissed + 1)
    .slice(-MAX_SHARED_WEEKS)
    .map((w) => (w.result === 'hit' ? 'h' : 'k'))
    .join('');
}

/** what a profile tells about one week; unknown: still running, or after their last share; ended: missed, or too long ago */
function weekOf(profile: SharedProfile, week: DateKey): 'h' | 'k' | 'unknown' | 'ended' {
  const weeksBack = Math.round(daysBetween(week, profile.week.monday) / 7);
  if (weeksBack < 0) return 'unknown';
  if (weeksBack > 0) return (profile.weeks?.at(-weeksBack) as 'h' | 'k' | undefined) ?? 'ended';
  const {done, target} = profile.week;
  return !target ? 'k' : done >= target ? 'h' : 'unknown';
}
/** Weeks in a row in which both reached their own target. Kept weeks and ones not known yet pass by; 0 when either's
    app is too old to share its weeks, or a whole week went by without a share. */
export function weeksTogether(mine: SharedProfile, theirs: SharedProfile | null, week: DateKey): number {
  if (!theirs || theirs.weeks === undefined || Math.abs(daysBetween(theirs.week.monday, week)) > 7) return 0;
  let together = 0;
  for (let monday = week; ; monday = add(monday, -7)) {
    const both = [weekOf(mine, monday), weekOf(theirs, monday)];
    if (both.includes('ended')) return together;
    if (both.every((result) => result === 'h')) together++;
  }
}
export const reachedTarget = (profile: SharedProfile | null, week: DateKey) =>
  profile?.week.monday === week && weekOf(profile, week) === 'h';

/** how someone's week stands, in the order the board lists them */
const STANDINGS = ['started', 'notStarted', 'resting', 'noNews', 'notSharing'] as const;
export type Standing = (typeof STANDINGS)[number];
function standingOf(profile: SharedProfile | null, week: DateKey): Standing {
  if (!profile) return 'notSharing';
  if (profile.week.monday !== week) return 'noNews';
  if (!profile.week.target) return 'resting';
  return profile.week.done ? 'started' : 'notStarted';
}
/** This week's board: ranked by the share of their own target each has done (more than it gains nothing), ties sharing a
    place. Only who has started has a place: nobody is ranked last for resting, or on a Monday. */
export function rankBoard<Entry extends {profile: SharedProfile | null; me: boolean}>(entries: Entry[], week: DateKey) {
  const ranked = entries
    .map((entry) => {
      const standing = standingOf(entry.profile, week),
        {done, target} = entry.profile?.week ?? {done: 0, target: 0};
      return {...entry, standing, shareDone: standing === 'started' ? Math.min(1, done / target) : 0};
    })
    .sort(
      (a, b) =>
        STANDINGS.indexOf(a.standing) - STANDINGS.indexOf(b.standing) || b.shareDone - a.shareDone || +b.me - +a.me,
    );
  const shares = [...new Set(ranked.map((entry) => entry.shareDone))];
  return ranked.map((entry) => ({
    ...entry,
    place: entry.standing === 'started' ? shares.indexOf(entry.shareDone) + 1 : null,
  }));
}

/** their latest workout, when it is at most `daysOld` days old */
export function latestWorkout(profile: SharedProfile | null, today: DateKey, daysOld: number) {
  const latest = profile?.recent[0];
  return latest && daysBetween(latest.date, today) <= daysOld ? latest : undefined;
}
