// Web app accounts (js/cloud.js). Run: node test/web.js (needs Playwright + Chromium).
// The app signs in with Google (Firebase) and syncs to Firestore; test/support/firebase.js stands in for both.
import open, {launch} from './support/app.js';
import fakeFirebase from './support/firebase.js';
let fail = 0;
const check = (ok, name, info) => {
  if (!ok) fail++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n  ' + JSON.stringify(info)));
};
(async () => {
  const b = await launch(),
    p = await b.newPage({viewport: {width: 390, height: 844}});
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  // fixed Date, timers on the page's clock: fastForward fires the app's own delays at once
  await p.clock.setFixedTime(new Date('2026-12-19T09:00:00'));
  await p.addInitScript(fakeFirebase);
  // a redirect sign-in or reload may still be loading: read the screen once the app is up again
  const screen = async () =>
    (await p.waitForFunction(() => window.T)) &&
    p.evaluate(() => ({
      main: document.querySelector('main').className.split(' ')[0],
      header: !document.getElementById('header').hidden,
      msg: document.getElementById('authMsg')?.textContent,
      gyms: (T.store.cfg.gyms || []).map((g) => g.name),
    }));
  const docOf = (uid) =>
    p.evaluate((uid) => {
      const d = JSON.parse(sessionStorage.getItem('fbDocs') || '{}')['data/users/' + uid + '/cfg'];
      return d && {raw: Object.keys(d), cfg: JSON.parse(d.j)};
    }, uid);
  const signIn = async (email, popupError) => {
    await p.evaluate(
      ([email, popupError]) => {
        window.googleAs = email;
        window.popupError = popupError;
      },
      [email, popupError],
    );
    await p.click('#google');
    await p.waitForTimeout(400);
  };
  const reload = async () => {
    await p.reload();
    await p.waitForTimeout(500);
  };
  try {
    await open(p, {settleMs: 500});
    let s = await screen();
    check(s.main === 'welcome' && s.msg === '' && !s.header, 'signed out: the sign-in screen, no header or tabs', s);
    check(
      (await p.locator('input,#authForm').count()) === 0,
      'Google is the only way in: no email or password fields',
      await p.locator('main').innerHTML(),
    );
    await signIn('');
    s = await screen();
    check(s.main === 'welcome' && s.msg === '', 'closing the Google popup stays on sign-in, quietly', s);
    await signIn('a@x.co', 'auth/network-request-failed');
    s = await screen();
    check(s.msg === 'No connection. Try again.', 'a failed sign-in says why', s);
    await signIn('a@x.co');
    s = await screen();
    check(s.main === 'welcome' && s.msg === undefined, 'a new account gets the setup screen', s);
    await p.click('#go');
    await p.waitForTimeout(200);
    await p.click('[data-gid]');
    await p.fill('#gName', 'Garage');
    await p.click('#gymForm .primary');
    await p.waitForTimeout(400);
    const a = await docOf('u1');
    check(
      a?.raw.join() === 'j' && a.cfg.gyms?.[0]?.name === 'Garage',
      'setup syncs to the account as one JSON field',
      a,
    );
    await reload();
    s = await screen();
    check(s.main !== 'welcome' && s.gyms.join() === 'Garage', 'a reload keeps you signed in with your setup', s);
    // sign out from Gym setup: the device copy goes too
    await p.evaluate(() => T.goTo('setup'));
    await p.waitForTimeout(200);
    check(
      (await p.locator('#signOut').count()) === 1 && /a@x\.co/.test(await p.locator('.account').innerText()),
      'Gym setup shows the account and Sign out',
      await p.locator('main').innerText(),
    );
    await p.click('#signOut');
    await p.waitForTimeout(700);
    s = await screen();
    check(
      s.main === 'welcome' && s.msg === '' && !(await p.evaluate(() => localStorage.getItem('wp1'))),
      'signing out returns to sign-in and clears the device copy',
      s,
    );
    // a second account on the same browser starts empty
    // a home-screen app that refuses the popup signs in by redirect
    await signIn('b@x.co', 'auth/operation-not-supported-in-environment');
    s = await screen();
    check(
      (await p.evaluate(() => window.redirected)) && s.main === 'welcome' && !s.gyms.length,
      "a refused popup falls back to redirect; another account does not see the first one's setup",
      s,
    );
    await p.click('#go');
    await p.waitForTimeout(400);
    await p.evaluate(() => T.goTo('setup'));
    await p.click('#signOut');
    await p.waitForTimeout(700);
    await signIn('a@x.co');
    await p.waitForTimeout(300);
    s = await screen();
    check(s.gyms.join() === 'Garage', 'signing back in brings your setup back from the account', s);
    check(
      (await docOf('u2'))?.cfg.gyms?.[0]?.name === 'My gym' && (await docOf('u1')).cfg.gyms[0].name === 'Garage',
      'each account keeps its own data',
      [await docOf('u1'), await docOf('u2')],
    );
    // a write the server refuses shows in snapshots, then is rolled back there (Firestore): this device keeps it
    const kept = await p.evaluate(async () => {
      const wait = (ms) => new Promise((done) => setTimeout(done, ms));
      T.store.sess.s_ref = {id: 's_ref', tpl: 'UA', date: '2026-12-19', gym: 'x', log: {}, blk: 'a1', micro: 1};
      T.saveSess('s_ref');
      await wait(200);
      window.refuseWrites = true;
      T.store.sess.s_ref.micro = 2;
      T.saveSess('s_ref');
      T.store.cfg.skip['2026-12-24'] = 1;
      T.saveCfg();
      await wait(300);
      const local = JSON.parse(localStorage.getItem('wp1'));
      return [
        T.store.sess.s_ref.micro,
        T.store.cfg.skip['2026-12-24'],
        local.sess.s_ref.micro,
        local.cfg.skip['2026-12-24'],
      ];
    });
    check(kept.join() === '2,1,2,1', 'refused writes stay on this device, not rolled back', kept);
    check(!(await docOf('u1')).cfg.skip['2026-12-24'], 'refused writes never reach the account');
    const noteText = (id) => p.evaluate((noteId) => document.getElementById(noteId)?.textContent.trim() ?? '', id);
    // with writes waiting, sign-out gives them 3 s to go before it asks, under Sign out (webAuth.signOut)
    const signOutWithUnsentChanges = async () => {
      await p.click('#signOut');
      await p.clock.fastForward(3000);
      await p.waitForSelector('#signOutAsk', {timeout: 5000}).catch(() => {});
    };
    await p.evaluate(() => T.goTo('setup'));
    await signOutWithUnsentChanges();
    check(
      /^Some changes are not synced yet/.test(await noteText('signOutAsk')),
      'signing out with refused changes asks first: they exist on this device only',
      await noteText('signOutAsk'),
    );
    await p.evaluate(() => T.goTo('today'));
    await p.waitForFunction(() => !document.getElementById('signOut'));
    // sign out: offline changes are asked about first; a failed sign-out says so; the cached documents go
    await p.evaluate(() => {
      window.refuseWrites = false;
      window.writesHang = true;
      T.store.cfg.skip['2026-12-23'] = 1;
      T.saveCfg();
      T.goTo('setup');
    });
    await p.waitForTimeout(300);
    await signOutWithUnsentChanges();
    check(
      /^Some changes are not synced yet/.test(await noteText('signOutAsk')) &&
        (await p.locator('#signOut').count()) === 1,
      'signing out with unsent changes asks first',
      await noteText('signOutAsk'),
    );
    await p.evaluate(() => (window.signOutError = 'auth/network-request-failed'));
    await p.click('#signOutAnyway');
    await p.waitForTimeout(300);
    check(
      (await noteText('signOutFailed')) === 'Could not sign out. Try again.' &&
        (await p.locator('#signOut').count()) === 1,
      'a failed sign-out says so and stays signed in',
      await noteText('signOutFailed'),
    );
    await p.evaluate(() => (window.signOutError = undefined));
    await signOutWithUnsentChanges();
    await p.click('#signOutAnyway');
    await p.waitForTimeout(700);
    s = await screen();
    check(
      s.main === 'welcome' && (await p.evaluate(() => sessionStorage.getItem('fbCacheCleared'))) === '1',
      "signing out anyway signs out and clears the account's cached documents",
      s,
    );
    check(!errors.length, 'no page errors', errors);
    // a Home Screen app (iOS) has no popups: Google sign-in leaves the page at once
    const home = await (await b.newContext()).newPage({viewport: {width: 390, height: 844}});
    await home.addInitScript(() => Object.defineProperty(navigator, 'standalone', {value: true}));
    await home.addInitScript(fakeFirebase);
    await open(home, {settleMs: 300});
    await home.evaluate(() => {
      window.googleAs = 'c@x.co';
      window.popupError = 'auth/popup-blocked';
    });
    await home.click('#google');
    await home.waitForTimeout(400);
    check(
      (await home.evaluate(() => window.redirected)) && (await home.evaluate(() => T.canShare())),
      'a Home Screen app signs in by redirect, never a popup',
    );
  } finally {
    await b.close();
  }
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('FAIL', e.message);
  process.exit(1);
});
