// Sync regression tests. Run: node test/sync.js (needs Playwright + Chromium).
// Every save comes back as a Firestore snapshot. Open views must keep working after that echo.
// The device copy shows before sign-in arrives; a save made meanwhile reaches the account; another account's copy goes.
import assert from 'node:assert/strict';
import open, {launch} from './support/app.js';
import fakeFirebase from './support/firebase.js';
import GYMS from './support/gyms.js';
const cfg = {
  days: [0, 1, 2, 3, 4, 5, 6].map((d) => ({g: 'home', s: [1, 2, 4, 6].includes(d) ? 'pref' : 'rest'})),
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
  const b = await launch(),
    p = await b.newPage({viewport: {width: 390, height: 844}});
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.setFixedTime(new Date('2026-12-17T09:00:00'));
  await p.addInitScript(fakeFirebase, {uid: 'u1', docs: {'data/users/u1/cfg': {j: JSON.stringify(cfg)}}});
  await open(p, {settleMs: 400});
  await p.evaluate(() => T.goTo('week'));
  await p.waitForTimeout(300);
  const pick = async (mode) => {
    await p.locator(`[data-wd="1"][data-mode="${mode}"]`).click();
    await p.waitForTimeout(400);
  };
  const monday = () =>
    p.evaluate(() => [T.store.cfg.days[1].s, document.querySelector('[data-wd="1"][aria-pressed=true]').dataset.mode]);
  for (const mode of ['rest', 'pref', 'rest', 'pref']) {
    await pick(mode);
    assert.deepEqual(await monday(), [mode, mode], `Monday ${mode} after the save echoed back`);
  }
  assert.deepEqual(errors, []);
  console.log('ok   Usual week toggles keep working after each save echoes back');

  // signs in 3 s late; the device copy is account `owner`'s (T.canShare(): signed in)
  const lateSignIn = async (owner, gymName, docs) => {
    const q = await b.newPage({viewport: {width: 390, height: 844}});
    q.on('pageerror', (e) => errors.push(e.message));
    await q.clock.install({time: new Date('2026-12-17T09:00:00')});
    await q.addInitScript(
      ([owner, json]) => {
        if (sessionStorage.getItem('copySeeded')) return;
        sessionStorage.setItem('copySeeded', '1');
        localStorage.setItem('wp1u', owner);
        localStorage.setItem('wp1', json);
      },
      [owner, JSON.stringify({cfg: {...cfg, gyms: GYMS.map((g) => ({...g, name: gymName}))}, sess: {}})],
    );
    await q.addInitScript(fakeFirebase, {uid: 'u1', authAfter: 3000, docs});
    await open(q, {settleMs: 100});
    return q;
  };
  const state = (q) =>
    q.evaluate(() => ({booting: T.ui.booting, signedIn: T.canShare(), gym: T.store.cfg.gyms?.[0].name}));
  const early = await lateSignIn('u1', 'Device', {});
  assert.deepEqual(
    await state(early),
    {booting: false, signedIn: false, gym: 'Device'},
    'the device copy shows at once',
  );
  await early.evaluate(() => {
    T.store.sess.s_early = {id: 's_early', tpl: 'UA', date: '2026-12-17', gym: 'home', log: {}, blk: 'a1', micro: 1};
    T.saveSess('s_early');
  });
  await early.clock.fastForward(3000);
  await early.waitForFunction(() => T.canShare());
  await early
    .waitForFunction(() => JSON.parse(sessionStorage.getItem('fbDocs'))['data/users/u1/s_early'], null, {timeout: 3000})
    .catch(() => assert.fail('a save made before sign-in reaches the account'));
  await early.close();
  console.log('ok   the device copy shows before sign-in, and a save made meanwhile reaches the account');

  const other = await lateSignIn('u9', 'Theirs', {'data/users/u1/cfg': {j: JSON.stringify(cfg)}});
  assert.equal((await state(other)).gym, 'Theirs');
  await other.clock.fastForward(3000);
  await other.waitForFunction(() => T.canShare() && !T.ui.booting);
  await other.waitForTimeout(100);
  assert.equal((await state(other)).gym, GYMS[0].name, 'another account’s device copy goes on sign-in');
  assert.equal(await other.evaluate(() => localStorage.getItem('wp1u')), 'u1');
  await other.close();
  assert.deepEqual(errors, []);
  console.log('ok   another account’s device copy goes once sign-in arrives');
  await b.close();
})().catch((e) => {
  console.error('FAIL', e.message);
  process.exit(1);
});
