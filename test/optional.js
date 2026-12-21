// Optional exercises (glutes, forearms, neck): last in every workout, labelled, and never needed to finish it or to
// earn the "every set" bonus. Blocks started before lower days had glutes get them without moving anything else.
import assert from 'node:assert/strict';
import open, {launch} from './support/app.js';
import GYMS from './support/gyms.js';
const cfg = {
  days: [0, 1, 2, 3, 4, 5, 6].map(() => ({g: 'home', s: 'pref'})),
  gyms: GYMS,
  legacy: 1,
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
    const p = await browser.newPage({viewport: {width: 320, height: 568}, hasTouch: true});
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-19T09:00:00'));
    await p.addInitScript(
      (c) => localStorage.getItem('wp1') || localStorage.setItem('wp1', JSON.stringify({cfg: c, sess: {}})),
      cfg,
    );
    await open(p);

    // every workout of every block, at every gym: the optional muscles come last, in order, one glute exercise on each lower day
    const workouts = await p.evaluate(() =>
      T.blocks().flatMap((block) =>
        T.ORDER.flatMap((tpl) =>
          ['home', 'work'].map((gym) => ({
            tpl,
            muscles: T.pagesOf({id: 'p', tpl, date: '2026-12-19', gym, log: {}, blk: block.id, micro: 10})
              .flat()
              .map((x) => T.EX[x.ex].g),
          })),
        ),
      ),
    );
    for (const {tpl, muscles} of workouts)
      assert.deepEqual(
        muscles.slice(muscles.findIndex((g) => ['glutes', 'forearms', 'neck'].includes(g))),
        tpl[0] === 'L' ? ['glutes', 'forearms', 'neck'] : ['forearms'],
        tpl,
      );

    // the hip thrust the gym can do: the machine, else the Smith machine, else dumbbells; a bench for the last two
    const picks = await p.evaluate(() => {
      const pick = (eq) => {
        T.store.cfg.visits = {x: {id: 'x', name: 'Other', eq}};
        const s = {id: 'p', tpl: 'LA', date: '2026-12-19', gym: 'x', log: {}, blk: 'a1', micro: 3};
        return T.slotsOf(s).find((x) => T.EX[x.ex].g === 'glutes')?.ex;
      };
      return [
        ['hipThrust', 'smith', 'db', 'bench'],
        ['smith', 'db', 'bench'],
        ['db', 'bench'],
        ['db', 'smith'],
      ].map(pick);
    });
    assert.deepEqual(picks, ['hipThrustM', 'smithHipThrust', 'dbHipThrust', undefined]);

    // a block frozen before glutes: they join at the end; the other slots keep their place, picks and RIR
    const migrated = await p.evaluate(() => {
      const copy = (x) => JSON.parse(JSON.stringify(x)),
        original = copy(T.store.cfg),
        frozen = {a1: copy(T.blocks().find((b) => b.id === 'a1').tpl)};
      for (const day of ['LA', 'LB']) frozen.a1[day].slots = frozen.a1[day].slots.filter((x) => x.role !== 'glutes');
      const before = copy(frozen.a1.LA.slots),
        ver = {a1: {home: {LA: before.map((x) => [x.ex].flat()[0])}}};
      T.store.cfg = T.norm({...copy(original), frozen, ver: copy(ver)});
      const once = copy(T.store.cfg.frozen),
        twice = copy(T.norm(copy(T.store.cfg)).frozen),
        week = (micro) => {
          const s = {id: 'p', tpl: 'LA', date: '2026-12-19', gym: 'home', log: {}, blk: 'a1', micro};
          return before.map((_, i) => T.slotAt(s, i).rir.join());
        },
        after = Array.from({length: 12}, (_, w) => week(w + 1)),
        picks = T.verOf(
          T.blocks().find((b) => b.id === 'a1'),
          'home',
        ).LA;
      // the same block as it was, its slots untouched
      T.store.cfg = {...copy(original), frozen: {a1: {...once.a1, LA: {...once.a1.LA, slots: before}}}, ver: copy(ver)};
      const asItWas = Array.from({length: 12}, (_, w) => week(w + 1)),
        oldPicks = T.verOf(
          T.blocks().find((b) => b.id === 'a1'),
          'home',
        ).LA;
      T.store.cfg = original;
      return {before, once, twice, after, asItWas, picks, oldPicks};
    });
    assert.deepEqual(migrated.once.a1.LA.slots.slice(0, -1), migrated.before, 'slots keep their index');
    assert.equal(migrated.once.a1.LA.slots.at(-1).role, 'glutes');
    assert.equal(migrated.once.a1.LB.slots.at(-1).role, 'glutes');
    assert.deepEqual(migrated.twice, migrated.once, 'added once');
    assert.deepEqual(migrated.after, migrated.asItWas, 'the other exercises keep their RIR in every week');
    assert.deepEqual(migrated.picks.slice(0, -1), migrated.oldPicks, 'frozen picks stay');
    assert(migrated.picks.at(-1), 'and the new slot gets one');

    // "every set": optional sets skipped don't cost it, and can't stand in for a main set skipped
    const bonus = await p.evaluate(() => {
      const earned = (logged) => {
        T.store.sess = {};
        const s = {id: 'e', tpl: 'LA', date: '2026-12-19', gym: 'home', log: {}, started: 1, blk: 'm4', micro: 9};
        T.store.sess.e = s;
        for (const {sl, i} of T.slotsOf(s).filter(logged))
          s.log[T.logKey('LA', i)] = Array.from({length: sl.sets}, () => ({load: 50, reps: 5, rir: 1}));
        T.finish(T.store.sess.e);
        return T.sessionPoints('e').lines.some((line) => line.label === 'Every set');
      };
      const out = [
        earned((x) => !x.sl.optional),
        earned(() => true),
        earned((x, n) => n > 0),
        earned((x) => x.sl.optional),
      ];
      T.store.sess = {};
      return out;
    });
    assert.deepEqual(bonus, [true, true, false, false]);

    // Today sets them apart and counts the main work only
    await p.evaluate(() => {
      const next = {...T.preview(T.plan(1)[0]), tpl: 'LA', date: T.today()};
      const s = T.createSession(next, T.today());
      T.store.sess[s.id] = {...s, tpl: 'LA'};
      T.goTo('today');
    });
    await p.locator('.plan .optionalHead').waitFor();
    const rowsAfterHead = await p.$$eval('.plan .optionalHead ~ .row', (rows) => rows.length);
    assert.equal(rowsAfterHead, 3);
    const exercises = await p.locator('.plan .row[data-ex]').count();
    assert.match(await p.innerText('#heroCounts'), new RegExp(`^${exercises - 3} exercises`));

    // in the logger: labelled; the main work done, Finish is ready on every screen and asks nothing
    await p.locator('#start').tap();
    await p.locator('#exHead').waitFor();
    assert.equal(await p.locator('.track .optional').count(), 3);
    assert.equal(await p.locator('#optionalNote').count(), 0);
    assert.equal(await p.locator('#finish.ready').count(), 0);
    await p.evaluate(() => {
      const s = T.store.sess[T.ui.session.id],
        main = T.slotsOf(s).filter((x) => !x.sl.optional);
      for (const {sl, i} of main)
        s.log[T.logKey(s.tpl, i)] = Array.from({length: sl.sets}, () => ({load: 50, reps: 5, rir: 1}));
      T.ui.session.page = main.length;
    });
    assert.match(await p.innerText('#optionalNote'), /Optional\s+Main work done/i);
    await p.locator('#finish.ready').waitFor();
    assert.equal((await p.innerText('#next')).trim(), 'Next', 'more optional work ahead');
    await p.evaluate(() => (T.ui.session.page += 2));
    await p.waitForFunction(() => document.querySelector('#next').innerText.trim() === 'Finish');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 320, 'fits 320 px');
    await p.locator('#finish').tap();
    await p.waitForFunction(() => /complete/.test(document.querySelector('dialog')?.innerText ?? ''));
    assert(await p.evaluate(() => Object.values(T.store.sess).every((s) => s.done)));
    assert.deepEqual(errors, []);
    console.log('Passed optional exercises');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
