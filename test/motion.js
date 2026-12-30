// Run with Playwright. Every tap that redraws a view animates something, and reduced motion moves nothing
// (screens, sheets and messages may still fade, briefly). Sheets open, close, drag and reopen cleanly.
import assert from 'node:assert/strict';
import open, {launch, setAnimationSpeed} from './support/app.js';
import fakeFirebase from './support/firebase.js';
const shots = process.env.SHOTS;
(async () => {
  const browser = await launch();
  try {
    // both passes, each in two parts, at once: separate pages, and waiting for real motion is most of each part.
    // Setup runs fast (setAnimationSpeed); what is measured runs at real speed.
    await Promise.all(
      ['no-preference', 'reduce']
        .flatMap((reducedMotion) => ['schedule', 'workout'].map((part) => [reducedMotion, part]))
        .map(async ([reducedMotion, part]) => {
          const p = await browser.newPage({viewport: {width: 390, height: 844}, hasTouch: true, reducedMotion});
          const errors = [];
          p.on('pageerror', (e) => errors.push(e.message));
          // signed in, every save echoes back as a snapshot, like the live app's database
          await p.addInitScript(fakeFirebase, {uid: 'u1'});
          // mid-month: at a month's end the skipped workout moves off the calendar shown, so nothing slides
          if (part === 'schedule') await p.clock.setFixedTime(new Date('2026-12-18T12:00:00'));
          await open(p);
          const tap = (s) => p.locator(s).first().tap();
          // once a tap's save has synced back and the motion it started (entrances, slides, fades) has ended;
          // the rest bar's countdown and ambient loops (endless, or a few long breaths: over 3 s) keep running
          const settled = async () => {
            await p.waitForTimeout(60);
            await p.waitForFunction(
              () =>
                !document
                  .getAnimations()
                  .some(
                    (a) =>
                      a.playState === 'running' &&
                      a.effect.getComputedTiming().endTime <= 3000 &&
                      !a.effect.target?.closest('#rest'),
                  ),
              null,
              {polling: 50, timeout: 5000},
            );
          };
          await tap('[data-gid]');
          await tap('#gymForm .primary');
          await tap('#setupDone');
          // count WAAPI animations started by a tap (CSS ones excluded); with reduced motion a short fade is not motion
          const moving = async (selector, name, within = 'body') => {
            await p.evaluate(() => (window.__a = new Set(document.getAnimations())));
            await tap(selector);
            // count only animations still attached after the save has synced back
            await p.waitForTimeout(40);
            const n = await p.evaluate(
              ({within, reduced}) => {
                const fadeOnly = (a) =>
                  a.effect.getTiming().duration <= 150 &&
                  a.effect
                    .getKeyframes()
                    .every((k) =>
                      Object.keys(k).every((key) =>
                        ['offset', 'computedOffset', 'easing', 'composite', 'opacity'].includes(key),
                      ),
                    );
                return document
                  .getAnimations()
                  .filter(
                    (a) =>
                      !window.__a.has(a) &&
                      !(a instanceof CSSTransition) &&
                      document.querySelector(within).contains(a.effect.target) &&
                      a.playState === 'running' &&
                      !(reduced && fadeOnly(a)),
                  ).length;
              },
              {within, reduced: reducedMotion === 'reduce'},
            );
            if (shots) {
              await p.waitForTimeout(90);
              await p.screenshot({path: shots + '/' + name + '.png'});
            }
            await settled();
            return n;
          };
          const day = await p.evaluate(() => T.dow(T.today())),
            other = (day + 1) % 7;
          // today must be a Lift day so Today has a session (#place, #start) whatever day the test runs
          if ((await p.locator(`[data-wd="${day}"][data-mode=pref]`).getAttribute('aria-pressed')) !== 'true') {
            await tap(`[data-wd="${day}"][data-mode=pref]`);
            await settled();
          }
          const results = {};
          if (part === 'schedule') {
            await setAnimationSpeed(p, 1);
            const lift = await p.locator(`[data-wd="${other}"][data-mode=pref]`).getAttribute('aria-pressed');
            const mode = lift === 'true' ? 'rest' : 'pref';
            const pill = async () => {
              await tap(`[data-wd="${other}"][aria-pressed=false]`);
              await p.waitForTimeout(60);
              const n = await p.locator('.pill').count();
              await settled();
              return n;
            };
            const ghosts = await pill();
            reducedMotion === 'reduce'
              ? assert.equal(ghosts, 0)
              : assert(ghosts > 0, 'Lift/Rest pill is cut off once the save syncs');
            await pill();
            results.usualWeek = await moving(`[data-wd="${other}"][data-mode=${mode}]`, 'usual-week');
            results.usualBack = await moving(
              `[data-wd="${other}"][data-mode=${mode === 'rest' ? 'pref' : 'rest'}]`,
              'usual-back',
            );
            await tap('#viewPlan');
            await settled();
            await tap('#tabs [data-view=week]');
            await settled();
            // a workout skipped in its day's sheet slides to its new day on the calendar behind
            await tap('.cd.workout:not(.now)');
            await settled();
            // past the sheet's double-tap guard, which a short fade leaves time for
            await p.waitForTimeout(400);
            results.calendar = await moving('#skipDay', 'calendar', '.calGrid');
            await tap('[data-view=today]');
            await settled();
            // a tab switch slides the screen (and the tab's fill) over
            results.tab = await moving('#tabs [data-view=hist]', 'tab');
          } else {
            // a sheet that redraws the page behind it: pick a second gym for today
            await tap('#viewPlan');
            await settled();
            await tap('#tabs [data-view=week]');
            await settled();
            await tap('#gd');
            await settled();
            await tap('#addGym');
            await settled();
            await tap('#gymForm .primary');
            await settled();
            await tap('[data-view=today]');
            await settled();
            await setAnimationSpeed(p, 1);
            // past the Today entrance, so only the redraw itself can animate
            await tap('#place');
            await settled();
            results.gymPick = await moving('#panel .sheetBody>[data-gym]:nth-of-type(2)', 'gym-pick', 'main');
            await tap('#start');
            // opening a workout pushes it in through a View Transition (none with reduced motion)
            const pushed = await p.evaluate(() => document.documentElement.dataset.nav ?? 'none');
            assert.equal(pushed, reducedMotion === 'reduce' ? 'none' : 'push', 'opening a workout is a push');
            await settled();
            results.rir = await moving('[data-rir]', 'rir');
            await p.fill('#L', '20');
            await p.fill('#R', '5');
            // quick re-taps: every slide finishes cleanly and the pick keeps its fill
            for (const n of [0, 3, 1]) await p.locator('[data-rir]').nth(n).tap();
            await settled();
            if (reducedMotion !== 'reduce') {
              assert.equal(
                await p.locator('[data-rir][style*=background]').count(),
                0,
                'RIR buttons keep inline styles after quick re-taps',
              );
              assert.notEqual(
                await p.locator('[data-rir][aria-pressed=true]').evaluate((b) => getComputedStyle(b).backgroundColor),
                'rgba(0, 0, 0, 0)',
                'RIR pick lost its fill',
              );
            }
            results.log = await moving('#log', 'log');
            results.next = await moving('#next', 'next');
            // sheets: open, close, drag to dismiss, snap back, reopen while closing, Escape; nothing stays stuck
            await p.evaluate(() => {
              const panel = document.getElementById('panel');
              window.sheetState = () => ({
                open: panel.open,
                inline: panel.getAttribute('style') || '',
                closing: panel.classList.contains('closing') || panel.classList.contains('dragging'),
                transform: getComputedStyle(panel).transform,
                animations: panel.getAnimations().filter((a) => a.playState === 'running').length,
              });
              // synthetic touches (WebKit has no Touch constructor); SheetHost reads touches[0] and timeStamp.
              // timeStamp is set from the planned schedule: a loaded CI runner can delay timers past SheetHost's
              // 80ms release cutoff, which would turn a flick into a slow drag
              const touch = (el, type, x, y, timeStampMs) => {
                const e = new Event(type, {bubbles: true, cancelable: true});
                Object.defineProperty(e, 'touches', {value: type === 'touchend' ? [] : [{clientX: x, clientY: y}]});
                Object.defineProperty(e, 'timeStamp', {value: timeStampMs});
                el.dispatchEvent(e);
              };
              window.dragSheet = async (dy, steps, stepMs) => {
                const head = panel.querySelector('.sheetHead'),
                  r = head.getBoundingClientRect(),
                  x = r.left + 30,
                  y = r.top + 10,
                  startTimeMs = performance.now();
                touch(head, 'touchstart', x, y, startTimeMs);
                for (let i = 1; i <= steps; i++) {
                  await new Promise((done) => setTimeout(done, stepMs));
                  touch(head, 'touchmove', x, y + (dy * i) / steps, startTimeMs + i * stepMs);
                }
                await new Promise((done) => requestAnimationFrame(done));
                touch(head, 'touchend', x, y + dy, startTimeMs + steps * stepMs + 16);
              };
            });
            const sheetState = () => p.evaluate(() => window.sheetState());
            // wait for the sheet to come to rest instead of a fixed time: CI runners animate slower
            const settle = (expect_open) =>
              p.waitForFunction(
                (expect_open) => {
                  const state = window.sheetState();
                  return state.open === expect_open && state.animations === 0 && !state.closing;
                },
                expect_open,
                {timeout: 5000},
              );
            const closedCleanly = async (how) => {
              await settle(false).catch(() => {});
              assert.deepEqual(
                await sheetState(),
                {open: false, inline: '', closing: false, transform: 'none', animations: 0},
                how + ' leaves the sheet stuck',
              );
            };
            const openJump = async () => {
              await tap('#list');
              await settle(true).catch(() => {});
              const state = await sheetState();
              assert(
                state.open && state.transform === 'none' && !state.inline,
                'sheet opens to rest: ' + JSON.stringify(state),
              );
            };
            await openJump();
            await p.evaluate(() => document.getElementById('shClose').click());
            await p.waitForTimeout(60);
            const leaving = await sheetState();
            assert(
              leaving.open && leaving.animations > 0,
              'the sheet animates out before closing: ' + JSON.stringify(leaving),
            );
            await closedCleanly('close button');
            await openJump();
            await p.evaluate(() => window.dragSheet(170, 6, 16));
            await closedCleanly('flick down');
            await openJump();
            await p.evaluate(() => window.dragSheet(50, 5, 60));
            await settle(true).catch(() => {});
            const kept = await sheetState();
            assert(kept.open && kept.transform === 'none' && !kept.inline && !kept.closing, 'short drag snaps back');
            await p.evaluate(() => document.getElementById('shClose').click());
            await p.waitForTimeout(80);
            await p.evaluate(() => (T.sheet.open = true));
            await settle(true).catch(() => {});
            const back = await sheetState();
            assert(
              back.open && back.transform === 'none' && !back.closing,
              'reopened mid-close: ' + JSON.stringify(back),
            );
            await p.keyboard.press('Escape');
            await closedCleanly('Escape');

            // a double tap on Finish workout: the reward sheet that arrives under the second tap stays up
            // (its code loaded, as once the app is idle: until it is there, a close calls the finish off)
            await p.evaluate(() => T.warmLazySheets());
            await tap('#finish');
            await settle(true).catch(() => {});
            const box = await p.locator('#confirmFinish').boundingBox(),
              x = box.x + box.width / 2,
              y = box.y + box.height / 2;
            // all from inside the page: over the test's connection a busy machine can take longer than a double tap lasts
            const arrival = await p.evaluate(
              async ({x, y}) => {
                const panel = document.getElementById('panel');
                const tapOn = (el) =>
                  el.dispatchEvent(new MouseEvent('click', {bubbles: true, clientX: x, clientY: y}));
                const arrived = new Promise((resolve) => {
                  const observer = new MutationObserver(() => {
                    const done = document.getElementById('done');
                    if (!done) return;
                    observer.disconnect();
                    // the same second tap, on Done or on the backdrop
                    tapOn(done);
                    tapOn(panel);
                    // once the sheet has started to grow
                    setTimeout(resolve);
                  });
                  observer.observe(panel, {childList: true, subtree: true});
                });
                const finish = document.getElementById('confirmFinish');
                tapOn(finish);
                tapOn(finish);
                await arrived;
                // the sheet grows to the reward: on a phone it rises into place (transform), never animating its height
                return {
                  keys: panel.getAnimations().flatMap((a) => a.effect.getKeyframes().flatMap((k) => Object.keys(k))),
                };
              },
              {x, y},
            );
            assert(!arrival.keys.includes('height'), 'the sheet grows without animating its height: ' + arrival.keys);
            await p.waitForTimeout(500);
            assert(
              await p.evaluate(() => T.sheet.open && !!document.querySelector('#panel .finishStats')),
              'a tap as the reward sheet arrives does not close it',
            );
            await tap('#done');
            await closedCleanly('Done');
          }
          for (const [k, n] of Object.entries(results))
            reducedMotion === 'reduce'
              ? assert.equal(n, 0, k + ' moves with reduced motion')
              : assert(n > 0, k + ' has no animation');
          assert.deepEqual(errors, []);
          await p.close();
          console.log('Passed motion (' + reducedMotion + ', ' + part + '): ' + JSON.stringify(results));
        }),
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
