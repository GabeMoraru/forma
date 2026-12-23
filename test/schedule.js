// Scheduler regression tests. Run: node test/schedule.js (needs Playwright + Chromium).
// Loads index.html with its internals exposed and checks plan() against fixed dates.
import open, {launch} from './support/app.js';
import GYMS from './support/gyms.js';
import {sessionId} from '../src/model/keys.ts';
import {ORDER} from '../src/model/program.ts';
const dateKey = (d) =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((x) => String(x).padStart(2, '0')).join('-');
// a usual week of lift days (0 = Sunday) at the home gym
const week = (liftDays, gym = 'home') =>
  [0, 1, 2, 3, 4, 5, 6].map((d) => ({g: gym, s: liftDays.includes(d) ? 'pref' : 'rest'}));
const fresh = (more) => ({gyms: GYMS, on: {}, skip: {}, keep: {}, steps: {}, gym: {}, setup: {}, eqv: 2, ...more});
// n finished workouts in queue order on the given weekdays, the last on `last`
function history(n, last, weekdays) {
  const dates = [];
  for (const d = new Date(last + 'T12:00:00'); dates.length < n; d.setDate(d.getDate() - 1))
    if (weekdays.includes(d.getDay())) dates.unshift(dateKey(d));
  return Object.fromEntries(
    dates.map((date, i) => {
      const tpl = ORDER[i % ORDER.length],
        id = sessionId(date, tpl);
      return [
        id,
        {
          id,
          tpl,
          date,
          gym: 'home',
          log: {},
          done: true,
          finished: i + 1,
          blk: 'a1',
          micro: 1 + Math.floor(i / ORDER.length),
        },
      ];
    }),
  );
}
const ahead = (more) => ({
  id: 's_2026-12-22_UA',
  tpl: 'UA',
  date: '2026-12-22',
  gym: 'home',
  log: {'UA:0': [{load: 50, reps: 5, rir: 1}]},
  started: 1,
  blk: 'a1',
  micro: 1,
  ...more,
});
// one Upper A more, on this date
const oneMore = (date) => {
  const id = sessionId(date, 'UA');
  return {[id]: {id, tpl: 'UA', date, gym: 'home', log: {}, done: true, finished: 99, blk: 'a2', micro: 1}};
};
const CASES = [
  {
    name: 'flown west: the workout finished today follows the one dated tomorrow',
    now: '2026-12-21T19:00:00',
    cfg: fresh({days: week([1, 2, 4, 6])}),
    sess: {
      's_2026-12-21_LA': ahead({id: 's_2026-12-21_LA', tpl: 'LA', date: '2026-12-21', done: true, finished: 9}),
      's_2026-12-22_UA': ahead({done: true, finished: 5}),
    },
    want: ['2026-12-24 UB'],
  },
  {
    name: 'flown west: an open workout dated tomorrow is still the open one',
    now: '2026-12-21T19:00:00',
    cfg: fresh({days: week([1, 2, 4, 6])}),
    sess: {'s_2026-12-22_UA': ahead()},
    want: ['2026-12-22 UA', '2026-12-24 LA'],
  },
  {
    name: 'two workouts on Monday count as one day: the week still holds Tue, Thu and Fri',
    now: '2027-01-18T12:00:00',
    cfg: {
      days: [0, 1, 2, 3, 4, 5, 6].map((d) => ({g: 'home', s: [1, 2, 4, 5].includes(d) ? 'pref' : 'rest'})),
      gyms: GYMS,
      on: {},
      skip: {},
      keep: {},
      steps: {},
      gym: {},
      setup: {},
      eqv: 2,
    },
    sess: Object.fromEntries(
      ['UA', 'LA'].map((tpl, n) => {
        const id = 's_2027-01-18_' + tpl;
        return [
          id,
          {id, tpl, date: '2027-01-18', gym: 'home', log: {}, done: true, finished: n + 1, blk: 'a1', micro: 1},
        ];
      }),
    ),
    want: ['2027-01-19 UB', '2027-01-21 LB', '2027-01-22 UA', '2027-01-25 LA'],
  },
  {
    name: 'stale unlogged session from Dec 16 is ignored; order continues UB after LA',
    now: '2026-12-17T12:00:00',
    cfg: {
      days: [
        {g: 'home', s: 'pref'},
        {g: 'home', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'work', s: 'rest'},
        {g: 'work', s: 'pref'},
        {g: 'home', s: 'off'},
        {g: 'home', s: 'pref'},
      ],
      gyms: GYMS,
      legacy: 1,
      on: {'2026-12-18': 1, '2026-12-25': 1},
      skip: {},
      keep: {},
      steps: {},
      gym: {},
      setup: {},
      eqv: 2,
    },
    sess: {
      's_2026-12-16_UB': {
        blk: 'm4',
        date: '2026-12-16',
        gym: 'home',
        id: 's_2026-12-16_UB',
        log: {},
        micro: 9,
        started: 1797482389052,
        tpl: 'UB',
      },
    },
    want: [
      '2026-12-18 UB',
      '2026-12-19 LB',
      '2026-12-21 UA',
      '2026-12-22 LA',
      '2026-12-24 UB',
      '2026-12-25 LB',
      '2027-01-02 UA',
    ],
  },
  {
    name: 'Gabe 12-17 20:33: Fri no lift, Sun no lift, Wed allowed; max 2 in a row, 4 a week',
    now: '2026-12-17T12:00:00',
    cfg: {
      days: [
        {g: 'home', s: 'rest'},
        {g: 'home', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'home', s: 'off'},
        {g: 'home', s: 'pref'},
      ],
      gyms: GYMS,
      legacy: 1,
      on: {},
      skip: {},
      keep: {},
      steps: {},
      gym: {},
      setup: {},
      eqv: 2,
    },
    sess: {
      's_2026-12-16_UB': {
        blk: 'm4',
        date: '2026-12-16',
        gym: 'home',
        id: 's_2026-12-16_UB',
        log: {},
        micro: 9,
        started: 1797482389052,
        tpl: 'UB',
      },
    },
    want: [
      '2026-12-19 UB',
      '2026-12-21 LB',
      '2026-12-22 UA',
      '2026-12-24 LA',
      '2026-12-26 UB',
      '2026-12-28 LB',
      '2027-01-05 UA',
    ],
  },
  {
    name: 'override a no-lift Friday for that date only',
    now: '2026-12-17T12:00:00',
    cfg: {
      days: [
        {g: 'home', s: 'rest'},
        {g: 'home', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'home', s: 'off'},
        {g: 'home', s: 'pref'},
      ],
      gyms: GYMS,
      legacy: 1,
      on: {'2026-12-18': 1},
      skip: {},
      keep: {},
      steps: {},
      gym: {},
      setup: {},
      eqv: 2,
    },
    sess: {},
    want: ['2026-12-18 UB', '2026-12-19 LB', '2026-12-21 UA', '2026-12-22 LA', '2026-12-24 UB'],
  },
];
CASES.push(
  {
    name: 'calendar recovery on a lift day: Sat 19 set to recovery moves UB to Mon',
    now: '2026-12-17T12:00:00',
    cfg: {
      days: [
        {g: 'home', s: 'rest'},
        {g: 'home', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'home', s: 'off'},
        {g: 'home', s: 'pref'},
      ],
      gyms: GYMS,
      legacy: 1,
      keep: {},
      steps: {},
      gym: {},
      setup: {},
      eqv: 2,
      on: {},
      skip: {},
      rec: {'2026-12-19': 1},
    },
    sess: {},
    want: ['2026-12-21 UB', '2026-12-22 LB', '2026-12-24 UA', '2026-12-26 LA'],
  },
  {
    name: 'forced workout never makes a 3rd day in a row (Tue 15, Wed 16 done; Thu 17 forced is dropped)',
    now: '2026-12-17T12:00:00',
    cfg: {
      days: [
        {g: 'home', s: 'rest'},
        {g: 'home', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'home', s: 'off'},
        {g: 'home', s: 'pref'},
      ],
      gyms: GYMS,
      legacy: 1,
      keep: {},
      steps: {},
      gym: {},
      setup: {},
      eqv: 2,
      on: {'2026-12-17': 1},
      skip: {},
      rec: {},
    },
    sess: {},
    want: ['2026-12-19 UB', '2026-12-21 LB', '2026-12-22 UA', '2026-12-24 LA'],
  },
  {
    name: 'forced Wed 23 shifts Tue 22 so Mon-Tue-Wed never runs 3 in a row',
    now: '2026-12-17T12:00:00',
    cfg: {
      days: [
        {g: 'home', s: 'rest'},
        {g: 'home', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'home', s: 'off'},
        {g: 'home', s: 'pref'},
      ],
      gyms: GYMS,
      legacy: 1,
      keep: {},
      steps: {},
      gym: {},
      setup: {},
      eqv: 2,
      on: {'2026-12-23': 1},
      skip: {},
    },
    sess: {},
    want: ['2026-12-19 UB', '2026-12-21 LB', '2026-12-23 UA', '2026-12-24 LA', '2026-12-26 UB'],
  },
  {
    name: 'no-lift date on a planned workout (Mon 21) shifts the queue',
    now: '2026-12-17T12:00:00',
    cfg: {
      days: [
        {g: 'home', s: 'rest'},
        {g: 'home', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'work', s: 'pref'},
        {g: 'home', s: 'off'},
        {g: 'home', s: 'pref'},
      ],
      gyms: GYMS,
      legacy: 1,
      keep: {},
      steps: {},
      gym: {},
      setup: {},
      eqv: 2,
      on: {},
      skip: {'2026-12-21': 1},
    },
    sess: {},
    want: ['2026-12-19 UB', '2026-12-22 LB', '2026-12-23 UA', '2026-12-26 LA'],
  },
  {
    name: 'one lift day a week and that Monday is Rest: the plan carries on from the Monday after',
    now: '2026-12-17T12:00:00',
    cfg: fresh({days: week([1]), skip: {'2026-12-21': 1}}),
    sess: {},
    want: ['2026-12-28 UA', '2027-01-04 LA', '2027-01-11 UB'],
  },
  {
    name: '7-day dead week before each generated block: the block ends Mon 21, the next one starts Tue 29',
    now: '2026-12-21T12:00:00',
    cfg: fresh({days: week([1, 2, 4, 5])}),
    sess: history(47, '2026-12-18', [1, 2, 4, 5]),
    want: ['2026-12-21 LB', '2026-12-29 UA', '2026-12-31 LA', '2027-01-01 UB', '2027-01-04 LB'],
  },
  {
    name: 'forced dates inside the dead week never move the block’s last workout',
    now: '2026-12-21T12:00:00',
    cfg: fresh({days: week([1, 2, 4, 5]), on: {'2026-12-22': 1, '2026-12-23': 1}}),
    sess: history(47, '2026-12-18', [1, 2, 4, 5]),
    want: ['2026-12-21 LB', '2026-12-29 UA', '2026-12-31 LA', '2027-01-01 UB', '2027-01-04 LB'],
  },
  {
    name: 'a chosen workout replaces the one due (Lower A), and the queue carries on from it',
    now: '2026-12-22T12:00:00',
    cfg: fresh({days: week([1, 2, 4, 5]), chosenWorkouts: {1: 'UB'}}),
    sess: history(1, '2026-12-21', [1, 2, 4, 5]),
    want: ['2026-12-22 UB', '2026-12-24 LB', '2026-12-25 UA', '2026-12-28 LA'],
  },
  {
    name: 'a chosen workout keeps its number when its day is skipped; one already trained past changes nothing',
    now: '2026-12-22T12:00:00',
    cfg: fresh({days: week([1, 2, 4, 5]), skip: {'2026-12-22': 1}, chosenWorkouts: {0: 'LB', 1: 'UB'}}),
    sess: history(1, '2026-12-21', [1, 2, 4, 5]),
    want: ['2026-12-24 UB', '2026-12-25 LB'],
  },
  {
    name: 'a workout done in the off week leaves the rest of it off',
    now: '2026-12-23T12:00:00',
    cfg: fresh({days: week([1, 2, 4, 5])}),
    sess: {...history(48, '2026-12-21', [1, 2, 4, 5]), ...oneMore('2026-12-23')},
    want: ['2026-12-29 LA', '2026-12-31 UB', '2027-01-01 LB'],
  },
  {
    name: 'time off: the plan carries on the day after, a forced day inside it is ignored',
    now: '2026-12-21T12:00:00',
    cfg: fresh({
      days: week([1, 2, 4, 5]),
      on: {'2026-12-26': 1},
      breaks: [{from: '2026-12-22', to: '2026-12-31'}],
    }),
    sess: {},
    want: ['2026-12-21 UA', '2027-01-01 LA', '2027-01-04 UB'],
  },
  {
    name: 'a workout with no exercises at the gym is passed over (dumbbells only: Lower A and B), the queue moves on',
    now: '2026-12-19T12:00:00',
    cfg: fresh({
      days: week([0, 1, 2, 3, 4, 5, 6], 'g1'),
      gyms: [{id: 'g1', name: 'Home', ic: 'home', db: 50, eq: ['db']}],
    }),
    sess: {
      's_2026-12-18_UA': {
        id: 's_2026-12-18_UA',
        tpl: 'UA',
        date: '2026-12-18',
        gym: 'g1',
        log: {},
        done: true,
        finished: 1,
        blk: 'a1',
        micro: 1,
      },
    },
    want: ['2026-12-19 UB', '2026-12-21 UA', '2026-12-22 UB', '2026-12-24 UA'],
  },
);
(async () => {
  const b = await launch();
  let fail = 0;
  for (const c of CASES) {
    const p = await b.newPage();
    await p.clock.setFixedTime(new Date(c.now));
    await open(p, {settleMs: 300});
    const got = await p.evaluate((c) => {
      const st = T.store;
      st.cfg = T.norm(c.cfg);
      st.sess = c.sess;
      return T.plan(c.want.length).map((x) => x.date + ' ' + x.tpl);
    }, c);
    const ok = JSON.stringify(got) === JSON.stringify(c.want);
    if (!ok) fail++;
    console.log(
      (ok ? 'ok   ' : 'FAIL ') + c.name + (ok ? '' : '\n  want ' + c.want.join(', ') + '\n  got  ' + got.join(', ')),
    );
    await p.close();
  }
  await b.close();
  process.exit(fail ? 1 : 0);
})();
