/* Boot and sync: the device copy first, then the account's documents as they change. */
import {reportUnlessConnectionError} from '../lib/errors.ts';
import {
  applyAccountCfg,
  applyAccountSession,
  deviceOnly,
  forgetUnsent,
  hasUnsent,
  isUnloggedWorkout,
  loadLocal,
  norm,
  releaseCfg,
  resetStore,
  saveStatus,
  saveCfg,
  saveLocal,
  sendUnsent,
  setRemoteRewriter,
  store,
} from '../model/store.svelte.ts';
import {isSession} from '../model/sessions.ts';
import type {Config} from '../model/types.ts';
import {BackendUnavailable, cloudConnect, deviceAccount, onWeb, type AccountDocs} from '../services/cloud.svelte.ts';
import {SYNC_FAILED_MESSAGE, WAITING_FOR_CONNECTION_MESSAGE, WORKING_FROM_DEVICE_MESSAGE} from './messages.ts';
import {beginSetup} from './navigation.ts';
import {restoreResume} from './resume.svelte.ts';
import {ui} from './ui.svelte.ts';

/** the signed-in account's documents, once connected */
export let accountDocs: AccountDocs | null = null;

const ready = () => {
  ui.booting = false;
  // signed in, and the account's data holds no plan: straight to setup (without an account, Welcome's button starts it)
  if (!store.cfg.gyms) {
    if (onWeb()) beginSetup();
  } else if (!store.cfg.onboarding) restoreResume();
  // closed halfway through setup
  else if (ui.view === 'today') ui.view = 'setup';
};
/** the device copy belongs to the account signing in and holds a setup: shown before the account's data comes */
let known = false;

/** Runs `retry` once the app is in front and online again (or after a while). */
function retryWhenBack(retry: () => void, afterMs: number) {
  const again = () => {
    if (document.visibilityState !== 'visible' || !navigator.onLine) return;
    clearTimeout(timer);
    removeEventListener('online', again);
    document.removeEventListener('visibilitychange', again);
    retry();
  };
  const timer = setTimeout(again, afterMs);
  addEventListener('online', again);
  document.addEventListener('visibilitychange', again);
}

export async function startSync() {
  // asks Safari not to clear the sign-in and the device copy when space runs low
  navigator.storage?.persist?.().catch(() => {});
  // on the web the device copy belongs to one account: it shows at once if one signed in here before (no wait for
  // Firebase to load), and goes if sign-in turns out to be another account
  known = onWeb() && !deviceAccount() ? false : loadLocal();
  ui.booting = !known;
  // the open workout comes back with the device copy, not a sync later
  if (known) ready();
  await connectOrReport();
}

/** What the boot logo and the account (Gym setup) say while the account isn't in sync; '' when it is. A device with
    nothing to show keeps the logo until the account's data comes (the setup screen would start over and overwrite the
    account's setup), so there it only waits. */
export function syncProblemMessage(): string {
  // the server refusing this account's writes (Firestore rules): they wait here and are tried again next visit
  if (!ui.syncProblem) return saveStatus.accountRefusingWrites ? 'Saving on this device only' : '';
  if (ui.syncProblem === 'failed') return SYNC_FAILED_MESSAGE;
  if (ui.booting) return WAITING_FOR_CONNECTION_MESSAGE;
  return ui.syncProblem === 'paused' ? 'Sync paused; saving on this device' : WORKING_FROM_DEVICE_MESSAGE;
}

/** connect(), with a failure other than Firebase not loading (a bug) told, not lost: otherwise the logo would stay with
    no word why. Not tried again: the same bug would fail the same way. */
function connectOrReport(): Promise<void> {
  return connect().catch((error: unknown) => {
    console.error('Sync could not start', error);
    ui.syncProblem = 'failed';
  });
}

async function connect() {
  let docs: AccountDocs | null;
  try {
    docs = await cloudConnect((sameAccount) => {
      // already showing: in memory it is newer than or equal to the device copy
      if (sameAccount) known ||= loadLocal();
      else if (known) {
        forgetUnsent();
        resetStore();
        known = false;
      }
      ui.booting = !known;
    });
  } catch (error) {
    // only Firebase failing to start (offline launch) is waited out; anything else is a bug and must surface
    if (!(error instanceof BackendUnavailable)) throw error;
    // saves wait on the device, sign-in is tried again
    ui.syncProblem = 'unreachable';
    retryWhenBack(connectOrReport, 30000);
    return;
  }
  if (!docs) {
    ui.syncProblem = '';
    deviceOnly();
    ui.serverData = true;
    return ready();
  }
  accountDocs = docs;
  // saves made before sign-in go first, so the account's older copies never replace them
  setRemoteRewriter(docs.rewrite);
  addEventListener('online', sendUnsent);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && sendUnsent());
  watchAccount(docs);
}

/** A synced document's value; undefined (and reported) when its JSON is unreadable. */
function parseSyncedDocument(id: string, json: string): unknown {
  try {
    return JSON.parse(json) as unknown;
  } catch (error) {
    console.error(`Synced document ${id} is not valid JSON; skipped`, error);
    return undefined;
  }
}

function watchAccount(docs: AccountDocs) {
  const timer = setTimeout(() => (ui.syncProblem = 'unreachable'), 10000);
  // each document's JSON as last taken in: a snapshot repeats every document, most of them unchanged
  const lastTaken: Record<string, string> = {};
  // the account's cfg is there but unreadable: nothing may be saved over it, so the app keeps waiting for a good one
  let cfgUnreadable = false;
  let failures = 0;
  const watch = () =>
    docs.watch(
      (incoming, fromCache) => {
        // an empty cache (first launch on this device) is no answer yet
        if (fromCache && !incoming.length) return;
        if (!fromCache) clearTimeout(timer);
        failures = 0;
        let changed = false,
          hasCfg = false;
        for (const {id, json} of incoming) {
          if (id === 'widget') continue;
          if (id === 'cfg') hasCfg = true;
          if (lastTaken[id] === json) continue;
          // the cache never holds more than this device's own copy, and can lag behind what it sent
          if (fromCache && (id === 'cfg' ? store.cfg.gyms : store.sess[id])) continue;
          const parsed = parseSyncedDocument(id, json);
          if (parsed === undefined) {
            // unreadable: told once (until it changes), and the rest of the snapshot still comes in
            lastTaken[id] = json;
            if (id === 'cfg') cfgUnreadable = true;
            continue;
          }
          if (id === 'cfg') cfgUnreadable = false;
          // only what changed is replaced, so an echo of our own save redraws nothing
          if (id === 'cfg') changed = applyAccountCfg(norm(parsed as Partial<Config>)) || changed;
          else if (isSession(parsed, id)) changed = applyAccountSession(id, parsed) || changed;
          else console.error(`Synced workout ${id} is not readable; skipped`);
          lastTaken[id] = json;
        }
        // an unlogged workout another device removed goes here too (one never seen on the account stays: not yet sent)
        if (!fromCache) {
          const onAccount = new Set(incoming.map(({id}) => id));
          for (const [id, session] of Object.entries(store.sess))
            if (
              !onAccount.has(id) &&
              id in lastTaken &&
              !hasUnsent(id) &&
              isUnloggedWorkout(session) &&
              !(ui.view === 'sess' && id === ui.session.id)
            ) {
              delete store.sess[id];
              delete lastTaken[id];
              changed = true;
            }
        }
        if (changed) saveLocal();
        if (!hasCfg) cfgUnreadable = false;
        if (!fromCache) sendUnsent();
        if (cfgUnreadable) ui.syncProblem = 'unreachable';
        else if (!fromCache) ui.syncProblem = '';
        // with no readable cfg from the account, a setup here (or held settings) would overwrite the account's
        if (cfgUnreadable) return;
        if (!fromCache && !ui.serverData) {
          ui.serverData = true;
          releaseCfg();
          // a setup on this device the account does not have yet
          if (!hasCfg && store.cfg.gyms && !hasUnsent('cfg')) saveCfg();
        }
        if (!fromCache || store.cfg.gyms) ready();
      },
      (error) => {
        reportUnlessConnectionError('Sync listener stopped', error);
        // the listener stops on an error: listen again later
        ui.syncProblem = 'paused';
        retryWhenBack(watch, Math.min(60000, 5000 * 2 ** failures++));
      },
    );
  watch();
}
