/* A new deploy reaching an app that stays open for days (production bundles only; started by src/main.ts).
   - iOS keeps a Home Screen app paused in the background: each time it comes back, the page is fetched again and, when
     it names another build, the app reloads. Only when nothing would be lost: on Today or in a workout
     (app/resume.svelte.ts puts that back), with no sheet open and no tap since it came back. Otherwise the next return
     tries again.
   - A launch opens the page public/sw.js kept, which can be the last build's. Once the worker has the new build whole it
     says so, and the app reloads into it under the same conditions; otherwise the next launch opens it.
   - A lazy sheet's code (ui/sheets/lazy.ts) that this build named is gone from the server: the tap reloads onto
     the new build, once the live page shows it really is another build (a weak signal fails imports too).
   public/sw.js lets the check (cache: 'no-store') through to the network. */
import {sheet} from './sheet.svelte.ts';
import {ui} from './ui.svelte.ts';

const RELOADED_AT_KEY = 'formaReloadedForNewBuildAt';
/** a second reload this soon after the last one would loop: the failure is not a deploy */
const RELOAD_GUARD_MS = 30_000;

let reloadingForNewBuild = false;
/** true once a reload onto the new build has started: a failed sheet open then says nothing */
export const isReloadingForNewBuild = () => reloadingForNewBuild;

/** Reloads past the page the service worker keeps (public/sw.js FROM_NETWORK_NEXT). */
async function reloadFromNetwork() {
  reloadingForNewBuild = true;
  if (navigator.serviceWorker?.controller)
    await caches
      .open('forma')
      .then((cache) => cache.put('from-network-next', new Response()))
      .catch(() => {});
  location.reload();
}

/** After a failed import, or once the service worker keeps a new build (`alreadyKept`): reloads onto it, at most once
    per RELOAD_GUARD_MS; false when it won't. */
function reloadForNewBuild(alreadyKept = false): boolean {
  if (!navigator.onLine) return false;
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT_KEY) ?? 0) < RELOAD_GUARD_MS) return false;
    sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now()));
  } catch {
    // no storage, so no guard against a loop: leave the error to the caller
    return false;
  }
  if (alreadyKept) {
    reloadingForNewBuild = true;
    location.reload();
  } else void reloadFromNetwork();
  return true;
}

/** the entry script a page's HTML loads: its content-hashed name changes with every build */
const entryScriptOf = (root: ParentNode) => root.querySelector('script[type="module"][src]')?.getAttribute('src') ?? '';
const isAnotherBuild = (html: string) => {
  const entry = entryScriptOf(new DOMParser().parseFromString(html, 'text/html'));
  return !!entry && entry !== entryScriptOf(document);
};

let tappedSinceReturn = false;
/** nothing would be lost by a reload now: Today or a workout, no sheet, no tap since the app opened or came back */
const safeToReload = () => !tappedSinceReturn && !sheet.open && (ui.view === 'today' || ui.view === 'sess');

/** Asks the server for the live page and reloads when it loads a different build than this one (when `whenSafe`,
    only if nothing would be lost). */
async function reloadIfNewBuild(whenSafe: boolean) {
  void navigator.serviceWorker
    ?.getRegistration()
    .then((registration) => registration?.update())
    .catch(() => {});
  // no-store: past the HTTP cache (GitHub Pages keeps pages 10 minutes) and the service worker
  const response = await fetch('./', {cache: 'no-store'});
  if (!response.ok) return;
  if (!isAnotherBuild(await response.text())) return;
  if (!whenSafe) {
    reloadForNewBuild();
    return;
  }
  // on return: the page now matches the server, so this can't loop
  if (!safeToReload()) return;
  await reloadFromNetwork();
}

/** Production bundles: reload onto a new deploy after a launch, when the app comes back from the background, or when this page's
    lazy code is gone from the server. */
export function watchForNewBuild() {
  addEventListener('vite:preloadError', () => void reloadIfNewBuild(false).catch(() => {}));
  addEventListener('pointerdown', () => (tappedSinceReturn = true), {capture: true, passive: true});
  // the worker kept the page this launch fetched behind the copy it opened (public/sw.js): another build, all its code in
  navigator.serviceWorker?.addEventListener('message', ({data}: MessageEvent<{keptPage?: string}>) => {
    if (data.keptPage && isAnotherBuild(data.keptPage) && safeToReload()) reloadForNewBuild(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !navigator.onLine) return;
    tappedSinceReturn = false;
    reloadIfNewBuild(true).catch(() => {});
  });
}

/** Production with the service worker (public/sw.js): offline launch, and the lazy code `warmLazyCode` loads cached
    at once (ui/sheets/index.ts `warmLazySheets`). */
export async function registerServiceWorker(warmLazyCode: () => Promise<unknown>) {
  const registration = await navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready);
  // what this first load fetched before the worker ran, so the next launch works offline
  registration.active?.postMessage({
    cache: [location.href, ...performance.getEntriesByType('resource').map((entry) => entry.name)],
  });
  // once the worker controls this page, its requests are cached: load the lazy sheets while idle, so they open offline
  if (!navigator.serviceWorker.controller)
    await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, {once: true}));
  const whenIdle = window.requestIdleCallback ?? ((callback: () => void) => setTimeout(callback, 2000));
  whenIdle(() => void warmLazyCode().catch(() => {}));
}
