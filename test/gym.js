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
  await b.close();
  process.exit(fail ? 1 : 0);
})();
