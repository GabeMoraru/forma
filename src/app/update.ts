/* A new deploy reaching an app that stays open for days (production bundles only; started by src/main.ts).
   Reloading is safe mid-workout: logged sets are saved as they go, and app/resume.svelte.ts saves the open workout
   (screen, typed values, rest) on pagehide and reopens it. */
import {ui} from './ui.svelte.ts';

const RELOADED_AT_KEY = 'formaReloadedForNewBuildAt';
/** a second reload this soon after the last one would loop: the failure is not a deploy */
const RELOAD_GUARD_MS = 30_000;
/** hidden at least this long, a return to the front looks for a newer build (iOS keeps a Home Screen app alive for days) */
const STALE_AFTER_HIDDEN_MS = 6 * 3600_000;

let reloadingForNewBuild = false;
/** true once a reload onto the new build has started: a failed sheet open then says nothing */
export const isReloadingForNewBuild = () => reloadingForNewBuild;

/** Reloads onto the build the server has now, at most once per RELOAD_GUARD_MS; false when it won't. */
function reloadForNewBuild(): boolean {
  if (!navigator.onLine) return false;
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT_KEY) ?? 0) < RELOAD_GUARD_MS) return false;
    sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now()));
  } catch {
    // no storage, so no guard against a loop: leave the error to the caller
    return false;
  }
  reloadingForNewBuild = true;
  location.reload();
  return true;
}

/** the entry script a page's HTML loads: its name changes with every build */
const entryScriptOf = (root: ParentNode) => root.querySelector('script[type="module"][src]')?.getAttribute('src') ?? '';

/** Asks the server for the live page and reloads when it loads a different build than this one. */
async function reloadIfNewBuild() {
  void navigator.serviceWorker
    ?.getRegistration()
    .then((registration) => registration?.update())
    .catch(() => {});
  // no-store: past the HTTP cache, and public/sw.js lets it through to the network
  const response = await fetch('./', {cache: 'no-store'});
  if (!response.ok) return;
  const live = entryScriptOf(new DOMParser().parseFromString(await response.text(), 'text/html'));
  if (live && live !== entryScriptOf(document)) reloadForNewBuild();
}

/** Production bundles: reload onto a new deploy when this page's lazy code is gone from the server, or when the app
    returns from a long time in the background (not during a workout). */
export function watchForNewBuild() {
  // a lazy chunk (Guide, Progress, Friends) this build named was replaced by the deploy: the import 404s. A weak
  // signal fails imports too (the Firebase chunk, sheets warmed while idle), so reload only when the live page
  // really loads another build; the failed import itself stays the caller's to report or retry
  addEventListener('vite:preloadError', () => void reloadIfNewBuild().catch(() => {}));
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    const hiddenLong = hiddenAt && Date.now() - hiddenAt >= STALE_AFTER_HIDDEN_MS;
    hiddenAt = 0;
    if (hiddenLong && ui.view !== 'sess' && navigator.onLine) reloadIfNewBuild().catch(() => {});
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
