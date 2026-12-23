/* A saved workout as data from another device: whether it can be read at all, and two copies of it made one. */
import {isDateKey} from '../lib/dates.ts';
import {logKey, templateOfLogKey} from './keys.ts';
import {ORDER} from './program.ts';
import type {Session, SetEntry} from './types.ts';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** A saved document as a workout, or undefined when it can't be read as one. Repaired on the way (in place), as early
    versions read them: numbers saved as text, a weight, reps or RIR missing (0), an id unlike its key. */
export function readSession(value: unknown, id: string): Session | undefined {
  if (isRecord(value)) {
    value.id = id;
    for (const sets of isRecord(value.log) ? Object.values(value.log) : [])
      for (const set of Array.isArray(sets) ? sets : [])
        if (isRecord(set))
          for (const field of ['load', 'reps', 'rir']) {
            const number = Number(set[field] ?? 0);
            if (Number.isFinite(number)) set[field] = number;
          }
  }
  return isSession(value) ? value : undefined;
}
/** the shape every calculation reads: anything else would stop the app from opening */
function isSession(value: unknown): value is Session {
  return (
    isRecord(value) &&
    isDateKey(value.date) &&
    (ORDER as readonly unknown[]).includes(value.tpl) &&
    isRecord(value.log) &&
    Object.entries(value.log).every(
      ([key, sets]) =>
        (ORDER as readonly string[]).includes(templateOfLogKey(key)) &&
        Array.isArray(sets) &&
        sets.every((set) => !set || (isRecord(set) && [set.load, set.reps, set.rir].every(Number.isFinite))),
    )
  );
}

/** When a set logged (or changed) now counts as logged: always after what it replaces, so the newest change wins on
    every device even where a clock is off. */
export const setLoggedAt = (s: Session, key: string, setIndex: number, now = Date.now()) =>
  Math.max(now, (s.log[key]?.[setIndex]?.ts ?? 0) + 1, (s.removed?.[key]?.[setIndex] ?? 0) + 1);

/** the entry both copies agree on, whichever device asks: the newest, a skipped rest kept */
function newerEntry(a: SetEntry | null | undefined, b: SetEntry | null | undefined): SetEntry | null {
  if (!a || !b) return a || b || null;
  const byAge = (a.ts ?? 0) - (b.ts ?? 0) || a.load - b.load || a.reps - b.reps || a.rir - b.rir,
    newer = byAge >= 0 ? a : b;
  return byAge === 0 && (a.restSkipped || b.restSkipped) ? {...newer, restSkipped: 1} : newer;
}
const earliest = (a: number | undefined, b: number | undefined) =>
  a === undefined || b === undefined ? (a ?? b) : Math.min(a, b);

/** Two copies of one workout, logged on two devices, made one: each set as last logged, changed or removed, and a
    workout finished on either is finished. `current` settles what has no time of its own (its gym). */
export function mergeSessions(current: Session, other: Session): Session {
  const log: Session['log'] = {},
    removed: NonNullable<Session['removed']> = {},
    hasSets = (s: Session, key: string) => !!s.log[key]?.some(Boolean),
    logged = (s: Session) => Object.keys(s.log).some((key) => hasSets(s, key)),
    // the gym locks with the first set: a copy with none yields to one with some
    base = logged(other) && !logged(current) ? other : current,
    rest = base === current ? other : current;
  for (const key of new Set(
    [current, other].flatMap((s) => [...Object.keys(s.log), ...Object.keys(s.removed ?? {})]),
  )) {
    const removals = {...current.removed?.[key]};
    for (const [index, at] of Object.entries(other.removed?.[key] ?? {}))
      removals[+index] = Math.max(at, removals[+index] ?? 0);
    const sets = Math.max(current.log[key]?.length ?? 0, other.log[key]?.length ?? 0);
    log[key] = Array.from({length: sets}, (_, index) => {
      const entry = newerEntry(current.log[key]?.[index], other.log[key]?.[index]);
      return entry && (entry.ts ?? 0) > (removals[index] ?? -1) ? entry : null;
    });
    if (Object.keys(removals).length) removed[key] = removals;
  }
  const merged: Session = {...rest, ...base, log};
  if (Object.keys(removed).length) merged.removed = removed;
  // the other copy's pinned exercises: all of them at the same gym, else only those its sets were done with
  const pinned = Object.entries(rest.ex ?? {}).filter(
    ([slotIndex]) => rest.gym === base.gym || hasSets(rest, logKey(rest.tpl, +slotIndex)),
  );
  if (pinned.length || base.ex) merged.ex = {...Object.fromEntries(pinned), ...base.ex};
  // `rest` brought its own: another gym's
  else delete merged.ex;
  if (current.done || other.done) merged.done = true;
  for (const field of ['started', 'finished', 'planned'] as const) {
    const value = earliest(current[field], other[field]);
    if (value !== undefined) merged[field] = value;
  }
  return merged;
}
