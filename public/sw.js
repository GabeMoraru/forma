/* Offline launch from the Home Screen, and no network round trip for files that never change.
   Registered by src/main.ts in production builds; test/build.js launches offline through it. Leaves alone: other sites (Firebase, Google), sign-in's /__/ helper,
   and requests made with cache: 'no-store' (src/app/update.ts asks the server which build is live).
   - pages: the last copy at once, refreshed behind it; the open app is told what was kept, so it can move to a new build
     (src/app/update.ts). With no copy, or when the app reloads for a new build (FROM_NETWORK_NEXT): the network first,
     the copy when that fails or takes over NAVIGATION_TIMEOUT_MS
   - assets/ (content-hashed names): the cached copy, fetched once; copies unused for 30 days (older builds') are dropped,
     unless the cached page still uses them
   - everything else here (fonts, icons, manifest): the cached copy at once, refreshed in the background
   Rest alerts are at the end. */
const CACHE = 'forma';
// one copy per URL: a server's Vary (Origin, Accept-Encoding) would make module and font requests miss
const ANY = {ignoreVary: true};
const KEEP_MS = 30 * 864e5,
  DAY_MS = 864e5;
// on a weak signal a reload shows the last copy instead of a blank screen
const NAVIGATION_TIMEOUT_MS = 1000;
// an entry src/app/update.ts leaves in the cache: the next page load wants the server's page, not the copy
const FROM_NETWORK_NEXT = 'from-network-next';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (
    request.method !== 'GET' ||
    request.cache === 'no-store' ||
    url.origin !== location.origin ||
    url.pathname.includes('/__/')
  )
    return;
  if (request.mode === 'navigate') event.respondWith(openPage(event));
  else if (url.pathname.includes('/assets/')) event.respondWith(cacheFirst(event));
  else event.respondWith(staleWhileRevalidate(event));
});

// the page that registered this worker loaded before it was in control: it lists what it loaded, to cache now
self.addEventListener('message', (event) => {
  const urls = event.data?.cache;
  if (Array.isArray(urls)) event.waitUntil(cacheLoaded(urls));
});
async function cacheLoaded(urls) {
  const cache = await caches.open(CACHE);
  for (const href of urls) {
    const url = new URL(href, location.href);
    if (url.origin !== location.origin || url.pathname.includes('/__/')) continue;
    url.search = '';
    if (await cache.match(url.href, ANY)) continue;
    const response = await fetch(url.href).catch(() => null);
    if (!response || !usable(response)) continue;
    if (response.headers.get('content-type')?.includes('text/html'))
      await savePage(cache, url.href, response).catch(() => {});
    else await cache.put(url.href, await stamped(response));
  }
}

const usable = (response) => response.ok && response.type === 'basic';
const stamped = async (response) => {
  // when it was cached, for pruning (a Response's own headers are read-only)
  const headers = new Headers(response.headers);
  headers.set('x-cached-at', String(Date.now()));
  // the body below is already decoded
  headers.delete('content-encoding');
  headers.delete('content-length');
  return new Response(await response.blob(), {status: response.status, statusText: response.statusText, headers});
};

async function openPage(event) {
  const cache = await caches.open(CACHE),
    fromNetworkNow = await cache.delete(FROM_NETWORK_NEXT);
  // one copy of the page whatever its query (?code=… invite links)
  const page = new URL(event.request.url);
  page.search = '';
  let saved = Promise.resolve();
  const fromNetwork = fetch(event.request).then((response) => {
    // cloned before the page reads the body; saved even when the cached copy was shown first
    if (usable(response)) saved = savePage(cache, page.href, response.clone()).then(tellKeptPage);
    return response;
  });
  event.waitUntil(fromNetwork.then(() => saved).catch(() => {}));
  const cached = await cache.match(page.href, ANY);
  if (!cached) return fromNetwork;
  if (!fromNetworkNow) return cached;
  return Promise.race([
    fromNetwork.catch(() => cached),
    new Promise((resolve) => setTimeout(resolve, NAVIGATION_TIMEOUT_MS, cached)),
  ]);
}

/** tells the open app which page is kept now */
async function tellKeptPage(html) {
  for (const client of await self.clients.matchAll({type: 'window'})) client.postMessage({keptPage: html});
}

/** Keeps a page only once everything it can load is kept, lazy sheets too: a launch that showed the last copy never
    fetched a new build's files, and offline a workout could not be finished without them. Returns its HTML. */
async function savePage(cache, href, response) {
  const page = await stamped(response),
    wanted = new Set();
  const keep = async (url) => {
    if (wanted.has(url)) return;
    wanted.add(url);
    let file = await cache.match(url, ANY);
    if (!file) {
      const loaded = await fetch(url);
      // the last page stays
      if (!usable(loaded)) throw new Error('not kept: ' + url);
      file = await stamped(loaded);
      await cache.put(url, file.clone());
    }
    // a script names the hashed files it loads later
    if (url.endsWith('.js'))
      await Promise.all(
        [...(await file.text()).matchAll(/[\w.-]+-[\w-]{8}\.(?:js|css)\b/g)].map(([name]) => keep(new URL(name, url).href)),
      );
  };
  const html = await page.clone().text();
  const named = [...html.matchAll(/(?:src|href)="([^"]*assets\/[^"]+)"/g)];
  await Promise.all(named.map(([, path]) => keep(new URL(path, href).href)));
  await cache.put(href, page);
  await prune();
  return html;
}

async function cacheFirst(event) {
  const request = event.request,
    cache = await caches.open(CACHE);
  const cached = await cache.match(request, ANY);
  if (cached) {
    // still in use: stamp it again (once a day at most) so prune keeps it
    if (Date.now() - Number(cached.headers.get('x-cached-at')) > DAY_MS)
      event.waitUntil(stamped(cached.clone()).then((copy) => cache.put(request, copy)));
    return cached;
  }
  const response = await fetch(request);
  if (usable(response)) await cache.put(request, await stamped(response.clone()));
  return response;
}

async function staleWhileRevalidate(event) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(event.request, ANY);
  const fresh = fetch(event.request).then(async (response) => {
    if (usable(response)) await cache.put(event.request, await stamped(response.clone()));
    return response;
  });
  if (!cached) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return cached;
}

/** drops hashed assets not used for KEEP_MS (older builds' files), except those the cached page still loads:
    after a long break a launch's own files may not be stamped again yet, and the next offline launch needs them */
async function prune() {
  const cache = await caches.open(CACHE);
  const expired = [];
  for (const request of await cache.keys()) {
    if (!new URL(request.url).pathname.includes('/assets/')) continue;
    const response = await cache.match(request, ANY);
    if (Date.now() - Number(response?.headers.get('x-cached-at') ?? 0) > KEEP_MS) expired.push(request);
  }
  if (!expired.length) return;
  const used = await namesInUse(cache);
  for (const request of expired) if (!used.has(fileName(request.url))) await cache.delete(request);
}
const fileName = (href) => new URL(href).pathname.split('/').pop();
/** the file names the cached pages refer to, and those their cached scripts and styles refer to in turn
    (the entry script names every lazy chunk) */
async function namesInUse(cache) {
  const byName = new Map(),
    texts = [];
  for (const request of await cache.keys()) {
    byName.set(fileName(request.url), request);
    const response = await cache.match(request, ANY);
    if (response?.headers.get('content-type')?.includes('text/html')) texts.push(await response.text());
  }
  const used = new Set();
  while (texts.length)
    for (const name of texts.pop().match(/[\w.-]+\.(?:js|css|woff2?|png|svg|webp)\b/g) ?? []) {
      if (used.has(name)) continue;
      used.add(name);
      const response = /\.(?:js|css)$/.test(name) && byName.has(name) && (await cache.match(byName.get(name), ANY));
      if (response) texts.push(await response.text());
    }
  return used;
}

/* Rest alerts (functions/rest.js REST_OVER). iPhones from iOS 18.4 show them and open Forma by themselves (Declarative Web
   Push); this does the same on older ones. Each push shows something, whatever it holds: iOS takes the permission away
   from an app that stays silent. */
self.addEventListener('push', (event) => {
  let sent = null;
  try {
    sent = event.data.json().notification;
  } catch {}
  event.waitUntil(
    self.registration.showNotification(sent?.title || 'Forma', {
      body: sent?.body,
      tag: sent?.tag,
      icon: './icons/icon-192.png',
    }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openForma());
});
async function openForma() {
  const [open] = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
  // refused when the window is gone after all
  if (!(await open?.focus().catch(() => null))) await self.clients.openWindow('./');
}
