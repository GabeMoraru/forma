// Scheduler regression tests. Run: node test/schedule.js (needs Playwright + Chromium).
// Loads index.html with its internals exposed and checks plan() against fixed dates.
import open, {launch} from './support/app.js';
import GYMS from './support/gyms.js';
const CASES = [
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
