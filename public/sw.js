/* Offline launch from the Home Screen, and no network round trip for files that never change.
   Registered by src/main.ts in production builds; test/build.js launches offline through it. Leaves alone: other sites (Firebase, Google), sign-in's /__/ helper, no-store requests.
   - pages: the network first, the last copy when offline
   - assets/ (content-hashed names): the cached copy, fetched once; copies unused for 30 days (older builds') are dropped
   - everything else here (fonts, icons, manifest): the cached copy at once, refreshed in the background */
const CACHE = 'forma';
// one copy per URL: a server's Vary (Origin, Accept-Encoding) would make module and font requests miss
const ANY = {ignoreVary: true};
const KEEP_MS = 30 * 864e5,
  DAY_MS = 864e5;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/__/')) return;
  // the app's check for a new deploy (src/app/update.ts) asks the network
  if (request.cache === 'no-store') return;
  if (request.mode === 'navigate') event.respondWith(networkFirst(event));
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
    if (response && usable(response)) await cache.put(url.href, await stamped(response));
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

async function networkFirst(event) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(event.request);
    if (usable(response)) {
      // one copy of the page whatever its query (?code=… invite links)
      const page = new URL(event.request.url);
      page.search = '';
      event.waitUntil(cache.put(page.href, await stamped(response.clone())).then(prune));
    }
    return response;
  } catch (error) {
    const page = new URL(event.request.url);
    page.search = '';
    const cached = await cache.match(page.href, ANY);
    if (cached) return cached;
    throw error;
  }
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

/** drops hashed assets not used for KEEP_MS: older builds' files */
async function prune() {
  const cache = await caches.open(CACHE);
  for (const request of await cache.keys()) {
    if (!new URL(request.url).pathname.includes('/assets/')) continue;
    const response = await cache.match(request, ANY);
    if (Date.now() - Number(response?.headers.get('x-cached-at') ?? 0) > KEEP_MS) await cache.delete(request);
  }
}
