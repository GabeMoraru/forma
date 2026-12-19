/* The Guide: how Forma trains you, in short bullets. Numbers come from the model so the text follows the rules. */
import {timeLabel} from '../../lib/dates.ts';
import {LEN, LONG_REST_SECONDS, REST_SECONDS, UNILATERAL_REST_SECONDS} from '../../model/plan.svelte.ts';
import {REP_BRIDGE} from '../../model/select.svelte.ts';
import {POINTS, SKIPS_EXCUSED, STREAK_MAX_WEEKS, STREAK_STEP, WEEK_TARGET} from '../../model/points.svelte.ts';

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
          'Upper A, Lower A, Upper B, Lower B, then repeat.',
          'Every muscle is trained twice a week.',
          'A and B days use different exercises for the same muscles.',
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
    summary: `${LEN}-week blocks, each with its own focus.`,
    lead: 'Training runs in blocks. Each block favors a few muscles, and the favorites rotate.',
    parts: [
      {
        heading: 'A block',
        points: [
          `Week 1 is easy: learn the machines and dial in your setups.`,
          `Weeks 2-${LEN} build: sets go up and RIR comes down.`,
          'Then an Off week: no lifting, so you recover before the next block.',
        ],
      },
      {
        heading: 'Focus',
        points: [
          'Each block has an upper and a lower focus.',
          'Focus muscles reach 2 sets a day first. The rest catch up later in the block.',
          'The focus rotates, so over three blocks every muscle gets its turn.',
          'Adductors, abs, forearms and neck are never a focus: 1 set each.',
        ],
      },
      {
        heading: 'Effort',
        points: [
          'RIR starts at 2 and reaches 0 near the end of the block.',
          'Free-weight and Smith compounds stop at 0-1: failure there costs too much fatigue.',
        ],
      },
      {
        heading: 'Exercises',
        points: [
          'They change between blocks, so different muscle regions get worked.',
          'They stay the same within a block, so each week compares with the last.',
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
          'One workout a day, at most 4 in a calendar week.',
          'Never 3 days in a row: by the third day, fatigue left from the first two costs you reps.',
          'Missed a workout? It moves to your next free day. Nothing is skipped.',
        ],
      },
      {
        heading: 'Calendar',
        points: [
          'Tap a workout to make that day No lift.',
          'Tap a rest day to force a workout there.',
          'Rest: Forma may use the day to catch up. No lift: never.',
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
          '4-6 reps. Neck and abs: 8-12.',
          'Heavy, low-rep sets grow muscle as well as high reps, with less fatigue and soreness.',
          'You recover in time to train the muscle again a few days later.',
        ],
      },
      {
        heading: 'Intensity is the point',
        points: [
          '1-2 sets of 4-6 looks like little. It is enough only if every set is near your true limit.',
          'Most people stop well short of failure and think they are close. Push until the reps slow on their own.',
          'Hard, not sloppy: every rep controlled, full range, same form as the first.',
        ],
      },
      {
        heading: 'RIR: reps in reserve',
        points: [
          'How many more full reps you could do when you stop.',
          'RIR 2: stop with 2 clean reps left. RIR 0: the next full rep would fail.',
          'Most people guess high. RIR 1 means one more rep at an all-out effort, not one more easy rep.',
          'Log it honestly. The next target is built on it.',
        ],
      },
      {
        heading: 'Never past failure',
        points: [
          'No partial reps, forced reps or half reps at the end of a set.',
          'They add fatigue, not growth, and blur what you logged.',
          'Logged Fail? It turns red: stop a rep sooner next time.',
        ],
      },
      {
        heading: 'Rest',
        points: [
          `Most exercises: ${minutes(REST_SECONDS)}.`,
          `Leg presses and hack squat: ${minutes(LONG_REST_SECONDS)}. They are the most demanding lifts.`,
          `One side at a time: ${UNILATERAL_REST_SECONDS} s between sides and after the set.`,
          'The timer starts when you log a set. The next set unlocks when it ends.',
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
        heading: 'A rep is worth about 2.5%',
        points: [
          'One rep fewer is fine if the weight went up by more than 2.5%.',
          '100 × 5, then 105 × 4: progress. 100 × 5, then 102.5 × 4: about the same.',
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
          'Forma lists them next to each exercise: 2 for compounds, 1 for isolations.',
          'None when the muscle is already warm from an earlier exercise.',
          'Climb toward your working weight, far from failure.',
          'Use the same technique as your working sets.',
        ],
      },
      {
        heading: 'Example',
        points: [
          '2 warm-ups: about 50% × 3-5, then 75% × 2-3.',
          '1 warm-up: about 60-75% × 3-5.',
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
          'Save seat and pad settings in Machine setup so every week starts the same.',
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
          'Other gym is for a one-off visit. Its first sets start about 10% lighter.',
        ],
      },
      {
        heading: 'Swaps',
        points: [
          'Change a gym’s equipment early in a block. Later swaps break the comparison with last week.',
          'A machine out of order? Untick it: its fill-in takes over until it’s back.',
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
          `${POINTS.finish} a workout, +${POINTS.allSets} with every set logged.`,
          `${POINTS.week} a week on target, ${POINTS.block} a block. XP never goes down.`,
        ],
      },
      {
        heading: 'Streak',
        points: [
          `Train ${WEEK_TARGET} days a week (fewer if your schedule allows fewer). No target on off weeks.`,
          'Change your plan mid-week and the target follows the days left.',
          `Each week on target: +${Math.round(STREAK_STEP * 100)}% XP, up to +${Math.round(STREAK_STEP * STREAK_MAX_WEEKS * 100)}%.`,
          `“Can’t train today?” excuses ${SKIPS_EXCUSED === 1 ? 'one skip' : SKIPS_EXCUSED + ' skips'} a week. Silent misses reset it.`,
        ],
      },
      {
        heading: 'Friends',
        points: [
          'Sign in, then share from Progress → Friends. Add friends by username.',
          'They see level, streak and workouts. Never weights, reps or RIR.',
          'The board ranks the week’s XP. Tap the heart to cheer a workout.',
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
          `Block: ${LEN} weeks of training with its own focus muscles.`,
          'Easy week: the first week of a block, lighter.',
          'Off week: a week with no lifting between blocks.',
          'Focus: the muscles a block favors.',
          'Fill-in: an exercise used when your gym lacks a machine.',
        ],
      },
    ],
  },
];
