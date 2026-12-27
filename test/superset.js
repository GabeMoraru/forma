// Superset regression tests. Run: node test/superset.js (needs Playwright + Chromium).
// Row + Kelso shrug stay paired on one machine in every block and at every gym, share one session screen, and alternate A1, B1, A2, B2.
import open, {launch, settled} from './support/app.js';
import GYMS from './support/gyms.js';
const cfg = {
  days: [0, 1, 2, 3, 4, 5, 6].map((d) => ({g: [2, 3, 4].includes(d) ? 'work' : 'home', s: 'pref'})),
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
let fail = 0;
const check = (ok, name, info = '') => {
  if (!ok) fail++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n  ' + info));
};
(async () => {
  const b = await launch(),
    p = await b.newPage({viewport: {width: 390, height: 844}});
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.setFixedTime(new Date('2026-12-19T09:00:00')); // Saturday: home gym, UB is next
  await p.addInitScript((c) => localStorage.setItem('wp1', JSON.stringify({cfg: c, sess: {}})), cfg);
  await open(p, {settleMs: 400});
  const plan = await p.evaluate(() => {
    const out = [];
    for (const bk of T.blocks())
      for (const d of ['UA', 'UB'])
        for (const g of ['home', 'work', 'x']) {
          if (g === 'x')
            T.store.cfg.visits = {
              x: {id: 'x', name: 'Other', eq: ['db', 'bench', 'smith', 'cable', 'cable2', 'pulldown', 'cableRow']},
            };
          const s = {id: 'p', tpl: d, date: '2026-12-19', gym: g, log: {}, blk: bk.id, micro: 3},
            pg = T.pagesOf(s),
            pair = pg.filter((q) => q.length > 1),
            machines = (x) => T.machinesOf(x.ex, T.gymById(g));
          out.push({
            bk: bk.id,
            d,
            g,
            pairs: pair.map((q) => q.map((x) => x.ex).join('+')),
            oneMachine: pair.every(([a, b]) => machines(a).some((id) => machines(b).includes(id))),
          });
        }
    return out;
  });
  const bad = plan.filter((x) => x.pairs.length !== 1 || !/^[a-zA-Z0-9]+\+[a-zA-Z0-9]+$/.test(x.pairs[0]));
  check(!bad.length, 'every upper day has one superset pair in every block and at every gym', JSON.stringify(bad));
  check(
    plan.every((x) => x.oneMachine),
    'both exercises of every pair are on one machine',
    JSON.stringify(plan.filter((x) => !x.oneMachine)),
  );
  // a block started before that rule can hold a frozen shrug on another machine
  const frozen = await p.evaluate(() => {
    const block = T.blocks().find((bk) => T.verOf(bk, 'home').UB.includes('cableRow')),
      planned = T.verOf(block, 'home');
    T.store.cfg.ver = {
      [block.id]: {home: {...planned, UB: planned.UB.map((ex) => (T.ROLEOF[ex] === 'traps' ? 'smithShrug' : ex))}},
    };
    const s = {id: 'p', tpl: 'UB', date: '2026-12-19', gym: 'home', log: {}, blk: block.id, micro: 3},
      pairs = T.pagesOf(s).filter((page) => page.length > 1);
    delete T.store.cfg.ver;
    return pairs.map((page) => page.map((x) => x.ex).join('+')).join();
  });
  check(frozen === 'cableRow+kelsoC', 'a frozen shrug moves to its row’s machine', frozen);
  const rows = new Set(
    plan
      .map((x) => x.pairs[0]?.split('+'))
      .filter(Boolean)
      .map(([a]) => a),
  );
  const shrugs = new Set(plan.map((x) => x.pairs[0]?.split('+')[1]).filter(Boolean));
  const roles = await p.evaluate(
    ([r, s]) => [r.map((x) => T.ROLEOF[x]), s.map((x) => T.ROLEOF[x])],
    [[...rows], [...shrugs]],
  );
  check(
    roles[0].every((r) => r === 'rowH') && roles[1].every((r) => r === 'traps'),
    'pairs are always a row then a shrug',
    JSON.stringify([...rows, ...shrugs]),
  );
  check(
    plan.some((x) => x.pairs[0] === 'rowH+kelsoH') && plan.some((x) => x.pairs[0] === 'rowW+kelsoW'),
    'Meso 4 pairs the T-bar row with its Kelso shrug, and the work gym row with its own',
  );
  const seq = await p.evaluate(() =>
    T.setSeq([{sl: {sets: 2}}, {sl: {sets: 2}}])
      .map((x) => 'AB'[x.e] + (x.k + 1))
      .join(' '),
  );
  check(seq === 'A1 B1 A2 B2', 'sets alternate', seq);
  // a unilateral A takes both sides in its turn: A1 L, A1 R, B1…
  const sided = await p.evaluate(() =>
    T.setSeq([{sl: {sets: 4, sides: 1}}, {sl: {sets: 2}}])
      .map((x) => 'AB'[x.e] + x.k)
      .join(' '),
  );
  check(sided === 'A0 A1 B0 A2 A3 B1', 'both sides of a set stay together in a superset', sided);
  // what follows a logged set (model/sets.ts): the next set, and the rest before it
  const after = await p.evaluate(() => {
    const set = {load: 100, reps: 5, rir: 1},
      pair = [
        {sl: {sets: 2, rest: 0}, i: 0, ex: 'a'},
        {sl: {sets: 2, rest: 150}, i: 1, ex: 'b'},
      ],
      single = [{sl: {sets: 2, rest: 300}, i: 2, ex: 'c'}],
      pages = [pair, single],
      next = (log, page, position) => T.nextSetAfter({tpl: 'UA', log}, pages, page, position);
    const sidedPair = [
      {sl: {sets: 4, sides: 1, rest: 60}, i: 0, ex: 'a'},
      {sl: {sets: 2, rest: 150}, i: 1, ex: 'b'},
    ];
    return {
      // A1 logged: B1 on the same screen
      afterA1: next({'UA:0': [set]}, 0, 0),
      // A2 logged with B1 skipped: wraps back to B1
      wraps: next({'UA:0': [set, set], 'UA:1': [null, set]}, 0, 2),
      // the pair done: the next screen
      nextScreen: next({'UA:0': [set, set], 'UA:1': [set, set]}, 0, 3),
      // the last screen done with the pair unfinished: back to the pair
      backToFirst: next({'UA:0': [set], 'UA:2': [set, set]}, 1, 1),
      allDone: next({'UA:0': [set, set], 'UA:1': [set, set], 'UA:2': [set, set]}, 1, 1),
      restAToB: T.restAfterSet(pair, {e: 0, k: 0}, {e: 1, k: 0}),
      restBToA: T.restAfterSet(pair, {e: 1, k: 0}, {e: 0, k: 1}),
      restBetweenSides: T.restAfterSet(sidedPair, {e: 0, k: 0}, {e: 0, k: 1}),
      restToAnotherScreen: T.restAfterSet(single, {e: 0, k: 1}, undefined),
      badWeight: T.readSetEntry('', '5', 1),
      badReps: T.readSetEntry('100', '5.5', 1),
      noRir: T.readSetEntry('100', '5', undefined),
      commaWeight: T.readSetEntry('102,5', '5', 0.5),
    };
  });
  const json = (x) => JSON.stringify(x);
  check(
    json(after.afterA1) === json({page: 0, position: 1, set: {e: 1, k: 0}}) &&
      json(after.wraps) === json({page: 0, position: 1, set: {e: 1, k: 0}}) &&
      json(after.nextScreen) === json({page: 1}) &&
      json(after.backToFirst) === json({page: 0}) &&
      after.allDone === null,
    'after a set: the next one on its screen (wrapping), else the next screen with sets left, else the first',
    json(after),
  );
  check(
    after.restAToB === null &&
      after.restBToA === 150 &&
      after.restBetweenSides === 60 &&
      after.restToAnotherScreen === 300,
    'rest: none from A to B, the pair’s longest after B, the exercise’s own between sides',
    json(after),
  );
  check(
    after.badWeight.invalidField === 'load' &&
      after.badReps.invalidField === 'reps' &&
      after.noRir.invalidField === 'rir' &&
      json(after.commaWeight) === json({load: 102.5, reps: 5, rir: 0.5}),
    'a set needs a weight, whole reps and an RIR; a comma is a decimal point',
    json(after),
  );
  // Today groups the pair
  // Today shows the pair as one card: both names, both loads, one tap
  const card = await p.evaluate(() => {
    const c = document.querySelectorAll('.plan .ssCard');
    return {
      n: c.length,
      names: c[0] && [...c[0].querySelectorAll('.ssName')].map((x) => x.textContent),
      loads: c[0]?.querySelectorAll('.load').length,
      thumbs: c[0]?.querySelectorAll('canvas').length,
    };
  });
  check(
    card.n === 1 && card.names.length === 2 && card.loads === 2 && card.thumbs === 2,
    'Today shows the pair as one card',
    JSON.stringify(card),
  );
  await p.click('.plan .ssCard');
  await settled(p);
  const sheet = async () =>
    p.evaluate(() => ({
      title: document.getElementById('sheetTitle').textContent,
      on: document.querySelector('dialog [data-pick][aria-pressed=true]')?.dataset.pick,
      targets: document.querySelectorAll('#ssDetail .target').length,
    }));
  let sh = await sheet();
  check(
    sh.title === 'Superset' && sh.on === '0' && sh.targets > 0,
    'tapping it opens one superset sheet on A',
    JSON.stringify(sh),
  );
  await p.click('dialog [data-pick="1"]');
  await p.waitForTimeout(150);
  sh = await sheet();
  check(sh.on === '1' && sh.targets > 0, 'B switches in place', JSON.stringify(sh));
  // machine setup shows Back (not Close) and returns to the same exercise on the same side
  await p.click('dialog #exSetup');
  await settled(p);
  check(
    (await p.locator('#shClose').getAttribute('aria-label')) === 'Back' && (await p.locator('#machine').count()) === 1,
    'machine setup has a Back button',
  );
  await p.click('#shClose');
  await settled(p);
  sh = await sheet();
  check(
    sh.title === 'Superset' && sh.on === '1' && sh.targets > 0,
    'Back returns to the superset sheet on B',
    JSON.stringify(sh),
  );
  await p.click('#shClose');
  await settled(p);
  // session: UB opens on the pair
  await p.click('#start');
  await settled(p);
  const tabs = await p.locator('.setTabs button').allTextContents();
  const head = () =>
    p.evaluate(() => ({
      letter: document.querySelector('#exHead .exLetter')?.textContent,
      name: document.querySelector('#exHead h1')?.textContent,
      note: document.querySelector('#exHead .ssNote')?.textContent.replace(/\s+/g, ' ').trim(),
      meta: document.querySelector('#exHead .meta')?.textContent.replace(/\s+/g, ' ').trim(),
    }));
  let hd = await head();
  check(
    !(await p.locator('.ssPick').count()) && hd.letter === 'A' && tabs.join(' ') === 'A1 B1 A2 B2',
    'session shows the superset’s A with its set tabs A1 B1 A2 B2 (the tabs switch A and B)',
    JSON.stringify({hd, tabs}),
  );
  // the header names the other half, and shows the shown exercise’s sets, muscles and warm-ups (not its rest)
  const want = await p.evaluate(() => {
    const s = Object.values(T.store.sess).find((x) => x.started && !x.done),
      pair = T.pagesOf(s).find((pg) => pg.length > 1);
    return pair.map((x) => ({
      name: T.EX[x.ex].n,
      short: T.shortName(x.ex),
      m: T.EX[x.ex].m,
      warmups: T.warmupSets(s, x.i),
    }));
  });
  const headShows = (h, me, other) =>
    h.name.endsWith(me.short) &&
    h.note.includes(other.short) &&
    h.meta.includes(me.m) &&
    !/rest/.test(h.meta) &&
    (!me.warmups || /Warm-up \d+ × \d|warm-up/.test(h.meta));
  check(
    want.some((w) => w.warmups > 0) && headShows(hd, want[0], want[1]),
    'the header shows A and names B',
    JSON.stringify({hd, want}),
  );
  await p.click('.setTabs [data-set="1"]');
  await p.waitForTimeout(150);
  hd = await head();
  check(hd.letter === 'B' && headShows(hd, want[1], want[0]), 'tab B1 shows B and names A', JSON.stringify(hd));
  // B swapped to another machine gets its own screen, which stays shown; undoing it pairs them again, still on B
  const swapped = await p.evaluate(() => {
    const s = T.liveSession(),
      b = T.pagesOf(s)[T.ui.session.page][1].i,
      planned = T.exAt(s, b);
    T.swapExercise(s.id, b, T.swapOptions(s, b)[0]);
    return {b, planned, changed: T.exAt(s, b) !== planned, shown: T.pagesOf(s)[T.ui.session.page].map((x) => x.i)};
  });
  const letter = () => p.locator('#exHead .exLetter').textContent();
  check(
    swapped.changed && swapped.shown.join() === String(swapped.b) && !(await p.locator('#exHead .exLetter').count()),
    'B swapped to another machine leaves the superset and stays shown',
    JSON.stringify(swapped),
  );
  await p.evaluate((b) => T.undoSwap(T.liveSession().id, b), swapped.b);
  check((await letter()) === 'B', 'its undo pairs them again, on B');
  const followed = await p.evaluate(() => {
    const s = T.liveSession(),
      row = T.pagesOf(s)[T.ui.session.page][0].i,
      pair = () =>
        T.pagesOf(s)
          .find((page) => page[0].i === row)
          .map((x) => x.ex)
          .join('+');
    delete s.ex;
    T.swapExercise(s.id, row, 'cableRow');
    const swappedRow = pair();
    T.undoSwap(s.id, row);
    return [swappedRow, pair()].join(', ');
  });
  check(
    followed === 'cableRow+kelsoC, rowH+kelsoH',
    'swapping the row takes its shrug to the new machine, and undo back',
    followed,
  );
  await p.click('.setTabs [data-set="0"]');
  await p.waitForTimeout(150);
  const logSet = async () => {
    await p.fill('#L', '100');
    await p.fill('#R', '5');
    await p.click('[data-rir="1"]');
    await p.click('#log');
    await p.waitForTimeout(250);
  };
  await logSet();
  let st = await p.evaluate(() => ({
    tab: document.querySelector('.setTabs [aria-pressed=true]').textContent,
    ex: document.querySelector('#exHead .exLetter').textContent,
    rest: document.getElementById('rest')?.textContent,
  }));
  check(
    st.tab === 'B1' && st.ex === 'B' && /No rest\. Go/.test(st.rest),
    'after A1, straight to B1 (no rest)',
    JSON.stringify(st),
  );
  // the "No rest. Go" bar belongs to the pair's screen: moving to another exercise ends it
  await p.click('#next');
  await settled(p);
  const barAfterLeaving = await p.evaluate(() => document.getElementById('rest')?.textContent ?? '');
  await p.click('#prev');
  await settled(p);
  check(!/Go/.test(barAfterLeaving), 'leaving the pair ends its "Go" bar', barAfterLeaving);
  await logSet();
  st = await p.evaluate(() => ({
    tab: document.querySelector('.setTabs [aria-pressed=true]').textContent,
    rest: document.querySelector('#rest .restText b')?.textContent,
    log: Object.keys(T.store.sess[Object.keys(T.store.sess)[0]].log),
  }));
  check(
    /A2$/.test(st.tab) && /^\d+:\d\d$/.test(st.rest) && st.log.length === 2,
    'after B1, rest then A2; each exercise keeps its own log',
    JSON.stringify(st),
  );
  const count = await p.locator('#list').textContent();
  check(/^1\/\d+ exercises$/.test(count.trim()), 'footer counts exercises', count);
  await p.click('.setTabs [data-set="3"]');
  await p.waitForTimeout(150);
  check(
    (await p.locator('.setTabs [aria-pressed=true]').textContent()) === 'B2' &&
      (await p.locator('#exHead .exLetter').textContent()) === 'B' &&
      /^2\//.test((await p.locator('#list').textContent()).trim()),
    'tab B2 shows B',
  );
  // iPhone SE and 390 wide: the card and the session header fit, nothing clipped, and Log set shows without scrolling
  for (const [width, height] of [
    [320, 568],
    [390, 844],
  ]) {
    const q = await b.newPage({viewport: {width, height}});
    await q.clock.setFixedTime(new Date('2026-12-19T09:00:00'));
    await q.addInitScript((c) => localStorage.setItem('wp1', JSON.stringify({cfg: c, sess: {}})), cfg);
    await open(q, {settleMs: 300});
    const clipped = () =>
      q.evaluate(() =>
        [...document.querySelectorAll('.ssCard,.ssCard *,#exHead,#exHead *')]
          .filter(
            (el) =>
              (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible') ||
              el.getBoundingClientRect().right > innerWidth + 1,
          )
          .map((el) => el.className.baseVal ?? el.className)
          .concat(document.documentElement.scrollWidth > innerWidth ? ['page'] : []),
      );
    let c = await clipped();
    check(!c.length, `Today superset card fits at ${width}px`, c.join(', '));
    await q.click('#start');
    await settled(q);
    c = await clipped();
    check(!c.length, `session superset header fits at ${width}px`, c.join(', '));
    const logBottom = await q.evaluate(() => document.getElementById('log').getBoundingClientRect().bottom);
    check(logBottom <= height, `Log set shows without scrolling at ${width}×${height}`, String(logBottom));
    await q.close();
  }
  check(!errors.length, 'no page errors', errors.join('\n'));
  await b.close();
  process.exit(fail ? 1 : 0);
})();
