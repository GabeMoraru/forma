// Run with Playwright. The Add to Home Screen guide: in iPhone Safari it is the welcome's main button, plays every step
// and fits small phones (the touch dot presses each tap only once it is on it), pauses like the exercise demos, never
// opens by itself, and opens again from Gyms; in the Home Screen app and other browsers the welcome's main button
// goes on instead, but Gyms still plays the guide on request.
import assert from 'node:assert/strict';
import open, {launch} from './support/app.js';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';

/** a new user through gym setup and the schedule, to Start my plan */
async function finishOnboarding(p) {
  const tap = (selector) => p.locator(selector).first().tap();
  await tap('#go');
  await tap('[data-gid]');
  await tap('#gymForm .primary');
  await tap('#setupDone');
  await tap('#viewPlan');
  await p.waitForTimeout(400);
}

(async () => {
  const browser = await launch();
  try {
    await Promise.all(
      [
        [320, 568, IPHONE_SAFARI, false],
        [390, 844, IPHONE_SAFARI, false],
        [390, 844, IPHONE_SAFARI, true],
        [390, 844, undefined, false],
      ].map(async ([width, height, userAgent, homeScreen]) => {
        const context = await browser.newContext({viewport: {width, height}, hasTouch: true, userAgent});
        if (homeScreen)
          await context.addInitScript(() => Object.defineProperty(navigator, 'standalone', {value: true}));
        const p = await context.newPage();
        await p.clock.install();
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        await open(p);
        const guide = p.locator('dialog .a2hsScreen');
        // Gyms offers the guide again, everywhere
        const reopenRow = async () => {
          await p.locator('[data-view=week]').tap();
          await p.locator('#gd').tap();
          await p.waitForSelector('main.setup .heading');
          return p.locator('#homeScreenGuide').count();
        };
        const onboardThen = async () => {
          await finishOnboarding(p);
          assert.equal(await p.evaluate(() => T.ui.view), 'today', 'onboarding ends on Today');
          assert.equal(await guide.count(), 0, 'onboarding ends without the guide');
        };
        if (!userAgent || homeScreen) {
          assert.equal(await p.locator('#addToHomeScreen').count(), 0, 'no guide outside iPhone Safari');
          assert.equal(await p.locator('#go.primary').count(), 1, 'setup is the main button');
          await onboardThen();
          assert.equal(await reopenRow(), 1, 'Gyms offers the guide outside iPhone Safari too');
          assert.equal(
            (await p.locator('#homeScreenGuide .name').innerText()).split('\n')[0].trim(),
            'Home Screen guide',
          );
          await p.locator('#homeScreenGuide').tap();
          await guide.waitFor({timeout: 3000}).catch(() => assert.fail('the Gyms row plays the guide again'));
          assert.deepEqual(errors, []);
          return;
        }
        assert.equal(await guide.count(), 0, 'the welcome first, the guide on request');
        await p.locator('#addToHomeScreen.primary').tap();
        await guide.waitFor({timeout: 3000}).catch(() => assert.fail('Add to Home Screen opens the guide'));
        // every scene plays: the touch dot presses the element each tap names only once it is on it, and is gone on the
        // Home Screen.
        // Once it has landed, the page's clock skips the rest of the scene.
        const landed = (scene) =>
          p
            .waitForFunction(
              (scene) => {
                const screen = document.querySelector('.a2hsScreen'),
                  touch = document.querySelector('.a2hsTouch'),
                  target = document.querySelector(`[data-target="${scene}"]`);
                if (screen.dataset.step !== String(scene)) return false;
                if (!target) return !touch.classList.contains('shown');
                const a = target.getBoundingClientRect(),
                  b = touch.getBoundingClientRect();
                const x = b.left + b.width / 2,
                  y = b.top + b.height / 2;
                const onTarget = x > a.left && x < a.right && y > a.top && y < a.bottom;
                // a press anywhere else is the bug this guards: wait for the press, then it must be on target
                if (!touch.classList.contains('pressing')) return false;
                if (!onTarget) throw new Error(`scene ${scene}: the dot pressed off its target`);
                return true;
              },
              scene,
              {timeout: 5000},
            )
            .catch(() => assert.fail(`the dot presses scene ${scene}'s tap, or hides on the Home Screen (${width}px)`));
        const SCENE_MAX_MS = 3000;
        // skip in steps shorter than any scene: one long jump from a late landing could pass the next scene entirely
        const skipScene = async (scene) => {
          for (let skipped = 0; skipped < SCENE_MAX_MS; skipped += 100) {
            if ((await p.locator('.a2hsScreen').getAttribute('data-step')) !== String(scene)) return;
            await p.clock.fastForward(100);
          }
        };
        for (let scene = 0; scene < 6; scene++) {
          await landed(scene);
          // the Home Screen app keeps its own data: the last scene says to sign in there
          if (scene === 5) assert.match(await p.locator('.a2hsSay').innerText(), /sign in/);
          await skipScene(scene);
        }
        // Pause holds the clip; Play picks up where it was
        await p.locator('#a2hsPlay').tap();
        const held = await p.locator('.a2hsScreen').getAttribute('data-step');
        await p.clock.fastForward(SCENE_MAX_MS);
        assert.equal(await p.locator('.a2hsScreen').getAttribute('data-step'), held, 'paused clip holds its scene');
        // measured while paused: a scene's text pulse can briefly overflow
        const dialog = await p.evaluate(() => {
          const d = document.querySelector('dialog');
          return {scroll: d.scrollHeight - d.clientHeight};
        });
        assert.equal(dialog.scroll, 0, `the guide fits without scrolling (${width}×${height})`);
        await p.locator('#a2hsPlay').tap();
        await p.clock.fastForward(SCENE_MAX_MS);
        await p.waitForFunction((was) => document.querySelector('.a2hsScreen').dataset.step !== was, held);
        await p.locator('#a2hsDone').tap();
        await guide.waitFor({state: 'detached', timeout: 3000}).catch(() => assert.fail('Got it closes the guide'));
        await onboardThen();
        assert.equal(await reopenRow(), 1, 'Gyms offers the guide again');
        await p.locator('#homeScreenGuide').tap();
        await guide.waitFor({timeout: 3000}).catch(() => assert.fail('the Schedule row opens the guide'));
        assert.deepEqual(errors, []);
      }),
    );
    console.log('Passed Add to Home Screen guide');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
