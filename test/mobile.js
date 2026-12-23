// Run with Playwright. Check touch targets in a workout, the plan's dates, and a launch screen for every iPhone size.
import assert from 'node:assert/strict';
import open, {launch} from './support/app.js';

(async () => {
  const browser = await launch();
  try {
    await Promise.all(
      [
        [320, 568],
        [390, 844],
      ].map(async ([width, height]) => {
        const p = await browser.newPage({
          viewport: {width, height},
          hasTouch: true,
          reducedMotion: width === 320 ? 'reduce' : 'no-preference',
        });
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        await open(p);
        const tap = (selector) => p.locator(selector).first().tap();
        const fits = async () => assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await fits();
        // the Home Screen app's launch screen: one per iPhone size (points × scale), each exactly that many pixels
        const launchScreens = await p.evaluate(() =>
          Promise.all(
            [...document.querySelectorAll('link[rel=apple-touch-startup-image]')].map(async (link) => {
              const [w, h, scale] = link.media.match(/\d+/g).map(Number),
                image = new Image();
              image.src = link.href;
              await image.decode();
              return {
                size: `${w}x${h}@${scale}`,
                exact: image.naturalWidth === w * scale && image.naturalHeight === h * scale,
              };
            }),
          ),
        );
        assert(
          launchScreens.every((x) => x.exact),
          'launch screen sizes: ' + JSON.stringify(launchScreens),
        );
        const sizes = launchScreens.map((x) => x.size);
        for (const size of [
          '320x568@2',
          '375x667@2',
          '375x812@3',
          '390x844@3',
          '393x852@3',
          '402x874@3',
          '414x736@3',
          '414x896@2',
          '414x896@3',
          '420x912@3',
          '428x926@3',
          '430x932@3',
          '440x956@3',
        ])
          assert(sizes.includes(size), 'no launch screen for ' + size);
        // the welcome fits one screen; a swipe across the athlete changes the exercise and opens nothing
        assert(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight), 'the welcome scrolls');
        await p.evaluate(() => {
          const sample = document.getElementById('sample');
          for (const [type, clientX] of [
            ['pointerdown', 250],
            ['pointerup', 120],
          ])
            sample.dispatchEvent(new PointerEvent(type, {pointerType: 'touch', clientX, clientY: 200, bubbles: true}));
          sample.click();
        });
        assert.equal(await p.locator('#sample canvas').getAttribute('data-rep'), 'latM');
        assert.equal(await p.locator('dialog[open]').count(), 0);
        await tap('#go');
        const tabsShown = () => p.locator('#tabs').isVisible();
        assert.equal(await tabsShown(), false, 'no tab bar during gym setup');
        await tap('[data-gid]');
        await tap('#toggleEq');
        assert.equal(await p.locator('[name=eq]:checked').count(), 0);
        await tap('#toggleEq');
        await tap('#gymForm .primary');
        await tap('#fullGym');
        assert.equal(await p.locator('#fullGym').getAttribute('aria-pressed'), 'true');
        await tap('#setupDone');
        await fits();
        const day = await p.evaluate(() => T.dow(T.today()));
        await tap(`[data-wd="${day}"][data-mode=pref]`);
        assert.equal(await tabsShown(), false, 'no tab bar on the onboarding schedule');
        assert.match(await p.locator('#firstWorkout').innerText(), /^First workout: Upper A, today$/);
        await tap('#viewPlan');
        assert.equal(await tabsShown(), true, 'tab bar once onboarding ends');
        // the plan: Block 1 first; a block after an Off week starts the day after it, not at its first workout
        await tap('[data-view=week]');
        const plan = await p.evaluate(() => {
          const rows = [...document.querySelectorAll('.timeline .tl:not(.dead) .name')],
            [first, second] = T.timeline();
          return {
            first: rows[0].firstChild.textContent.trim(),
            secondDates: rows[1].querySelector('small').textContent.trim(),
            dayAfterOffWeek: T.shortDate(T.add(first.dead[1], 1)),
            secondFirstWorkout: second.a,
          };
        });
        assert.match(plan.first, /^Block 1 · .+ focus$/);
        assert(plan.secondDates.startsWith(plan.dayAfterOffWeek + ' – '), 'block 2 dates: ' + JSON.stringify(plan));
        await tap('[data-view=hist]');
        await p.selectOption('#muscleFilter', {index: 1});
        await p.fill('#query', 'no such exercise');
        await tap('#clearFilters');
        assert((await p.locator('[data-x]').count()) > 0);
        await tap('[data-view=today]');
        await tap('#start');
        // the workout fills the screen: Next docks at the bottom, no blank space below it
        await p.locator('.nextBar').waitFor();
        const nextBarGap = await p.evaluate(() => {
          const main = document.querySelector('main');
          main.scrollTop = main.scrollHeight;
          return innerHeight - document.querySelector('.nextBar').getBoundingClientRect().bottom;
        });
        assert(nextBarGap >= 0 && nextBarGap <= 24, `Next bar sits ${nextBarGap}px above the bottom`);
        // iOS zooms into a field under 16px and a Home Screen app stays zoomed
        assert.match(await p.locator('meta[name=viewport]').getAttribute('content'), /maximum-scale=1\b/);
        await p.fill('#L', '20');
        await p.fill('#R', '5');
        // before a pick, RIR says its target
        assert.match(await p.locator('.rirCaption').innerText(), /^Target \d/);
        await tap('[data-rir]');
        await tap('#log');
        await fits();
        // the rest gates Log set; Skip, Next and setup stay reachable
        for (const id of ['#restSkip', '#next', '#exSetup']) {
          await p.locator(id).tap({trial: true, timeout: 5000});
        }
        await tap('#back');
        await tap('#start');
        assert.match(await p.locator('#list').innerText(), /^\d+\/\d+ exercises$/);
        assert.deepEqual(errors, []);
        await p.close();
        console.log('Passed mobile workout at ' + width + ' × ' + height);
      }),
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
