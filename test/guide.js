// The Guide. Run: node test/guide.js (needs Playwright + Chromium).
// Opens from the header and from Welcome, walks every section with Next, goes Back to the contents,
// shows the model's numbers (block length, rest) and fits a 320 px iPhone.
import assert from 'node:assert/strict';
import open, {launch} from './support/app.js';
import GYMS from './support/gyms.js';

const cfg = {
  days: [0, 1, 2, 3, 4, 5, 6].map((d) => ({g: 'home', s: [1, 2, 4, 5].includes(d) ? 'pref' : 'rest'})),
  gyms: GYMS,
  on: {},
  skip: {},
  keep: {},
  steps: {},
  gym: {},
  setup: {},
  eqv: 2,
};

(async () => {
  const browser = await launch();
  try {
    await Promise.all(
      [
        [320, 568],
        [390, 844],
      ].map(async ([width, height]) => {
        const p = await browser.newPage({viewport: {width, height}, hasTouch: true});
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        const tap = (selector) => p.locator(selector).first().tap();
        const title = () => p.locator('#sheetTitle').textContent();
        // measured with the sheet's slide-in jumped to its end (it moves sideways on the way in)
        const fits = async (where) =>
          assert(
            await p.evaluate(() => {
              const dialog = document.querySelector('dialog[open]');
              dialog?.getAnimations({subtree: true}).forEach((a) => {
                if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish();
              });
              return (
                document.documentElement.scrollWidth <= innerWidth &&
                (!dialog || dialog.scrollWidth <= dialog.clientWidth)
              );
            }),
            `${width}px: ${where} fits without sideways scroll`,
          );

        // Welcome links to the first section
        await open(p);
        await tap('#howItWorks');
        await p.waitForSelector('dialog[open] .guideLead');
        assert.equal(await title(), 'How Forma works');
        await tap('#shClose');
        await p.waitForSelector('#guideList');
        assert.equal(await title(), 'Guide', 'Back from a section shows the contents');

        // a set-up account: the header opens the contents
        await p.evaluate((c) => localStorage.setItem('wp1', JSON.stringify({cfg: c, sess: {}})), cfg);
        await open(p);
        await tap('#guideBtn');
        await p.waitForSelector('#guideList .guideRow');
        const sections = await p.locator('.guideRow').evaluateAll((rows) => rows.map((r) => r.dataset.guide));
        assert(sections.length >= 10, 'every section is listed');
        await fits('the contents');

        // Next walks every section in order, each with bullet groups
        await tap(`[data-guide="${sections[0]}"]`);
        const text = {};
        for (const [i, id] of sections.entries()) {
          await p.waitForSelector(`dialog[open] .guideLead[data-section="${id}"]`);
          assert(await p.locator('dialog .guidePart .cues li').count(), `${id} has bullets`);
          await fits(id);
          text[id] = await p.locator('dialog').innerText();
          if (i < sections.length - 1) await tap('.guideNext');
        }
        assert.equal(await p.locator('.guideNext').count(), 0, 'the last section has no Next');

        // the text follows the model
        const model = await p.evaluate(() => ({
          firstBuildWeek: T.EASY_WEEKS + 1,
          blockWeeks: T.BLOCK_WEEKS,
          longRestMinutes: T.LONG_REST_SECONDS / 60,
        }));
        assert.match(text.blocks, new RegExp(`Weeks ${model.firstBuildWeek}-${model.blockWeeks} build`));
        assert.match(text.sets, new RegExp(`Leg presses and hack squat: ${model.longRestMinutes} min`));
        assert.match(text.sets, /No partial reps/);
        assert.match(text.gyms, /Each gym keeps its own history/);

        await tap('#shClose');
        await p.waitForSelector('#guideList');
        assert.deepEqual(errors, []);
      }),
    );
    console.log('ok   guide');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error('FAIL ' + e.message);
  process.exit(1);
});
