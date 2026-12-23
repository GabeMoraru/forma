// New accounts. Run: node test/newuser.js (needs Playwright + Chromium).
// A new account starts with an empty db: it must get the setup screen, never the owner's legacy setup,
// also after a reload; an account whose writes the server refuses keeps its setup on the device, and Gyms says so.
import open, {launch} from './support/app.js';
import fakeFirebase from './support/firebase.js';
const state = (p) =>
  p.evaluate(() => ({
    screen: document.querySelector('main').className.split(' ')[0],
    gyms: (T.store.cfg.gyms || []).map((g) => g.name),
    legacy: !!T.store.cfg.legacy,
    db: JSON.parse(sessionStorage.getItem('fbDocs') || '{}'),
    // writes refused by the server (Firestore rules) keep saving on the device: the account's status says so
    syncStatus: T.syncProblemMessage(),
    dataAtRisk: T.saveStatus.dataAtRisk,
  }));
let fail = 0;
const check = (ok, name, info) => {
  if (!ok) fail++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n  ' + JSON.stringify(info)));
};
(async () => {
  const b = await launch();
  try {
    // both accounts at once, each in its own context
    await Promise.all(
      [true, false].map(async (canWrite) => {
        const p = await (await b.newContext()).newPage({viewport: {width: 390, height: 844}}),
          who = canWrite ? 'member' : 'refused';
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        await p.addInitScript(fakeFirebase, {uid: 'friend', readOnly: !canWrite});
        await open(p, {settleMs: 600});
        let s = await state(p);
        check(s.screen === 'setup' && !s.legacy, who + ': first visit goes straight to setup', s);
        await p.reload();
        await p.waitForTimeout(600);
        s = await state(p);
        check(
          s.screen === 'setup' && !s.legacy && !Object.keys(s.db).length,
          who + ': a reload before going on starts it again, and saves nothing',
          s,
        );
        await p.click('#setupDone');
        await p.waitForTimeout(200);
        await p.reload();
        await p.waitForTimeout(600);
        s = await state(p);
        check(s.screen === 'setup' && s.gyms.join() === 'My gym', who + ': closed halfway, setup carries on', s);
        await p.click('#setupDone');
        await p.waitForTimeout(200);
        // three Usual week edits, each a save
        for (const [day, mode] of [
          [0, 'pref'],
          [1, 'rest'],
          [3, 'pref'],
        ])
          await p.click(`[data-wd="${day}"][data-mode=${mode}]`);
        await p.waitForTimeout(300);
        s = await state(p);
        check(s.gyms.join() === 'My gym' && !s.legacy, who + ': setup gives their own gym', s);
        if (canWrite)
          check(
            !!s.db['data/users/friend/cfg'] && !s.syncStatus && !s.dataAtRisk,
            'member: setup syncs without warnings',
            s,
          );
        else {
          check(
            s.syncStatus === 'Saving on this device only' && !s.dataAtRisk,
            'refused: the account says saves stay on this device',
            s,
          );
          await p.evaluate(() => T.goTo('setup'));
          await p.waitForTimeout(200);
          check(
            (await p.locator('#syncNote').innerText()) === 'Saving on this device only',
            'refused: Gyms shows it by the account',
            await p.locator('main').innerText(),
          );
        }
        await p.reload();
        await p.waitForTimeout(600);
        s = await state(p);
        check(
          s.gyms.join() === 'My gym' && !s.legacy && s.screen !== 'welcome',
          who + ': their setup is back after a reload',
          s,
        );
        if (!canWrite)
          check(
            (await p.evaluate(() => JSON.parse(localStorage.getItem('wp1q') || '{}').ids || [])).includes('cfg'),
            'refused: the refused setup waits to be sent again',
          );
        check(!errors.length, who + ': no page errors', errors);
      }),
    );
    // the Gyms screen's code can't load on the first run: it says so, and Try again opens it
    const offline = await b.newPage();
    await offline.route('**/Setup-*.js', (route) => route.abort());
    await open(offline, {settleMs: 0});
    await offline.click('#go');
    await offline.waitForSelector('#setupProblem');
    await offline.unroute('**/Setup-*.js');
    await offline.click('#setupProblem button');
    await offline.waitForSelector('#setupDone');
    check(true, 'first run: Gyms opens on Try again once its code can load');
    // the owner's pre-gyms setup still converts to the original two gyms
    const p = await b.newPage();
    await p.addInitScript(() =>
      localStorage.setItem(
        'wp1',
        JSON.stringify({cfg: {skip: {}, on: {}, gym: {}, keep: {}, steps: {'latC@home': 2.5}, setup: {}}, sess: {}}),
      ),
    );
    await open(p, {settleMs: 400});
    const s = await state(p);
    check(
      s.legacy && s.gyms.join() === 'Personal gym,Work gym',
      'a saved setup without gyms but with data still becomes the legacy two gyms',
      s,
    );
  } finally {
    await b.close();
  }
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('FAIL', e.message);
  process.exit(1);
});
