import './styles/app.css';
import {mount} from 'svelte';
import App from './App.svelte';
import {takeLinkedHandle} from './app/friends.svelte.ts';
import {startSync} from './app/sync.svelte.ts';
import {registerServiceWorker, watchForNewBuild} from './app/update.ts';
import {warmLazySheets} from './ui/sheets/index.ts';
import {installPressFeedback} from './ui/motion.ts';

// dev server only: ?fresh forgets everything this address saved (data, sign-in, Firestore cache), for a first run
if (import.meta.env.DEV && new URLSearchParams(location.search).has('fresh')) {
  localStorage.clear();
  const deleted = (name: string) =>
    new Promise((settle) => {
      const request = indexedDB.deleteDatabase(name);
      request.onsuccess = request.onerror = request.onblocked = settle;
    });
  await Promise.all((await indexedDB.databases()).flatMap(({name}) => (name ? [deleted(name)] : [])));
  history.replaceState(null, '', location.pathname);
}

installPressFeedback();
takeLinkedHandle();
mount(App, {target: document.body});
startSync();

// production bundles (the test build too): a deploy while the app is open (app/update.ts)
if (import.meta.env.PROD) watchForNewBuild();
// production only: offline launch and cached files (public/sw.js); the dev server and test build stay uncached
if (import.meta.env.PROD && import.meta.env.MODE !== 'test' && 'serviceWorker' in navigator)
  addEventListener('load', () =>
    registerServiceWorker(warmLazySheets).catch((error: unknown) =>
      console.error('Service worker registration failed: no offline launch', error),
    ),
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
