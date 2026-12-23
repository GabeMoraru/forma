// Sync regression tests. Run: node test/sync.js (needs Playwright + Chromium).
// Every save comes back as a Firestore snapshot. Open views must keep working after that echo.
// The device copy shows before sign-in arrives; a save made meanwhile reaches the account, even if the app closes
// first; another account's copy goes. A stale device copy never overwrites the account's newer settings, and a
// device with no copy waits for the account's data instead of offering setup.
import assert from 'node:assert/strict';
import open, {launch} from './support/app.js';
import fakeFirebase from './support/firebase.js';
import GYMS from './support/gyms.js';
import {mergeSessions} from '../src/model/sessions.ts';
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
// two copies of a workout: the newest log of each set, one removed later stays removed, one logged again since comes back
{
  const set = (load, ts) => ({load, reps: 5, rir: 1, ts}),
    copy = (fields) => ({id: 's_x', tpl: 'UA', date: '2026-12-17', gym: 'home', blk: 'a1', micro: 1, ...fields}),
    phone = copy({
      log: {'UA:0': [set(50, 1), null, set(60, 9)], 'UA:1': [set(20, 3)]},
      removed: {'UA:0': {1: 5, 2: 6}},
      ex: {0: 'incline'},
      done: true,
      finished: 9,
      planned: 12,
    }),
    laptop = copy({
      log: {'UA:0': [set(55, 2), set(55, 4), set(55, 4)], 'UA:2': [set(30, 3)]},
      ex: {2: 'pulldown'},
    }),
    merged = mergeSessions(phone, laptop);
  assert.deepEqual(merged.log, {
    'UA:0': [set(55, 2), null, set(60, 9)],
    'UA:1': [set(20, 3)],
    'UA:2': [set(30, 3)],
  });
  assert.deepEqual([merged.done, merged.finished, merged.planned], [true, 9, 12]);
  assert.deepEqual(merged.ex, {0: 'incline', 2: 'pulldown'});
  assert.deepEqual(mergeSessions(laptop, phone), merged, 'the same whichever device merges');
  assert.deepEqual(mergeSessions(merged, laptop), merged, 'and settled');
  // a gym changed before the first set yields to the copy with sets
  assert.equal(mergeSessions(copy({gym: 'work', log: {}}), laptop).gym, 'home');
  // moved to another gym before the first set: the old gym's swap stays behind; at the same gym it is taken in
  const swapped = copy({log: {}, ex: {7: 'preacherU'}});
  assert.equal(mergeSessions(copy({gym: 'work', log: {}}), swapped).ex, undefined);
  assert.deepEqual(mergeSessions(copy({log: {}}), swapped).ex, {7: 'preacherU'});
  console.log('ok   two copies of a workout merge set by set');
}
(async () => {
  const b = await launch(),
    p = await b.newPage({viewport: {width: 390, height: 844}});
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.setFixedTime(new Date('2026-12-17T09:00:00'));
  await p.addInitScript(fakeFirebase, {
    uid: 'u1',
    docs: {
      'data/users/u1/cfg': {j: JSON.stringify(cfg)},
      // valid JSON that is no workout: skipped, or the app would never open
      'data/users/u1/s_2026-12-01_UA': {j: '{"done":true}'},
    },
  });
  await p.addInitScript(() => localStorage.setItem('wp1r', '{}'));
  await open(p, {settleMs: 400});
  assert.deepEqual(await p.evaluate(() => [T.ui.booting, T.ui.serverData, Object.keys(T.store.sess)]), [
    false,
    true,
    [],
  ]);
  console.log('ok   an unreadable workout or resume record never stops the app opening');

  // one this version can't read stays in the device copy, unsent if it was; one an early version could read is repaired
  const kept = await p.evaluate(async () => {
    const before = localStorage.getItem('wp1'),
      session = (id, sets) => ({id, tpl: 'UA', date: '2026-12-02', gym: 'home', done: true, log: {'UA:0': sets}});
    const saved = JSON.parse(before);
    saved.sess.s_unreadable = session('s_unreadable', [{load: 'heavy', reps: 5, rir: 1}]);
    saved.sess.s_early = session('s_old_id', [{load: '50', reps: 5, rir: null}]);
    localStorage.setItem('wp1', JSON.stringify(saved));
    localStorage.setItem('wp1q', JSON.stringify({ids: ['s_unreadable'], cfgKeys: []}));
    T.loadLocal();
    T.sendUnsent();
    await T.saveCfg();
    const early = T.store.sess.s_early,
      result = {
        shown: Object.keys(T.store.sess),
        early: [early.id, early.log['UA:0'][0]],
        onDevice: JSON.parse(localStorage.getItem('wp1')).sess.s_unreadable?.log,
        waiting: T.hasUnsent('s_unreadable'),
      };
    T.resetStore();
    T.forgetUnsent();
    localStorage.setItem('wp1', before);
    T.loadLocal();
    return result;
  });
  assert.deepEqual(kept, {
    shown: ['s_early'],
    early: ['s_early', {load: 50, reps: 5, rir: 0}],
    onDevice: {'UA:0': [{load: 'heavy', reps: 5, rir: 1}]},
    waiting: true,
  });
  // a new user's settings are current: what they untick stays unticked
  assert.equal(
    await p.evaluate(() => {
      const settings = T.newUserConfig();
      settings.gyms[0].eq = settings.gyms[0].eq.filter((x) => x !== 'cable2');
      return T.norm(settings).gyms[0].eq.includes('cable2');
    }),
    false,
  );
  console.log('ok   a workout this version cannot read is kept, an early one repaired');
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

  // an echo of a save changes nothing: the device copy is not written again
  const deviceCopyWrites = await p.evaluate(async () => {
    let writes = 0;
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'wp1') writes++;
      return setItem.call(this, key, value);
    };
    T.store.sess.s_echo = {id: 's_echo', tpl: 'UA', date: '2026-12-17', gym: 'home', log: {}, blk: 'a1', micro: 1};
    T.saveSess('s_echo');
    await new Promise((done) => setTimeout(done, 300));
    Storage.prototype.setItem = setItem;
    return writes;
  });
  assert.equal(deviceCopyWrites, 1, 'one save writes the device copy once, its echo not again');
  console.log('ok   an unchanged snapshot leaves the device copy alone');

  // storage full and the account refusing: the save warning shows; it goes once the account has everything, even with
  // storage still full
  const saveWarnings = await p.evaluate(async () => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'wp1') throw new DOMException('full', 'QuotaExceededError');
      return setItem.call(this, key, value);
    };
    window.serverUnreachable = true;
    T.saveSess('s_echo');
    const whileOffline = T.saveStatus.dataAtRisk;
    window.serverUnreachable = false;
    window.refuseWrites = true;
    await T.saveSess('s_echo');
    const whileRefused = T.saveStatus.dataAtRisk;
    window.refuseWrites = false;
    await T.saveSess('s_echo');
    const onceOnAccount = T.saveStatus.dataAtRisk;
    Storage.prototype.setItem = setItem;
    return [whileOffline, whileRefused, onceOnAccount];
  });
  assert.deepEqual(saveWarnings, [
    'Storage unavailable. Keep this screen open.',
    'Unable to save. Keep this screen open.',
    '',
  ]);
  console.log('ok   the save warning goes once the account has every change');

  // an unlogged workout removed here goes from the account; one another device removed goes from here
  const accountHas = (id) =>
    p.evaluate((id) => !!JSON.parse(sessionStorage.getItem('fbDocs'))['data/users/u1/' + id], id);
  await p.evaluate(() => T.removeSess('s_echo'));
  await p.waitForTimeout(100);
  assert.deepEqual(
    [await accountHas('s_echo'), await p.evaluate(() => [!!T.store.sess.s_echo, localStorage.getItem('wp1q')])],
    [false, [false, null]],
    'removed here: gone from the account, nothing left waiting',
  );
  await p.evaluate(() => {
    T.store.sess.s_elsewhere = {
      id: 's_elsewhere',
      tpl: 'UA',
      date: '2026-12-17',
      gym: 'home',
      log: {},
      blk: 'a1',
      micro: 1,
    };
    T.saveSess('s_elsewhere');
  });
  await p.waitForTimeout(100);
  assert(await accountHas('s_elsewhere'));
  await p.evaluate(() => window.firebaseStandIn.deleteDocument('data/users/u1/s_elsewhere'));
  await p.waitForTimeout(100);
  assert.equal(await p.evaluate(() => !!T.store.sess.s_elsewhere), false, 'removed on another device: gone here');
  // offline: the removal waits beside the device copy and goes once the account connects again
  await p.evaluate(() => {
    T.store.sess.s_offline = {
      id: 's_offline',
      tpl: 'UA',
      date: '2026-12-17',
      gym: 'home',
      log: {},
      blk: 'a1',
      micro: 1,
    };
    T.saveSess('s_offline');
  });
  await p.waitForTimeout(100);
  await p.evaluate(() => {
    window.writesHang = true;
    T.removeSess('s_offline');
  });
  assert.deepEqual(
    await p.evaluate(() => JSON.parse(localStorage.getItem('wp1q'))),
    {ids: ['s_offline'], cfgKeys: [], removedSessionIds: ['s_offline']},
    'a removal not yet sent survives the app closing',
  );
  await p.evaluate(() => (window.writesHang = false));
  await p.reload();
  await p.waitForFunction(() => window.T && T.ui.serverData);
  await p.waitForTimeout(200);
  assert.deepEqual(
    [await accountHas('s_offline'), await p.evaluate(() => [!!T.store.sess.s_offline, localStorage.getItem('wp1q')])],
    [false, [false, null]],
    'sent after the relaunch, and the account’s copy never brought it back',
  );
  assert.deepEqual(errors, []);
  console.log('ok   removed workouts go from the account, and from here when removed elsewhere');

  // the same workout open on two devices: both keep every set, and finishing on one finishes it on the other
  const accountJson = (id) =>
    p.evaluate((id) => JSON.parse(JSON.parse(sessionStorage.getItem('fbDocs'))['data/users/u1/' + id].j), id);
  const shared = await p.evaluate(async () => {
    T.startSess(T.plan(1)[0]);
    const s = T.liveSession(),
      [first, second] = T.slotsOf(s).map((x) => T.logKey(s.tpl, x.i)),
      theirs = JSON.parse(JSON.stringify(s));
    T.logSet(s.id, {slotIndex: T.slotsOf(s)[0].i, setIndex: 0, load: 111, reps: 5, rir: 1});
    await T.sendsSettled();
    theirs.log = {[second]: [{load: 222, reps: 5, rir: 1, ts: Date.now()}]};
    window.writeFromAnotherDevice('data/users/u1/' + s.id, {j: JSON.stringify(theirs)});
    await T.sendsSettled();
    return {id: s.id, first, second, theirs, here: [s.log[first]?.[0].load, s.log[second]?.[0].load]};
  });
  assert.deepEqual(shared.here, [111, 222], 'the open workout takes in the other device’s set');
  const onAccount = await accountJson(shared.id);
  assert.deepEqual(
    [onAccount.log[shared.first][0].load, onAccount.log[shared.second][0].load],
    [111, 222],
    'and the account gets back the one it lost',
  );
  // a set removed here stays removed when the other device saves its older copy; its finish counts here
  const finishedElsewhere = await p.evaluate(async ({id, theirs}) => {
    const s = T.store.sess[id];
    T.removeLoggedSet(s, T.slotsOf(s)[1].i, 0);
    await T.saveSess(id);
    window.writeFromAnotherDevice('data/users/u1/' + id, {
      j: JSON.stringify({...theirs, done: true, finished: Date.now()}),
    });
    await T.sendsSettled();
    return [s.done, T.isSetLogged(s, T.slotsOf(s)[1].i, 0), T.totalLogged(s)];
  }, shared);
  assert.deepEqual(finishedElsewhere, [true, false, 1]);
  assert.equal((await accountJson(shared.id)).log[shared.second][0], null);
  await p.waitForFunction(() => T.ui.view === 'today');
  console.log('ok   a workout open on two devices keeps every set, a removal and a finish');

  // settings changed on two devices while this one is offline: each keeps its own, and sharing turned off elsewhere
  // stays off, its profile down
  await p.evaluate(async () => {
    await T.setSharing(true);
    await T.sendsSettled();
    window.serverUnreachable = true;
    T.store.cfg.steps['incline@home'] = 2.5;
    // `share` changes here too, not its switch
    T.store.cfg.share = {...T.store.cfg.share, sent: [{uid: 'u9', handle: 'zed', at: 1}]};
    await T.saveCfg();
  });
  assert.deepEqual(
    await p.evaluate(() => [T.unsentToAccount(), T.saveStatus.accountRefusingWrites]),
    [1, false],
    'no connection is no refusal',
  );
  const elsewhere = {...(await accountJson('cfg')), share: {}, m4len: 9};
  await p.evaluate((settings) => {
    window.writeFromAnotherDevice('data/users/u1/cfg', {j: JSON.stringify(settings)});
    window.writeFromAnotherDevice('share/u1', undefined);
    T.keepPublished({...T.sharedProfile(), xp: 1});
  }, elsewhere);
  await p.evaluate(() => {
    window.serverUnreachable = false;
    dispatchEvent(new Event('online'));
  });
  await p.clock.fastForward(600);
  await p.waitForFunction(() => !T.unsentToAccount());
  const settled = await accountJson('cfg');
  assert.deepEqual([settled.steps['incline@home'], settled.m4len, settled.share.on], [2.5, 9, undefined]);
  assert.deepEqual(
    await p.evaluate(() => [
      T.store.cfg.m4len,
      T.sharing(),
      !!JSON.parse(sessionStorage.getItem('fbDocs'))['share/u1'],
    ]),
    [9, false, false],
  );
  assert.deepEqual(errors, []);
  console.log('ok   settings changed offline join the account’s, and sharing stays off');

  // signs in 3 s late; the device copy is account `owner`'s (T.canShare(): signed in)
  const lateSignIn = async (owner, gymName, docs, timing = {authAfter: 3000}) => {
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
    await q.addInitScript(fakeFirebase, {uid: 'u1', ...timing, docs});
    await open(q, {settleMs: 100});
    return q;
  };
  const state = (q) =>
    q.evaluate(() => ({booting: T.ui.booting, signedIn: T.canShare(), gym: T.store.cfg.gyms?.[0].name}));
  const accountDoc = (q, id) =>
    q.evaluate((id) => {
      const d = JSON.parse(sessionStorage.getItem('fbDocs'))['data/users/u1/' + id];
      return d && JSON.parse(d.j);
    }, id);
  const serverCfg = {...cfg, gyms: GYMS.map((g) => ({...g, name: 'Server'}))};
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

  // the app closes (iOS) before sign-in arrives: what was saved meanwhile still reaches the account; the account's
  // newer settings stay, only the ones changed on this device are taken from it
  const killed = await lateSignIn('u1', 'Device', {'data/users/u1/cfg': {j: JSON.stringify(serverCfg)}});
  await killed.evaluate(() => {
    T.store.sess.s_kill = {id: 's_kill', tpl: 'UA', date: '2026-12-17', gym: 'home', log: {}, blk: 'a1', micro: 1};
    T.saveSess('s_kill');
    T.store.cfg.skip['2026-12-25'] = 1;
    T.saveCfg();
  });
  await killed.reload();
  await killed.waitForFunction(() => window.T);
  assert.equal(await killed.evaluate(() => T.canShare()), false, 'still waiting for sign-in after the relaunch');
  await killed.clock.fastForward(3000);
  await killed.waitForFunction(() => T.canShare() && T.ui.serverData);
  await killed.waitForTimeout(200);
  const afterKill = {session: !!(await accountDoc(killed, 's_kill')), cfg: await accountDoc(killed, 'cfg')};
  assert.ok(afterKill.session, 'a session saved before the app closed reaches the account');
  assert.equal(afterKill.cfg.skip['2026-12-25'], 1, 'a setting changed before the app closed reaches the account');
  assert.equal(afterKill.cfg.gyms[0].name, 'Server', "the account's other settings are kept");
  assert.equal((await state(killed)).gym, 'Server');
  assert.equal(await killed.evaluate(() => localStorage.getItem('wp1q')), null, 'nothing left waiting');
  await killed.close();
  console.log('ok   saves made before sign-in survive the app closing, and merge with the account’s newer settings');

  // signed in, the account's data still on its way: a settings save waits for it, then joins it
  const stale = await lateSignIn(
    'u1',
    'Device',
    {'data/users/u1/cfg': {j: JSON.stringify(serverCfg)}},
    {
      authAfter: 10,
      watchAfter: 2000,
    },
  );
  await stale.clock.fastForward(100);
  await stale.waitForFunction(() => T.canShare());
  await stale.evaluate(() => {
    T.store.cfg.skip['2026-12-26'] = 1;
    T.saveCfg();
  });
  await stale.waitForTimeout(100);
  assert.equal((await accountDoc(stale, 'cfg')).gyms[0].name, 'Server', 'a stale device copy is not sent');
  await stale.clock.fastForward(2000);
  await stale.waitForFunction(() => T.ui.serverData);
  await stale.waitForTimeout(200);
  const merged = await accountDoc(stale, 'cfg');
  assert.deepEqual(
    [merged.gyms[0].name, merged.skip['2026-12-26'], (await state(stale)).gym],
    ['Server', 1, 'Server'],
    'the held save joins the account’s settings',
  );
  await stale.close();
  console.log('ok   a settings save before the account’s data comes in waits, then joins it');

  // launched offline with a device copy: after 10 s the account's line says so
  const cachedOnly = await lateSignIn(
    'u1',
    'Device',
    {'data/users/u1/cfg': {j: JSON.stringify(serverCfg)}},
    {authAfter: 10, serverAfter: 60000},
  );
  await cachedOnly.clock.fastForward(100);
  await cachedOnly.waitForFunction(() => T.canShare());
  await cachedOnly.clock.fastForward(11000);
  assert.equal(await cachedOnly.evaluate(() => T.syncProblemMessage()), 'Working from this device for now');
  await cachedOnly.close();
  console.log('ok   an offline launch says it works from this device');

  // a new device (no device copy): the logo stays until the account's data comes, never the setup screen
  const fresh = await b.newPage({viewport: {width: 390, height: 844}});
  fresh.on('pageerror', (e) => errors.push(e.message));
  await fresh.clock.install({time: new Date('2026-12-17T09:00:00')});
  await fresh.addInitScript(fakeFirebase, {
    uid: 'u1',
    watchAfter: 15000,
    docs: {'data/users/u1/cfg': {j: JSON.stringify(serverCfg)}},
  });
  await open(fresh, {settleMs: 100});
  await fresh.clock.fastForward(11000);
  await fresh.waitForTimeout(100);
  assert.deepEqual(
    await fresh.evaluate(() => [
      T.ui.booting,
      !!document.querySelector('.boot'),
      !!document.getElementById('go'),
      document.getElementById('bootNote')?.textContent,
    ]),
    [true, true, false, 'Waiting for connection'],
    'no setup screen while the account’s data is on its way',
  );
  await fresh.clock.fastForward(5000);
  await fresh.waitForFunction(() => !T.ui.booting);
  assert.equal((await state(fresh)).gym, 'Server');
  await fresh.close();
  console.log('ok   a new device waits for the account’s data instead of offering setup');

  // Firebase fails to load (offline launch): the logo stays, and it connects once back online
  const offline = await b.newPage({viewport: {width: 390, height: 844}});
  offline.on('pageerror', (e) => errors.push(e.message));
  await offline.addInitScript(fakeFirebase, {
    uid: 'u1',
    connectFailures: 1,
    docs: {'data/users/u1/cfg': {j: JSON.stringify(serverCfg)}},
  });
  await open(offline, {settleMs: 300});
  assert.deepEqual(await offline.evaluate(() => [T.ui.booting, document.getElementById('bootNote')?.textContent]), [
    true,
    'Waiting for connection',
  ]);
  await offline.evaluate(() => dispatchEvent(new Event('online')));
  await offline.waitForFunction(() => !T.ui.booting && T.ui.serverData, null, {timeout: 3000});
  assert.equal((await state(offline)).gym, 'Server');
  await offline.close();
  console.log('ok   a failed connect is tried again once back online');

  // the account's cfg unreadable: a new device keeps waiting, and nothing is saved over it
  const unreadable = await b.newPage({viewport: {width: 390, height: 844}});
  // the cache's snapshot, then the server's with the same document: still waiting, and still saying so
  await unreadable.addInitScript(fakeFirebase, {
    uid: 'u1',
    serverAfter: 100,
    docs: {'data/users/u1/cfg': {j: '{not json'}},
  });
  await open(unreadable, {settleMs: 300});
  assert.deepEqual(
    await unreadable.evaluate(() => [
      T.ui.booting,
      T.ui.serverData,
      document.getElementById('bootNote')?.textContent,
      JSON.parse(sessionStorage.getItem('fbDocs'))['data/users/u1/cfg'].j,
    ]),
    [true, false, 'Waiting for connection', '{not json'],
  );
  await unreadable.close();
  console.log('ok   an unreadable account cfg keeps a new device waiting, never overwritten');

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
