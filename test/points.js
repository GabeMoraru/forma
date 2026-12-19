// Points. Run: node test/points.js (needs Playwright + Chromium).
// The weekly target (4, fewer when lift days and the 2-in-a-row limit allow fewer), week results (hit, held by announced
// skips, missed), the streak and its bonus, XP that ignores load, frozen targets; then the UI: a finished workout's XP,
// Skip on the rest bar, the header's level ring and the Progress sheet at 320 px.
import assert from 'node:assert/strict';
import open, {launch} from './support/app.js';
import fakeFirebase from './support/firebase.js';
import GYMS from './support/gyms.js';

const days = (lift) => [0, 1, 2, 3, 4, 5, 6].map((d) => ({g: 'home', s: lift.includes(d) ? 'pref' : 'rest'}));
const cfg = (extra = {}) => ({
  days: days([1, 2, 4, 5]),
  gyms: GYMS,
  on: {},
  skip: {},
  keep: {},
  steps: {},
  gym: {},
  setup: {},
  eqv: 2,
  ...extra,
});
const ORDER = ['UA', 'LA', 'UB', 'LB'];
// finished sessions on these dates, two sets each (the first date's first set had its rest skipped)
const sessions = (dates) =>
  Object.fromEntries(
    dates.map((date, n) => {
      const tpl = ORDER[n % 4],
        id = 's_' + date + '_' + tpl,
        set = {load: 50, reps: 5, rir: 1, ts: n * 1000};
      const log = {[tpl + ':0']: [n ? set : {...set, restSkipped: 1}, set]};
      return [id, {id, tpl, date, gym: 'home', log, done: true, started: 1, finished: 2 + n, blk: 'a1', micro: 1}];
    }),
  );
const TRAINED = ['2027-01-04', '2027-01-05', '2027-01-07', '2027-01-08', '2027-01-11', '2027-01-12', '2027-01-14'];

(async () => {
  const browser = await launch();
  try {
    const p = await browser.newPage({viewport: {width: 320, height: 568}, hasTouch: true});
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2027-01-20T12:00:00'));
    await open(p);
    const seed = (c, dates) =>
      p.evaluate(
        ([c, s]) => {
          T.store.cfg = T.norm(c);
          T.store.sess = s;
        },
        [c, sessions(dates)],
      );
    const weeks = () =>
      p.evaluate(() => T.weeks().map((w) => [w.monday, w.target, w.excused, w.done, w.result, w.streak]));

    // Mon/Tue/Thu/Fri lift days: week 1 all four (hit), week 2 three with Friday announced (held), this week one so far
    await seed(cfg({skip: {'2027-01-15': 1}}), [...TRAINED, '2027-01-18']);
    assert.deepEqual(await weeks(), [
      ['2027-01-04', 4, 4, 4, 'hit', 1],
      ['2027-01-11', 4, 3, 3, 'held', 1],
      ['2027-01-18', 4, 4, 1, 'open', 1],
    ]);
    const lines = (id) => p.evaluate((id) => T.sessionPoints(id).lines.map((x) => x.label + ' ' + x.xp), id);
    const first = await lines('s_2027-01-04_UA');
    assert(first.includes('1 set 10') && first.includes('1 set, rest skipped 5'), 'a skipped rest earns 5: ' + first);
    assert(first.includes('Finished 50'));
    assert((await lines('s_2027-01-08_LB')).includes('Week target 100'), 'the 4th workout reaches the target');
    assert(
      (await lines('s_2027-01-18_LB')).some((x) => x.startsWith('Streak ×1.1')),
      'a week after one on target earns +10%',
    );
    // what you lift never changes XP
    const xp = () => p.evaluate(() => T.points().xp);
    const before = await xp();
    await p.evaluate(() => {
      T.store.sess['s_2027-01-04_UA'].log['UA:0'][1].load = 5;
    });
    assert.equal(await xp(), before, 'load does not change XP');
    assert.equal(await p.evaluate(() => T.points().level), await p.evaluate((x) => T.levelOf(x), before));

    // the same week without telling Forma is missed: the streak resets, XP stays
    await seed(cfg(), [...TRAINED, '2027-01-18']);
    assert.deepEqual((await weeks())[1], ['2027-01-11', 4, 4, 3, 'missed', 0]);
    assert(!(await lines('s_2027-01-18_LB')).some((x) => x.startsWith('Streak')), 'no bonus after a missed week');

    // the 2-in-a-row limit caps the target: Mon/Tue/Wed lift days hold 2 (the third is a 3rd in a row)
    await seed(cfg({days: days([1, 2, 3])}), ['2027-01-04']);
    assert.equal((await weeks())[0][1], 2, 'Mon-Wed lift days: target 2');
    // every day a lift day: 4, not 5
    await seed(cfg({days: days([0, 1, 2, 3, 4, 5, 6])}), ['2027-01-04']);
    assert.equal((await weeks())[0][1], 4, 'never more than 4');

    // finished weeks freeze (the app settles them as soon as it sees them): a later change to the usual week leaves them alone
    await seed(cfg(), [...TRAINED, '2027-01-18']);
    await p.waitForTimeout(50);
    assert.deepEqual(await p.evaluate(() => T.store.cfg.weekTargets), {
      '2027-01-04': [4, 4],
      '2027-01-11': [4, 4],
      '2027-01-18': [4, 4],
    });
    assert.equal(await p.evaluate(() => T.settleWeeks()), null, 'nothing left to settle');
    await p.evaluate(() => (T.store.cfg.days = T.store.cfg.days.map((d) => ({...d, s: 'pref'}))));
    assert.equal((await weeks())[0][1], 4, 'more lift days later never raise a frozen target');

    // finished weeks are history: changing the usual week later moves neither their results nor XP, either way
    await seed(cfg(), ['2027-01-04', '2027-01-05', '2027-01-11', '2027-01-12']);
    await p.waitForTimeout(50);
    assert.equal(await p.evaluate(() => T.store.cfg.weeksFinal), '2027-01-11');
    const history = async () => [
      (await weeks())
        .slice(0, 2)
        .map((w) => w[4])
        .join(),
      await xp(),
    ];
    const past = await history();
    assert.equal(past[0], 'missed,missed');
    await p.evaluate(
      () => (T.store.cfg.days = T.store.cfg.days.map((d, i) => ({...d, s: [1, 2].includes(i) ? 'pref' : 'rest'}))),
    );
    assert.deepEqual(await history(), past, 'fewer lift days later: past weeks stay missed, no free XP');
    await p.evaluate(() => (T.store.cfg.days = T.store.cfg.days.map((d) => ({...d, s: 'pref'}))));
    assert.deepEqual(await history(), past, 'and back: nothing lost');

    // turning lift days off after training this week (a holiday next week) keeps the week and its XP
    await seed(cfg({days: days([1, 2])}), ['2027-01-11', '2027-01-12', '2027-01-18', '2027-01-19']);
    await p.waitForTimeout(50);
    const kept = await xp();
    await p.evaluate(() => (T.store.cfg.days = T.store.cfg.days.map((d) => ({...d, s: 'rest'}))));
    await p.waitForTimeout(50);
    assert.equal((await weeks()).at(-1)[4], 'hit', 'still hit with every day off');
    assert.equal(await xp(), kept, 'no XP taken back');

    // changing the usual week mid-week: the target becomes what is still possible (Wed and Thu; Fri would be a 3rd)
    await seed(cfg({days: days([4, 5, 0])}), ['2027-01-11']);
    await p.waitForTimeout(50);
    assert.equal((await weeks()).at(-1)[1], 3, 'Thu, Fri, Sun');
    await p.evaluate(
      () =>
        (T.store.cfg.days = T.store.cfg.days.map((d, i) => ({...d, s: [2, 3, 4, 5].includes(i) ? 'pref' : 'rest'}))),
    );
    await p.waitForTimeout(50);
    assert.equal((await weeks()).at(-1)[1], 2, 'Tue is past: Wed and Thu are left');

    // workouts finished before the prescribed count was kept get it stamped once, so equipment changes leave them be
    await seed(cfg(), ['2027-01-11']);
    await p.evaluate(() => delete T.store.sess['s_2027-01-11_UA'].planned);
    await p.evaluate(() => (T.store.cfg = {...T.store.cfg}));
    await p.waitForTimeout(50);
    assert.equal(typeof (await p.evaluate(() => T.store.sess['s_2027-01-11_UA'].planned)), 'number', 'stamped');

    // a workout dated ahead of this device's clock (another time zone) still leaves this week to show
    await seed(cfg(), ['2027-01-27']);
    assert.equal((await weeks()).at(-1)[0], '2027-01-18', 'this week is there');
    assert.equal(await p.evaluate(() => T.points().week.monday), '2027-01-18');

    // a reached target stays reached: forcing an extra day afterwards raises neither the target nor costs XP
    await seed(cfg({days: days([1, 2])}), ['2027-01-11', '2027-01-12', '2027-01-18', '2027-01-19']);
    await p.waitForTimeout(50);
    assert.equal((await weeks()).at(-1)[4], 'hit');
    const reached = await xp();
    await p.evaluate(() => (T.store.cfg.on['2027-01-23'] = 1));
    assert.deepEqual((await weeks()).at(-1).slice(1, 5), [2, 2, 2, 'hit'], 'still hit after forcing Saturday');
    assert.equal(await xp(), reached, 'XP never goes down');

    // the target follows the planner: a forced Monday next week takes Sunday (it would be 3 in a row)
    await seed(cfg({days: days([4, 6, 0]), on: {'2027-01-11': 1}}), ['2027-01-07']);
    assert.equal((await weeks())[0][1], 2, 'Thu, Sat; not Sun before a forced Mon');

    // training days count, not workouts: two on one day are one day, and only the first pays for finishing
    await seed(cfg(), ['2027-01-04', '2027-01-04']);
    assert.equal((await weeks())[0][3], 1, 'one training day');
    assert(!(await lines('s_2027-01-04_LA')).includes('Finished 50'), 'a second workout that day earns its sets only');

    // one announced skip a week is forgiven, not two
    // (a workout the Friday before, so the whole week counts)
    await seed(cfg({skip: {'2027-01-04': 1, '2027-01-05': 1}}), ['2027-01-01', '2027-01-07', '2027-01-08']);
    assert.deepEqual((await weeks())[1].slice(1, 5), [4, 3, 2, 'missed'], 'two skips and two workouts: missed');

    // signed in: weeks freeze only once the server's copy is in, never from the cache alone (it may be stale)
    const synced = await browser.newPage();
    synced.on('pageerror', (e) => errors.push(e.message));
    // the page's clock brings the server's answer in at once instead of after serverAfter
    await synced.clock.install({time: new Date('2027-01-20T12:00:00')});
    await synced.addInitScript(fakeFirebase, {
      uid: 'u1',
      serverAfter: 5000,
      docs: {
        'data/users/u1/cfg': {j: JSON.stringify(cfg())},
        ...Object.fromEntries(
          Object.entries(sessions(TRAINED)).map(([id, x]) => ['data/users/u1/' + id, {j: JSON.stringify(x)}]),
        ),
      },
    });
    await open(synced, {settleMs: 200});
    assert(!(await synced.evaluate(() => T.ui.serverData)), 'the cached copy shows first');
    const savedTargets = () =>
      synced.evaluate(
        () => JSON.parse(JSON.parse(sessionStorage.getItem('fbDocs'))['data/users/u1/cfg'].j).weekTargets,
      );
    assert.equal(await savedTargets(), undefined, 'nothing frozen from the cache');
    await synced.clock.fastForward(5000);
    await synced.waitForFunction(() => T.ui.serverData);
    await synced.waitForTimeout(300);
    assert.deepEqual(Object.keys((await savedTargets()) ?? {}).length, 3, 'frozen once the server answered');
    await synced.close();

    // a new user: Skip on the rest bar marks the set, finishing shows the XP earned
    const fresh = await browser.newPage({viewport: {width: 320, height: 568}, hasTouch: true});
    fresh.on('pageerror', (e) => errors.push(e.message));
    await open(fresh);
    const tap = (selector) => fresh.locator(selector).first().tap();
    await tap('#go');
    await tap('[data-gid]');
    await tap('#gymForm .primary');
    await tap('#setupDone');
    const day = await fresh.evaluate(() => T.dow(T.today()));
    if ((await fresh.locator(`[data-wd="${day}"][data-mode=pref]`).getAttribute('aria-pressed')) !== 'true')
      await tap(`[data-wd="${day}"][data-mode=pref]`);
    await tap('#viewPlan');
    await tap('[data-view=today]');
    assert.match(await fresh.locator('#levelBtn b').innerText(), /^LV\s*1$/i, 'a new user is level 1');
    assert.match(await fresh.locator('#weekChip').innerText(), /0 of \d this week/, 'Today shows the week’s target');
    await tap('#start');
    await fresh.fill('#L', '20');
    await fresh.fill('#R', '5');
    await tap('[data-rir="1"]');
    await tap('#log');
    assert.match(await fresh.locator('#restSkip').innerText(), /Skip\s*½ XP/, 'Skip says what it costs first');
    await tap('#restSkip');
    assert.equal(
      await fresh.evaluate(
        () => Object.values(T.store.sess)[0].log[Object.keys(Object.values(T.store.sess)[0].log)[0]][0].restSkipped,
      ),
      1,
      'Skip marks the set',
    );
    // updating that set keeps its mark (re-logging can't win the full XP back)
    await fresh.evaluate(() => {
      T.endRest();
      T.ui.session.page = 0;
      T.ui.session.set = 0;
    });
    await fresh.waitForTimeout(300);
    await tap('#log');
    assert.equal(
      await fresh.evaluate(
        () => Object.values(T.store.sess)[0].log[Object.keys(Object.values(T.store.sess)[0].log)[0]][0].restSkipped,
      ),
      1,
      'an updated set keeps its skipped rest',
    );
    await tap('#finish');
    await tap('#confirmFinish');
    await fresh.waitForSelector('dialog[open] .xpGain');
    assert.match(await fresh.locator('.xpHead b').innerText(), /^\+\d+ XP$/);
    assert.match(await fresh.locator('.xpChips').innerText(), /\+5\s+1 set, rest skipped/);
    const fits = () =>
      fresh.evaluate(() => {
        const dialog = document.querySelector('dialog[open]');
        dialog
          .getAnimations({subtree: true})
          .forEach((a) => a.effect?.getComputedTiming().endTime !== Infinity && a.finish());
        return [...dialog.querySelectorAll('*')].every((x) => x.getBoundingClientRect().right <= innerWidth + 0.5);
      });
    assert(await fits(), 'the XP card fits 320 px');
    assert.equal(await fresh.locator('#shareOffer').count(), 0, 'no sharing offer without an account');
    await tap('#done');
    await fresh.waitForTimeout(400);

    // one workout a day: Today says so, and starting another anyway is refused
    assert(await fresh.locator('#start').isDisabled(), 'no second workout today');
    assert.match(await fresh.locator('#start').innerText(), /Done for today/);
    const sessionsBefore = await fresh.evaluate(() => Object.keys(T.store.sess).length);
    await fresh.evaluate(() => T.startSess(T.plan(1)[0]));
    assert.equal(await fresh.evaluate(() => Object.keys(T.store.sess).length), sessionsBefore, 'nothing started');
    assert.match(await fresh.locator('#toast').innerText(), /One workout a day/);

    // the header's ring opens Progress: this week, badges, and the Guide's points section with Back to Progress
    await tap('#levelBtn');
    await fresh.waitForSelector('dialog[open] .lvlHero');
    assert.equal(await fresh.locator('#sheetTitle').textContent(), 'Progress');
    assert.equal(await fresh.locator('.weekDays li').count(), 7);
    assert.equal(await fresh.locator('.weekDays li[data-state=done]').count(), 1, 'today is trained');
    assert.match(
      await fresh.locator('#weekChip').innerText(),
      /1 of \d this week|Week on target/,
      'the chip counts it',
    );
    assert.equal(await fresh.locator('[data-badge=first].earned').count(), 1, 'first workout badge');
    assert(await fits(), 'Progress fits 320 px');
    await tap('#pointsHow');
    await fresh.waitForSelector('dialog[open] .guideLead[data-section=points]');
    await tap('#shClose');
    await fresh.waitForSelector('dialog[open] .lvlHero');
    assert.equal(await fresh.locator('#sheetTitle').textContent(), 'Progress', 'Back returns to Progress');
    assert.deepEqual(errors, []);
    console.log('ok   points');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error('FAIL ' + e.message);
  process.exit(1);
});
