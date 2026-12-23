/* The sheets a date opens: what it holds and what can change there, a finished workout, time off. */
import {openSheet, type SheetArrival} from '../../app/sheet.svelte.ts';
import {nice} from '../../lib/dates.ts';
import {workoutName} from '../../model/plan.svelte.ts';
import {dayStatus} from '../../model/schedule.svelte.ts';
import {store} from '../../model/store.svelte.ts';
import type {DateKey} from '../../model/types.ts';
import {loadLazySheet, loadMoreSheets} from './lazy.ts';

/** a finished workout: its exercises and every set */
export async function openWorkout(sessionId: string) {
  const s = store.sess[sessionId];
  if (!s) throw new Error('openWorkout: no session ' + sessionId);
  const title = `${workoutName(s)} · ${nice(s.date)}`,
    {WorkoutSheet} = await loadLazySheet(title, loadMoreSheets);
  return openSheet(title, WorkoutSheet, {session: s});
}
/** a date of the calendar: a finished workout opens itself, any other day what is planned there and its changes */
export async function openDay(date: DateKey, arrival: SheetArrival = 'forward') {
  const {kind, session} = dayStatus(date);
  if (kind === 'done' && session?.id && store.sess[session.id]) return openWorkout(session.id);
  const {DaySheet} = await loadLazySheet(nice(date), loadMoreSheets);
  return openSheet(nice(date), DaySheet, {date}, {arrival});
}
export async function openTimeOff() {
  const {TimeOffSheet} = await loadLazySheet('Time off', loadMoreSheets);
  return openSheet('Time off', TimeOffSheet, {});
}
