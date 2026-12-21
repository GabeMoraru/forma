// Usual week shows on the calendar. Run: node test/calendar.js (needs Playwright + Chromium).
// A weekday's Lift/No lift tap must visibly change that weekday's days ahead, even where no workout moves. A forced day
// that would be a 3rd in a row is refused; dead week days take no tap.
import assert from 'node:assert/strict';
import open, {launch} from './support/app.js';

const browser = await launch();
try {
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  await page.clock.setFixedTime(new Date('2026-12-18T12:00:00'));
  await open(page);
  for (const selector of ['#go', '[data-gid]', '#gymForm .primary', '#setupDone']) await page.click(selector);
  // Wednesday is No lift for a new user; Dec 23 and 30 have no workout either way
  const wednesdays = ['2026-12-23', '2026-12-30'];
  const look = () =>
    page.evaluate(
      (days) =>
        days.map((d) => {
          const tile = document.querySelector(`.cd[data-day="${d}"]`);
          return {state: tile.className, background: getComputedStyle(tile).backgroundColor};
        }),
      wednesdays,
    );
  const noLift = await look();
  assert(
    noLift.every((x) => x.state.includes('rest')),
    'Wednesdays start as No lift',
  );
  await page.click('[data-wd="3"][data-mode=pref]');
  await page.waitForTimeout(600);
  const lift = await look();
  // channels summed: near-identical greys (about 18 apart) read as no change on a phone
  const distance = (a, b) => {
    const [x, y] = [a, b].map((c) => c.match(/\d+/g).map(Number));
    return x.slice(0, 3).reduce((sum, v, k) => sum + Math.abs(v - y[k]), 0);
  };
  lift.forEach((x, i) =>
    assert(
      distance(x.background, noLift[i].background) > 40,
      `${wednesdays[i]} barely changes after Wednesday turned Lift: ${noLift[i].background} -> ${x.background}`,
    ),
  );
  await page.click('[data-wd="3"][data-mode=rest]');
  await page.waitForTimeout(600);
  assert.deepEqual(await look(), noLift, 'No lift again restores the Wednesdays');
  // a rest day that would be the 3rd training day in a row stays rest, and says why
  await page.evaluate(() => {
    T.store.cfg.days[5].s = 'rest';
    for (const date of ['2026-12-16', '2026-12-17']) {
      const id = 's_' + date + '_x';
      T.store.sess[id] = {id, tpl: 'UA', date, gym: T.store.cfg.gyms[0].id, log: {}, done: true, blk: 'a1', micro: 1};
    }
  });
  await page.waitForTimeout(300);
  await page.click('.cd[data-day="2026-12-18"]');
  assert.equal(await page.locator('#calRefusal').innerText(), 'That would be 3 days in a row', 'said under the month');
  assert.equal(await page.evaluate(() => T.store.cfg.on['2026-12-18']), undefined, 'the day is not forced');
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
  if (!(await page.locator('.cd.dead').count())) await page.click('#calNext');
  await page.waitForTimeout(300);
  const deadDays = page.locator('.cd.dead');
  assert((await deadDays.count()) > 0, 'a dead week shows');
  assert(await deadDays.evaluateAll((all) => all.every((x) => x.disabled)), 'dead week days are disabled');
  console.log('Passed Usual week shows on the calendar');
} finally {
  await browser.close();
}
