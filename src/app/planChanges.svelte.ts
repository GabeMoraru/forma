/* Changing the plan: skipping, moving, another workout, adding a day, time off, a date's gym. Each saves at once, says
   what it did and can be undone (ui.planChange). The rules live in model/schedule.svelte.ts. */
import {today} from '../lib/clock.svelte.ts';
import {add, shortDate, weekdayAndDayOfMonth} from '../lib/dates.ts';
import {plural} from '../lib/format.ts';
import {preview, workoutName} from '../model/plan.svelte.ts';
import {SKIPS_EXCUSED} from '../model/points.svelte.ts';
import {
  clearedMarks,
  currentBreak,
  dayStatus,
  marksForBreak,
  marksToMove,
  marksToTrainOn,
  plan,
  skipMarks,
  streakOutcome,
} from '../model/schedule.svelte.ts';
import {doneList, gymName, removeSess, saveCfg, saveSess, store, unloggedSessionToday} from '../model/store.svelte.ts';
import type {Config, DateKey, PlannedSession, PlanMarks, Session, TemplateId} from '../model/types.ts';
import {ui} from './ui.svelte.ts';

type PlanSettings = Partial<Pick<Config, 'skip' | 'on' | 'breaks' | 'gym' | 'chosenWorkouts'>>;
/** Saves changed settings and offers the undo; a workout opened today with nothing logged goes when `closeToday`. */
function change(settings: PlanSettings, describe: () => string, closeToday = false) {
  const before = $state.snapshot(
      Object.fromEntries(Object.keys(settings).map((key) => [key, store.cfg[key as keyof PlanSettings]])),
    ) as PlanSettings,
    unlogged = closeToday ? unloggedSessionToday() : undefined,
    // a plain copy: the store's own object goes with the removal
    removedWorkout = unlogged && ($state.snapshot(unlogged) as Session);
  if (removedWorkout) void removeSess(removedWorkout.id);
  save(settings);
  ui.planChange = {
    text: describe(),
    view: ui.view,
    date: today(),
    undo: () => {
      save(before);
      if (removedWorkout) {
        store.sess[removedWorkout.id] = removedWorkout;
        void saveSess(removedWorkout.id);
      }
      ui.planChange = null;
    },
  };
}
/** what this screen says about the last change to the plan */
export const shownPlanChange = () =>
  ui.planChange?.view === ui.view && ui.planChange.date === today() ? ui.planChange : null;
function save(settings: PlanSettings) {
  for (const [key, value] of Object.entries(settings))
    if (value === undefined) delete store.cfg[key as 'breaks'];
    else Object.assign(store.cfg, {[key]: value});
  void saveCfg();
}
const marksOnly = ({skip, on}: PlanMarks): PlanSettings => ({skip, on});
const nameOf = (x: Session | PlannedSession, place: number) => workoutName(preview(x as PlannedSession, place));

const STREAK_WARNING = {
  safe: '',
  saver: ' This uses your streak saver.',
  lost: ` This ends your streak: ${plural(SKIPS_EXCUSED, 'skip')} a week is excused.`,
};
/** what skipping a day costs the streak, as a sentence ('' when nothing) */
export const skipWarning = (d: DateKey) => STREAK_WARNING[streakOutcome(d, skipMarks(d))].trim();

/** The workout on a day goes elsewhere: says where it landed and whether the ones after it moved along. */
function moveWorkout(from: DateKey, marks: PlanMarks) {
  const before = plan(12).map((x) => x.date),
    place = before.indexOf(from),
    // past those: a workout months ahead
    warning = STREAK_WARNING[streakOutcome(from, marks)];
  change(
    marksOnly(marks),
    () => {
      const after = plan(12),
        moved = after[place];
      if (!moved) return 'It moved to the next free day.' + warning;
      const followed = after.slice(place + 1).some((x, i) => x.date !== before[place + 1 + i]);
      return (
        `${nameOf(moved, place)} moved to ${weekdayAndDayOfMonth(moved.date)}.` +
        (followed ? ' The rest follow in order.' : '') +
        warning
      );
    },
    from === today(),
  );
}
/** no workout that day; it and the ones after move on */
export const skipDay = (d: DateKey) => moveWorkout(d, skipMarks(d));
/** "Can't train today?" */
export const skipToday = () => skipDay(today());
export function moveDay(from: DateKey, to: DateKey) {
  const marks = marksToMove(from, to);
  if (!marks) throw new Error(`moveDay: ${from} can't move to ${to}`);
  moveWorkout(from, marks);
}
/** Another workout on a planned day: the one it replaces is skipped, and the queue carries on from the new one. */
export function changeWorkout(d: DateKey, tpl: TemplateId) {
  const {session: replaced, number = doneList().length} = dayStatus(d),
    place = number - doneList().length;
  if (!replaced) throw new Error(`changeWorkout: no workout on ${d}`);
  const nameAt = (workout: TemplateId) => workoutName(preview({tpl: workout, date: d, gym: replaced.gym}, place)),
    replacedName = nameAt(replaced.tpl);
  change(
    {chosenWorkouts: {...store.cfg.chosenWorkouts, [number]: tpl}},
    () => {
      const following = plan(place + 2)[place + 1];
      return (
        `${nameAt(tpl)} replaces ${replacedName}.` + (following ? ` ${nameOf(following, place + 1)} follows.` : '')
      );
    },
    d === today(),
  );
}
/** A workout on a free day. Returns why it can't have one, '' when it does. */
export function trainOn(d: DateKey): string {
  const marks = marksToTrainOn(d);
  if (typeof marks === 'string') return marks;
  change(marksOnly(marks), () => {
    const place = plan().findIndex((x) => x.date === d);
    return place < 0
      ? `${weekdayAndDayOfMonth(d)} is a training day.`
      : `${nameOf(plan()[place], place)} is on ${weekdayAndDayOfMonth(d)}. The rest follow in order.`;
  });
  return '';
}
/** a skipped day back as the usual week has it */
export const planAgain = (d: DateKey) =>
  change(marksOnly(clearedMarks(d)), () => `${weekdayAndDayOfMonth(d)} is back in the plan.`);

/** Time off from one day until another. Returns why it can't be, '' when it is saved. */
export function takeTimeOff(from: DateKey, back: DateKey): string {
  const marks = marksForBreak(from, back);
  if (typeof marks === 'string') return marks;
  change(
    {breaks: marks.breaks},
    () => `Time off ${shortDate(from)} – ${shortDate(add(back, -1))}. Enjoy it.`,
    from === today(),
  );
  return '';
}
/** "I'm back", or time off called off before it starts */
export function endTimeOff() {
  const ending = currentBreak();
  if (!ending) return;
  const started = ending.from < today(),
    others = (store.cfg.breaks ?? []).filter((x) => x !== ending);
  change({breaks: started ? [...others, {from: ending.from, to: add(today(), -1)}] : others}, () =>
    ending.from <= today() ? 'Welcome back.' : 'Time off cancelled.',
  );
}

/** A date's gym (other dates follow the usual week). The open workout moves with it: its pinned exercises and unsaved
    fields go, since another gym has other machines. */
export function setGymOn(d: DateKey, gymId: string, live?: Session) {
  if (live && live.gym !== gymId) {
    live.gym = gymId;
    delete live.ex;
    ui.draft = {};
    void saveSess(live.id);
  }
  // today's shows on the hero itself; another day's is confirmed under the calendar
  if (d === today()) {
    store.cfg.gym[d] = gymId;
    void saveCfg();
  } else change({gym: {...store.cfg.gym, [d]: gymId}}, () => `${weekdayAndDayOfMonth(d)}: ${gymName(gymId)}.`);
}
