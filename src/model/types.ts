/* Domain types. Persisted shapes (Config, Session) keep their saved field names: changing one needs a migration in norm(). */
import type {EquipmentId} from './catalog.ts';
import type {ORDER} from './program.ts';

/** A date as local "YYYY-MM-DD". */
export type DateKey = string;
/** a workout of the week, in queue order (`ORDER` in program.ts) */
export type TemplateId = (typeof ORDER)[number];
export type MuscleGroup =
  | 'chest'
  | 'back'
  | 'traps'
  | 'delts'
  | 'triceps'
  | 'biceps'
  | 'forearms'
  | 'quads'
  | 'hams'
  | 'calves'
  | 'adductors'
  | 'glutes'
  | 'abs'
  | 'neck';
/** Loading type, which sets the default weight step. */
export type Loading = 'stack' | 'cable' | 'plate' | 'db' | 'plateHand' | 'smith' | 'bar';
/** Equipment requirement: one id, or any one of several. */
export type Requirement = EquipmentId | readonly EquipmentId[];

export interface Exercise {
  /** muscle group */
  g: MuscleGroup;
  /** full name */
  n: string;
  eq: Loading;
  /** muscles, as shown */
  m: string;
  /** eccentric, pause, concentric, pause in seconds, e.g. "3100" */
  tempo: string;
  /** compound */
  c?: 1;
  /** unilateral */
  uni?: 1;
  delt?: 'front' | 'side' | 'rear';
  /** a shorter label for lists (the logger keeps the full name) */
  shortName?: string;
  /** equipment needed, every entry */
  q: readonly Requirement[];
}

export interface Gym {
  id: string;
  name: string;
  ic: 'home' | 'work' | 'pin';
  /** heaviest dumbbell, lb */
  db: number;
  /** equipment ids from EQ */
  eq: string[];
}

export type DayMode = 'pref' | 'rest' | 'off';
export interface DayPlan {
  /** gym id for a lifting day */
  g: string | null;
  s: DayMode;
}

/** exercise (or preference list, or per-gym map in older saves) for a workout slot */
export type SlotExercise = string | string[] | Record<string, string>;
export interface Slot {
  ex: SlotExercise;
  sets: number;
  /** RIR target per set */
  rir: number[];
  /** saved by older versions only: the rep range now comes from the exercise (`repRangeOf`, slotAt) */
  range?: [number, number];
  /** sets alternate left/right */
  sides?: 1;
  /** keep/drop still pending */
  ask?: 1;
  /** superset with the slot before */
  sup?: 1;
  role?: string;
  reg?: string;
  /** focus priority in its block: 1 primary, 2 secondary, 0 other */
  pri?: number;
  /** added to a block after it started (norm()): the block's other slots keep their RIR timing */
  addedMidBlock?: 1;
}
export interface Template {
  name: string;
  type: 'U' | 'L';
  slots: Slot[];
}
export type Templates = Record<TemplateId, Template>;

/** what a generated block is: its weeks and its primary (f1) and secondary (f2) focus muscles */
export interface BlockShape {
  weeks: number;
  f1: MuscleGroup[];
  f2: MuscleGroup[];
}

export interface Block {
  id: string;
  name: string;
  /** generated (auto-planned) block */
  gen?: 1;
  len: number;
  f1?: MuscleGroup[];
  f2?: MuscleGroup[];
  /** index into the done-session list where it starts */
  start: number;
  startMicro: number;
  tpl: Templates;
}

export interface SetEntry {
  load: number;
  reps: number;
  rir: number;
  ts?: number;
  /** the rest after this set was cut short with Skip (it earns fewer points) */
  restSkipped?: 1;
}
export interface Session {
  id: string;
  tpl: TemplateId;
  date: DateKey;
  gym: string;
  /** "<tpl>:<slot index>" -> sets (holes for skipped ones) */
  log: Record<string, (SetEntry | null | undefined)[]>;
  /** "<tpl>:<slot index>" -> set index -> when that set was removed (ms). Its place in `log` is a hole, like a skipped
      set's; this only tells another device's copy, which may still hold the set, that it went (mergeSessions) */
  removed?: Record<string, Record<number, number>>;
  /** slot index -> exercise pinned by the first logged set */
  ex?: Record<number, string>;
  started?: number;
  done?: boolean;
  finished?: number;
  /** sets the "every set" bonus asks for, kept when it finished: the prescribed ones, less optional sets skipped */
  planned?: number;
  /** unilateral exercises take one set per side (Left, Right); missing on workouts started before that rule,
      which keep the one set they were logged with */
  unilateralSetsPerSide?: 1;
  blk: string;
  micro: number;
}
/** what the planner proposes: a session before it starts */
export interface PlannedSession {
  id?: string;
  tpl: TemplateId;
  date: DateKey;
  gym: string;
  micro?: number;
  log?: Session['log'];
  blk?: string;
}

/** per block, per gym, per workout: the exercise for each slot */
export type Versions = Record<string, Record<string, Partial<Record<TemplateId, (string | null)[]>>>>;

export interface Config {
  skip: Record<DateKey, 1>;
  on: Record<DateKey, 1>;
  /** location override, per date */
  gym: Record<DateKey, string>;
  /** a workout the user chose over the one the queue had, by its number (how many are finished before it), so it moves
      with the day; the queue carries on from it */
  chosenWorkouts?: Record<number, TemplateId>;
  /** time off, first and last day: no workouts, and the streak holds. Past ones stay: they explain past weeks */
  breaks?: {from: DateKey; to: DateKey}[];
  /** the next planned workout as last seen, and how many were finished then (n): once its date has passed with no
      workout finished since, it was missed */
  due?: {date: DateKey; tpl: TemplateId; n: number};
  keep: Record<string, 'keep' | 'drop'>;
  /** station ("<exercise>@<gym>") -> weight step */
  steps: Record<string, number>;
  /** station -> machine settings */
  setup: Record<string, Record<string, string>>;
  /** one-off gyms, id "x_<date>" */
  visits: Record<string, Gym>;
  ver: Versions;
  gyms?: Gym[];
  /** by weekday, 0 = Sunday */
  days?: DayPlan[];
  /** older saves only, never read */
  maxRow?: number;
  /** the original two-gym setup with the Meso 4 carry-over */
  legacy?: 1;
  /** equipment data version */
  eqv?: number;
  m4len?: number;
  /** a block's workouts, frozen on its first session */
  frozen?: Record<string, Templates>;
  /** a generated block's length and focus, frozen with its workouts, so a later rule change never moves a started block */
  blockShapes?: Record<string, BlockShape>;
  onboarding?: 1;
  /** by Monday: an open week's [target, target after announced skips and time off] (the target only ever drops); once the week has
      ended, final as [target, excused, training days done], so later settings or a changed clock keep its result */
  weekTargets?: Record<DateKey, [number, number] | [number, number, number]>;
  /** the last Monday whose week has ended; older saves kept [target, excused] as final up to it */
  weeksFinal?: DateKey;
  /** this week's plan days as last seen, Monday first (1 = a lift day): a day keeps its value once it has passed, so a
      change of plan re-judges only the days left */
  weekLiftDays?: {monday: DateKey; days: number[]};
  /** sharing with friends: on, the username they find and see you by, friend requests you sent, and (older saves) the
      name shown before usernames */
  share?: {on?: 1; name?: string; handle?: string; sent?: SentRequest[]};
  /** the newest friend's cheer already shown (ms) */
  cheersSeen?: number;
  /** cheers sent, "<friend uid>_<session id>", newest last */
  cheered?: string[];
  /** the last finished week (its Monday) whose recap was opened or closed on Today */
  recapSeen?: DateKey;
  /** the last finished block (its id) whose card was closed on Today */
  blockRecapSeen?: string;
  /** the friends whose week on target, like yours, was celebrated already, in the week of that Monday */
  finishedTogether?: {monday: DateKey; friends: string[]};
  /** older saves only, migrated by norm() */
  rec?: Record<DateKey, 1>;
  fri?: Record<DateKey, 1>;
}

/** what the user marked on dates: skipped days, extra days, time off. The planner can also run on marks not saved yet */
export type PlanMarks = Pick<Config, 'skip' | 'on' | 'breaks'>;

/** a friend request this account sent and that may still wait (requests can't be listed by their sender) */
export interface SentRequest {
  uid: string;
  handle: string;
  at: number;
}

export interface AppData {
  cfg: Config;
  sess: Record<string, Session>;
}

export interface Prescription {
  load: number | null;
  reps: number;
  rir: number;
  why: string;
  last?: SetEntry;
  feeler?: 1;
}

/** a slot as slotAt() resolves it: this week's sets and RIR, its rep range, the rest after each set (seconds), and
    whether its muscle is optional (`OPTIONAL_MUSCLES`) */
export type PrescribedSlot = Slot & {range: [number, number]; rest: number; optional: boolean};
/** a workout slot as a session runs it */
export interface SlotView {
  sl: PrescribedSlot;
  i: number;
  ex: string;
}
