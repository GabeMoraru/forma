// The calendar. Run: node test/calendar.js (needs Playwright + Chromium).
// The usual week shows on it; a day opens a sheet that changes, skips or adds its workout, each with Undo; a finished day
// opens its workout. A forced day that would be a 3rd in a row is refused; an off week day offers no workout.
import assert from 'node:assert/strict';
import open, {launch} from './support/app.js';

const browser = await launch();
try {
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  await page.clock.setFixedTime(new Date('2026-12-18T12:00:00'));
  await open(page);
  for (const selector of ['#go', '[data-gid]', '#gymForm .primary', '#setupDone', '#viewPlan', '[data-view=week]'])
    await page.click(selector);
  // Wednesday is Rest for a new user
  const wednesdays = ['2026-12-23', '2026-12-30'];
  const workoutsOn = () =>
    page.evaluate(
      (days) => days.map((d) => document.querySelectorAll(`.cd.workout[data-day="${d}"]`).length),
      wednesdays,
    );
  const planned = () => page.locator('.dayWorkout').evaluateAll((all) => all.map((x) => x.style.gridArea).join());
  const before = await planned();
  assert.deepEqual(await workoutsOn(), [0, 0], 'Wednesdays start without a workout');
  // Tuesday off and Wednesday on: the workouts move there
  await page.click('[data-wd="2"][data-mode=rest]');
  await page.click('[data-wd="3"][data-mode=pref]');
  await page.waitForFunction((d) => document.querySelector(`.cd.workout[data-day="${d}"]`), wednesdays[0]);
  assert.deepEqual(await workoutsOn(), [1, 1], 'a Lift day gets its workouts');
  await page.click('[data-wd="3"][data-mode=rest]');
  await page.click('[data-wd="2"][data-mode=pref]');
  await page.waitForFunction((d) => !document.querySelector(`.cd.workout[data-day="${d}"]`), wednesdays[0]);
  assert.equal(await planned(), before, 'and back: the plan is as it was');

  // a day opens its sheet; nothing changes until an action is tapped, and every change can be undone
  const plan = () => page.evaluate(() => T.plan(6).map((x) => x.date + ' ' + x.tpl));
  const marks = () => page.evaluate(() => JSON.stringify([T.store.cfg.skip, T.store.cfg.on, T.store.cfg.breaks ?? []]));
  const openDay = async (date) => {
    await page.click(`.cd[data-day="${date}"]`);
    await page.waitForSelector('dialog[open] #dayFacts');
  };
  const untouched = [await plan(), await marks()];
  await openDay('2026-12-22');
  assert.deepEqual([await plan(), await marks()], untouched, 'opening a day changes nothing');
  // moved to a day of choice: rest here, train there
  await page.click('#skipDay');
  assert.match(await page.locator('#calChange').innerText(), /moved to Thu 24/);
  await openDay('2026-12-23');
  await page.click('#trainDay');
  const moved = await plan();
  assert.equal(
    moved.find((x) => x.startsWith('2026-12-23'))?.slice(11),
    untouched[0].find((x) => x.startsWith('2026-12-22'))?.slice(11),
    'the same workout, a day later',
  );
  await page.click('#undoChange');
  await openDay('2026-12-22');
  await page.click('#planAgain');
  assert.deepEqual([await plan(), await marks()], untouched, 'planned again, the plan is as it was');
  await openDay('2026-12-22');
  await page.click('#skipDay');
  await page.click('#undoChange');
  assert.deepEqual([await plan(), await marks()], untouched, 'Undo puts the plan back');
  // another workout that day: the one it replaces is skipped, the order carries on from it
  await openDay('2026-12-22');
  await page.click('[data-workout="LB"]');
  const place = untouched[0].findIndex((x) => x.startsWith('2026-12-22')),
    changed = await plan();
  assert.equal(changed[place], '2026-12-22 LB');
  assert.equal(changed[place + 1].slice(11), 'UA', 'the workout after Lower B follows');
  assert.match(await page.locator('#calChange').innerText(), /^Lower B is on Tue 22\. Upper A follows\./);
  await page.click('#undoChange');
  assert.deepEqual([await plan(), await marks()], untouched, 'Undo puts the workout back');
  // an extra day taken out again is no skip
  await openDay('2026-12-25');
  await page.click('#trainDay');
  assert(await page.evaluate(() => T.store.cfg.on['2026-12-25']), 'an extra day');
  await openDay('2026-12-25');
  await page.click('#skipDay');
  assert.equal(await marks(), untouched[1], 'removing it leaves no mark');
  // a rest day that would be the 3rd training day in a row stays rest, and says why
  await page.evaluate(() => {
    T.store.cfg.days[5].s = 'rest';
    for (const date of ['2026-12-16', '2026-12-17']) {
      const id = 's_' + date + '_x';
      T.store.sess[id] = {id, tpl: 'UA', date, gym: T.store.cfg.gyms[0].id, log: {}, done: true, blk: 'a1', micro: 1};
    }
  });
  await page.waitForTimeout(300);
  await openDay('2026-12-18');
  await page.click('#trainDay');
  assert.equal(await page.locator('#dayRefusal').innerText(), 'That would be 3 days in a row', 'said under the button');
  assert.equal(await page.evaluate(() => T.store.cfg.on['2026-12-18']), undefined, 'the day is not forced');
  await page.click('#shClose');
  // a finished day opens its workout
  await page.click('.cd[data-day="2026-12-17"]');
  await page.waitForSelector('dialog[open] #workoutFacts');
  await page.click('#shClose');
  // 47 workouts done: the next ends the block, then the dead week before the next block (the deload) takes no tap
  await page.evaluate(() => {
    for (let n = 0, d = '2026-09-01'; n < 45; d = T.add(d, 1))
      if ([1, 2, 4, 5].includes(T.dow(d)) && d < '2026-12-18') {
        const id = 's_' + d + '_h';
        T.store.sess[id] = {
          id,
          tpl: 'UA',
          date: d,
          gym: T.store.cfg.gyms[0].id,
          log: {},
          done: true,
          blk: 'a1',
          micro: 1,
        };
        n++;
      }
  });
  await page.waitForTimeout(300);
  // changed under the month, so it is drawn by now
  if (!(await page.locator('.cd.deload').count())) await page.click('#calNext');
  await page.locator('.cd.deload').last().click();
  assert.match(await page.locator('#dayFacts').innerText(), /^Off week until .* Recover before Block 2\.$/);
  assert.equal(await page.locator('#trainDay').count(), 0, 'an off week day takes no workout');
  console.log('Passed the calendar');
} finally {
  await browser.close();
}
