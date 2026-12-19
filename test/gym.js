// Training location regression tests. Run: node test/gym.js (needs Playwright + Chromium).
// Today-only switch, lock after the first logged set, one-off "Other gym" with separate history, frozen per-gym versions.
import open, {launch} from './support/app.js';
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
    p = await b.newPage();
  await p.clock.setFixedTime(new Date('2026-12-19T09:00:00')); // Saturday: home gym, UB is next
  await p.addInitScript((c) => localStorage.setItem('wp1', JSON.stringify({cfg: c, sess: {}})), cfg);
  await open(p, {settleMs: 400});
  check((await p.locator('#place').count()) === 1, 'today has a location switch');
  await p.click('#place');
  check((await p.locator('[data-gym=""]').count()) === 1, 'switch offers Other gym');
  await p.click('[data-gym=""]');
  // equipment demos: every machine shows an exercise that needs it; one opens at a time, without ticking its box
  const demoMap = await p.evaluate(() =>
    T.EQALL.filter((id) => !(T.EX[T.EQUIPMENT_DEMO_EXERCISE[id]]?.q || []).flat().includes(id)),
  );
  check(demoMap.length === 0, 'every machine has a demo exercise that uses it', JSON.stringify(demoMap));
  const tbarChecked = await p.isChecked('[name=eq][value=tbar]');
  await p.click('.showMachine[data-eq=tbar]');
  check(
    (await p.locator('.machineDemo[data-eq=tbar] canvas[data-rep=rowH]').count()) === 1 &&
      (await p.isChecked('[name=eq][value=tbar]')) === tbarChecked,
    'play button opens the machine demo and leaves its box alone',
  );
  await p.click('.showMachine[data-eq=pecdeck]');
  await p.waitForTimeout(150);
  check(
    (await p.locator('.machineDemo').count()) === 1 &&
      (await p.locator('.machineDemo[data-eq=pecdeck] canvas[data-rep=pecfly]').count()) === 1,
    'opening another machine closes the first',
  );
  await p.click('.showMachine[data-eq=pecdeck]');
  await p.waitForTimeout(150);
  check((await p.locator('.machineDemo').count()) === 0, 'tapping play again closes it');
  // the last machine's demo opens below the sheet's edge: the sheet scrolls it into view
  await p.click('.showMachine[data-eq=adduct]');
  await p.waitForTimeout(600);
  const adductorDemo = await p.evaluate(() => {
    const sheet = document.querySelector('dialog').getBoundingClientRect(),
      demo = document.querySelector('.machineDemo[data-eq=adduct]').getBoundingClientRect();
    return {demoBottom: Math.round(demo.bottom), sheetBottom: Math.round(sheet.bottom)};
  });
  check(
    adductorDemo.demoBottom <= adductorDemo.sheetBottom,
    'an opened demo scrolls into view',
    JSON.stringify(adductorDemo),
  );
  await p.click('.showMachine[data-eq=adduct]');
  await p.waitForTimeout(150);
  await p.uncheck('[name=eq][value=tbar]');
  await p.click('#visitForm .primary');
  await p.waitForTimeout(200);
  const r = await p.evaluate(() => {
    const st = T.store,
      g = st.cfg.gym['2026-12-19'];
    return {g, visit: !!st.cfg.visits[g]};
  });
  check(r.g === 'x_2026-12-19' && r.visit, 'Other gym saved for today only', JSON.stringify(r));
  // estimate from a regular gym's history, 10% under
  const est = await p.evaluate(() => {
    const st = T.store,
      s = {id: 'v', tpl: 'UB', date: '2026-12-19', gym: 'x_2026-12-19', log: {}, blk: 'm4', micro: 10},
      ex = T.exAt(s, 0);
    st.sess.h = {
      id: 'h',
      tpl: 'UB',
      date: '2026-12-10',
      gym: 'home',
      done: true,
      blk: 'm4',
      micro: 9,
      ex: {0: ex},
      log: {'UB:0': [{load: 200, reps: 6, rir: 1}]},
    };

    const p = T.prescribe(s, 0, 0),
      home = T.exHistory(ex + '@home').length,
      visit = T.exHistory(ex + '@x_2026-12-19').length;
    return {ex, p, home, visit};
  });
  check(est.ex !== 'rowH', 'one-off gym swaps missing equipment (no T-bar: ' + est.ex + ')', JSON.stringify(est));
  check(
    /Estimate/.test(est.p.why) && est.p.load < 200 && est.visit === 0,
    'one-off gym starts 10% under your gym and keeps its own history',
    JSON.stringify(est),
  );
  // lock after logging
  await p.evaluate(() => {
    const st = T.store;
    st.sess.v = {
      id: 'v',
      tpl: 'UB',
      date: '2026-12-19',
      gym: 'home',
      log: {'UB:0': [{load: 100, reps: 5, rir: 1}]},
      ex: {0: 'rowH'},
      started: 1,
      blk: 'm4',
      micro: 10,
    };
    st.cfg.gym = {};
  });
  await p.evaluate(() => {
    document.querySelector('[data-view=today]').click();
  });
  await p.waitForTimeout(200);
  await p.click('#place');
  await p.waitForTimeout(100);
  const locked = await p.evaluate(() => ({
    open: document.querySelector('dialog')?.open,
    gym: T.store.sess.v.gym,
    toast: document.getElementById('toast').textContent,
  }));
  check(
    !locked.open && locked.gym === 'home' && /locked/.test(locked.toast),
    'location locks after the first logged set',
    JSON.stringify(locked),
  );
  // frozen versions survive equipment changes only where still possible
  const fz = await p.evaluate(() => {
    const st = T.store,
      b = T.curBlock();
    T.freezeVer(b);
    const before = T.verOf(b, 'home');
    const G = st.cfg.gyms.find((g) => g.id === 'home');
    G.eq = G.eq.filter((x) => x !== 'preacher');
    return new Promise((res) =>
      queueMicrotask(() =>
        queueMicrotask(() => {
          const after = T.verOf(b, 'home');
          res({
            frozen: !!st.cfg.ver[b.id].home,
            changed: JSON.stringify(before) !== JSON.stringify(after),
            noPreacher: !Object.values(after).flat().includes('preacher'),
          });
        }),
      ),
    );
  });
  check(
    fz.frozen && fz.noPreacher,
    'per-gym versions freeze and drop exercises the gym can no longer do',
    JSON.stringify(fz),
  );
  // a fill-in frozen while its machine was missing gives the slot back once the gym has the machine again
  const back = await p.evaluate(async () => {
    const st = T.store,
      b = T.curBlock(),
      G = st.cfg.gyms.find((g) => g.id === 'home');
    delete st.cfg.ver[b.id].home;
    T.freezeVer(b);
    const frozen = Object.values(st.cfg.ver[b.id].home).flat();
    G.eq.push('preacher');
    await new Promise((res) => queueMicrotask(res));
    return {frozen: frozen.includes('preacher'), now: Object.values(T.verOf(b, 'home')).flat().includes('preacher')};
  });
  check(!back.frozen && back.now, 'a machine back in the gym replaces its frozen fill-in', JSON.stringify(back));
  // the equipment edited from Gyms reaches Today and the next workout without a reload
  const q = await b.newPage();
  await q.clock.setFixedTime(new Date('2026-12-19T09:00:00'));
  await q.addInitScript((c) => localStorage.setItem('wp1', JSON.stringify({cfg: c, sess: {}})), cfg);
  await open(q, {settleMs: 400});
  const nextExercises = () => q.evaluate(() => T.slotsOf(T.preview(T.plan(1)[0])).map((x) => x.ex));
  const rowText = () => q.locator('[data-ex]').allInnerTexts();
  const first = (await nextExercises())[0];
  const shown = await q.evaluate((ex) => T.shortName(ex), first);
  const firstShown = (await rowText()).some((t) => t.includes(shown));
  const needs = await q.evaluate((ex) => T.EX[ex].q.flat(), first);
  await q.click('#date');
  await q.click('#gd');
  await q.click('[data-gid=home]');
  for (const id of needs) await q.uncheck(`#gymForm [name=eq][value=${id}]`);
  await q.click('#gymForm .primary');
  await q.locator('#tabs [data-view=today]').click();
  await q.waitForSelector('#place');
  await q.waitForTimeout(300);
  const after = await nextExercises(),
    rows = await rowText();
  check(
    firstShown && !after.includes(first) && rows.length && !rows.some((t) => t.includes(shown)),
    'equipment edited in Gyms reaches Today without a reload',
    JSON.stringify({first, shown, firstShown, after, rows}),
  );
  // the gym's page names the muscles its equipment can't train
  const gaps = await q.evaluate(() => ({
    all: T.untrainedGroups(T.EQALL),
    noAdductor: T.untrainedGroups(T.EQALL.filter((x) => x !== 'adduct')),
    dbOnly: T.untrainedGroups(['db']),
  }));
  check(
    !gaps.all.length &&
      !gaps.noAdductor.length &&
      ['back', 'quads', 'triceps', 'hams'].every((g) => gaps.dbOnly.includes(g)) &&
      !gaps.dbOnly.includes('biceps'),
    'muscles a gym cannot train: none with everything, the leg press covers adductors, most with dumbbells only',
    JSON.stringify(gaps),
  );
  await q.evaluate(() => T.openGymSheet('home'));
  await q.waitForSelector('#gymForm');
  const gapText = () => q.locator('#gymGaps').allInnerTexts();
  while ((await q.locator('#toggleEq').innerText()) !== 'Clear all') await q.click('#toggleEq');
  const everything = await gapText();
  await q.click('#toggleEq');
  await q.check('#gymForm [name=eq][value=db]');
  const dumbbells = (await gapText()).join();
  check(
    !everything.length && /Can’t train here: .*Quads/.test(dumbbells) && !/Biceps/.test(dumbbells),
    'the gym sheet warns which muscles its equipment cannot train',
    JSON.stringify({everything, dumbbells}),
  );
  await b.close();
  process.exit(fail ? 1 : 0);
})();
