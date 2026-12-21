/* The original user's carry-over from before the app planned blocks: their two gyms and usual week (also the migration
   for data saved before gyms were editable, norm()), the Meso 4 block they were in, its sessions done before the app
   and their starting loads. Read only for `cfg.legacy` saves. */
import {VAR} from './program.ts';
import type {Block, DayMode, Gym, Session, Slot, Templates} from './types.ts';

// the first user's two gyms (also the migration for data saved before gyms were editable)
const WORK = [
  'db',
  'bench',
  'smith',
  'cable',
  'cable2',
  'cableRow',
  'convpress',
  'inclinePress',
  'pecdeck',
  'shoulder',
  'pulldown',
  'csrow',
  'legpress',
  'legext',
  'curlLying',
  'adduct',
];
export const MYGYMS: Gym[] = [
  {
    id: 'home',
    name: 'Personal gym',
    ic: 'home',
    db: 100,
    eq: [...WORK.filter((x) => x !== 'csrow'), 'tbar', 'latRaise', 'preacher', 'crunch', 'curlSeated'],
  },
  {id: 'work', name: 'Work gym', ic: 'work', db: 50, eq: WORK},
];
export const MYDAYS: [string, DayMode][] = [
  ['home', 'rest'],
  ['home', 'pref'],
  ['work', 'pref'],
  ['work', 'rest'],
  ['work', 'pref'],
  ['home', 'off'],
  ['home', 'pref'],
];
// slot: ex (string or {home,work}), sets, rir targets per set, sides (sets listed L/R; unilateral exercises get it from
// slotAt()), ask (keep/drop pending), sup (superset: done straight after the slot before it with no rest between)
const S = (ex: Slot['ex'], sets: number, rir: number[], o: {sides?: 1; ask?: 1; sup?: 1} = {}): Slot => ({
  ex,
  sets,
  rir,
  sides: o.sides,
  ask: o.ask,
  sup: o.sup,
});
/** Meso 4's workouts. Frozen: session logs key their sets by slot index ("UA:3"), so never reorder, insert or remove
    slots (a new one goes at the end). Rep ranges come from the exercise (slotAt), whatever older saves stored. */
export const TPL: Templates = {
  UA: {
    name: 'Upper A',
    type: 'U',
    slots: [
      S('pecfly', 1, [1]),
      S('incline', 2, [1, 0.5]),
      S({home: 'rowH', work: 'rowW'}, 2, [1, 1]),
      S({home: 'kelsoH', work: 'kelsoW'}, 2, [1, 0.5], {sup: 1}),
      S('pushdown', 1, [0]),
      S('ohext', 1, [1]),
      S({home: 'preacher', work: 'dbcurl'}, 2, [1, 0.5]),
      S({home: 'latM', work: 'latC'}, 2, [1, 1]),
      S('pulldown', 1, [0.5]),
      S('revcurl', 1, [0.5]),
    ],
  },
  LA: {
    name: 'Lower A',
    type: 'L',
    slots: [
      S('toepress', 2, [1, 0.5], {sides: 1}),
      S('legext', 2, [1, 0.5]),
      S({home: 'curlS', work: 'curlL'}, 1, [0.5]),
      S('legpress', 1, [1.5]),
      S('adduct', 1, [1]),
      S({home: 'crunchM', work: 'crunchC'}, 2, [1, 0.5]),
      S('wrist', 2, [1, 0]),
      S('neck', 2, [1, 1]),
      S([...VAR.hipThrust], 1, [1]),
    ],
  },
  UB: {
    name: 'Upper B',
    type: 'U',
    slots: [
      S({home: 'rowH', work: 'rowW'}, 2, [1, 1]),
      S({home: 'kelsoH', work: 'kelsoW'}, 2, [1, 0.5], {sup: 1}),
      S('latC', 2, [1, 1]),
      S('pushdown', 1, [0]),
      S('ohext', 1, [1]),
      S('pecfly', 1, [1]),
      S('frontraise', 1, [0.5]),
      S('dbcurl', 2, [0.5, 0.5]),
      S('revcurl', 1, [0.5]),
      S('pulldown', 1, [0.5]),
    ],
  },
  LB: {
    name: 'Lower B',
    type: 'L',
    slots: [
      S('toepress', 2, [1, 0.5], {sides: 1}),
      S('legextU', 2, [1, 0.5], {sides: 1}),
      S({home: 'curlS', work: 'curlL'}, 1, [0.5]),
      S('adduct', 1, [1]),
      S('legpressM', 1, [1]),
      S({home: 'crunchM', work: 'crunchC'}, 2, [1, 0.5]),
      S('wrist', 2, [1, 0]),
      S('neck', 2, [1, 1]),
      S([...VAR.hipThrust], 1, [1]),
    ],
  },
};
export const M4: Block = {id: 'm4', name: 'Block 4', len: 10, startMicro: 9, start: 0, tpl: TPL};
// sessions done before the app (no logs; they only set the queue and the rest-day rule)
export const SEED: Session[] = [
  {id: 'th1', tpl: 'UA', date: '2026-12-15', gym: 'work', done: true, log: {}, blk: 'm4', micro: 9},
  {id: 'th2', tpl: 'LA', date: '2026-12-16', gym: 'work', done: true, log: {}, blk: 'm4', micro: 9},
];
// starting loads from earlier training (read-only baseline). They don't record the gym, so a
// baseline row only seeds a station until that station has sets of its own: [gym-unknown, exercise, date, sets]
export const BASE: [string, string, string, [number, number, number][]][] = [
  ['home', 'pecfly', '2026-12-07', [[130, 6, 1]]],
  [
    'home',
    'incline',
    '2026-12-07',
    [
      [140, 5, 1],
      [140, 4, 0.5],
    ],
  ],
  ['home', 'rowH', '2026-12-07', [[230, 6, 1]]],
  ['home', 'kelsoH', '2026-12-07', [[230, 6, 0.5]]],
  ['home', 'pushdown', '2026-12-07', [[28, 8, 0]]],
  ['home', 'ohext', '2026-12-07', [[43, 6, 1]]],
  [
    'home',
    'preacher',
    '2026-12-07',
    [
      [35, 5, 0.5],
      [35, 4, -1],
    ],
  ],
  [
    'home',
    'latM',
    '2026-12-07',
    [
      [13, 6, 1],
      [13, 5, 1],
    ],
  ],
  ['home', 'pulldown', '2026-12-07', [[120, 5, 0.5]]],
  [
    'work',
    'toepress',
    '2026-12-08',
    [
      [280, 7, 1],
      [280, 6, 0.5],
    ],
  ],
  [
    'work',
    'legext',
    '2026-12-08',
    [
      [210, 6, 1],
      [210, 5, 1],
    ],
  ],
  ['home', 'curlS', '2026-12-08', [[160, 5, 0.5]]],
  ['work', 'legpress', '2026-12-08', [[175, 5, 1.5]]],
  ['work', 'adduct', '2026-12-08', [[75, 6, 1]]],
  ['work', 'wrist', '2026-12-08', [[35, 6, 1]]],
  [
    'work',
    'dbcurl',
    '2026-11-26',
    [
      [40, 5, 0.5],
      [40, 4, 0.5],
    ],
  ],
  [
    'work',
    'latC',
    '2026-11-26',
    [
      [13, 6, 1],
      [13, 6, 1],
    ],
  ],
  ['work', 'frontraise', '2026-11-26', [[15, 5, 0.5]]],
  ['home', 'legextU', '2026-11-06', [[75, 6, 1]]],
];
