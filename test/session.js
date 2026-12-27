// Run with Playwright. The workout loop: rest timer after a logged set gates the next one, updating a set, undo of skipping today,
// controls clear of overlays on small phones, a rest that runs out while iOS pauses or closes the app, one navigation per finish.
import assert from 'node:assert/strict';
import open, {launch, settled} from './support/app.js';

(async () => {
  const browser = await launch();
  try {
    const p = await browser.newPage({viewport: {width: 390, height: 844}, hasTouch: true});
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.clock.install();
    await open(p);
    const tap = (selector) => p.locator(selector).first().tap();
    const text = (selector) => p.locator(selector).first().innerText();
    // a new user: one gym, today a Lift day
    await tap('#go');
    await tap('[data-gid]');
    await tap('#gymForm .primary');
    await tap('#setupDone');
    const day = await p.evaluate(() => T.dow(T.today()));
    if ((await p.locator(`[data-wd="${day}"][data-mode=pref]`).getAttribute('aria-pressed')) !== 'true')
      await tap(`[data-wd="${day}"][data-mode=pref]`);
    await tap('#viewPlan');
    await tap('[data-view=today]');

    // skipping today says where the workout went, under Start, and can be undone
    await tap('#changeDay');
    await tap('#skipDay');
    assert.match(await text('#heroNote'), /moved to \w{3} \d+/, 'the note names the new day');
    assert.equal(await p.evaluate(() => T.store.cfg.skip[T.today()]), 1);
    await tap('#undoChange');
    // and folds away
    await p.locator('#heroNote').waitFor({state: 'detached'});
    assert.equal(await p.evaluate(() => T.store.cfg.skip[T.today()]), undefined, 'undo brings today back');

    // each exercise shows its sets as pips (one per set, two when it is done per side): on Today's rows and in the
    // logger's header
    const pipsMatchCount = (selector) =>
      p.$$eval(selector, (all) =>
        all.map((x) => {
          const [, n, perSide] = x.textContent.match(/(\d+) sets?( per side)?/);
          return x.querySelectorAll('.setPips i').length === n * (perSide ? 2 : 1);
        }),
      );
    const rows = await pipsMatchCount('.row[data-ex]:not(.ssCard) .name small');
    assert(rows.length && rows.every(Boolean), 'Today rows show one pip per set');
    await tap('#start');
    await p.locator('#exHead .meta').waitFor();
    assert.deepEqual(await pipsMatchCount('#exHead .meta'), [true], 'the logger header shows one pip per set');
    // the prescription fills the box and wears the target ring (a new exercise has no weight yet, only reps);
    // - or + moves off it and the label shows the target, which puts it back on tap
    const target = await p.inputValue('#R');
    assert.equal(await p.locator('.step.onTarget #R').count(), 1, 'reps start on target');
    await tap('[data-t=R][data-add="1"]');
    assert.notEqual(await p.inputValue('#R'), target, '+ moves the reps');
    assert.equal(await text('[data-target=R]'), `Target ${target}`, 'the target shows once off it');
    assert.equal(await p.locator('.step.offTarget #R').count(), 1);
    await tap('[data-target=R]');
    assert.equal(await p.inputValue('#R'), target, 'tapping the target puts it back');
    assert.equal(await p.locator('.step.onTarget #R').count(), 1);
    // - and + back onto it bring the target ring back too, though the tapped button keeps focus
    const ring = async () => {
      await settled(p); // the ring eases in
      return p.locator('#R').evaluate((input) => getComputedStyle(input.closest('.step')).boxShadow);
    };
    const onTargetRing = await ring();
    await tap('[data-t=R][data-add="1"]');
    await tap('[data-t=R][data-add="-1"]');
    assert.equal(await p.inputValue('#R'), target);
    assert.match(onTargetRing, /inset/, 'the target ring shows');
    assert.equal(await ring(), onTargetRing, 'the target ring shows again after - and +');
    const fillSet = async () => {
      await p.fill('#L', '20');
      await p.fill('#R', '5');
      await tap('[data-rir="1"]');
    };
    const logSet = async () => {
      await fillSet();
      await tap('#log');
    };
    const logged = () =>
      p.evaluate(() => Object.values(T.store.sess).flatMap((s) => Object.values(s.log).flat().filter(Boolean)).length);
    const seconds = async () => {
      const [m, s] = (await text('#rest .restText b')).split(':').map(Number);
      return m * 60 + s;
    };

    // Finish with nothing logged, or Log set with a field empty: said above Log set, and gone once a set logs
    await tap('#finish');
    assert.equal(await text('#entryProblem'), 'Log a set before finishing');
    await p.fill('#L', '');
    await tap('#log');
    assert.equal(await text('#entryProblem'), 'Enter a weight in lb');

    // log a set: a rest countdown (no button over the controls)
    // on a small phone, logging moves to the next screen and brings the rest bar into view, not the top of the page
    await p.setViewportSize({width: 320, height: 568});
    await logSet();
    await settled(p);
    assert(
      await p.evaluate(() => document.getElementById('restSkip').getBoundingClientRect().bottom <= innerHeight),
      'the rest bar and its Skip are in view after moving on',
    );
    assert.equal(await logged(), 1);
    assert.match(await text('#rest .restText b'), /^\d+:\d\d$/, 'rest countdown shows');
    assert.equal(await p.locator('#entryProblem').count(), 0, 'a logged set clears what Log set said');
    assert.equal(await p.locator('#restUndo').count(), 0, 'no Undo');
    // the rest gates the next set: its weight and reps can be set, but its RIR and Log set wait for the rest's end (or
    // Skip); no extra time
    assert.equal(await p.locator('#restAdd').count(), 0, 'no +30s');
    assert(await p.locator('#log').isDisabled(), 'Log set waits for the rest');
    assert.match(await text('#log'), /^Log .+ after rest$/, 'Log set names the next set');
    assert.equal(await p.locator('.effort.gated[inert] #rir').count(), 1, 'RIR locked during rest');
    assert.equal(
      await p.locator('#L').evaluate((input) => getComputedStyle(input.closest('.setFields')).opacity),
      '1',
      'the next set’s prescription stays fully readable',
    );
    const repsWhileResting = Number(await p.inputValue('#R'));
    await tap('[data-t=R][data-add="1"]');
    assert.equal(await p.inputValue('#R'), String(repsWhileResting + 1), 'reps change while the rest runs');

    // on a small phone every rest and logger control is reachable (nothing covers its centre)
    for (const [width, height] of [
      [320, 568],
      [320, 640],
      [375, 667],
    ]) {
      await p.setViewportSize({width, height});
      await p.locator('#restSkip').scrollIntoViewIfNeeded();
      await settled(p);
      const covered = await p.evaluate(() =>
        // the gated RIR choices are locked on purpose while the rest runs
        [...document.querySelectorAll('#rest button, .logger button, .logger input')].flatMap((control) => {
          if (control.closest('[inert]')) return [];
          const box = control.getBoundingClientRect(),
            middle = box.y + box.height / 2;
          // its middle past the edge of the screen: a scroll away, not covered
          if (!box.width || middle < 0 || middle >= innerHeight) return [];
          const hit = document.elementFromPoint(box.x + box.width / 2, middle);
          return control.contains(hit)
            ? []
            : [`${control.id || control.textContent.trim()} under ${hit?.id || hit?.className}`];
        }),
      );
      assert.deepEqual(covered, [], `controls covered at ${width}×${height}`);
    }
    await p.setViewportSize({width: 390, height: 844});

    // updating the logged set (back on its screen) keeps the rest running
    // the bar belongs to the next set's screen: elsewhere the countdown rides in the header, and nothing is gated
    await tap('#prev');
    await settled(p);
    assert.equal(await p.locator('#rest').count(), 0, 'the rest bar stays on the next set’s screen');
    assert.match(await text('#restChip b'), /^\d+:\d\d$/, 'the header shows the countdown instead');
    assert.equal(await p.locator('#dayName').count(), 0, 'in place of the title');
    assert.equal(await p.locator('.effort[inert]').count(), 0, 'another screen is not gated');
    assert.match(await text('#log'), /Update set/);
    await p.fill('#R', '6');
    await tap('#log');
    await settled(p);
    assert.equal(await logged(), 1, 'an update adds no set');
    assert.match(await text('#restChip b'), /^\d+:\d\d$/, 'the rest keeps running');
    // the chip goes back to the next set
    await tap('#restChip');
    await settled(p);
    assert.match(await text('#rest .restText b'), /^\d+:\d\d$/, 'back on the next set’s screen: the bar');
    assert.equal(await p.locator('#restChip').count(), 0, 'and the chip gives way to the title');

    // Skip ends the rest and unlocks the next set
    await tap('#restSkip');
    await settled(p);
    assert.equal(await p.locator('#rest').count(), 0, 'Skip ends the rest');
    assert(await p.locator('#log').isEnabled(), 'Skip unlocks Log set');
    assert.equal(await p.inputValue('#R'), String(repsWhileResting + 1), 'and what was set during it stays');

    // a superset's A goes straight to B (no timer), then B rests and the rest runs out, unlocking the next set
    await logSet();
    assert.match(await text('#rest .restText b'), /^No rest\. Go$/, 'after A: go to B');
    await logSet();
    const rest = await seconds();
    await p.clock.fastForward((rest + 1) * 1000);
    await p.waitForTimeout(100);
    assert.equal(await p.locator('#rest.done').count(), 1, 'rest finishes');
    assert.equal(await p.locator('.effort[inert]').count(), 0, 'RIR unlocks');
    assert(await p.locator('#log').isEnabled(), 'Log set unlocks');

    // swiped away, iOS pauses the app and its timers: back in front, a rest that ran out while away is done at once
    await p.clock.runFor(7000);
    await logSet();
    const paused = await seconds();
    await p.clock.setSystemTime((await p.evaluate(() => Date.now())) + (paused + 2) * 1000);
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await p.clock.runFor(50);
    await p.waitForTimeout(100);
    assert.equal(await p.locator('#rest.done').count(), 1, 'the rest is done on return');

    // a rest that runs out on another screen: the header chip says so until the rest folds away
    await p.clock.runFor(7000);
    await fillSet();
    // the bar opens as Log set glides down, never under it: how far it reaches past the button's top, at moments between
    const reachesPastButton = await p.evaluate(async () => {
      document.getElementById('log').click();
      await Promise.resolve();
      const [bar, button] = ['rest', 'log'].map((id) => document.getElementById(id)),
        animations = document.getAnimations().filter((a) => a.effect.getComputedTiming().endTime <= 1000);
      const reach = [0, 40, 90, 160, 250].map((ms) => {
        for (const a of animations) a.currentTime = ms;
        const {top, height} = bar.getBoundingClientRect(),
          hidden = parseFloat(/^inset\(\S+ \S+ ([\d.]+)%/.exec(getComputedStyle(bar).clipPath)?.[1] ?? '0');
        return top + height * (1 - hidden / 100) - button.getBoundingClientRect().top;
      });
      for (const a of animations) a.currentTime = 0;
      return reach;
    });
    assert(Math.max(...reachesPastButton) <= 1, 'the rest bar opens clear of Log set: ' + reachesPastButton);
    const elsewhere = await seconds();
    await tap('#prev');
    await settled(p);
    await p.clock.fastForward((elsewhere + 1) * 1000);
    await p.waitForTimeout(100);
    assert.equal(await text('#restChip.done b'), 'Rest done', 'the chip says the rest is done');
    await p.clock.runFor(7000);
    await p.waitForTimeout(200);
    assert.equal(await p.locator('#restChip').count(), 0, 'then gives way to the title');
    await tap('#next');
    await settled(p);

    // closed by iOS in the background mid-rest: the next launch reopens the workout and the rest
    const relaunch = async () => {
      await p.evaluate(() => dispatchEvent(new Event('pagehide')));
      await open(p);
      await p.waitForFunction(() => T.ui.view === 'sess');
    };
    await p.clock.runFor(7000);
    await logSet();
    const restDeadline = () => p.evaluate(() => T.ui.rest.ends_at);
    const deadline = await restDeadline(),
      before = await logged(),
      openId = await p.evaluate(() => T.ui.session.id);
    await relaunch();
    assert.equal(await p.evaluate(() => T.ui.session.id), openId, 'the same workout reopens');
    // the deadline itself, not the seconds left: a slow runner takes seconds to relaunch
    assert.equal(await restDeadline(), deadline, 'the rest carries on from its deadline');
    assert.match(await text('#rest .restText b'), /^\d+:\d\d$/, 'and counts down to it');
    assert(await p.locator('#log').isDisabled(), 'Log set still waits for the rest');
    assert.equal(await logged(), before, 'the logged sets come back');
    await tap('#restSkip');
    await settled(p);
    // typed numbers come back too
    await p.fill('#R', '7');
    await relaunch();
    assert.equal(await p.inputValue('#R'), '7', 'typed reps come back');
    // and its Skip marks the set
    await logSet();
    await relaunch();
    await tap('#restSkip');
    assert.equal(
      await p.evaluate(
        () =>
          Object.values(T.store.sess[T.ui.session.id].log)
            .flat()
            .filter((x) => x?.restSkipped).length,
      ),
      3,
      'skip after relaunch marks the set (with the two skipped earlier)',
    );
    // left on Today, a relaunch opens on Today
    await tap('#back');
    await settled(p);
    await p.evaluate(() => dispatchEvent(new Event('pagehide')));
    await open(p);
    await settled(p);
    assert.equal(await p.evaluate(() => T.ui.view), 'today', 'no workout to reopen');
    await tap('#start');
    await settled(p);

    // finishing goes to Today: the Session screen's own "done: go to Today" is the same navigation
    await tap('#finish');
    await tap('#confirmFinish');
    // the reward sheet's code loads first, however long a busy machine takes
    await p.waitForFunction(() => T.ui.view === 'today');
    await settled(p);

    // a tab tapped while the workout is still opening wins
    await tap('#shClose');
    await settled(p);
    await p.evaluate(() => T.goTo('sess'));
    await p.evaluate(() => T.goTo('hist'));
    await settled(p);
    assert.equal(await p.evaluate(() => T.ui.view), 'hist', 'the newer screen change wins');

    // starting a workout: one opened on an earlier day and never logged is removed (today's is dated today); one opened
    // today with nothing logged can still be skipped (removed), and Undo reopens it; a workout with no exercises at the
    // gym is skipped
    const q = await browser.newPage({viewport: {width: 390, height: 844}, hasTouch: true});
    q.on('pageerror', (e) => errors.push(e.message));
    await q.clock.install({time: new Date('2026-12-18T09:00:00')});
    await open(q);
    const tapQ = (selector) => q.locator(selector).first().tap();
    for (const selector of ['#go', '[data-gid]', '#gymForm .primary', '#setupDone']) await tapQ(selector);
    await q.evaluate(() => {
      T.store.cfg.days.forEach((d) => (d.s = 'pref'));
      T.saveCfg();
    });
    await tapQ('#viewPlan');
    await tapQ('[data-view=today]');
    await tapQ('#start');
    await q.locator('#exHead').waitFor();
    await tapQ('#back');
    await settled(q);
    await q.clock.fastForward(24 * 3600_000);
    await q.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await settled(q);
    assert.equal(await q.evaluate(() => T.today()), '2026-12-19');
    assert.match(await q.locator('#start').innerText(), /Start workout/, 'yesterday’s unlogged workout is not resumed');
    await tapQ('#start');
    await q.locator('#exHead').waitFor();
    assert.deepEqual(
      await q.evaluate(() => {
        const s = T.store.sess[T.ui.session.id];
        return [s.id, s.date];
      }),
      ['s_2026-12-19_UA', '2026-12-19'],
      'today’s workout is dated today',
    );
    assert.deepEqual(
      await q.evaluate(() => Object.keys(T.store.sess)),
      ['s_2026-12-19_UA'],
      'yesterday’s unlogged workout leaves no trace',
    );
    await tapQ('#back');
    await settled(q);
    assert.match(await q.locator('#start').innerText(), /Resume workout/);
    await tapQ('#changeDay');
    await tapQ('#skipDay');
    assert.equal(await q.evaluate(() => T.liveSession()), undefined, 'skipping today puts the unlogged workout back');
    assert.deepEqual(await q.evaluate(() => Object.keys(T.store.sess)), [], 'and leaves no trace of it');
    assert.doesNotMatch(await q.locator('#start').innerText(), /Resume/);
    await tapQ('#undoChange');
    await settled(q);
    assert.equal(await q.evaluate(() => T.liveSession()?.id), 's_2026-12-19_UA', 'Undo reopens it');
    assert.match(await q.locator('#start').innerText(), /Resume workout/);
    // opened with nothing logged, today can still hold another workout: the opened one goes, Undo brings it back
    await tapQ('#changeDay');
    await tapQ('[data-workout="UB"]');
    await settled(q);
    assert.equal(await q.locator('#heroName').innerText(), 'Upper B');
    assert.deepEqual(await q.evaluate(() => Object.keys(T.store.sess)), [], 'the opened Upper A leaves no trace');
    await tapQ('#undoChange');
    await settled(q);
    assert.equal(await q.evaluate(() => T.liveSession()?.id), 's_2026-12-19_UA', 'Undo reopens it');
    // dumbbells only: Upper A done, Lower A has nothing at this gym, so Upper B is next and Today says why
    await q.evaluate(() => {
      const s = T.store.sess['s_2026-12-19_UA'];
      s.done = true;
      s.date = '2026-12-18';
      T.store.cfg.gyms[0].eq = ['db'];
      T.saveCfg();
    });
    await settled(q);
    assert.equal(await q.locator('#heroName').innerText(), 'Upper B');
    assert.match(await q.locator('#queueSkipped').innerText(), /^Lower A skipped: no exercises at /);
    const [exercises, sets] = (await q.locator('#heroCounts').innerText()).match(/\d+/g).map(Number);
    assert.match(
      await q.locator('#heroCounts').innerText(),
      new RegExp(`${exercises} exercise${exercises === 1 ? '' : 's'}\\s+${sets} set${sets === 1 ? '' : 's'}`),
      'counts agree in number',
    );

    // three earlier Upper As: the target's RIR is picked in advance (one tap logs it) until weight or reps move off
    // it; a set that beats them all says so; a set can be taken back, an exercise swapped, both with Undo
    await q.evaluate(() => {
      T.store.cfg.gyms[0].eq = [...T.EQALL];
      T.store.sess = {};
      for (const [n, date] of ['2026-11-24', '2026-12-01', '2026-12-08'].entries()) {
        const s = T.createSession({tpl: 'UA', date, gym: T.store.cfg.gyms[0].id}, date);
        for (const {sl, i} of T.slotsOf(s))
          s.log[T.logKey('UA', i)] = Array.from({length: sl.sets}, () => ({load: 80 + n * 5, reps: 5, rir: 1, ts: 1}));
        T.store.sess[s.id] = Object.assign(s, {done: true});
      }
      T.saveCfg();
      const today = T.createSession({tpl: 'UA', date: T.today(), gym: T.store.cfg.gyms[0].id}, T.today());
      // past the block's easy week, where bests don't count
      today.micro = 5;
      T.store.sess[today.id] = today;
      T.ui.session = {id: today.id, page: 0, set: undefined};
      T.ui.draft = {};
      T.goTo('sess');
    });
    await q.locator('#log').waitFor();
    const textQ = (selector) => q.locator(selector).first().innerText(),
      picked = () => q.locator('#rir [aria-pressed=true]').count(),
      firstSet = () =>
        q.evaluate(() => {
          const s = T.store.sess[T.ui.session.id];
          return s.log[T.logKey(s.tpl, T.pagesOf(s)[0][0].i)]?.[0] ?? null;
        });
    assert.match(await textQ('.lastTime'), /^Last time 90 × 5 · 1 RIR$/);
    assert.match(await textQ('.warmup'), /^Warm-up \d+ × \d/, 'warm-ups in lb');
    assert.equal(await picked(), 1, 'on target, its RIR is picked');
    await tapQ('[data-t=R][data-add="1"]');
    assert.equal(await picked(), 0, 'off target, the pick clears');
    await tapQ('#log');
    assert.equal(await textQ('.rirCaption'), 'How many reps were left?');
    assert.equal(await firstSet(), null, 'and nothing logs without one');
    await tapQ('[data-target=R]');
    assert.equal(await picked(), 1, 'back on target, it is picked again');

    const exerciseName = () => textQ('#exHead h1'),
      planned = await exerciseName();
    await tapQ('#swapExercise');
    await tapQ('[data-swap]');
    await q.locator('#swapped').waitFor();
    assert.notEqual(await exerciseName(), planned, 'the swap shows another exercise');
    await tapQ('#undoSwap');
    await q.locator('#swapExercise').waitFor();
    assert.equal(await exerciseName(), planned, 'Undo brings the planned one back');

    await tapQ('[data-t=R][data-add="1"]');
    await tapQ('[data-t=R][data-add="1"]');
    await tapQ('#rir .goal');
    const {load, reps} = await q.evaluate(() => ({
      load: +document.getElementById('L').value,
      reps: +document.getElementById('R').value,
    }));
    await tapQ('#log');
    assert.equal(await textQ('.restBest .rollingDigits'), `${load} × ${reps}`, 'a best says its numbers');
    assert.equal(await q.locator('.setTabs [data-set="0"] .bestMark').count(), 1, 'and marks its set');
    assert.equal(await q.locator('#swapExercise:not([inert])').count(), 0, 'no swap once a set is logged');
    const bestSet = await firstSet();
    await tapQ('.setTabs [data-set="0"]');
    await tapQ('#removeSet');
    assert.equal(await firstSet(), null, 'Remove set takes it back');
    // with its rest
    await q.locator('#rest').waitFor({state: 'detached'});
    assert.equal(await textQ('#log'), 'Log set', 'the set can be logged again');
    await tapQ('#undoRemove');
    const restored = await firstSet();
    assert.deepEqual({...restored, ts: 0}, {...bestSet, ts: 0}, 'Undo puts it back');
    assert(restored.ts > bestSet.ts, 'newer than its removal, for the other devices');

    assert.deepEqual(errors, []);
    console.log('Passed session loop: rest timer gate, update set, undo skip, swap, best, remove set, finish');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
