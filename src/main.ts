import './styles/app.css';
import {mount} from 'svelte';
import App from './App.svelte';
import {takeLinkedHandle} from './app/friends.svelte.ts';
import {startSync} from './app/sync.svelte.ts';
import {reloadOnNewBuild} from './app/update.ts';
import {installPressFeedback} from './ui/motion.ts';

// dev server only: ?fresh forgets everything this address saved (data, sign-in, Firestore cache), for a first run
if (import.meta.env.DEV && new URLSearchParams(location.search).has('fresh')) {
  localStorage.clear();
  await Promise.all((await indexedDB.databases()).map(({name}) => name && indexedDB.deleteDatabase(name)));
  history.replaceState(null, '', location.pathname);
}

installPressFeedback();
takeLinkedHandle();
mount(App, {target: document.body});
startSync();

// production only: a new deploy reaches an app iOS kept paused (app/update.ts)
if (import.meta.env.PROD && import.meta.env.MODE !== 'test') reloadOnNewBuild();

// production only: offline launch and cached files (public/sw.js); the dev server and test build stay uncached
if (import.meta.env.PROD && import.meta.env.MODE !== 'test' && 'serviceWorker' in navigator)
  addEventListener('load', () =>
    navigator.serviceWorker
      .register('./sw.js')
      .then(() => navigator.serviceWorker.ready)
      // what this first load fetched before the worker ran, so the next launch works offline
      .then((registration) =>
        registration.active?.postMessage({
          cache: [location.href, ...performance.getEntriesByType('resource').map((entry) => entry.name)],
        }),
      )
      .catch(() => {}),
  );

// dev server and test build (`--mode test`) only: window.T reads any module's live exports, e.g. T.store, T.plan(4)
if (import.meta.env.DEV || import.meta.env.MODE === 'test')
  Promise.all(
    Object.values(import.meta.glob(['./**/*.ts', '!./main.ts', '!./services/firebase.ts'])).map((load) => load()),
  ).then((modules) => {
    (window as unknown as {T: unknown}).T = new Proxy(
      {},
      {get: (_, name) => (modules as Record<string | symbol, unknown>[]).find((m) => name in m)?.[name]},
    );
  });
