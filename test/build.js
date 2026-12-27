// The production bundle (what GitHub Pages serves): boots without errors, launches offline through its service worker
// (public/sw.js) and opens its lazy sheets there, and moves onto a new deploy (src/app/update.ts): on return from the
// background, and when a lazy sheet's code is gone.
// Run: node test/build.js
// The other tests use the test build (window.T, no service worker); this one boots the bundle as published.
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {extname, join} from 'node:path';
import {build} from 'vite';
import {launch} from './support/app.js';

// two deploys: the same app, its scripts under new names (as any code change gives them)
const currentDir = mkdtempSync(join(tmpdir(), 'forma-dist-')),
  nextDir = mkdtempSync(join(tmpdir(), 'forma-dist-next-'));
await build({logLevel: 'error', build: {outDir: currentDir, emptyOutDir: true}});
const nextNames = 'assets/[name]-next-[hash].js';
await build({
  logLevel: 'error',
  build: {
    outDir: nextDir,
    emptyOutDir: true,
    rolldownOptions: {output: {entryFileNames: nextNames, chunkFileNames: nextNames}},
  },
});
const LAZY_SHEET_CHUNK = /^(GuideSheet|GuideSection|content|moreSheets|ProgressSheet|FriendsSheet|FriendSheet)-.+\.js$/;
const lazySheetChunks = readdirSync(join(currentDir, 'assets')).filter((name) => LAZY_SHEET_CHUNK.test(name));
assert.equal(lazySheetChunks.length, 7, `lazy sheet chunks: ${lazySheetChunks}`);

// a static host like GitHub Pages: a missing file is a 404, and a deploy swaps every file at once.
// Served under a sub-path: the build's relative URLs (vite.config.ts base './') work at liftforma.com/ and under any path.
const BASE = '/forma/';
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json'};
let servedDir = currentDir,
  pageDelayMs = 0,
  delayedPagesInFlight = 0;
const server = createServer(async (request, response) => {
  let path = decodeURIComponent(new URL(request.url, 'http://host').pathname);
  if (!path.startsWith(BASE)) return response.writeHead(404).end();
  path = path.slice(BASE.length) || 'index.html';
  const type = TYPES[extname(path)];
  if (type === 'text/html' && pageDelayMs) {
    delayedPagesInFlight++;
    await new Promise((resolve) => setTimeout(resolve, pageDelayMs));
    delayedPagesInFlight--;
  }
  const file = join(servedDir, path);
  if (!existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end();
  response.writeHead(200, {'content-type': type ?? 'application/octet-stream'}).end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const appUrl = `http://127.0.0.1:${server.address().port}${BASE}`;
/** the entry script the open page loaded: its name tells the two deploys apart */
const entryScript = (page) => page.locator('script[type="module"][src]').getAttribute('src');
const cachedPaths = (page) =>
  page.evaluate(async () => (await (await caches.open('forma')).keys()).map((r) => new URL(r.url).pathname));

const browser = await launch({gpu: true});
try {
  const context = await browser.newContext({viewport: {width: 390, height: 844}});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('requestfailed', (r) => errors.push('failed ' + r.url()));
  await page.goto(appUrl);
  // "Set up my gym" appears once the device copy is read (a loading line shows first)
  await page.click('#go');
  await page.waitForSelector('main.setup', {timeout: 5000});
  await page.click('#setupDone');
  await page.click('#viewPlan');
  await page.waitForSelector('main.today', {timeout: 5000});
  await page.waitForTimeout(300);
  assert.deepEqual(errors, []);
  console.log('Passed production bundle boot');

  // the service worker caches what the first load fetched, then every lazy sheet once the app is idle
  await page.evaluate(() => navigator.serviceWorker.ready);
  // (page.waitForFunction would take the async check's promise as truthy at once)
  for (const giveUpAt = Date.now() + 15000; ; await page.waitForTimeout(100)) {
    const cachedNames = (await cachedPaths(page)).map((path) => path.split('/').pop());
    if (lazySheetChunks.every((name) => cachedNames.includes(name))) break;
    assert.ok(Date.now() < giveUpAt, `lazy sheets cached in 15 s; cached: ${cachedNames}`);
  }
  // sign-in's helper is never cached, fetched or listed by a page
  await page.evaluate(async () => {
    await fetch('./__/auth/handler.js');
    navigator.serviceWorker.controller.postMessage({cache: [new URL('./__/auth/iframe.js', location.href).href]});
  });
  await page.waitForTimeout(500);
  assert.deepEqual(
    (await cachedPaths(page)).filter((path) => path.includes('/__/')),
    [],
  );
  console.log('Passed service worker caches the lazy sheets, never /__/');

  await context.setOffline(true);
  await page.reload();
  // a slow CI runner can take several seconds to boot from the cache
  await page.waitForSelector('#guideBtn', {timeout: 15000});
  // sheets whose code was never opened online: the Guide's contents, then a section
  await page.click('#guideBtn');
  await page.waitForSelector('#guideList .guideRow', {timeout: 5000});
  await page.locator('.guideRow').first().click();
  await page.waitForSelector('dialog[open] .guideLead', {timeout: 5000});
  assert.deepEqual(errors, []);
  console.log('Passed offline launch opens the Guide');

  // the numbers' equal widths survive the minifier (it reorders a rule's font shorthand)
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).fontVariantNumeric), 'tabular-nums');

  // a weak signal just after a deploy: the page answers late, so the launch shows the cached copy
  await context.setOffline(false);
  servedDir = nextDir;
  pageDelayMs = 4000;
  await page.reload({waitUntil: 'commit'});
  await page.waitForSelector('#guideBtn', {timeout: 8000});
  assert.doesNotMatch(await entryScript(page), /-next-/);
  // tapped since: the new build is kept for the next launch, never loaded under the finger
  await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true})));
  pageDelayMs = 0;
  // the late page still refreshes the cached copy; until it lands, the browser holds the next load of that page
  for (const giveUpAt = Date.now() + 15000; delayedPagesInFlight; await page.waitForTimeout(100))
    assert.ok(Date.now() < giveUpAt, 'the late page lands');
  // the cached copy is the new build's only with its code: the next launch, offline, opens it
  const cachedPageIsNext = () =>
    page.evaluate(async () => {
      const copy = await (await caches.open('forma')).match(location.href, {ignoreVary: true});
      return /-next-/.test(await copy.text());
    });
  for (const giveUpAt = Date.now() + 15000; !(await cachedPageIsNext()); await page.waitForTimeout(100))
    assert.ok(Date.now() < giveUpAt, 'the late page is kept');
  await page.waitForTimeout(300);
  assert.doesNotMatch(await entryScript(page), /-next-/);
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('#guideBtn', {timeout: 15000});
  assert.match(await entryScript(page), /-next-/);
  // and it opens that build's lazy sheets, never loaded online: a workout starts, and finishes with sets missing
  await page.click('#start');
  // not a Lift day: it asks which gym to start early at
  await page.waitForSelector('#log, dialog[open] [data-gym]');
  if (!(await page.locator('#log').count())) await page.click('dialog[open] [data-gym]');
  await page.waitForSelector('dialog[open]', {state: 'detached'});
  await page.fill('#L', '20');
  await page.fill('#R', '5');
  await page.click('[data-rir="1"]');
  await page.click('#log');
  await page.click('#finish');
  await page.click('#confirmFinish');
  await page.click('#done');
  assert.deepEqual(errors, []);
  // back on the first build for what follows: the launch opens the last copy, and untapped it moves to the build now live
  await context.setOffline(false);
  servedDir = currentDir;
  await page.reload();
  await page.waitForSelector('#guideBtn', {timeout: 15000});
  await page.waitForFunction(
    () => {
      const script = document.querySelector('script[type="module"][src]');
      return script && !script.src.includes('-next-') && document.querySelector('#guideBtn');
    },
    null,
    {timeout: 15000},
  );
  assert.equal(await cachedPageIsNext(), false);
  console.log('Passed launches from the cache, then onto a new build, and offline after it');

  // back after 31 days: an older build's files are dropped, never the ones the cached page loads (lazy sheets included)
  await page.evaluate(async (base) => {
    const cache = await caches.open('forma'),
      longAgo = String(Date.now() - 31 * 864e5);
    const aged = async (response) => {
      const headers = new Headers(response.headers);
      headers.set('x-cached-at', longAgo);
      return new Response(await response.blob(), {headers});
    };
    for (const request of await cache.keys())
      if (request.url.includes('/assets/')) await cache.put(request, await aged(await cache.match(request)));
    await cache.put(
      base + 'assets/older-build.js',
      await aged(new Response('', {headers: {'content-type': 'text/javascript'}})),
    );
  }, new URL(appUrl).href);
  // any navigation online prunes; one that doesn't boot the app, so no launch stamps its files again first
  await page.evaluate(() => {
    const frame = document.createElement('iframe');
    frame.src = './manifest.webmanifest';
    document.body.append(frame);
  });
  for (const giveUpAt = Date.now() + 10000; ; await page.waitForTimeout(100)) {
    if (!(await cachedPaths(page)).some((path) => path.endsWith('/older-build.js'))) break;
    assert.ok(Date.now() < giveUpAt, 'an older build is pruned');
  }
  const keptNames = (await cachedPaths(page)).map((path) => path.split('/').pop());
  for (const name of [...lazySheetChunks, (await entryScript(page)).split('/').pop()])
    assert.ok(keptNames.includes(name), `${name} kept`);
  console.log('Passed prune drops only older builds');

  // back from the background: the app reloads once the server's page names another build, never under a tap since
  // the return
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
  const reloadsOnto = async (next) => {
    await Promise.all([page.waitForEvent('load'), comeBack(false)]);
    (next ? assert.match : assert.doesNotMatch)(await entryScript(page), /-next-/);
    await page.waitForSelector('main', {timeout: 5000});
  };
  await comeBack(false);
  await stays();
  // the first return after a deploy: the service worker still holds the old page, so the check must reach the network
  servedDir = nextDir;
  await reloadsOnto(true);
  // (its lazy sheets cached first: once idle the new build loads them, and a deploy before that would reload it too)
  for (const giveUpAt = Date.now() + 15000; ; await page.waitForTimeout(100)) {
    const cachedNames = (await cachedPaths(page)).map((path) => path.split('/').pop());
    if (cachedNames.filter((name) => LAZY_SHEET_CHUNK.test(name) && name.includes('-next-')).length === 7) break;
    assert.ok(Date.now() < giveUpAt, 'the new build caches its lazy sheets');
  }
  // a tap since coming back: no reload under the finger, the next return tries again
  servedDir = currentDir;
  await comeBack(true);
  await stays();
  await reloadsOnto(false);
  console.log('Passed new deploy on return');
  await context.close();

  // a deploy while the app is open, before the worker cached its lazy sheets (or with none: a first visit)
  const openDuringDeploy = await browser.newContext({viewport: {width: 390, height: 844}, serviceWorkers: 'block'});
  const deployPage = await openDuringDeploy.newPage();
  await deployPage.goto(appUrl);
  await deployPage.waitForSelector('#howItWorks');
  assert.doesNotMatch(await entryScript(deployPage), /-next-/);
  servedDir = nextDir;
  // the Guide's code is gone from the server: the app reloads onto the new build, and the next tap opens it
  await Promise.all([deployPage.waitForEvent('load'), deployPage.click('#howItWorks')]);
  assert.match(await entryScript(deployPage), /-next-/);
  await deployPage.click('#howItWorks');
  await deployPage.waitForSelector('dialog[open] #sheetTitle', {timeout: 5000});
  console.log('Passed deploy while open: a lazy sheet reloads onto the new build');
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
  for (const dir of [currentDir, nextDir]) rmSync(dir, {recursive: true, force: true});
}
