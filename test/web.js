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
    check(!errors.length, 'no page errors', errors);
  } finally {
    await b.close();
  }
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('FAIL', e.message);
  process.exit(1);
});
