// Points. Run: node test/points.js (needs Playwright + Chromium).
// The weekly target (4, fewer when lift days and the 2-in-a-row limit allow fewer), week results (hit, held by announced
// skips, missed), the streak and its bonus, XP that ignores load, frozen targets; then the UI: a finished workout's XP,
// Skip on the rest bar, the header's level ring and the Progress sheet at 320 px.
import assert from 'node:assert/strict';
import open, {launch, settled} from './support/app.js';
import fakeFirebase from './support/firebase.js';
import GYMS from './support/gyms.js';
import {logKey, sessionId} from '../src/model/keys.ts';
import {ORDER} from '../src/model/program.ts';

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
// finished sessions on these dates, two sets each (the first date's first set had its rest skipped)
const sessions = (dates) =>
  Object.fromEntries(
    dates.map((date, n) => {
      const tpl = ORDER[n % ORDER.length],
        id = sessionId(date, tpl),
        set = {load: 50, reps: 5, rir: 1, ts: n * 1000};
      const log = {[logKey(tpl, 0)]: [n ? set : {...set, restSkipped: 1}, set]};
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
    const XP = await p.evaluate(() => T.POINTS);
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
    assert(
      first.includes('1 set ' + XP.set) && first.includes('1 set, rest skipped ' + XP.setRestSkipped),
      'a skipped rest earns less: ' + first,
    );
    assert(first.includes('Finished ' + XP.finish));
    assert((await lines('s_2027-01-08_LB')).includes('Week target ' + XP.week), 'the 4th workout reaches the target');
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

    // finished weeks freeze with their count (the app settles them as soon as it sees them): a later change to the usual
    // week leaves them alone
    await seed(cfg(), [...TRAINED, '2027-01-18']);
    await p.waitForTimeout(50);
    assert.deepEqual(await p.evaluate(() => T.store.cfg.weekTargets), {
      '2027-01-04': [4, 4, 4],
      '2027-01-11': [4, 4, 3],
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
    assert(
      !(await lines('s_2027-01-04_LA')).includes('Finished ' + XP.finish),
      'a second workout that day earns its sets only',
    );

    // one announced skip a week is forgiven, not two
    // (a workout the Friday before, so the whole week counts)
    await seed(cfg({skip: {'2027-01-04': 1, '2027-01-05': 1}}), ['2027-01-01', '2027-01-07', '2027-01-08']);
    assert.deepEqual((await weeks())[1].slice(1, 5), [4, 3, 2, 'missed'], 'two skips and two workouts: missed');

    // the device's date moves (as at midnight or back from the background)
    const at = async (date) => {
      await p.clock.setFixedTime(new Date(date + 'T12:00:00'));
      await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await p.waitForTimeout(50);
    };
    // the nth workout (its template follows n), finished on this date
    const finishOn = (date, n) =>
      p.evaluate(
        ([id, x]) => (T.store.sess[id] = x),
        Object.entries(sessions([...Array(n).fill('2000-01-01'), date])).at(-1),
      );

    // a skip announced after the week was first seen still holds the streak
    await at('2027-01-20');
    await seed(cfg(), [...TRAINED.slice(0, 4), '2027-01-11', '2027-01-12', '2027-01-14', '2027-01-15', '2027-01-18']);
    await at('2027-01-21');
    await p.evaluate(() => (T.store.cfg.skip['2027-01-21'] = 1));
    await at('2027-01-22');
    await finishOn('2027-01-22', 9);
    await at('2027-01-25');
    assert.deepEqual((await weeks())[2].slice(1, 6), [4, 3, 2, 'missed', 0], 'Mon, Fri: short by more than the skip');
    await at('2027-01-19');
    await seed(cfg(), [...TRAINED.slice(0, 4), '2027-01-11', '2027-01-12', '2027-01-14', '2027-01-15', '2027-01-18']);
    await finishOn('2027-01-19', 9);
    await at('2027-01-21');
    await p.evaluate(() => (T.store.cfg.skip['2027-01-21'] = 1));
    await at('2027-01-22');
    await finishOn('2027-01-22', 10);
    await at('2027-01-25');
    assert.deepEqual((await weeks())[2].slice(1, 6), [4, 3, 3, 'held', 2], 'the late skip is excused');
    assert.deepEqual(await p.evaluate(() => T.store.cfg.weekTargets['2027-01-18']), [4, 3, 3], 'and final');

    // a workout carried past midnight into the next week (sets logged, not finished): its week waits for it
    const beforeFriday = [
      ...TRAINED.slice(0, 4),
      ...['11', '12', '14', '15', '18', '19', '21'].map((d) => '2027-01-' + d),
    ];
    await at('2027-01-22');
    await seed(cfg(), beforeFriday);
    const [fridayId, friday] = Object.entries(sessions([...beforeFriday, '2027-01-22'])).at(-1);
    await p.evaluate(([id, x]) => (T.store.sess[id] = {...x, done: false, finished: undefined}), [fridayId, friday]);
    await at('2027-01-25');
    assert.equal((await weeks())[2][4], 'open', 'its week stays open while the workout is');
    assert.equal(await p.evaluate(() => T.store.cfg.weekTargets['2027-01-18'].length), 2, 'and is not sealed');
    await p.evaluate((id) => Object.assign(T.store.sess[id], {done: true, finished: Date.now()}), fridayId);
    await p.waitForTimeout(50);
    assert.deepEqual((await weeks())[2].slice(3, 5), [4, 'hit'], 'finishing it the next morning counts');
    assert.deepEqual(await p.evaluate(() => T.store.cfg.weekTargets['2027-01-18']), [4, 4, 4], 'then it is sealed');

    // badges: tiers of one count, the nearest one next; the streak's own count is the streak now
    const badge = (id) => p.evaluate((id) => T.badges().find((b) => b.id === id).earned, id);
    assert(await badge('w10'), '12 workouts');
    assert(!(await badge('w25')));
    assert(!(await badge('full')), 'two sets a workout is not every set');
    assert(await badge('r5'), 'one skipped rest leaves 11 rested workouts');
    const {badge: nearest, count} = await p.evaluate(() => T.nextBadge());
    assert.deepEqual([nearest.id, count, nearest.need], ['s4', 3, 4]);

    // a block ending mid-week (its deload starts) re-judges the week even when this launch never saw the old plan
    // (the target was kept by an earlier launch or another device), and the finish sheet already pays the week
    const liftDates = [];
    for (let d = new Date('2027-01-19T12:00:00'); liftDates.length < 48; d.setDate(d.getDate() - 1))
      if ([1, 2, 4, 5].includes(d.getDay())) liftDates.unshift(d.toISOString().slice(0, 10));
    await at('2027-01-19');
    await seed(cfg({weekTargets: {'2027-01-18': [4, 4]}}), liftDates.slice(0, 47));
    await p.waitForTimeout(50);
    assert.equal(await p.evaluate(() => T.isDeadDay('2027-01-20')), false);
    const blockEndLines = await p.evaluate(
      ([id, x]) => {
        T.store.sess[id] = x;
        return T.sessionPoints(id).lines.map((line) => line.label);
      },
      Object.entries(sessions(liftDates)).at(-1),
    );
    assert(await p.evaluate(() => T.isDeadDay('2027-01-20')), 'the 48th workout ends the block');
    assert(blockEndLines.includes('Week target'), 'Mon and Tue are the week: ' + blockEndLines);
    // its recap waits on Today through the off week, tells it screen by screen, and closes for good
    assert.match(await p.locator('#blockCard').innerText(), /Block 1 done\s+48 workouts/);
    assert.deepEqual(
      await p.evaluate(() => {
        const {workouts, sets, gains, next} = T.blockRecap('a1');
        return [workouts, sets, gains.every(({percent}) => percent >= 0), next.name];
      }),
      [48, 96, true, 'Block 2'],
    );
    await p.locator('#blockCard .row').tap();
    await p.waitForSelector('dialog[open] [data-step=done]');
    await p.locator('#recapNext').tap();
    await p.waitForSelector('dialog[open] [data-step=body]');
    await p.evaluate(() => T.closeSheet());
    await p.locator('#blockCard .round').tap();
    await p.locator('#blockCard').waitFor({state: 'detached'});
    assert.equal(await p.evaluate(() => T.store.cfg.blockRecapSeen), 'a1');
    await at('2027-01-25');
    assert.deepEqual((await weeks()).at(-2).slice(1, 5), [2, 2, 2, 'hit'], 'the deload week does not miss');
    await at('2027-01-20');

    // changing the plan never forgives days already missed: Mon and Tue passed silently, then a far-away forced day
    // comes and goes, then the usual week turns to rest
    await seed(cfg(), TRAINED.slice(0, 4));
    await p.waitForTimeout(50);
    await p.evaluate(() => (T.store.cfg.on['2027-02-20'] = 1));
    await p.waitForTimeout(50);
    await p.evaluate(() => delete T.store.cfg.on['2027-02-20']);
    await p.waitForTimeout(50);
    assert.equal((await weeks()).at(-1)[1], 4, 'a forced day weeks away changes nothing');
    await p.evaluate(() => (T.store.cfg.days = T.store.cfg.days.map((d) => ({...d, s: 'rest'}))));
    await p.waitForTimeout(50);
    assert.deepEqual((await weeks()).at(-1).slice(1, 4), [2, 2, 0], 'Mon and Tue still count');
    await p.evaluate(
      () =>
        (T.store.cfg.days = T.store.cfg.days.map((d, i) => ({...d, s: [1, 2, 4, 5].includes(i) ? 'pref' : 'rest'}))),
    );
    await p.waitForTimeout(50);
    assert.equal((await weeks()).at(-1)[1], 2, 'the target never rises again');
    await at('2027-01-25');
    assert.equal((await weeks())[2][4], 'missed', 'missed, not a rest week');
    await at('2027-01-20');

    // an ended week is final, count too: setting the clock back to log a workout in it flips nothing,
    // and workouts now dated after "today" keep their XP
    await seed(cfg(), [...TRAINED, '2027-01-18', '2027-01-19']);
    await p.waitForTimeout(50);
    const honest = await xp();
    await at('2027-01-15');
    assert((await xp()) >= honest, 'XP never drops when the clock goes back');
    await finishOn('2027-01-15', 9);
    await at('2027-01-20');
    assert.deepEqual((await weeks())[1].slice(3, 6), [3, 'missed', 0], 'last week stays missed');

    // a new user's first week starts with their first workout, not on the day they set up
    await at('2027-01-18');
    await seed(cfg(), []);
    await p.waitForTimeout(50);
    assert.equal(await p.evaluate(() => T.store.cfg.weekTargets), undefined, 'nothing kept before a workout');
    await at('2027-01-21');
    await finishOn('2027-01-21', 0);
    await at('2027-01-22');
    await finishOn('2027-01-22', 1);
    await at('2027-01-25');
    assert.deepEqual((await weeks())[0].slice(1, 6), [2, 2, 2, 'hit', 1], 'Thu and Fri were the week');
    assert.match(await p.locator('#weekCard').innerText(), /Last week: 2 of 2/, 'Today says how the first week went');
    await p.locator('#weekCard .row').tap();
    await p.waitForSelector('dialog[open] .recapWeek');
    await p.locator('#recapDone').tap();
    await p.locator('#weekCard').waitFor({state: 'detached'});
    assert.equal(await p.evaluate(() => T.store.cfg.recapSeen), '2027-01-18', 'opened once, it stays gone');
    await at('2027-01-20');

    // coming back: the first workout after a missed week earns the bonus, once; Today looks ahead instead of scolding
    const note = () => p.locator('#missedNote').innerText();
    await seed(cfg(), [...TRAINED.slice(0, 4), '2027-01-12']);
    await p.waitForTimeout(50);
    assert.equal(await note(), `New week, fresh streak. Your next workout earns +${XP.comeback} XP.`);
    await finishOn('2027-01-19', 5);
    await finishOn('2027-01-20', 6);
    const comeback = 'Comeback ' + XP.comeback;
    assert((await lines(sessionId('2027-01-19', ORDER[1]))).includes(comeback), 'the first workout back');
    assert(!(await lines(sessionId('2027-01-20', ORDER[2]))).includes(comeback), 'only the first');

    // 4 weeks on target earn a streak saver: a short week with a workout spends it, one with none does not
    const fourWeeks = ['2026-12-21', '2026-12-28', '2027-01-04'].flatMap((monday) =>
      [0, 1, 3, 4].map((n) => new Date(Date.parse(monday) + n * 864e5).toISOString().slice(0, 10)),
    );
    const mondayWeeks = ['14', '15', '17', '18'].map((d) => '2026-12-' + d);
    await seed(cfg(), [...mondayWeeks, ...fourWeeks, '2027-01-11']);
    assert.deepEqual((await weeks()).at(-2).slice(3, 6), [1, 'saved', 4], 'one workout and the saver keep the streak');
    assert.equal(await p.evaluate(() => T.points().saver), false, 'it is spent');
    await seed(cfg(), [...mondayWeeks, ...fourWeeks]);
    assert.deepEqual((await weeks()).at(-2).slice(3, 6), [0, 'missed', 0], 'no workout at all: missed');
    assert.equal(await p.evaluate(() => T.points().saver), true, 'the saver waits');

    // a workout moved to a rest day is no skip: another one that week is still excused
    await seed(cfg({days: days([1, 2, 4, 6]), skip: {'2027-01-12': 1, '2027-01-16': 1}, on: {'2027-01-13': 1}}), [
      ...TRAINED.slice(0, 4),
      '2027-01-11',
      '2027-01-13',
      '2027-01-14',
    ]);
    assert.deepEqual((await weeks())[1].slice(1, 5), [4, 3, 3, 'held'], 'Tue moved to Wed, Sat skipped');

    // time off, judged on return (the app never opened meanwhile): it holds the streak and never grows it, for part of a
    // week or a whole one; the full target reached anyway counts
    await seed(cfg({breaks: [{from: '2027-01-12', to: '2027-01-17'}]}), TRAINED.slice(0, 5));
    assert.deepEqual((await weeks())[1].slice(1, 6), [4, 1, 1, 'held', 1], 'one workout, then time off');
    assert(!(await lines(sessionId('2027-01-11', ORDER[0]))).some((x) => x.startsWith('Week target')), 'no week XP');
    await seed(cfg({breaks: [{from: '2027-01-11', to: '2027-01-17'}]}), TRAINED.slice(0, 4));
    assert.deepEqual((await weeks())[1].slice(1, 6), [4, 0, 0, 'held', 1], 'a whole week off');
    await seed(cfg({breaks: [{from: '2027-01-15', to: '2027-01-15'}]}), [...TRAINED, '2027-01-16']);
    assert.deepEqual((await weeks())[1].slice(1, 6), [4, 4, 4, 'hit', 2], 'a day off, and still four workouts');
    // taken for the rest of this week: nothing earned, Today says the streak holds; undone, all is as before
    await seed(cfg(), [...TRAINED.slice(0, 4), '2027-01-11', '2027-01-12', '2027-01-14', '2027-01-15', '2027-01-18']);
    await at('2027-01-19');
    const chip = () => p.locator('#weekChip').innerText();
    const beforeTimeOff = [(await weeks()).at(-1), await xp()];
    assert.equal(await p.evaluate(() => T.takeTimeOff('2027-01-19', '2027-01-25')), '');
    await p.waitForTimeout(50);
    assert.deepEqual((await weeks()).at(-1).slice(1, 6), [4, 1, 1, 'held', 2]);
    assert.match(await chip(), /Streak kept/);
    assert.equal(await xp(), beforeTimeOff[1], 'time off earns nothing');
    await p.evaluate(() => T.ui.planChange.undo());
    await p.waitForTimeout(50);
    assert.deepEqual([(await weeks()).at(-1), await xp()], beforeTimeOff);
    assert.match(await chip(), /1 of 4 this week/);
    // ended early, the week asks for the days left again
    await at('2027-01-18');
    await seed(cfg(), TRAINED.slice(0, 4));
    await p.waitForTimeout(50);
    assert.equal(await p.evaluate(() => T.takeTimeOff('2027-01-18', '2027-01-28')), '');
    await p.waitForTimeout(50);
    assert.deepEqual((await weeks()).at(-1).slice(1, 5), [4, 0, 0, 'held']);
    assert.equal(await p.evaluate(() => T.sharedProfile().week.target), 0, 'friends see a rest');
    await at('2027-01-20');
    assert.equal(await p.locator('#heroName').innerText(), 'Time off');
    await p.locator('#endTimeOff').tap();
    await p.waitForTimeout(50);
    assert.deepEqual((await weeks()).at(-1).slice(1, 5), [4, 2, 0, 'open'], 'Thu and Fri hold the streak');

    // a missed workout, once nothing newer is said there: said the day after, with a day that still saves the week; gone once a workout is finished
    await at('2027-01-19');
    await p.evaluate(() => (T.ui.planChange = null));
    await seed(cfg(), [...TRAINED.slice(0, 4), '2027-01-18']);
    await p.waitForTimeout(50);
    assert.equal(await p.locator('#missedNote').count(), 0, 'due today is not missed');
    await at('2027-01-20');
    assert.match(await note(), /^Lower A was due yesterday\. One more day keeps you on target\./);
    assert.equal(await p.evaluate(() => T.dayStatus('2027-01-19').kind), 'missed');
    await finishOn('2027-01-20', 5);
    await p.locator('#missedNote').waitFor({state: 'detached'});
    await at('2027-01-20');

    // a unilateral exercise's Left and Right are one set
    const unilateral = await p.evaluate(() => {
      for (const tpl of T.ORDER) {
        const x = {id: 'uni', tpl, date: '2027-01-18', gym: 'home', log: {}, done: true, started: 1, finished: 2};
        Object.assign(x, {blk: 'a1', micro: 1, unilateralSetsPerSide: 1});
        const i = T.slotsOf(x).find(({sl}) => sl.sides)?.i;
        if (i === undefined) continue;
        const set = {load: 20, reps: 10, rir: 1};
        x.log[T.logKey(tpl, i)] = [set, set, set, {...set, restSkipped: 1}];
        T.store.sess = {uni: x};
        const lines = T.sessionPoints('uni').lines.map((line) => line.label + ' ' + line.xp);
        const shown = T.totalSets(T.muscleSets([x]));
        x.log[T.logKey(tpl, i)].pop();
        return {lines, shown, finished: T.setsAskedLogged(x)};
      }
    });
    assert(unilateral, 'a workout with a unilateral exercise');
    assert(
      unilateral.lines.includes('1 set ' + XP.set) &&
        unilateral.lines.includes('1 set, rest skipped ' + XP.setRestSkipped),
      String(unilateral.lines),
    );
    assert.deepEqual(
      [unilateral.shown, unilateral.finished],
      [2, 1],
      'the user sees pairs; one side alone is not finished',
    );

    // Progress shows the bonus this week's workouts earn (a week on target raises next week's)
    await seed(cfg({days: days([1, 2])}), ['2027-01-11', '2027-01-12', '2027-01-18', '2027-01-19']);
    await p.waitForTimeout(50);
    await p.evaluate(() => T.openProgress());
    assert.match(await p.locator('dialog[open] #streak').innerText(), /^2\s*-week streak$/);
    assert.match(await p.locator('#streakBonus').innerText(), /×1\.1$/);
    await p.evaluate(() => T.closeSheet());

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
    // started two days ago and left open: the time it took comes from its sets
    await fresh.evaluate(() => (Object.values(T.store.sess)[0].started = Date.now() - 2 * 86400000));
    assert.deepEqual(
      await fresh.evaluate(() => ['t4', 't78', 'zz9'].map(T.badgeName)),
      ['4 weeks on target', '78 weeks on target', 'Badge'],
      'a newer build’s badge ids read as names',
    );
    // while the finished sheet's code loads the button says so, and Close calls it off
    let release;
    const held = new Promise((resolve) => (release = resolve));
    for (const code of ['**/CompleteSheet-*.js', '**/GuideSection-*.js'])
      await fresh.route(code, async (route) => {
        await held;
        await route.continue();
      });
    await tap('#finish');
    await tap('#confirmFinish');
    await fresh.waitForSelector('#confirmFinish:disabled:has-text("Finishing…")');
    await tap('#shClose');
    // a sheet whose code comes late doesn't replace the one asked for after it
    await fresh.evaluate(() => {
      void T.openGuideSection('points');
      return T.openGuide();
    });
    release();
    await fresh.waitForLoadState('networkidle');
    assert.equal(await fresh.locator('#sheetTitle').innerText(), 'Guide', 'the last sheet asked for stays');
    assert(await fresh.evaluate(() => !!T.liveSession()), 'closed while it loaded: not finished');
    await tap('#shClose');
    await settled(fresh);
    // the medal's code can't load: its row names it all the same, and the stage keeps its light
    await fresh.route('**/Medal-*.js', (route) => route.abort());
    await tap('#finish');
    await tap('#confirmFinish');
    await fresh.waitForSelector('dialog[open] .xpGain');
    await fresh.waitForSelector('.strikeRow[data-named]:has-text("First workout")');
    assert.equal(await fresh.locator('.stage[data-dimmed]').count(), 0, 'no medal: the stage never dims');
    await fresh.unroute('**/Medal-*.js');
    assert.match(await fresh.locator('dialog[open] .stage').innerText(), /Minutes?\s+\d{1,2}\b/, 'not days of minutes');
    assert.equal(await fresh.locator('.strikeRow').count(), 1, 'one medal: the first workout');
    assert.match(await fresh.locator('.xpHead b').innerText(), /^\+\d+ XP$/);
    assert.match(await fresh.locator('.xpChips').innerText(), /\+5\s+1 set, rest skipped/);
    const fits = () =>
      fresh.evaluate(() => {
        const dialog = document.querySelector('dialog[open]');
        dialog
          .getAnimations({subtree: true})
          .forEach((a) => a.effect?.getComputedTiming().endTime !== Infinity && a.finish());
        // (the muscle strip scrolls sideways by itself)
        return [...dialog.querySelectorAll('*')].every(
          (x) => x.getBoundingClientRect().right <= innerWidth + 0.5 || x.parentElement.closest('.bodyMuscles'),
        );
      });
    assert(await fits(), 'the XP card fits 320 px');
    assert.equal(await fresh.locator('#shareOffer').count(), 0, 'no sharing offer without an account');
    await tap('#done');
    await fresh.waitForTimeout(400);

    // one workout a day: Today shows the finished one, and starting another anyway is refused
    assert.equal(await fresh.locator('#start').count(), 0, 'no second workout today');
    assert.match(await fresh.locator('.hero').innerText(), /Upper A\s+Done today\s+1 set/);
    // it can be put right: a set corrected keeps its skipped rest; the only set can't be removed
    const onlySet = () => fresh.evaluate(() => Object.values(Object.values(T.store.sess)[0].log)[0][0]);
    await tap('#reviewWorkout');
    await tap('.loggedSets [data-set]');
    await tap('[aria-label="Increase Reps"]');
    await tap('#saveSet');
    const corrected = await onlySet();
    assert.deepEqual([corrected.reps, corrected.restSkipped], [6, 1], 'the set is corrected');
    await tap('.loggedSets [data-set]');
    await tap('#removeFinishedSet');
    assert.match(await fresh.locator('#setProblem').innerText(), /needs one set/);
    assert(await onlySet(), 'the last set stays');
    await tap('#shClose');
    const sessionsBefore = await fresh.evaluate(() => Object.keys(T.store.sess).length);
    assert.match(await fresh.evaluate(() => T.startSess(T.plan(1)[0])), /One workout a day/, 'and says why');
    assert.equal(await fresh.evaluate(() => Object.keys(T.store.sess).length), sessionsBefore, 'nothing started');

    // the header's ring opens Progress: this week, badges, and the Guide's points section with Back to Progress
    await tap('#levelBtn');
    await fresh.waitForSelector('dialog[open] .lvlHero');
    assert.equal(await fresh.locator('#sheetTitle').textContent(), 'Progress');
    assert.match(await fresh.locator('.weekNote').innerText(), /^1 of \d workouts?$/, 'today is trained');
    assert.match(
      await fresh.locator('#weekChip').innerText(),
      /1 of \d this week|Week on target/,
      'the chip counts it',
    );
    assert.equal(await fresh.locator('[data-badge=first].earned').count(), 1, 'first workout badge');
    await tap('[data-family=workouts]');
    await tap('[data-tier=w10]');
    assert.match(await fresh.locator('.medalFront').innerText(), /10 workouts/, 'its tiers');
    await tap('#allBadges');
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
