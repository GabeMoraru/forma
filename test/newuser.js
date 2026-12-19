// New accounts. Run: node test/newuser.js (needs Playwright + Chromium).
// A new account starts with an empty db: it must get the setup screen, never the owner's legacy setup,
// also after a reload; an account whose writes the server refuses keeps its setup on the device and is told once.
import open, {launch} from './support/app.js';
import fakeFirebase from './support/firebase.js';
// writes refused by the server (Firestore rules) keep saving on the device; the toasts shown are collected
function watchToasts() {
  window.__toasts = [];
  addEventListener('DOMContentLoaded', () =>
    new MutationObserver(() => {
      const t = document.getElementById('toast');
      if (t.classList.contains('on')) window.__toasts.push(t.textContent);
    }).observe(document.getElementById('toast'), {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    }),
  );
}
const state = (p) =>
  p.evaluate(() => ({
    screen: document.querySelector('main').className.split(' ')[0],
    gyms: (T.store.cfg.gyms || []).map((g) => g.name),
    legacy: !!T.store.cfg.legacy,
    db: JSON.parse(sessionStorage.getItem('fbDocs') || '{}'),
    toasts: window.__toasts,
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
        await p.addInitScript(watchToasts);
        await open(p, {settleMs: 600});
        let s = await state(p);
        check(s.screen === 'welcome' && !s.gyms.length, who + ': first visit shows the setup screen', s);
        await p.reload();
        await p.waitForTimeout(600);
        s = await state(p);
        check(
          s.screen === 'welcome' && !s.gyms.length && !s.legacy && !Object.keys(s.db).length,
          who + ': a reload before setup still shows it, and saves nothing',
          s,
        );
        await p.click('#go');
        await p.waitForTimeout(200);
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
          check(!!s.db['data/users/friend/cfg'] && !s.toasts.length, 'member: setup syncs without warnings', s);
        else
          check(
            s.toasts.filter((t) => t === 'Saving on this device only').length === 1 && s.toasts.length === 1,
            'refused: refused saves are mentioned once',
            s.toasts,
          );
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
