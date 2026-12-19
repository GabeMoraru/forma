// The production bundle (what GitHub Pages serves) boots without errors, and again offline through its service worker.
// Run: node test/build.js
// The other tests use the dev server, which loads modules one by one; the bundle orders them itself.
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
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
} finally {
  await browser.close();
  server.httpServer.close();
}
