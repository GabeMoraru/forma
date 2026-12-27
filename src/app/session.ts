/* A workout session's state changes: starting it, logging sets, the rest between sets, finishing. Changing
   the plan (skipping today, today's gym): app/planChanges.svelte.ts. The rules they follow live in model/ (sets.ts, plan, select, schedule); sheets open in ui/sheets. */
import {today} from '../lib/clock.svelte.ts';
import {weekdayAndDayOfMonth} from '../lib/dates.ts';
import type {EquipmentId} from '../model/catalog.ts';
import {sessionBests, type PersonalBest} from '../model/bests.ts';
import {logKey} from '../model/keys.ts';
import {muscleHeat, muscleSets, totalSets} from '../model/muscles.ts';
import {createSession, curBlock, freezeBlock, preview, workoutName} from '../model/plan.svelte.ts';
import {
  badges,
  badgesByFamily,
  nextTier,
  points,
  sessionPoints,
  type Badge,
  type SessionPoints,
} from '../model/points.svelte.ts';
import {blockJustFinished} from '../model/recap.ts';
import {plan} from '../model/schedule.svelte.ts';
import {setLoggedAt} from '../model/sessions.ts';
import {sessionComparison} from '../model/progression.svelte.ts';
import {
  countLoggedSets,
  countSets,
  exAt,
  freezeVer,
  pagesOf,
  plannedExerciseAt,
  setSeq,
} from '../model/select.svelte.ts';
import {nextSetAfter, pageHasSetsLeft, removeLoggedSet, replaceSet, restAfterSet, type NextSet} from '../model/sets.ts';
import {onlyMachineOf, swapOptions} from '../model/swap.ts';
import {
  gymById,
  gymFor,
  isUnloggedWorkout,
  liveSession,
  loggedSets,
  removeSess,
  saveCfg,
  saveSess,
  store,
  totalLogged,
  trainedOn,
  workoutMinutes,
} from '../model/store.svelte.ts';
import type {MuscleGroup, PlannedSession, Session, SetEntry} from '../model/types.ts';
import {goTo} from './navigation.ts';
import {callOffWhileOpen, cancelRestAlert, clearShownAlerts, scheduleRestAlert} from './restAlert.ts';
import {ui, type RestState} from './ui.svelte.ts';

/** Opens the logger for the next workout, creating today's session (and freezing its block) on first start. Returns
    why it can't start (Today shows it by Start), '' when it opened. */
export function startSess(next: PlannedSession): string {
  // only the open workout carries on (today's, or an earlier day's with sets logged); one opened on an earlier day and
  // never logged is removed, so today's workout is dated today and trains at today's gym
  const live = liveSession();
  let s = live?.tpl === next.tpl ? live : undefined;
  if (!s) {
    if (!countSets(preview({...next, gym: gymFor(today())}))) return 'No exercises available. Check gym equipment.';
    if (trainedOn(today())) return 'One workout a day. The next one is tomorrow.';
    const created = createSession(next, today()),
      b = curBlock();
    store.sess[created.id] = created;
    s = store.sess[created.id];
    if (freezeBlock(b)) saveCfg();
    if (freezeVer(b)) saveCfg();
    if (store.cfg.skip[today()]) {
      delete store.cfg.skip[today()];
      saveCfg();
    }
    saveSess(created.id);
    // opened and never logged (an earlier day's, or one older versions kept after a skip): no trace is kept
    for (const leftover of Object.values(store.sess).filter((x) => x.id !== created.id && isUnloggedWorkout(x)))
      void removeSess(leftover.id);
  }
  const session = s;
  const first = pagesOf(session).findIndex((page) => pageHasSetsLeft(session, page));
  if (ui.session.id !== session.id) {
    endRest();
    ui.session = {id: session.id, page: first < 0 ? 0 : first, set: undefined};
    ui.draft = {};
  }
  // what was said about the plan is behind us once training starts
  ui.planChange = null;
  goTo('sess');
  return '';
}

/* ---------- logging a set ---------- */
/** the key of a set's unsaved field values in `ui.draft`, before 'L' (weight), 'R' (reps) or 'I' (RIR) */
export const setDraftKey = (slotIndex: number, setIndex: number) => slotIndex + '_' + setIndex;
export interface SetLogOutcome {
  /** the set already had an entry: this updated it (a running rest is left alone) */
  updated: boolean;
  /** a new set with sets still to log: where the logger moves on to */
  next: NextSet | null;
  /** a new set: the rest to start once the logger has moved on (`startRest`); null for an update */
  rest: Parameters<typeof startRest>[0] | null;
  /** what the rest bar says without a countdown: "No rest. Go" (to the superset partner), "Next set" or "All sets logged" */
  headline: string;
}
/** Saves a set (a new entry, or an update of one already logged) and pins the slot's exercise for the session. Says
    where the logger goes next and the rest before it; the caller moves the logger, then starts that rest (leaving a
    screen ends its "No rest. Go", so the new rest must start after the move). */
export function logSet(
  sessionId: string,
  {
    slotIndex,
    setIndex,
    load,
    reps,
    rir,
  }: {slotIndex: number; setIndex: number; load: number; reps: number; rir: number},
): SetLogOutcome {
  const s = openSession(sessionId);
  const pageIndex = pagesOf(s).findIndex((page) => page.some((x) => x.i === slotIndex)),
    page = pagesOf(s)[pageIndex];
  if (!page) throw new Error('logSet: slot ' + slotIndex + ' is not on a screen of ' + sessionId);
  const order = setSeq(page),
    position = order.findIndex((x) => page[x.e].i === slotIndex && x.k === setIndex);
  if (position < 0) throw new Error('logSet: no set ' + setIndex + ' in slot ' + slotIndex);
  const logged = order[position],
    slotKey = logKey(s.tpl, slotIndex),
    previousEntry = s.log[slotKey]?.[setIndex],
    // updating a set keeps the mark of a rest skipped after it
    ts = setLoggedAt(s, slotKey, setIndex),
    entry: SetEntry = {load, reps, rir, ts, ...(previousEntry?.restSkipped && {restSkipped: 1 as const})};
  s.log[slotKey] ??= [];
  s.log[slotKey][setIndex] = entry;
  s.ex = {...s.ex, [slotIndex]: page[logged.e].ex};
  for (const field of ['L', 'R', 'I']) delete ui.draft[setDraftKey(slotIndex, setIndex) + field];
  saveSess(s.id);
  if (previousEntry) {
    // an update leaves a running rest alone; if the rest follows this very set, it follows the updated entry
    const r = ui.rest;
    if (r?.session_id === s.id && r.logged.slot === slotKey && r.logged.k === setIndex) r.logged = {...r.logged, ts};
    return {updated: true, next: null, rest: null, headline: 'All sets logged'};
  }
  const next = nextSetAfter(s, pagesOf(s), pageIndex, position),
    seconds = next ? restAfterSet(page, logged, next.set) : null,
    headline = !next ? 'All sets logged' : seconds === null ? 'No rest. Go' : 'Next set';
  return {
    updated: false,
    next,
    rest: {
      session_id: s.id,
      seconds,
      headline,
      nothing_left_to_log: !next,
      logged: {slot: slotKey, k: setIndex, ts},
      page: next ? next.page : pageIndex,
    },
    headline,
  };
}

/** Changes a set of a finished workout: XP, history and bests follow from it. */
export function correctSet(
  sessionId: string,
  slotIndex: number,
  setIndex: number,
  corrected: Pick<SetEntry, 'load' | 'reps' | 'rir'>,
) {
  const {s, slotKey, entry} = loggedSetOf(sessionId, slotIndex, setIndex);
  if (!s.done) throw new Error('correctSet: ' + sessionId + ' is still open (logSet updates it)');
  // the mark of a rest skipped after it stays
  replaceSet(s, slotKey, setIndex, {...entry, ...corrected, ts: setLoggedAt(s, slotKey, setIndex)});
  void saveSess(s.id);
}
/** a workout keeps one set: without any it would not be one */
export const isLastSet = (s: Session) => !!s.done && totalLogged(s) === 1;
/** Takes a logged set back, in an open or a finished workout, with the rest that followed it. The slot keeps its
    exercise (`s.ex`): two devices' copies merge their pins, so one dropped here would come back. Returns the undo. */
export function removeSet(sessionId: string, slotIndex: number, setIndex: number): () => void {
  const {s, slotKey, entry} = loggedSetOf(sessionId, slotIndex, setIndex);
  if (isLastSet(s)) throw new Error('removeSet: the last set of ' + sessionId);
  const removed = {...entry},
    plannedBefore = s.planned,
    r = ui.rest;
  removeLoggedSet(s, slotIndex, setIndex);
  // "All sets logged" is no longer true either
  if (r?.session_id === s.id && (r.nothing_left_to_log || (r.logged.slot === slotKey && r.logged.k === setIndex)))
    endRest();
  void saveSess(s.id);
  return () => {
    const now = store.sess[sessionId];
    // gone, or logged again since: that one stays
    if (!now || now.log[slotKey]?.[setIndex]) return;
    replaceSet(now, slotKey, setIndex, {...removed, ts: setLoggedAt(now, slotKey, setIndex)});
    if (plannedBefore !== undefined) now.planned = plannedBefore;
    void saveSess(now.id);
  };
}
function loggedSetOf(sessionId: string, slotIndex: number, setIndex: number) {
  const s = store.sess[sessionId];
  if (!s) throw new Error('no session ' + sessionId);
  const slotKey = logKey(s.tpl, slotIndex),
    entry = s.log[slotKey]?.[setIndex];
  if (!entry) throw new Error('set ' + setIndex + ' of slot ' + slotIndex + ' is not logged');
  return {s, slotKey, entry};
}

/* ---------- swapping an exercise ---------- */
const SWAP_LOCKED = 'Sets are logged here, so it can’t change today.';
/** equipment a swap unticked in the gym, by draft-style slot key, for its undo (until the app closes) */
const equipmentUntickedBySwap = new Map<string, EquipmentId[]>();
const swapKey = (sessionId: string, slotIndex: number) => sessionId + ':' + slotIndex;
/** the slot's exercise was swapped for today and can still be put back */
export const isSwapped = (s: Session, slotIndex: number): boolean =>
  !!s.ex?.[slotIndex] &&
  !loggedSets(s, slotIndex) &&
  (s.ex[slotIndex] !== plannedExerciseAt(s, slotIndex) || equipmentUntickedBySwap.has(swapKey(s.id, slotIndex)));
/** Swaps a slot's exercise for this workout only (one of `swapOptions`). `gym_lacks_machine`: also unticks the machine
    the old exercise needs, so the gym never plans it again. Returns why it can't, '' when it did. */
export function swapExercise(
  sessionId: string,
  slotIndex: number,
  exercise: string,
  {gym_lacks_machine = false}: {gym_lacks_machine?: boolean} = {},
): string {
  const s = openSession(sessionId);
  if (loggedSets(s, slotIndex)) return SWAP_LOCKED;
  if (!swapOptions(s, slotIndex, gym_lacks_machine).includes(exercise))
    throw new Error('swapExercise: ' + exercise + ' cannot take slot ' + slotIndex + ' of ' + sessionId);
  const machine = gym_lacks_machine ? onlyMachineOf(exAt(s, slotIndex)) : null;
  if (gym_lacks_machine && !machine) throw new Error('swapExercise: no single machine to untick');
  changeExercises(s, slotIndex, () => {
    s.ex = {...s.ex, [slotIndex]: exercise};
    const gym = gymById(s.gym);
    if (!machine || !gym) return;
    gym.eq = gym.eq.filter((id) => id !== machine);
    const key = swapKey(sessionId, slotIndex);
    equipmentUntickedBySwap.set(key, [...(equipmentUntickedBySwap.get(key) ?? []), machine]);
    saveCfg();
  });
  return '';
}
/** Puts a swapped slot's planned exercise back, and ticks again what the swap unticked. Returns why it can't, '' when
    it did. */
export function undoSwap(sessionId: string, slotIndex: number): string {
  const s = openSession(sessionId),
    key = swapKey(sessionId, slotIndex);
  if (loggedSets(s, slotIndex)) return SWAP_LOCKED;
  changeExercises(s, slotIndex, () => {
    const gym = gymById(s.gym),
      unticked = equipmentUntickedBySwap.get(key);
    if (unticked && gym) {
      gym.eq = [...new Set([...gym.eq, ...unticked])];
      equipmentUntickedBySwap.delete(key);
      saveCfg();
    }
    // pinned, not left out: another copy of the workout still holds the swap, and merging takes in pins it lacks
    const {[slotIndex]: _swapped, ...pinned} = s.ex ?? {},
      planned = plannedExerciseAt(s, slotIndex);
    s.ex = planned ? {...pinned, [slotIndex]: planned} : pinned;
  });
  return '';
}
/* Changes which exercises an open workout holds. A slot whose exercise changed loses its unsaved fields; the open
   screen and the running rest stay on their slots, since a machine gone from the gym can drop another slot's screen;
   the changed slot, when it is on the open screen, is the one shown after (either half of a superset). */
function changeExercises(s: Session, changedSlot: number, change: () => void) {
  const slotOnPage = (page: number) => pagesOf(s)[page]?.[0].i,
    pageOfSlot = (slotIndex: number) => pagesOf(s).findIndex((page) => page.some((x) => x.i === slotIndex)),
    firstSetOfSlot = (slotIndex: number) => {
      const page = pagesOf(s)[pageOfSlot(slotIndex)];
      return page && setSeq(page).findIndex((x) => page[x.e].i === slotIndex);
    },
    draftSlot = (draftKey: string) => parseInt(draftKey),
    isOpen = ui.session.id === s.id,
    onOpenPage = isOpen && pageOfSlot(changedSlot) === ui.session.page,
    openSlot = onOpenPage ? changedSlot : isOpen ? slotOnPage(ui.session.page) : undefined,
    restSlot = ui.rest?.session_id === s.id ? slotOnPage(ui.rest.page) : undefined,
    exerciseBefore = new Map(Object.keys(ui.draft).map((draftKey) => [draftKey, exAt(s, draftSlot(draftKey))]));
  change();
  if (isOpen) {
    for (const [draftKey, exercise] of exerciseBefore)
      if (exAt(s, draftSlot(draftKey)) !== exercise) delete ui.draft[draftKey];
    if (openSlot !== undefined) ui.session.page = Math.max(0, pageOfSlot(openSlot));
    // a new exercise can have more or fewer sets (one per side)
    ui.session.set = onOpenPage ? firstSetOfSlot(changedSlot) : undefined;
  }
  if (restSlot !== undefined && ui.rest) {
    const page = pageOfSlot(restSlot);
    if (page < 0) endRest();
    else ui.rest.page = page;
  }
  saveSess(s.id);
}
function openSession(sessionId: string): Session {
  const s = store.sess[sessionId];
  if (!s || s.done) throw new Error('no open session ' + sessionId);
  return s;
}

/* ---------- rest between sets ---------- */
let restFinishTimer: ReturnType<typeof setTimeout> | undefined;
let restClearTimer: ReturnType<typeof setTimeout> | undefined;
let restSerial = 0;

/** Starts the rest after a logged set (seconds null: no rest, go straight to the superset partner). */
export function startRest({
  seconds,
  ...details
}: {seconds: number | null} & Omit<RestState, 'ends_at' | 'total_ms' | 'finished'>) {
  endRest();
  const total_ms = (seconds ?? 0) * 1000;
  ui.rest = {...details, ends_at: seconds ? Date.now() + total_ms : null, total_ms, finished: false};
  scheduleRestEnd();
  if (ui.rest.ends_at) scheduleRestAlert(ui.rest.ends_at);
}
/** A rest saved before iOS closed the app (app/resume.svelte.ts) carries on from its deadline. */
export function resumeRest(rest: RestState) {
  endRest();
  ui.rest = rest;
  scheduleRestEnd();
  if (rest.ends_at) callOffWhileOpen(rest.ends_at);
}
// the stored copy of the set a rest follows, while it is still that log of an open session
function loggedEntry(r: RestState) {
  const s = store.sess[r.session_id],
    entry = s?.log[r.logged.slot]?.[r.logged.k];
  return s && !s.done && entry && entry.ts === r.logged.ts ? {s, entry} : null;
}
/** The rest bar's Skip: ends the rest early and marks the set, which earns fewer points. */
export function skipRest() {
  const found = ui.rest && loggedEntry(ui.rest);
  if (found) {
    found.entry.restSkipped = 1;
    saveSess(found.s.id);
  }
  endRest();
}
export function endRest() {
  clearTimeout(restFinishTimer);
  clearTimeout(restClearTimer);
  restSerial++;
  cancelRestAlert();
  ui.rest = null;
}
// at the deadline: the rest bar (or the header chip, on another screen) shows it done, then the rest folds away.
// iOS pauses a Home Screen app as soon as it is swiped away, and its timers with it (they run late on return,
// by however long the phone slept): coming back to the front measures the deadline again.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  clearShownAlerts().catch(() => {});
  if (!ui.rest || ui.rest.finished) return;
  scheduleRestEnd();
  if (ui.rest.ends_at) callOffWhileOpen(ui.rest.ends_at);
});
function scheduleRestEnd() {
  clearTimeout(restFinishTimer);
  const endsAt = ui.rest?.ends_at,
    serial = restSerial;
  if (!endsAt) return;
  restFinishTimer = setTimeout(
    () => {
      if (serial !== restSerial || !ui.rest) return;
      ui.rest.finished = true;
      restClearTimer = setTimeout(() => serial === restSerial && endRest(), 6000);
    },
    Math.max(0, endsAt - Date.now()),
  );
}

/** The next planned workout's name and day ("Sat 19"), e.g. after skipping today or finishing. */
export function nextWorkout(): {name: string; day: string} | null {
  const next = plan(1)[0];
  if (!next) return null;
  const session = preview(next);
  return {name: workoutName(session), day: weekdayAndDayOfMonth(session.date)};
}

/** what the finished-workout sheet shows (ui/sheets `finishWorkout` opens it) */
export interface FinishedWorkout {
  name: string;
  sets: number;
  /** how much each muscle was trained (0-1), in training order */
  muscleHeat: Partial<Record<MuscleGroup, number>>;
  /** sets stronger than last time */
  improved: number;
  /** largest gain first */
  bests: PersonalBest[];
  volume: number;
  minutes: number | null;
  next: {name: string; day: string} | null;
  earned: SessionPoints | null;
  xpBefore: number;
  streak: number;
  /** the highest metal first */
  newBadges: Badge[];
  /** the badge the next workout earns */
  oneMoreFor: string;
  /** the block this workout finished */
  finishedBlock: {id: string; name: string} | null;
}
/** Marks a session done, goes back to Today, and returns how its sets compare with last time and what it earned. */
export function finish(s: Session): FinishedWorkout {
  endRest();
  const {up, volume} = sessionComparison(s);
  const xpBefore = points().xp,
    earnedBefore = new Set(
      badges()
        .filter((b) => b.earned)
        .map((b) => b.id),
    );
  // optional sets done count on both sides, so they never stand in for a main set skipped
  s.planned = countSets(s) + totalLogged(s) - countLoggedSets(s);
  s.done = true;
  s.finished = Date.now();
  saveSess(s.id);
  goTo('today');
  const muscles = muscleSets([s]),
    [workoutsFamily] = badgesByFamily(),
    next = nextTier(workoutsFamily);
  return {
    name: workoutName(s),
    sets: totalSets(muscles),
    muscleHeat: muscleHeat(muscles),
    improved: up,
    bests: sessionBests(s),
    volume: Math.round(volume),
    minutes: workoutMinutes(s),
    next: nextWorkout(),
    earned: sessionPoints(s.id) ?? null,
    xpBefore,
    streak: points().streak,
    newBadges: badges()
      .filter((b) => b.earned && !earnedBefore.has(b.id))
      .sort((a, b) => b.rank - a.rank),
    oneMoreFor: next && next.badge.need - next.count === 1 ? next.badge.name : '',
    finishedBlock: blockJustFinished(),
  };
}
