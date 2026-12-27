/* A workout's sets as the logger runs them: per-side numbering, reading what the user typed, and what follows a
   logged set (the next set, and the rest before it). Rules only: app/session.ts `logSet` writes the set. */
import {logKey} from './keys.ts';
import {slotAt} from './plan.svelte.ts';
import {mainSlotsOf, setSeq} from './select.svelte.ts';
import {loggedSets} from './store.svelte.ts';
import type {PlannedSession, Session, SetEntry, Slot, SlotView} from './types.ts';

/* ---------- sets done once per side (Left, Right) ---------- */
/** sets of each side when every set is done once per side (Left, Right), else all of the slot's sets */
export const setsPerSide = (sl: Pick<Slot, 'sets' | 'sides'>) => (sl.sides ? sl.sets / 2 : sl.sets);
/** the side a per-side set is done on: entries alternate Left, Right */
export const sideOfSet = (setIndex: number): 'left' | 'right' => (setIndex % 2 ? 'right' : 'left');
/** the round (0-based) of a per-side set: Left 1 and Right 1 are round 0 */
export const roundOfSet = (setIndex: number) => setIndex >> 1;
/* Every set count the user sees takes a Left and Right pair as one set, as XP does. */
/** how many sets a slot's log entries are */
export const setsIn = (entries: Session['log'][string] | undefined, perSide: boolean) =>
  new Set((entries ?? []).flatMap((x, k) => (x ? [perSide ? roundOfSet(k) : k] : []))).size;
/** how many sets of a slot are finished in an open workout: both sides of a pair are in */
export const setsFinished = (s: Session, {sl, i}: SlotView) => {
  const isIn = (k: number) => !!s.log[logKey(s.tpl, i)]?.[k];
  return Array.from({length: setsPerSide(sl)}, (_, n) => n).filter((n) =>
    sl.sides ? isIn(2 * n) && isIn(2 * n + 1) : isIn(n),
  ).length;
};
/** the sets a workout asks for, and how many of those are logged: optional exercises don't count */
export const setsAsked = (s: Session | PlannedSession) =>
  mainSlotsOf(s).reduce((sum, {sl}) => sum + setsPerSide(sl), 0);
export const setsAskedLogged = (s: Session) => mainSlotsOf(s).reduce((sum, x) => sum + setsFinished(s, x), 0);

/* ---------- logging ---------- */
/** a set's place on its screen: e = which exercise of the screen (0 = A), k = its set index */
export interface SetPosition {
  e: number;
  k: number;
}
/** the set has an entry in the session's log */
export const isSetLogged = (s: Pick<Session, 'log' | 'tpl'>, slotIndex: number, setIndex: number) =>
  !!s.log[logKey(s.tpl, slotIndex)]?.[setIndex];
/** a screen (one exercise or a superset pair) still has sets to log */
export const pageHasSetsLeft = (s: Session, page: SlotView[]) => page.some((x) => loggedSets(s, x.i) < x.sl.sets);

/** Puts a set in a workout's log as a new log, never changed in place: a finished workout's redraws only when replaced
    (store.svelte.ts `FinishedLog`). */
export function replaceSet(s: Session, key: string, setIndex: number, entry: SetEntry | null) {
  const sets = [...(s.log[key] ?? [])];
  sets[setIndex] = entry;
  s.log = {...s.log, [key]: sets};
}
/** Takes a logged set back, in an open or a finished workout: a hole in the log, like a set skipped, and the time it
    went, so another device's copy never brings it back. The caller saves the session. */
export function removeLoggedSet(s: Session, slotIndex: number, setIndex: number, now = Date.now()) {
  const key = logKey(s.tpl, slotIndex),
    entry = s.log[key]?.[setIndex];
  if (!entry) return;
  replaceSet(s, key, setIndex, null);
  s.removed = {...s.removed, [key]: {...s.removed?.[key], [setIndex]: Math.max(now, entry.ts ?? 0)}};
  // an optional set counted on both sides of the "every set" bonus (app/session.ts finish)
  if (s.planned !== undefined && slotAt(s, slotIndex).optional) s.planned--;
}

/** What the user typed for a set, read as numbers (a comma counts as the decimal point), or the field to fix first:
    a weight of 0 or more, whole reps of 1 or more, and a reps-in-reserve pick. */
export function readSetEntry(
  loadText: string,
  repsText: string,
  rir: number | undefined,
): {load: number; reps: number; rir: number} | {invalidField: 'load' | 'reps' | 'rir'} {
  const load = Number(loadText.replace(',', '.')),
    reps = Number(repsText);
  if (!loadText.trim() || !Number.isFinite(load) || load < 0) return {invalidField: 'load'};
  if (!Number.isInteger(reps) || reps < 1) return {invalidField: 'reps'};
  if (rir == null) return {invalidField: 'rir'};
  return {load, reps, rir};
}

export interface NextSet {
  /** the screen with the next set */
  page: number;
  /** on the same screen: the next set's position in that screen's set order (`setSeq`) */
  position?: number;
  /** on the same screen: the next set */
  set?: SetPosition;
}
/** After the set at `position` of screen `pageIndex` is logged: the next unlogged set on that screen (wrapping, so a
    skipped set isn't lost), else the next screen with sets left, else the first screen with sets left. null once every
    set is logged. */
export function nextSetAfter(s: Session, pages: SlotView[][], pageIndex: number, position: number): NextSet | null {
  const firstPageLeft = pages.findIndex((page) => pageHasSetsLeft(s, page));
  if (firstPageLeft < 0) return null;
  const page = pages[pageIndex],
    order = setSeq(page),
    sameScreen = [...order.slice(position + 1), ...order.slice(0, position)].find(
      (x) => !isSetLogged(s, page[x.e].i, x.k),
    );
  if (sameScreen) return {page: pageIndex, position: order.indexOf(sameScreen), set: sameScreen};
  const following = pages.findIndex((q, n) => n > pageIndex && pageHasSetsLeft(s, q));
  return {page: following < 0 ? firstPageLeft : following};
}

/** Seconds of rest after the `logged` set of `page` before the `next` one (on the same screen, or undefined for
    another screen); null = no rest: a superset's A goes straight to its B. Between the two sides of a set: that
    exercise's own rest (`slotAt`), even inside a superset. Otherwise the screen's longest rest. */
export function restAfterSet(page: SlotView[], logged: SetPosition, next: SetPosition | undefined): number | null {
  const pair = page.length > 1;
  if (pair && next && next.e !== logged.e && logged.e === 0) return null;
  const {sl} = page[logged.e];
  if (next?.e === logged.e && sl.sides) return sl.rest;
  return Math.max(...page.map((x) => x.sl.rest));
}
