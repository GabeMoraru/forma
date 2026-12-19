// The production bundle (what GitHub Pages serves) boots without errors, and again offline through its service worker;
// a new deploy reaches an app that comes back from the background.
// Run: node test/build.js
// The other tests use the dev server, which loads modules one by one; the bundle orders them itself.
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {build, preview} from 'vite';

const outDir = mkdtempSync(join(tmpdir(), 'forma-dist-'));
await build({logLevel: 'error', build: {outDir, emptyOutDir: true}});
// served under a sub-path, like the GitHub Pages project URL
const server = await preview({
  logLevel: 'error',
  base: '/exercise-planner/',
  build: {outDir},
  preview: {host: '127.0.0.1', port: 0},
});
const browser = await chromium.launch();
try {
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('requestfailed', (r) => errors.push('failed ' + r.url()));
  await page.goto(server.resolvedUrls.local[0]);
  // "Set up my gym" appears once the device copy is read (a loading line shows first)
  await page.click('#go');
  await page.waitForSelector('main.setup', {timeout: 5000});
  await page.waitForTimeout(300);
  assert.deepEqual(errors, []);
  console.log('Passed production bundle boot');
  // the service worker (public/sw.js) caches what the first load fetched: the next launch works offline
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(async () => (await caches.open('forma').then((c) => c.keys())).length >= 4);
  await page.context().setOffline(true);
  await page.reload();
  await page.waitForSelector('main', {timeout: 5000});
  assert.deepEqual(errors, []);
  console.log('Passed offline launch');

  // src/app/update.ts: coming back from the background, the app reloads once the server's page names another build
  await page.context().setOffline(false);
  const entry = () => page.evaluate(() => document.querySelector('script[type="module"][src]').getAttribute('src'));
  const comeBack = (tap) =>
    page.evaluate((tap) => {
      window.stillHere = true;
      document.dispatchEvent(new Event('visibilitychange'));
      if (tap) document.body.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}));
    }, tap);
  const stays = async () => {
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => window.stillHere), true);
  };
  await comeBack(false);
  await stays();
  const indexPath = join(outDir, 'index.html'),
    running = await entry();
  const deploy = async (n) => {
    const deployed = running + '?deploy=' + n;
    writeFileSync(indexPath, readFileSync(indexPath, 'utf8').replace(/(<script[^>]+src=")[^"]+/, `$1${deployed}`));
    return deployed;
  };
  const reloadsInto = async (deployed) => {
    await Promise.all([page.waitForEvent('load'), comeBack(false)]);
    assert.equal(await entry(), deployed);
    await page.waitForSelector('main', {timeout: 5000});
  };
  // the first return after a deploy: the service worker still holds the old page, so the check must reach the network
  await reloadsInto(await deploy(2));
  // a tap since coming back: no reload under the finger, the next return tries again
  const next = await deploy(3);
  await comeBack(true);
  await stays();
  await reloadsInto(next);
  assert.deepEqual(errors, []);
  console.log('Passed new deploy on return');
} finally {
  await browser.close();
  server.httpServer.close();
}
