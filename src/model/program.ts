/* The training program's rules, one named constant each: change the program here, in one place. Pure data, no runes.
   The Guide (ui/guide/content.ts) reads these, so its text follows. A started block keeps its length, focus and
   workouts (cfg.blockShapes, cfg.frozen); every other rule here applies at once, to the running block too. Changing
   ORDER (or its length) re-reads every past session's block and week: that needs a migration. Rules that read
   these: plan.svelte.ts (blocks, sets, RIR, reps, rest), select.svelte.ts (exercise selection),
   schedule.svelte.ts and points.svelte.ts (the week). */
import type {ExerciseId} from './catalog.ts';
import type {BlockShape, Loading, MuscleGroup, TemplateId} from './types.ts';

/* ---------- the week ---------- */
/** the workout queue, in order; it repeats. Past sessions' blocks and weeks are counted with its length: changing it
    needs a migration of saved sessions. */
export const ORDER = ['UA', 'LA', 'UB', 'LB'] as const;
/** a training week runs the whole queue once */
export const SESSIONS_PER_WEEK = ORDER.length;
/** each workout: its name, upper or lower body, and its half of the A/B pair (A and B days pick different exercises
    for the same roles, so the week hits different regions and heads) */
export const TEMPLATE_DAYS = {
  UA: {name: 'Upper A', type: 'U', variant: 'A'},
  LA: {name: 'Lower A', type: 'L', variant: 'A'},
  UB: {name: 'Upper B', type: 'U', variant: 'B'},
  LB: {name: 'Lower B', type: 'L', variant: 'B'},
} as const satisfies Record<TemplateId, {name: string; type: 'U' | 'L'; variant: 'A' | 'B'}>;
/** at most this many training days in a calendar week (a forced day may go over) */
export const MAX_TRAINING_DAYS_PER_WEEK = 4;
/** never more training days in a row than this (forced days too): by the next one, leftover fatigue costs reps */
export const MAX_TRAINING_DAYS_IN_A_ROW = 2;
/** rest days (the deload) after each block's last workout, before a generated block starts */
export const DELOAD_DAYS = 7;

/* ---------- blocks ---------- */
/** weeks in a generated block: the easy weeks, then build weeks */
export const BLOCK_WEEKS = 12;
/** easy weeks that open a block: fewer sets, RIR `EASY_WEEK_RIR`, no push on the load */
export const EASY_WEEKS = 1;
/** generated blocks planned past the current one */
export const BLOCKS_PLANNED_AHEAD = 3;
/** each block's upper and lower focus, primary (f1) and secondary (f2); block k takes entry k mod length. Muscles
    without focus in one block get it in the next, so over a cycle each non-accessory muscle is primary once. */
export const ROTATION: readonly {f1: MuscleGroup[]; f2: MuscleGroup[]}[] = [
  {f1: ['chest', 'back', 'quads'], f2: ['delts', 'triceps', 'hams']},
  {f1: ['delts', 'traps', 'hams'], f2: ['chest', 'biceps', 'calves']},
  {f1: ['triceps', 'biceps', 'calves'], f2: ['back', 'traps', 'quads']},
];
/** never a focus, always `MIN_SETS_PER_EXERCISE` */
export const ACCESSORY_MUSCLES: readonly MuscleGroup[] = ['adductors', 'glutes', 'abs', 'forearms', 'neck'];
/** labelled Optional, done last in a workout in this order, and never needed to finish it (nor for the "every set"
    bonus): other lifts already train them, so many lifters skip direct work */
export const OPTIONAL_MUSCLES: readonly MuscleGroup[] = ['glutes', 'forearms', 'neck'];

/* ---------- sets ---------- */
export const MIN_SETS_PER_EXERCISE = 1;
export const MAX_SETS_PER_EXERCISE = 2;
/** primary focus muscles get the most sets from the first build week; secondary ones from this share of the build
    weeks; every other non-accessory muscle from `ALL_MUSCLES_MAX_SETS_FROM` */
export const SECONDARY_FOCUS_MAX_SETS_FROM = 0.4;
export const ALL_MUSCLES_MAX_SETS_FROM = 0.5;

/* ---------- RIR (reps in reserve) ---------- */
/** the RIR steps a block's build weeks walk down, easiest first. Each exercise's last set takes the next step in a
    week of its own (`rirStepFor`), so the day's average falls a little at a time; every exercise holds the
    second-to-last step until the block's last week, the only week at the last step. */
export const RIR_LADDER: readonly number[] = [1, 0.5, 0];
export const EASY_WEEK_RIR = 2;
/** with several sets of an exercise, the first stays at least this far from failure */
export const FIRST_OF_SEVERAL_SETS_MIN_RIR = 1;
/** free-weight compounds stop here: failure there costs too much fatigue. Machines and isolations may reach 0. */
export const FREE_WEIGHT_COMPOUND_MIN_RIR = 0.5;
export const FREE_WEIGHT_LOADINGS: readonly Loading[] = ['bar', 'db', 'smith'];

/* ---------- reps ---------- */
export const REP_RANGE_DEFAULT: [number, number] = [4, 6];
/** muscles never trained that heavy */
export const REP_RANGE_BY_MUSCLE: Partial<Record<MuscleGroup, [number, number]>> = {
  neck: [8, 12],
  abs: [8, 12],
  // light lifts: at 4-6 reps one weight step is too big a jump
  forearms: [8, 12],
};
export const repRangeOf = (muscle: MuscleGroup): [number, number] => REP_RANGE_BY_MUSCLE[muscle] ?? REP_RANGE_DEFAULT;

/* ---------- rest after a set (never stored: slotAt sets it) ---------- */
/** the most demanding lifts */
export const LONG_REST_EXERCISES: readonly ExerciseId[] = ['legpress', 'legpressM', 'plateLP', 'hack'];
export const LONG_REST_SECONDS = 300;
/** unilateral work, also between its two sides */
export const UNILATERAL_REST_SECONDS = 60;
export const REST_SECONDS = 150;

/* ---------- warm-up ---------- */
/** before the session's first exercise for a muscle; none when an earlier exercise warmed it */
export const COMPOUND_WARMUP_SETS = 2;
export const ISOLATION_WARMUP_SETS = 1;
/** the warm-up sets by how many there are: the share of the working weight and the reps of each */
export const WARMUP_STEPS: Readonly<Record<number, readonly {share: number; reps: number}[]>> = {
  1: [{share: 0.7, reps: 4}],
  2: [
    {share: 0.5, reps: 5},
    {share: 0.75, reps: 3},
  ],
};

/* ---------- progression (progression.svelte.ts `prescribe`) ---------- */
/** estimated strength = load × (1 + STRENGTH_PER_REP × (reps + RIR)): one rep is worth about 2.5% of the load */
export const STRENGTH_PER_REP = 0.025;
/** reps above the range a load climbs, when a weight step is too big to land in it, before the weight goes up */
export const REP_BRIDGE = 4;
/** strength to aim for next session, against last time (not in easy weeks) */
export const NEXT_SESSION_PUSH = 1.025;
/** after this many days without a workout, the strength to aim for in a station's first session back (instead of the
    push), against last time there; shortest first. A deload week never gets that long. */
export const LAYOFF_LOADS: readonly {afterDays: number; strength: number}[] = [
  {afterDays: 21, strength: 0.95},
  {afterDays: 42, strength: 0.9},
];
/** a break counts for the stations not trained since for this long after it ends; by then the rest of the training has
    brought the strength back */
export const LAYOFF_COUNTS_FOR_DAYS = 21;
/** a station's first session back stays at least this far from failure */
export const LAYOFF_MIN_RIR = 1;
/** strengths within this share of each other count as the same (sets compared with last time, and bests) */
export const SAME_STRENGTH_MARGIN = 0.004;
/** a best needs this many earlier days at the station: before that, everything is new */
export const BEST_MIN_EARLIER_DAYS = 2;
/** a later set today, against the set before it (fatigue) */
export const LATER_SET_STRENGTH = 0.97;
/** a one-off gym's first sets, against the latest at one of your gyms */
export const VISIT_ESTIMATE_STRENGTH = 0.9;
/** a station's very first set: reps above the bottom of the range, and RIR at least this */
export const FIRST_SET_REPS_ABOVE_BOTTOM = 3;
export const FIRST_SET_MIN_RIR = 1.5;

/* ---------- exercise selection (select.svelte.ts `autoTpl`) ----------
 Each day type's ROLES are filled from POOL[role] (best first: machines, cables, supported = stability). pickPair()
 picks one option for the A day and one for the B day so that A and B hit different REG regions/heads, nothing from
 the previous block repeats when avoidable, otherwise higher in the list wins. A VAR option expands into a per-gym
 preference list (the gym's first available exercise wins). */
/** option -> preference list. Substitutes follow the program's substitution sheet (best first), then other exercises
    the app has for the same job. */
export const VAR = {
  pecfly: ['pecfly', 'convpress'],
  rowTW: ['rowH', 'rowW', 'cableRow'],
  row90: ['row90', 'row90C'],
  pushdown: ['pushdown', 'crossExt'],
  ezPush: ['pushEZs', 'pushEZ'],
  kelso: ['kelsoH', 'kelsoW', 'kelsoC', 'smithShrug'],
  lat: ['latM', 'latDB', 'latC'],
  latC: ['latC', 'latM', 'latDB'],
  preach: ['preacher', 'elbowDB', 'cableCurl'],
  dbcurl: ['dbcurl', 'cableCurl'],
  curlSL: ['curlS', 'curlL'],
  preachU: ['preacherU', 'cableCurl'],
  crunch: ['crunchM', 'crunchC'],
  // upper chest: a fly or press first, since the front raise is mostly front delts, already worked by the shoulder press
  frontraise: ['cableFly', 'incline', 'frontraise'],
  // stable machines first; free-weight versions fill in where a gym lacks them
  incline: ['incline', 'smithInc', 'inclineDB', 'inclineBB'],
  convpress: ['convpress', 'cableChest', 'dbBench', 'bbBench'],
  smithInc: ['smithInc', 'inclineBB', 'inclineDB'],
  legpress: ['legpress', 'hack', 'plateLP'],
  legpressM: ['legpressM', 'plateLP', 'hack'],
  smithSquat: ['hack', 'legpress', 'smithSquat', 'plateLP'],
  hipThrust: ['hipThrustM', 'smithHipThrust', 'dbHipThrust'],
} as const satisfies Record<string, readonly ExerciseId[]>;
/** a POOL entry: one exercise, or a VAR preference list */
export type PoolOption = ExerciseId | keyof typeof VAR;
/** each day type's roles, one slot each, in program order (orderSlots then sorts them by focus) */
export const ROLES = {
  U: ['chest', 'rowH', 'vert', 'traps', 'side', 'delt2', 'tri', 'bi', 'fore'],
  L: ['calves', 'quadI', 'hams', 'quadC', 'add', 'abs', 'glutes', 'wrist', 'neck'],
} as const;
export type Role = (typeof ROLES)[keyof typeof ROLES][number];
export const POOL = {
  chest: ['incline', 'convpress', 'pecfly', 'frontraise', 'smithInc', 'uniPecFly', 'cableFly'],
  rowH: ['rowTW', 'row90', 'cableRow', 'uniRow'],
  vert: ['pulldown', 'uniPull'],
  traps: ['kelso'],
  side: ['lat', 'latC', 'latDB'],
  delt2: ['revFly', 'shoulderPress', 'cableRear'],
  tri: ['ohext', 'pushdown', 'crossExt', 'ezPush'],
  bi: ['preach', 'cableCurl', 'inclineCurl', 'preachU', 'elbowDB', 'dbcurl', 'hammerDB'],
  fore: ['revcurl'],
  calves: ['toepress', 'toepressB'],
  quadI: ['legext', 'legextU'],
  // seated on both days: it trains the hamstrings stretched, which grew them more than the lying curl
  hams: ['curlSL'],
  quadC: ['legpressM', 'legpress', 'smithSquat'],
  add: ['adduct'],
  glutes: ['hipThrust'],
  abs: ['crunch', 'crunchC'],
  wrist: ['wrist'],
  neck: ['neck'],
} as const satisfies Record<Role, readonly PoolOption[]>;
/** the region or head an option biases: the A and B days of a role pick different ones */
export const REG: Partial<Record<PoolOption, string>> = {
  incline: 'upper',
  smithInc: 'upper',
  cableFly: 'upper',
  convpress: 'mid',
  pecfly: 'mid',
  uniPecFly: 'mid',
  rowTW: 'mid back',
  cableRow: 'mid back',
  row90: 'upper back',
  uniRow: 'lats',
  pulldown: 'wide',
  pulldownN: 'neutral',
  uniPull: 'neutral',
  revFly: 'rear',
  cableRear: 'rear',
  shoulderPress: 'front',
  frontraise: 'upper',
  ohext: 'long head',
  crossExt: 'lateral head',
  pushdown: 'lateral head',
  ezPush: 'lateral head',
  preach: 'short head',
  preachU: 'short head',
  elbowDB: 'short head',
  cableCurl: 'both heads',
  inclineCurl: 'long head',
  dbcurl: 'both heads',
  hammerDB: 'brachialis',
  curlSL: 'lengthened',
};
/** Supersets: role -> the role it follows straight after, with no rest between (Kelso shrugs after the row). Both are
    done on one machine: the second exercise follows the first one's (`onPartnersMachine`), through block rotation, gyms
    and swaps. No match: they are two separate exercises. */
export const SUPER: Partial<Record<Role, Role>> = {traps: 'rowH'};
/** role whose slot the gym can't fill -> the role that takes its set instead (no adductor machine: the compound leg
    press, squat or hack squat gets the extra set, and counts as training the adductors) */
export const DROPPED_ROLE_SET_GOES_TO: Partial<Record<Role, Role>> = {add: 'quadC'};
/** trained last in a workout, whatever the focus */
export const LAST_IN_WORKOUT_MUSCLE: MuscleGroup = 'neck';

/* ---------- history: never edit ----------
 The block rules as they were before block shapes were saved (cfg.blockShapes). norm() fills in the shape of every
 block started back then from these, never from the live rules above, so changing those can't reshape past blocks. */
export const BLOCK_SHAPE_RULES_V1 = {
  weeks: 12,
  /** generated block id 'a<k+1>' took entry k mod length */
  rotation: [
    {f1: ['chest', 'back', 'quads'], f2: ['delts', 'triceps', 'hams']},
    {f1: ['delts', 'traps', 'hams'], f2: ['chest', 'biceps', 'calves']},
    {f1: ['triceps', 'biceps', 'calves'], f2: ['back', 'traps', 'quads']},
  ],
} as const satisfies {weeks: number; rotation: readonly {f1: readonly MuscleGroup[]; f2: readonly MuscleGroup[]}[]};
/** the shape BLOCK_SHAPE_RULES_V1 gave the k-th generated block (fresh arrays: they go into saved data) */
export function blockShapeV1(index: number): BlockShape {
  const {f1, f2} = BLOCK_SHAPE_RULES_V1.rotation[index % BLOCK_SHAPE_RULES_V1.rotation.length];
  return {weeks: BLOCK_SHAPE_RULES_V1.weeks, f1: [...f1], f2: [...f2]};
}
