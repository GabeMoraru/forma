/* Boot and sync: the device copy first, then the account's documents as they change. */
import {toast} from '../lib/feedback.svelte.ts';
import {
  forgetUnsent,
  loadLocal,
  norm,
  resetStore,
  saveCfg,
  saveLocal,
  setRemoteWriter,
  store,
} from '../model/store.svelte.ts';
import type {Config, Session} from '../model/types.ts';
import {cloudConnect, deviceAccount, onWeb, type AccountDocs} from '../services/cloud.svelte.ts';
import {restoreResume} from './resume.svelte.ts';
import {ui} from './ui.svelte.ts';

/** the signed-in account's documents, once connected */
export let account: AccountDocs | null = null;

// JSON with sorted keys, so a synced copy compares equal to the local one
function canon(x: unknown) {
  return JSON.stringify(x, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}
const ready = () => {
  ui.booting = false;
  if (store.cfg.gyms) restoreResume();
};

export async function startSync() {
  // asks Safari not to clear the sign-in and the device copy when space runs low
  navigator.storage?.persist?.().catch(() => {});
  // on the web the device copy belongs to one account: it shows at once if one signed in here before (no wait for
  // Firebase to load), and goes if sign-in turns out to be another account
  const web = onWeb();
  let known = web && !deviceAccount() ? false : loadLocal();
  ui.booting = !known;
  // the open workout comes back with the device copy, not a sync later
  if (known) ready();
  try {
    const docs = await cloudConnect((sameAccount) => {
      // already showing: in memory it is newer than or equal to the device copy
      if (sameAccount) known ||= loadLocal();
      else if (known) {
        forgetUnsent();
        resetStore();
        known = false;
      }
      ui.booting = !known;
    });
    if (!docs) {
      ui.serverData = true;
      return ready();
    }
    account = docs;
    setRemoteWriter(docs.write);
    const timer = setTimeout(() => {
      toast('Working from this device for now');
      ready();
    }, 10000);
    docs.watch(
      (incoming, fromCache) => {
        clearTimeout(timer);
        if (fromCache && !incoming.length) return;
        let hasCfg = false;
        for (const {id, value} of incoming) {
          if (id === 'widget') continue;
          // only what changed is replaced, so an echo of our own save redraws nothing
          if (id === 'cfg') {
            hasCfg = true;
            if (canon(value) !== canon(store.cfg)) store.cfg = norm(value as Partial<Config>);
          } else if (!(ui.view === 'sess' && id === ui.session.id) && canon(value) !== canon(store.sess[id]))
            store.sess[id] = value as Session;
        }
        // a setup made on this device before the first sync
        if (!hasCfg && !fromCache && store.cfg.gyms) saveCfg();
        saveLocal();
        if (!fromCache) ui.serverData = true;
        ready();
      },
      () => {
        clearTimeout(timer);
        toast('Sync paused; saving on this device');
        ready();
      },
    );
  } catch {
    if (web && !known) loadLocal();
    if (!web) ui.serverData = true;
    ready();
  }
}
