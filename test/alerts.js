// Rest alerts. Run: node test/alerts.js. The app (src/app/restAlert.ts) asks the server for one as a rest starts and calls it
// off when the rest is skipped or watched to its end; the server's rules (functions/rest.js); public/sw.js shows what comes.
import assert from 'node:assert/strict';
import {createECDH} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {
  isPushEndpoint,
  publicKeyOf,
  readEndsAt,
  readSubscription,
  REST_OVER,
  sendRestOver,
  taskIdOf,
} from '../functions/rest.js';
import open, {launch} from './support/app.js';
import fakeFirebase from './support/firebase.js';
import GYMS from './support/gyms.js';

const curve = createECDH('prime256v1');
curve.generateKeys();
// a key that starts with zeros comes out shorter
const privateKey = Buffer.concat([Buffer.alloc(32), curve.getPrivateKey()])
  .subarray(-32)
  .toString('base64url');
const publicKey = curve.getPublicKey().toString('base64url');
const subscription = {endpoint: 'https://web.push.apple.com/abc', keys: {p256dh: publicKey, auth: 'a'.repeat(22)}};
const NOW = 1_800_000_000_000;

// ---- the server
assert(isPushEndpoint(subscription.endpoint));
for (const refused of [
  'http://web.push.apple.com/abc',
  'https://web.push.apple.com.example.com/abc',
  'https://web.push.apple.com@example.com/',
  'https://web.push.apple.com:8443/abc',
  'https://169.254.169.254/',
  null,
])
  assert(!isPushEndpoint(refused), 'never called: ' + refused);
assert.equal(readEndsAt({endsAt: NOW + 60_000}, NOW), NOW + 60_000);
for (const endsAt of [NOW + 3600_000, 1.5, -1, '5', undefined]) assert.equal(readEndsAt({endsAt}, NOW), null);
assert.equal(readEndsAt(null, NOW), null);
assert.deepEqual(readSubscription({subscription: {...subscription, extra: 1}}), subscription);
assert.equal(readSubscription({subscription: {...subscription, keys: {}}}), null);
assert.equal(readSubscription(null), null);
assert.equal(taskIdOf('a', NOW), taskIdOf('a', NOW));
assert.notEqual(taskIdOf('a', NOW), taskIdOf('b', NOW), 'nobody can call off another account’s alert');
assert.equal(publicKeyOf(privateKey), publicKey);
{
  const sent = [];
  const deliver = (now, send = async (...request) => void sent.push(request)) =>
    sendRestOver({subscription, endsAt: NOW}, {privateKey, send, now});
  const failing = (statusCode) => async () => {
    throw Object.assign(new Error(subscription.endpoint), {statusCode});
  };
  assert.equal(await deliver(NOW + 1000), 'sent');
  assert.equal(sent[0][2].TTL, 29, 'the push service drops it once it is late');
  assert.equal(await deliver(NOW + 60_000), 'late');
  assert.equal(sent.length, 1, 'a late alert is not sent');
  assert.equal(await deliver(NOW, failing(410)), 'gone');
  const consoleError = console.error;
  console.error = () => {};
  assert.equal(await deliver(NOW, failing(403)), 'refused');
  console.error = consoleError;
  for (const status of [500, 429, undefined])
    await assert.rejects(deliver(NOW, failing(status)), (error) => !error.message.includes(subscription.endpoint));
}
console.log('ok   the server checks what it is sent, drops late alerts and retries only what may pass');

// ---- the service worker
{
  const handlers = {},
    shown = [];
  vm.runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), {
    self: {
      addEventListener: (name, handler) => (handlers[name] = handler),
      registration: {showNotification: async (title, options) => void shown.push([title, options.body, options.tag])},
    },
  });
  const push = (text) => handlers.push({data: text && {json: () => JSON.parse(text)}, waitUntil() {}});
  push(REST_OVER);
  push('not JSON');
  push(null);
  assert.deepEqual(shown, [
    ['Rest over', 'Time for your next set.', 'rest'],
    ['Forma', undefined, undefined],
    ['Forma', undefined, undefined],
  ]);
  console.log('ok   every push shows something');
}

// ---- the app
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
const browser = await launch();
try {
  const newPage = async (seed) => {
    const p = await browser.newPage({viewport: {width: 390, height: 844}, hasTouch: true});
    p.on('pageerror', (error) => assert.fail(error));
    await p.clock.install({time: new Date('2026-12-17T09:00:00')});
    await p.addInitScript(fakeFirebase, {uid: 'u1', docs: {'data/users/u1/cfg': {j: JSON.stringify(cfg)}}, ...seed});
    await p.addInitScript((address) => {
      // an iPhone that asks once: window.answer is what the person taps
      window.Notification = {
        permission: sessionStorage.getItem('permission') ?? 'default',
        async requestPermission() {
          sessionStorage.setItem('permission', (this.permission = window.answer));
          return this.permission;
        },
      };
      window.PushManager = class {};
      let held = null;
      const made = {toJSON: () => address};
      const registration = {
        pushManager: {getSubscription: async () => held, subscribe: async () => (held = made)},
        getNotifications: async () => [{close: () => (window.alertsClosed = (window.alertsClosed ?? 0) + 1)}],
      };
      Object.defineProperty(navigator, 'serviceWorker', {
        value: {
          ready: Promise.resolve(registration),
          getRegistration: async () => registration,
          addEventListener: () => {},
        },
      });
    }, subscription);
    await open(p, {settleMs: 400});
    await p.evaluate(() => T.goTo('setup'));
    await p.locator('#signOut').waitFor();
    return p;
  };

  const off = await newPage({});
  assert.equal(await off.locator('#restAlerts').count(), 0, 'no switch until the server sends alerts');
  await off.close();

  const p = await newPage({pushKey: publicKey});
  const isOn = (on) => p.locator(`#restAlerts[aria-checked=${on}]:enabled`).waitFor();
  const calls = async (count) => {
    await p.waitForFunction((n) => (window.serverCalls ?? []).length >= n, count);
    // one too many would be there by now
    await p.waitForTimeout(100);
    const found = await p.evaluate(() => window.serverCalls ?? []);
    assert.equal(found.length, count, JSON.stringify(found));
    return found.at(-1);
  };
  const rest = (seconds) =>
    p.evaluate((s) => {
      T.startRest({
        seconds: s,
        session_id: 'x',
        headline: '',
        nothing_left_to_log: false,
        logged: {slot: 'UA:0', k: 0, ts: 1},
        page: 0,
      });
      return T.ui.rest.ends_at;
    }, seconds);
  const show = (state) =>
    p.evaluate((visibility) => {
      Object.defineProperty(document, 'visibilityState', {value: visibility, configurable: true});
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);

  await isOn(false);
  await rest(60);
  await p.evaluate(() => T.endRest());
  await p.evaluate(() => (window.answer = 'denied'));
  await p.locator('#restAlerts').tap();
  assert.match(await p.locator('#restAlertsProblem').innerText(), /iPhone Settings/);
  await isOn(false);
  await p.evaluate(() => (window.answer = 'granted'));
  await p.locator('#restAlerts').tap();
  await isOn(true);
  await p.locator('#restAlertsProblem').waitFor({state: 'detached'});
  await calls(0);
  console.log('ok   the switch asks, says why it can’t, and nothing is sent while it is off');

  let endsAt = await rest(60);
  assert.deepEqual(await calls(1), {name: 'scheduleRestAlert', endsAt, subscription});
  await p.evaluate(() => T.skipRest());
  assert.deepEqual(await calls(2), {name: 'cancelRestAlert', endsAt});
  await rest(null);
  await calls(2);
  console.log('ok   a rest asks for its alert, Skip calls it off, no rest asks for none');

  endsAt = await rest(60);
  await calls(3);
  await p.clock.runFor(56_000);
  assert.deepEqual(await calls(4), {name: 'cancelRestAlert', endsAt}, 'watched to its end: no alert');
  await p.clock.runFor(20_000);
  await calls(4);

  await rest(60);
  await calls(5);
  await show('hidden');
  await p.clock.runFor(61_000);
  await calls(5);
  await show('visible');
  assert.equal(await p.evaluate(() => window.alertsClosed), 1, 'back in Forma, the shown alert goes');
  await calls(5);
  console.log('ok   the alert comes only when Forma is hidden as the rest ends');

  // iOS closed the app mid-rest: the rest comes back before the account signs in, and still calls its alert off
  await p.clock.runFor(10_000);
  endsAt = await rest(60);
  await calls(6);
  const saved = await p.evaluate(() => JSON.parse(JSON.stringify(T.ui.rest)));
  await p.reload();
  await p.waitForFunction(() => window.T);
  await p.evaluate((r) => T.resumeRest(r), saved);
  await p.waitForFunction(() => T.authState.signedIn);
  await p.evaluate(() => T.skipRest());
  assert.deepEqual(await calls(1), {name: 'cancelRestAlert', endsAt});
  await p.evaluate(() => T.goTo('setup'));
  await isOn(true);
  await p.locator('#restAlerts').tap();
  await isOn(false);
  await rest(60);
  await calls(1);
  console.log('ok   a reopened app calls off its alert, and the switch turns alerts off');
} finally {
  await browser.close();
}
