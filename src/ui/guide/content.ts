/* The Guide: how Forma trains you, in short bullets. Numbers come from the model so the text follows the rules. */
import {timeLabel} from '../../lib/dates.ts';
import {MUSC, rirLabel} from '../../model/catalog.ts';
import {
  POINTS,
  SKIPS_EXCUSED,
  STREAK_MAX_WEEKS,
  STREAK_SAVER_WEEKS,
  STREAK_STEP,
  WEEK_TARGET,
} from '../../model/points.svelte.ts';
import {MAX_BREAK_DAYS} from '../../model/schedule.svelte.ts';
import {
  BEST_MIN_EARLIER_DAYS,
  ACCESSORY_MUSCLES,
  BLOCK_WEEKS,
  COMPOUND_WARMUP_SETS,
  EASY_WEEK_RIR,
  EASY_WEEKS,
  FREE_WEIGHT_COMPOUND_MIN_RIR,
  ISOLATION_WARMUP_SETS,
  LAYOFF_LOADS,
  LONG_REST_SECONDS,
  MAX_SETS_PER_EXERCISE,
  MAX_TRAINING_DAYS_IN_A_ROW,
  MAX_TRAINING_DAYS_PER_WEEK,
  MIN_SETS_PER_EXERCISE,
  OPTIONAL_MUSCLES,
  ORDER,
  REP_BRIDGE,
  REP_RANGE_BY_MUSCLE,
  REP_RANGE_DEFAULT,
  REST_SECONDS,
  RIR_LADDER,
  ROTATION,
  STRENGTH_PER_REP,
  TEMPLATE_DAYS,
  UNILATERAL_REST_SECONDS,
  VISIT_ESTIMATE_STRENGTH,
  WARMUP_STEPS,
} from '../../model/program.ts';
import type {MuscleGroup} from '../../model/types.ts';

export interface GuidePart {
  heading: string;
  points: string[];
}
export interface GuideSection {
  id: string;
  title: string;
  /** one line under the title in the section list */
  summary: string;
  /** what the section comes down to, above its parts */
  lead: string;
  parts: GuidePart[];
}

const minutes = (seconds: number) => (seconds % 60 ? timeLabel(seconds) : seconds / 60 + ' min');
const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const numberWord = (n: number) => NUMBER_WORDS[n] ?? String(n);
const ORDINALS = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth'];
const ordinal = (n: number) => ORDINALS[n] ?? n + 'th';
const timesWord = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : numberWord(n) + ' times');
const range = ([low, high]: readonly [number, number]) => low + '-' + high;
/** "Adductors, abs, forearms and neck" */
const listOf = (words: string[]) =>
  words
    .map((word, i) => (i ? word.toLowerCase() : word))
    .join(', ')
    .replace(/, ([^,]*)$/, ' and $1');
const musclesList = (muscles: readonly MuscleGroup[]) => listOf(muscles.map((m) => MUSC[m]));
const percent = (fraction: number) => +(fraction * 100).toFixed(2) + '%';
/** "4-6 reps. Neck and abs: 8-12." */
const repRanges = () => {
  const byRange = new Map<string, MuscleGroup[]>();
  for (const [muscle, muscleRange] of Object.entries(REP_RANGE_BY_MUSCLE) as [MuscleGroup, [number, number]][])
    byRange.set(range(muscleRange), [...(byRange.get(range(muscleRange)) ?? []), muscle]);
  return [
    range(REP_RANGE_DEFAULT) + ' reps.',
    ...[...byRange].map(([r, muscles]) => musclesList(muscles) + ': ' + r + '.'),
  ].join(' ');
};
const easyWeeks = EASY_WEEKS === 1 ? 'Week 1' : 'Weeks 1-' + EASY_WEEKS;
const setsRange = MIN_SETS_PER_EXERCISE + '-' + MAX_SETS_PER_EXERCISE;
const daysPerType = (type: 'U' | 'L') => ORDER.filter((d) => TEMPLATE_DAYS[d].type === type).length;
/** "about 50% × 5, then 75% × 3" */
const warmupSteps = (count: number) =>
  'about ' + WARMUP_STEPS[count].map(({share, reps}) => percent(share) + ' × ' + reps).join(', then ');
const tooManyInARow = MAX_TRAINING_DAYS_IN_A_ROW + 1;

export const GUIDE: GuideSection[] = [
  {
    id: 'basics',
    title: 'How Forma works',
    summary: 'Forma plans. You lift and log.',
    lead: 'Every target comes from what you logged last time. Log honestly and the plan keeps fitting you.',
    parts: [
      {
        heading: 'The split',
        points: [
          ORDER.map((d) => TEMPLATE_DAYS[d].name).join(', ') + ', then repeat.',
          `Every muscle is trained ${timesWord(Math.min(daysPerType('U'), daysPerType('L')))} a week.`,
          'A and B days mostly use different exercises for the same muscles.',
        ],
      },
      {
        heading: 'Forma decides',
        points: [
          'Which exercises fit your gym’s machines.',
          'How many sets each exercise gets.',
          'The weight, reps and RIR for every set.',
        ],
      },
      {
        heading: 'You do',
        points: [
          'Warm up, then hit each target.',
          'Log the weight, reps and RIR of every working set.',
          'Every logged set earns XP, whatever the numbers. Friends can follow along if you share.',
        ],
      },
    ],
  },
  {
    id: 'blocks',
    title: 'Blocks and focus',
    summary: `${BLOCK_WEEKS}-week blocks, each with its own focus.`,
    lead: 'Training runs in blocks. Each block favors a few muscles, and the favorites rotate.',
    parts: [
      {
        heading: 'A block',
        points: [
          `${easyWeeks} ${EASY_WEEKS === 1 ? 'is' : 'are'} easy: learn the machines and dial in your setups.`,
          `Weeks ${EASY_WEEKS + 1}-${BLOCK_WEEKS} build: sets go up and RIR comes down.`,
          'Then an Off week: no lifting, so you recover before the next block.',
        ],
      },
      {
        heading: 'Focus',
        points: [
          'Each block has an upper and a lower focus.',
          `Focus muscles reach ${MAX_SETS_PER_EXERCISE} sets a day first. The rest catch up later in the block.`,
          `The focus rotates, so over ${numberWord(ROTATION.length)} blocks every muscle gets its turn.`,
          `${musclesList(ACCESSORY_MUSCLES)} are never a focus: ${MIN_SETS_PER_EXERCISE} set each.`,
        ],
      },
      {
        heading: 'Effort',
        points: [
          `RIR starts at ${EASY_WEEK_RIR}, then holds near ${RIR_LADDER[0]}.`,
          `Each exercise eases to ${rirLabel(RIR_LADDER.at(-2))} in its own week, so effort climbs a little at a time.`,
          `${RIR_LADDER.at(-1)} RIR only in the block's last week.`,
          `Free-weight and Smith compounds stop at ${rirLabel(FREE_WEIGHT_COMPOUND_MIN_RIR)}: failure there costs too much fatigue.`,
        ],
      },
      {
        heading: 'Exercises',
        points: [
          'They change between blocks, so different muscle regions get worked.',
          'They stay the same within a block, so each week compares with the last.',
        ],
      },
      {
        heading: 'Optional exercises',
        points: [
          `${musclesList(OPTIONAL_MUSCLES)}: other lifts already work them, so direct work is up to you.`,
          'They come last. Finish without them and the workout still counts in full.',
          'Sets you do earn XP and progress like any other.',
        ],
      },
    ],
  },
  {
    id: 'week',
    title: 'Your week',
    summary: 'When workouts land, and missed days.',
    lead: 'Workouts land on your Lift days in order. Miss one and the order waits for you.',
    parts: [
      {
        heading: 'Rules',
        points: [
          `One workout a day, at most ${MAX_TRAINING_DAYS_PER_WEEK} in a calendar week.`,
          `Never ${tooManyInARow} days in a row: by the ${ordinal(tooManyInARow)} day, fatigue left from the first ${numberWord(MAX_TRAINING_DAYS_IN_A_ROW)} costs you reps.`,
          'Missed a workout? It moves to your next free day. Nothing is skipped.',
          `No workout for ${numberWord(LAYOFF_LOADS[0].afterDays / 7)} weeks or more? Targets start ${LAYOFF_LOADS.map(({strength}) => percent(1 - strength)).join(' to ')} lighter, then climb back fast.`,
        ],
      },
      {
        heading: 'Calendar',
        points: [
          'Tap a day to move its workout, change its gym or skip it.',
          'Tap a rest day to train then. The workouts after it shift.',
          'Tap a finished workout, then a set, to correct or remove it.',
          `Away or ill? Take time off, up to ${MAX_BREAK_DAYS} days. The plan waits and your streak holds.`,
        ],
      },
    ],
  },
  {
    id: 'sets',
    title: 'Reading a set',
    summary: 'Reps, RIR, rest and supersets.',
    lead: 'Each set shows a weight, a rep range and an RIR target. Pick up the weight and stop at the target.',
    parts: [
      {
        heading: 'Reps',
        points: [
          repRanges(),
          'Heavy, low-rep sets grow muscle as well as high reps, with less fatigue and soreness.',
          'You recover in time to train the muscle again a few days later.',
        ],
      },
      {
        heading: 'Intensity is the point',
        points: [
          `${setsRange} sets of ${range(REP_RANGE_DEFAULT)} looks like little. It is enough only if every set is near your true limit.`,
          'Most people stop well short of failure and think they are close. Push until the reps slow on their own.',
          'Hard, not sloppy: every rep controlled, full range, same form as the first.',
        ],
      },
      {
        heading: 'RIR: reps in reserve',
        points: [
          'How many more full reps you could do when you stop.',
          'RIR 2: stop with 2 clean reps left. RIR 0: the next full rep would fail.',
          'Most people have more left than they think. RIR 1 means one more rep at an all-out effort, not one more easy rep.',
          'Hit the target weight and reps, and its RIR is already picked. Change it if the set felt different.',
          'Log it honestly. The next target is built on it.',
        ],
      },
      {
        heading: 'Never past failure',
        points: [
          'No partial reps, forced reps or half reps at the end of a set.',
          'They add fatigue and blur what you logged.',
          'Logged Fail? It turns red: stop a rep sooner next time.',
        ],
      },
      {
        heading: 'Rest',
        points: [
          `Most exercises: ${minutes(REST_SECONDS)}.`,
          `Leg presses and hack squat: ${minutes(LONG_REST_SECONDS)}. They are the most demanding lifts.`,
          `One side at a time: ${UNILATERAL_REST_SECONDS} s between sides and after the set.`,
          'The timer starts when you log a set. Set the next weight and reps while it runs. The set unlocks when it ends.',
        ],
      },
      {
        heading: 'Supersets',
        points: ['Two exercises done back to back: A1, B1, A2, B2.', 'No rest between A and B. Full rest after B.'],
      },
    ],
  },
  {
    id: 'progress',
    title: 'Progressive overload',
    summary: 'Beat last time, under the same conditions.',
    lead: 'Getting stronger at the same effort is the sign that your muscles grew. Aim to beat last time on every set.',
    parts: [
      {
        heading: 'What counts',
        points: [
          'More reps or more weight at the same RIR.',
          'Same setup and the same full range of motion.',
          '100 × 5 at RIR 1, then 100 × 6 at RIR 1: progress.',
          '100 × 5 at RIR 1, then 100 × 6 at RIR 0: no progress, just closer to failure.',
        ],
      },
      {
        heading: `A rep is worth about ${percent(STRENGTH_PER_REP)}`,
        points: [
          `One rep fewer is fine if the weight went up by more than ${percent(STRENGTH_PER_REP)}.`,
          `100 × 5, then ${+(100 * (1 + 2 * STRENGTH_PER_REP)).toFixed(2)} × 4: progress. 100 × 5, then ${+(100 * (1 + STRENGTH_PER_REP)).toFixed(2)} × 4: about the same.`,
          'Forma uses this math to set your next target.',
        ],
      },
      {
        heading: 'How it moves',
        points: [
          'Reps climb until you reach the top of the range.',
          'Then the weight goes up and the reps drop back.',
          `Light weights: reps go up to ${REP_BRIDGE} past the range, then the weight goes up.`,
          'Your last session shows next to each set.',
        ],
      },
      {
        heading: 'What to expect',
        points: [
          'New exercises jump for 2-3 weeks: that is mostly skill.',
          'Newer lifters progress on most exercises every week.',
          'Experienced lifters progress on some, and may need 2-3 tries for others.',
          'Stuck for 3-4 weeks? Check sleep, food and technique first.',
        ],
      },
    ],
  },
  {
    id: 'warmup',
    title: 'Warm-up',
    summary: 'Warm-up sets matter. Stretching doesn’t.',
    lead: 'Warm-up sets prime the muscle and show you how heavy the day feels. Don’t skip them.',
    parts: [
      {
        heading: 'Warm-up sets',
        points: [
          `Forma gives their weights by each exercise: ${COMPOUND_WARMUP_SETS} for compounds, ${ISOLATION_WARMUP_SETS} for isolations.`,
          'None when the muscle is already warm from an earlier exercise, or in the second half of a superset.',
          'Climb toward your working weight, far from failure.',
          'Use the same technique as your working sets.',
        ],
      },
      {
        heading: 'Example',
        points: [
          `${COMPOUND_WARMUP_SETS} warm-ups: ${warmupSteps(COMPOUND_WARMUP_SETS)}.`,
          `${ISOLATION_WARMUP_SETS} warm-up: ${warmupSteps(ISOLATION_WARMUP_SETS)}.`,
          'Rest 30-60 s between warm-ups and 2-3 min before the first working set.',
        ],
      },
      {
        heading: 'Before you start',
        points: [
          'Optional: 5-15 min of easy cardio before legs, arm swings before upper.',
          'Skip static stretching and foam rolling before lifting. They don’t help and can cost strength.',
        ],
      },
    ],
  },
  {
    id: 'technique',
    title: 'Technique',
    summary: 'Clean reps beat heavy ones.',
    lead: 'Make the target muscle do the work. The weight only matters for comparing weeks.',
    parts: [
      {
        heading: 'Every rep',
        points: [
          'Control the lowering. Don’t drop the weight.',
          'Use the full range of motion, the same every week.',
          'No momentum or body swing: it shifts the work to other muscles.',
        ],
      },
      {
        heading: 'Choosing a weight',
        points: [
          'Pick the weight that hits the target reps at the target RIR with clean form.',
          'Fixing your form may mean going lighter. That’s fine: you’ll grow faster.',
        ],
      },
      {
        heading: 'In the app',
        points: [
          'Every exercise has a 3D demo with setup and form cues: open it from Exercises.',
          'Save seat, pads and your own reminders in Setup and notes, so every week starts the same.',
        ],
      },
    ],
  },
  {
    id: 'gyms',
    title: 'Gyms and machines',
    summary: 'Why each gym keeps its own numbers.',
    lead: 'The same machine is not the same at another gym, even from the same brand.',
    parts: [
      {
        heading: 'Why they differ',
        points: [
          'Weight stacks, pulleys and lever angles change how heavy a load feels.',
          'Seat, pads and wear change where the rep gets hard.',
          '100 lb at one gym tells you little about the other.',
        ],
      },
      {
        heading: 'How Forma handles it',
        points: [
          'Each gym keeps its own history and targets.',
          'Exercises are picked from each gym’s equipment, and stay fixed there for the whole block.',
          'Missing a machine? A same-muscle fill-in takes its place.',
          'Nothing fits a muscle? Its exercises drop. The gym’s page lists those muscles.',
          'A workout with nothing left at that gym is skipped there.',
        ],
      },
      {
        heading: 'Set them up well',
        points: [
          'Add each gym you train at.',
          'Tick only the machines it really has.',
          'Pick the gym before your first set: it locks after that.',
          `Other gym is for a one-off visit. Its first sets start about ${percent(1 - VISIT_ESTIMATE_STRENGTH)} lighter.`,
        ],
      },
      {
        heading: 'Swaps',
        points: [
          'Change a gym’s equipment early in a block. Later swaps break the comparison with last week.',
          'A machine taken? Swap exercise in the workout changes it for that day only.',
          'Not at this gym at all? Say so in the same place and it stays swapped.',
        ],
      },
    ],
  },
  {
    id: 'recovery',
    title: 'Recovery',
    summary: 'Sleep, food, water and cardio.',
    lead: 'You grow between workouts. What you do outside the gym decides how much. General guidance, not medical advice.',
    parts: [
      {
        heading: 'Food',
        points: [
          'Protein: about 0.7-1 g per lb of bodyweight a day (1.6-2.2 g per kg).',
          'Spread it over 3-6 meals, about every 4 hours.',
          'Put most of your carbs around training.',
          'Weigh yourself each morning and compare weekly averages, not single days.',
          'Cutting: lose about 0.5-1% of bodyweight a week. Faster risks muscle.',
        ],
      },
      {
        heading: 'Before a workout',
        points: [
          'Eat fast carbs with some fruit, low in fat and fiber.',
          '30-60 min before: mostly carbs. 2 hours before: a normal meal.',
          'Drink about 1 L of water before training, and 2.5 L or more a day.',
        ],
      },
      {
        heading: 'Sleep',
        points: ['7-9 hours. Short nights show up as lost reps.'],
      },
      {
        heading: 'Cardio and sports',
        points: [
          'Bulking or maintaining: 1-3 easy sessions a week, 15-30 min.',
          'Cutting: more often, easy to moderate.',
          'Do it after lifting or on rest days. Hard cardio right before lifting costs reps.',
          'Sports fit best on rest days.',
        ],
      },
      {
        heading: 'Supplements',
        points: [
          'Creatine monohydrate, daily, has the strongest evidence.',
          'Caffeine before training can help. The rest is optional.',
        ],
      },
    ],
  },
  {
    id: 'points',
    title: 'Points and streaks',
    summary: 'XP for showing up, never for the numbers.',
    lead: 'XP rewards showing up and logging honestly. What you lift never changes it.',
    parts: [
      {
        heading: 'Earn XP',
        points: [
          `${POINTS.set} a set, ${POINTS.setRestSkipped} if you skip its rest. Left and right make one set.`,
          `${POINTS.finish} a workout, +${POINTS.allSets} with every set logged (optional ones aside).`,
          `${POINTS.week} a week on target, ${POINTS.block} a block. XP never drops, except when you remove a set.`,
        ],
      },
      {
        heading: 'Streak',
        points: [
          `Train ${WEEK_TARGET} days a week (fewer if your schedule allows fewer). No target on off weeks.`,
          'Change your plan mid-week and the target follows the days left.',
          `Each week on target: +${Math.round(STREAK_STEP * 100)}% XP, up to +${Math.round(STREAK_STEP * STREAK_MAX_WEEKS * 100)}%.`,
          `“Can’t train today?” excuses ${SKIPS_EXCUSED === 1 ? 'one skip' : SKIPS_EXCUSED + ' skips'} a week. Time off holds your streak, but never grows it.`,
          `${numberWord(STREAK_SAVER_WEEKS).replace(/^./, (letter) => letter.toUpperCase())} weeks on target earn a streak saver: it covers one short week with at least one workout. You hold one at most.`,
          `Back after a missed week? Your first workout earns +${POINTS.comeback} XP.`,
        ],
      },
      {
        heading: 'Bests and badges',
        points: [
          `A best beats every earlier day at that machine. It needs ${BEST_MIN_EARLIER_DAYS} days first; easy weeks and failed sets don’t count.`,
          'Bests pay no XP and friends never see them.',
          'Badges count workouts, weeks, blocks and full rests, never weight. Tap one in Progress to see its tiers.',
        ],
      },
      {
        heading: 'Friends',
        points: [
          'Sign in, then share from Progress → Friends. Invite a friend, or add them by username.',
          'They see your level, streak, weeks and workouts. Never weights, reps or RIR.',
          'The week’s board goes by each person’s own target. Tap a heart to cheer a workout.',
          'Weeks together count the weeks in a row you both hit your targets. Rest weeks and saved weeks don’t break them.',
        ],
      },
    ],
  },
  {
    id: 'terms',
    title: 'Glossary',
    summary: 'The words Forma uses.',
    lead: 'Short definitions for the terms you’ll see.',
    parts: [
      {
        heading: 'Training',
        points: [
          'RIR: reps in reserve, the full reps left when you stop.',
          'Failure: the point where the next full rep won’t go up.',
          'Compound: works several joints, like a press or row.',
          'Isolation: works one joint, like a curl or raise.',
          'Unilateral: one side at a time. Each set is done once per side.',
          'Superset: two exercises back to back, no rest between.',
        ],
      },
      {
        heading: 'Planning',
        points: [
          `Block: ${BLOCK_WEEKS} weeks of training with its own focus muscles.`,
          `Easy week: ${EASY_WEEKS === 1 ? 'the first week' : `the first ${EASY_WEEKS} weeks`} of a block, lighter.`,
          'Off week: a week with no lifting between blocks.',
          'Focus: the muscles a block favors.',
          'Fill-in: an exercise used when your gym lacks a machine.',
        ],
      },
    ],
  },
];
