/* A new deploy reaches a Home Screen app that iOS kept paused in the background: each time the app comes back, the
   page is fetched again and, when it names another build, the app reloads. It reloads only when nothing would be lost:
   on Today or in a workout (app/resume.svelte.ts puts that back), with no sheet open and no tap since it came back.
   Otherwise the next return tries again. Production only (main.ts); public/sw.js lets the check through to the network. */
import {sheet} from './sheet.svelte.ts';
import {ui} from './ui.svelte.ts';

/** the content-hashed entry script names the build, e.g. ./assets/index-3f9a1c.js */
const buildOf = (html: string) => /<script[^>]+type="module"[^>]+src="([^"]+)"/.exec(html)?.[1] ?? null;

let tappedSinceReturn = false;

async function reloadIfNewBuild() {
  tappedSinceReturn = false;
  const running = document.querySelector('script[type="module"][src]')?.getAttribute('src');
  // no-store: past the HTTP cache (GitHub Pages keeps pages 10 minutes) and the service worker
  const latest = await fetch(location.pathname, {cache: 'no-store'})
    .then((response) => (response.ok ? response.text() : ''))
    .then(buildOf)
    .catch(() => null);
  if (!running || !latest || latest === running) return;
  if (tappedSinceReturn || sheet.open || (ui.view !== 'today' && ui.view !== 'sess')) return;
  location.reload();
}

export function reloadOnNewBuild() {
  addEventListener('pointerdown', () => (tappedSinceReturn = true), {capture: true, passive: true});
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reloadIfNewBuild());
}
