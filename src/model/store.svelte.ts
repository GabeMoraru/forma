/* The app's data (config + sessions) as deep reactive state, its migration, and saving. */
import {today} from '../lib/clock.svelte.ts';
import {add, dow} from '../lib/dates.ts';
import {errorCode, isConnectionError} from '../lib/errors.ts';
import {EQALL} from './catalog.ts';
import {dateOfVisitGym, generatedBlockIndex, logKey, newGymId, visitGymId} from './keys.ts';
import {MYDAYS, MYGYMS, SEED} from './legacy.ts';
import {blockShapeV1, ORDER, VAR} from './program.ts';
import {mergeSessions, readSession} from './sessions.ts';
import type {AppData, Config, DateKey, Gym, PlanMarks, Session, SetEntry, Slot, TemplateId} from './types.ts';

export const emptyConfig = (): Config => ({
  skip: {},
  on: {},
  gym: {},
  keep: {},
  steps: {},
  setup: {},
  visits: {},
  ver: {},
});
/** A new user's settings: one gym with every piece of equipment, lifting Mon, Tue, Thu and Sat, and the onboarding
    steps (gym setup, then Schedule) still to do. */
export const newUserConfig = (): Config => ({
  ...emptyConfig(),
  gyms: [newGym('My gym', 'home')],
  // the dual tower is its own item already: without this norm() ticks it again
  eqv: 2,
  days: [0, 1, 2, 3, 4, 5, 6].map((d) => ({g: null, s: NEW_USER_LIFT_DAYS.includes(d) ? 'pref' : 'rest'})),
  onboarding: 1,
});
/** a new user's lift days (0 = Sunday): Mon, Tue, Thu, Sat */
const NEW_USER_LIFT_DAYS = [1, 2, 4, 6];
/** Everything the app saves. Mutate it in place, then call saveCfg() or saveSess(id). */
export const store: AppData = $state({cfg: emptyConfig(), sess: {}});

const LOCAL_KEY = 'wp1';
// each session's JSON as last written: a save re-serializes only the session it changed, not years of finished ones
const sessionJson = new Map<string, string>();
/* Saved workouts this version can't read (readSession), as they were: no screen sees them, but they stay in the device
   copy and never count as removed. */
const unreadableSessions = new Map<string, unknown>();
export const isUnreadableSession = (id: string) => !store.sess[id] && unreadableSessions.has(id);
/** A finished workout's log as loaded: $state leaves class instances plain, so years of sets are read without its
    per-field tracking. It redraws only when replaced (`s.log = {...}`, as model/sets.ts `replaceSet` does), never when
    changed in place. */
class FinishedLog {
  [key: string]: (SetEntry | null | undefined)[];
}
/** A saved document as a workout; undefined (reported, and kept as it is) when it can't be read. */
export function readSavedSession(id: string, saved: unknown): Session | undefined {
  const session = readSession(saved, id);
  if (session?.done) session.log = Object.assign(new FinishedLog(), session.log);
  if (session) return session;
  console.error(`Saved workout ${id} is not readable; skipped`);
  unreadableSessions.set(id, saved);
  return undefined;
}
/** Loads the device copy; true if it holds a finished setup. */
export function loadLocal(): boolean {
  try {
    const json = localStorage.getItem(LOCAL_KEY);
    if (json) {
      const saved = JSON.parse(json) as Partial<AppData>;
      const readable = Object.entries(saved.sess ?? {}).flatMap(([id, value]): [string, Session][] => {
        const session = readSavedSession(id, value);
        return session ? [[id, session]] : [];
      });
      store.sess = Object.fromEntries(readable);
      for (const [id, session] of readable) sessionJson.set(id, JSON.stringify(session));
      store.cfg = norm(saved.cfg || {});
      accountCfgCanons = cfgCanons($state.snapshot(store.cfg));
      restoreUnsent();
      return !!store.cfg.gyms;
    }
  } catch {
    // unreadable storage: start empty
  }
  return false;
}
/* A saved setup without gyms predates editable gyms: it is Gabe's, so it keeps his gyms, days and the Meso 4 carry-over.
   An empty one is a new user's, cached before setup: it stays empty so they get the setup screen. */
const hasData = (c: Partial<Config>) =>
  !!(
    c.fri ||
    c.days ||
    (['on', 'skip', 'gym', 'keep', 'steps', 'setup'] as const).some((k) => Object.keys(c[k] || {}).length)
  );
/** Migrates any saved config to the current shape. */
export function norm(saved: Partial<Config>): Config {
  const c: Config = {...emptyConfig(), ...saved};
  if (!c.gyms && hasData(c)) {
    c.gyms = structuredClone(MYGYMS);
    c.days = MYDAYS.map(([g, s]) => ({g, s}));
    c.legacy = 1;
    for (const m in c.fri || {}) if (c.fri?.[m]) c.on[add(m, 4)] = 1;
  }
  (c.days || []).forEach((x) => {
    const mode = x.s as string;
    if (mode === 'alt') x.s = 'rest';
    else if (mode === 'ask') x.s = 'off';
  });
  // v2: 'cable' used to mean the dual tower; keep those gyms able to do flys
  if (c.gyms && !((c.eqv ?? 0) >= 2)) {
    c.gyms.forEach((g) => {
      if (g.eq.includes('cable') && !g.eq.includes('cable2')) g.eq.push('cable2');
    });
    c.eqv = 2;
  }
  // calendar 'rest' marks became 'no lift' dates
  c.skip = {...c.skip};
  for (const d in c.rec || {}) c.skip[d] = 1;
  delete c.rec;
  delete c.fri;
  backfillBlockShapes(c);
  addGluteSlots(c);
  return c;
}
/* Blocks frozen before block shapes were saved: their shape as the rules then made it (BLOCK_SHAPE_RULES_V1, never the
   live rules, which may have changed since). */
function backfillBlockShapes(c: Config) {
  for (const id of Object.keys(c.frozen || {})) {
    const index = generatedBlockIndex(id);
    if (index === null || c.blockShapes?.[id]) continue;
    c.blockShapes = {...c.blockShapes, [id]: blockShapeV1(index)};
  }
}

/* Blocks frozen before lower days had the optional glute exercise get it at the end of their slots, so logs (keyed by
   slot index) and frozen picks keep their place. */
function addGluteSlots(c: Config) {
  for (const templates of Object.values(c.frozen || {}))
    for (const {type, slots} of Object.values(templates))
      if (type === 'L' && !slots.some((slot) => slot.role === 'glutes'))
        slots.push({ex: [...VAR.hipThrust], role: 'glutes', pri: 0, addedMidBlock: 1} as Slot);
}

/** Writes the device copy. `changedDocId`: the one document that changed ('cfg' or a session id); without it, all. */
export function saveLocal(changedDocId?: string): boolean {
  try {
    if (changedDocId) sessionJson.delete(changedDocId);
    else sessionJson.clear();
    const sessions = Object.keys(store.sess).map((id) => {
      let json = sessionJson.get(id);
      // a plain copy serializes several times faster than walking the deep $state proxy
      if (!json) sessionJson.set(id, (json = JSON.stringify($state.snapshot(store.sess[id]))));
      return JSON.stringify(id) + ':' + json;
    });
    for (const [id, saved] of unreadableSessions)
      if (isUnreadableSession(id)) sessions.push(JSON.stringify(id) + ':' + JSON.stringify(saved));
    localStorage.setItem(
      LOCAL_KEY,
      `{"cfg":${JSON.stringify($state.snapshot(store.cfg))},"sess":{${sessions.join(',')}}}`,
    );
    return true;
  } catch {
    return false;
  }
}
/** Forgets the data in memory (another account signed in). */
export function resetStore() {
  store.cfg = emptyConfig();
  store.sess = {};
  sessionJson.clear();
  unreadableSessions.clear();
  accountCfgCanons = {};
}
export function clearLocal() {
  try {
    localStorage.removeItem(LOCAL_KEY);
    localStorage.removeItem(UNSENT_KEY);
    // the workout that was open (app/resume.svelte.ts) belongs to the same account
    localStorage.removeItem('wp1r');
  } catch {
    // nothing to clear
  }
}

/** JSON with sorted keys, so a synced copy compares equal to the local one */
export function canon(x: unknown) {
  return JSON.stringify(x, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}
const cfgCanons = (cfg: object): Record<string, string> =>
  Object.fromEntries(Object.entries(cfg).map(([key, value]) => [key, canon(value)]));

/** what a rewritten document becomes: its new value, gone, or left as it is */
export type Rewrite = {set: unknown} | 'delete' | 'keep';
/** Rewrites one document of the account ('cfg' or a session id) from what it holds at that moment (undefined: nothing).
    Never queued: with no connection it rejects, and the document waits here, so an old copy can't land on newer
    changes later. Set by the sync service once signed in. */
export type RemoteRewriter = (docId: string, rewrite: (current: unknown) => Rewrite) => Promise<void>;
let remote: RemoteRewriter | null = null;
/* Documents saved here that the account has not confirmed yet: saved before it connected, on their way, held or
   refused. Kept beside the device copy, so an app closed before sign-in arrives (or offline) still sends them later.
   The account's copy of a workout in this set merges into the one here. For cfg, only the top-level keys
   changed here count: the account's other keys still come in (it may be newer, from another device). */
const UNSENT_KEY = 'wp1q';
const unsent = new Set<string>();
const unsentCfgKeys = new Set<string>();
/** unsent sessions removed here (removeSess): the account's copy is deleted. Only these are: a session missing for any
    other reason is never deleted from the account. */
const removedSessionIds = new Set<string>();
/** each top-level cfg key (canon) as the account last had it, to tell which keys this device changed */
let accountCfgCanons: Record<string, string> = {};
/** cfg waits for the account's own copy: one saved from a stale device copy would overwrite newer settings */
let cfgHeldForAccount = true;
/** false once this device turns out to have no account: saves stay on the device, nothing waits */
let accountExpected = true;
/** documents the server refused this visit (Firestore rules): they stay on the device */
const refused = new Set<string>();
/** documents on their way, one write at a time each */
const sending = new Map<string, Promise<void>>();
/** documents saved again while on their way: sent once more */
const savedWhileSending = new Set<string>();

function persistUnsent() {
  try {
    if (unsent.size)
      localStorage.setItem(
        UNSENT_KEY,
        JSON.stringify({ids: [...unsent], cfgKeys: [...unsentCfgKeys], removedSessionIds: [...removedSessionIds]}),
      );
    else localStorage.removeItem(UNSENT_KEY);
  } catch {
    // no storage: they wait in memory only
  }
}
function restoreUnsent() {
  try {
    const saved = JSON.parse(localStorage.getItem(UNSENT_KEY) || 'null') as {
      ids: string[];
      cfgKeys: string[];
      removedSessionIds?: string[];
    } | null;
    saved?.ids.forEach((id) => unsent.add(id));
    saved?.cfgKeys.forEach((key) => unsentCfgKeys.add(key));
    saved?.removedSessionIds?.forEach((id) => removedSessionIds.add(id));
  } catch {
    // unreadable: nothing waiting
  }
}
/** this document has changes the account has not confirmed */
export const hasUnsent = (docId: string) => unsent.has(docId);
/** documents saved here and not yet in the account, refused ones too: they exist on this device only */
export const unsentToAccount = () => unsent.size;
/** resolves once every document now on its way has arrived or failed */
export const sendsSettled = () => Promise.all(sending.values());
/** this device turned sharing on or off and the account doesn't have it yet */
export const sharingSwitchUnsent = () => unsentCfgKeys.has(SHARING_SWITCH);

export function setRemoteRewriter(rewriter: RemoteRewriter | null) {
  remote = rewriter;
  // sessions go now, before the account's copies come in; cfg waits for the account's (releaseCfg)
  sendUnsent();
}
/** The account's cfg is in (from the server): cfg saves go from now on, starting with any held one. */
export function releaseCfg() {
  cfgHeldForAccount = false;
  sendUnsent();
}
let retryTimer: ReturnType<typeof setTimeout> | undefined;
const RETRY_MS = 30000;
/** Sends what waits here: once signed in, back online, on return to the app, when the server answers again, and every
    RETRY_MS after a failure. Refused documents wait for the next visit. */
export function sendUnsent() {
  clearTimeout(retryTimer);
  if (!remote) return;
  for (const id of unsent)
    if (!refused.has(id) && !sending.has(id) && !(id === 'cfg' && cfgHeldForAccount)) void send(id);
}
/** Drops saves waiting for an account (the device copy was another account's). */
export function forgetUnsent() {
  unsent.clear();
  unsentCfgKeys.clear();
  removedSessionIds.clear();
  persistUnsent();
}
/** This device has no account: saves stay on the device only. */
export function deviceOnly() {
  accountExpected = false;
  forgetUnsent();
}
/** Takes in the account's cfg: each top-level key changed there replaces this one's, unless this device changed
    it too and has not sent it yet. Keys are replaced one by one, so views holding the others keep them.
    True if anything changed. */
export function applyAccountCfg(incoming: Config): boolean {
  const incomingCanons = cfgCanons(incoming),
    local = $state.snapshot(store.cfg) as Record<string, unknown>,
    target = store.cfg as unknown as Record<string, unknown>;
  let changed = false;
  for (const key of new Set([...Object.keys(incomingCanons), ...Object.keys(local)])) {
    if (unsentCfgKeys.has(key) || canon(local[key]) === incomingCanons[key]) continue;
    if (key in incomingCanons) target[key] = (incoming as unknown as Record<string, unknown>)[key];
    else delete target[key];
    changed = true;
  }
  accountCfgCanons = incomingCanons;
  return changed;
}
/** Takes in the account's copy of a workout, merged with the one here (sets logged on both devices are kept); what the
    account lacks is sent. True if anything changed here. */
export function applyAccountSession(id: string, incoming: Session): boolean {
  // removed here, the removal on its way
  if (removedSessionIds.has(id)) return false;
  const mine = store.sess[id] && $state.snapshot(store.sess[id]);
  if (mine && canon(mine) === canon(incoming)) return false;
  // changes not sent yet settle what has no time of its own
  const merged = !mine ? incoming : unsent.has(id) ? mergeSessions(mine, incoming) : mergeSessions(incoming, mine);
  const changed = replaceSession(id, merged);
  if (mine && !unsent.has(id) && canon(merged) !== canon(incoming)) void saveSess(id);
  return changed;
}
/** Field by field, in the object a screen may hold (the open workout). True if anything changed. */
function replaceSession(id: string, value: Session): boolean {
  const mine = store.sess[id] as unknown as Record<string, unknown> | undefined;
  if (!mine) {
    store.sess[id] = value;
    return true;
  }
  const next = value as unknown as Record<string, unknown>;
  let changed = false;
  for (const field of new Set([...Object.keys(mine), ...Object.keys(next)])) {
    if (canon(mine[field]) === canon(next[field])) continue;
    if (next[field] === undefined) delete mine[field];
    else mine[field] = next[field];
    changed = true;
  }
  return changed;
}

/** In unsentCfgKeys beside 'share' when this device switched sharing itself. Without it a change of the rest of
    `share` (a username, a request sent) keeps the account's switch, so sharing never turns back on by itself. */
const SHARING_SWITCH = 'share.on';
function noteCfgChanges() {
  const now = cfgCanons($state.snapshot(store.cfg));
  for (const key of new Set([...Object.keys(now), ...Object.keys(accountCfgCanons)]))
    if (now[key] !== accountCfgCanons[key]) unsentCfgKeys.add(key);
  const accountShare = JSON.parse(accountCfgCanons.share ?? '{}') as Config['share'];
  if (accountShare?.on !== store.cfg.share?.on) unsentCfgKeys.add(SHARING_SWITCH);
}
/** The account's settings with the ones changed here laid over them; all of this device's when it has none. */
function cfgForAccount(current: unknown): Config {
  const mine = $state.snapshot(store.cfg);
  if (!current) return mine;
  const account = norm(current as Partial<Config>),
    merged = {...account} as unknown as Record<string, unknown>;
  for (const key of unsentCfgKeys)
    if (key !== SHARING_SWITCH) merged[key] = (mine as unknown as Record<string, unknown>)[key];
  const cfg = merged as unknown as Config;
  if (unsentCfgKeys.has('share') && !unsentCfgKeys.has(SHARING_SWITCH)) {
    cfg.share = {...cfg.share, on: account.share?.on};
    if (!cfg.share.on) delete cfg.share.on;
  }
  return cfg;
}
/** How saving is going, for the app to show while it lasts. `dataAtRisk`: the last save reached neither this device nor
    the account (a message: closing the screen loses it). `accountRefusingWrites`: the server refuses this account's
    writes, so saves stay on this device only. */
export const saveStatus = $state({dataAtRisk: '', accountRefusingWrites: false});
async function save(docId: string) {
  // a session saved again after its removal (Undo) is written, not deleted
  if (store.sess[docId]) removedSessionIds.delete(docId);
  if (accountExpected) {
    if (docId === 'cfg') noteCfgChanges();
    unsent.add(docId);
  }
  const cached = saveLocal(docId);
  // the account having every change clears it (sendOnce)
  saveStatus.dataAtRisk = cached ? '' : 'Storage unavailable. Keep this screen open.';
  if (accountExpected) persistUnsent();
  if (!remote || (docId === 'cfg' && cfgHeldForAccount)) return;
  await send(docId);
}
/** Sends a document, again if it is saved meanwhile. */
function send(docId: string): Promise<void> {
  const underway = sending.get(docId);
  if (underway) {
    savedWhileSending.add(docId);
    return underway;
  }
  const sent = (async () => {
    do {
      savedWhileSending.delete(docId);
      await sendOnce(docId);
    } while (savedWhileSending.has(docId));
    sending.delete(docId);
  })();
  sending.set(docId, sent);
  return sent;
}
/** another device changed the same document at the same moment, several times running: tried again later */
const isContention = (error: unknown) => ['aborted', 'failed-precondition'].includes(errorCode(error));
async function sendOnce(docId: string) {
  // it waits for a version that can read it
  if (isUnreadableSession(docId)) return;
  // gone, but not removed here: never deleted from the account, nothing waits
  if (docId !== 'cfg' && !store.sess[docId] && !removedSessionIds.has(docId)) {
    unsent.delete(docId);
    persistUnsent();
    return;
  }
  // what the account ends up with, and this device's part of it (Firestore may run the rewrite more than once)
  let written: Config | Session | undefined,
    sentCfg: Record<string, string> = {},
    sentSession: string | undefined;
  try {
    await (remote as RemoteRewriter)(docId, (current) => {
      if (docId === 'cfg') {
        sentCfg = cfgCanons($state.snapshot(store.cfg));
        return {set: (written = cfgForAccount(current))};
      }
      const mine = store.sess[docId] && $state.snapshot(store.sess[docId]),
        theirs = readSession(current, docId);
      sentSession = canon(mine);
      written = mine && theirs ? mergeSessions(mine, theirs) : (mine ?? theirs);
      if (mine) return {set: written};
      // removed here with nothing logged, but another device logged sets in it: it stays, and comes back here
      if (theirs && !isUnloggedWorkout(theirs)) return 'keep';
      written = undefined;
      return 'delete';
    });
  } catch (error) {
    if (saveStatus.dataAtRisk) saveStatus.dataAtRisk = 'Unable to save. Keep this screen open.';
    if (isConnectionError(error) || isContention(error)) {
      clearTimeout(retryTimer);
      retryTimer = setTimeout(sendUnsent, RETRY_MS);
      return;
    }
    // refused (Firestore rules): it stays unsent, so the account's copy never replaces it, and is tried next visit
    if (errorCode(error) !== 'permission-denied') console.error('Could not save to the account', error);
    refused.add(docId);
    saveStatus.accountRefusingWrites = true;
    return;
  }
  refused.delete(docId);
  if (!refused.size) saveStatus.accountRefusingWrites = false;
  let changed = false;
  if (docId === 'cfg') {
    // a key changed again since stays unsent, and goes with that save
    const now = cfgCanons($state.snapshot(store.cfg));
    for (const key of [...unsentCfgKeys]) {
      const setting = key === SHARING_SWITCH ? 'share' : key;
      if (now[setting] === sentCfg[setting]) unsentCfgKeys.delete(key);
    }
    if (!unsentCfgKeys.size) unsent.delete('cfg');
    changed = applyAccountCfg(written as Config);
  } else {
    if (canon(store.sess[docId]) === sentSession) {
      unsent.delete(docId);
      removedSessionIds.delete(docId);
    }
    if (written) changed = applyAccountSession(docId, written as Session);
  }
  if (changed) saveLocal(docId);
  persistUnsent();
  // the account has every change: nothing is lost even if this device can't store it
  if (!unsent.size) saveStatus.dataAtRisk = '';
}
export const saveCfg = () => save('cfg');
export const saveSess = (id: string) => save(id);
/** Removes a session from the device and the account (an opened workout with nothing logged: isUnloggedWorkout). */
export function removeSess(id: string) {
  delete store.sess[id];
  if (accountExpected) removedSessionIds.add(id);
  return save(id);
}

/* ---------- gyms and days ---------- */
export const gyms = (): Gym[] => store.cfg.gyms || [];
// a one-off visit to another gym is stored per date (keys.ts `visitGymId`) with its own equipment; its sets never feed your gyms' history
export const gymById = (id: string | null | undefined): Gym | undefined =>
  id ? gyms().find((g) => g.id === id) || store.cfg.visits?.[id] : undefined;
export const isVisit = (id: string | null | undefined) => !!id && !!store.cfg.visits?.[id];
export const gymName = (id: string | null | undefined) => gymById(id)?.name || 'Removed gym';
export const gymIcon = (id: string | null | undefined) => gymById(id)?.ic || 'pin';
/** the usual week's gym for a date: its weekday's, else the first gym */
export const usualGymFor = (d: DateKey): string => {
  const g = store.cfg.days?.[dow(d)]?.g;
  return gymById(g) ? (g as string) : gyms()[0]?.id;
};
/** the gym a date trains at: its own override, else the usual week's */
export const gymFor = (d: DateKey): string => (gymById(store.cfg.gym[d]) ? store.cfg.gym[d] : usualGymFor(d));
/** A gym's heaviest dumbbell when none is given: a gym of your own is assumed to have a full rack. */
export const DEFAULT_HEAVIEST_DUMBBELL_LB = 100;
/** A one-off visit's heaviest dumbbell when none is given. Lower than your own gym's default, so first sets there
    (estimated from your gyms) never ask for a dumbbell a small gym is unlikely to have. */
export const VISIT_HEAVIEST_DUMBBELL_LB = 50;
/** a new gym of your own, with every piece of equipment */
export const newGym = (name: string, ic: Gym['ic']): Gym => ({
  id: newGymId(),
  name,
  ic,
  db: DEFAULT_HEAVIEST_DUMBBELL_LB,
  eq: [...EQALL],
});
/** Adds a gym of your own. Weekdays without a gym that exists train at the first gym. */
export function addGym(gym: Gym) {
  (store.cfg.gyms ??= []).push(gym);
  store.cfg.days?.forEach((x) => {
    if (!gymById(x.g)) x.g = gyms()[0].id;
  });
}
/** Removes a gym of your own: its weekdays train at the first gym left, and its date overrides go. Its logged sets
    stay in the history. */
export function removeGym(id: string) {
  store.cfg.gyms = gyms().filter((x) => x.id !== id);
  const first = gyms()[0].id;
  store.cfg.days?.forEach((x) => {
    if (x.g === id) x.g = first;
  });
  for (const d in store.cfg.gym) if (store.cfg.gym[d] === id) delete store.cfg.gym[d];
}
/** Saves a one-off visit to another gym on `date` (its own equipment; its sets kept apart) and returns its id. */
export function addVisitGym(date: DateKey, {db, eq}: Pick<Gym, 'db' | 'eq'>): string {
  const id = visitGymId(date);
  store.cfg.visits = {
    ...store.cfg.visits,
    [id]: {id, name: 'Other gym', ic: 'pin', db: db || VISIT_HEAVIEST_DUMBBELL_LB, eq},
  };
  return id;
}
/** the one-off gym used last (planned or trained at), and that date */
export function lastVisit(): {id: string; lastUsed: DateKey} | undefined {
  const used = [
    ...Object.keys(store.cfg.visits).map((id) => ({id, lastUsed: dateOfVisitGym(id)})),
    ...Object.entries(store.cfg.gym).map(([lastUsed, id]) => ({id, lastUsed})),
  ].filter(({id, lastUsed}) => isVisit(id) && lastUsed <= today());
  return used.sort((a, b) => (a.lastUsed < b.lastUsed ? -1 : 1)).at(-1);
}
export const dayMode = (d: DateKey) => (store.cfg.days?.[dow(d)]?.s === 'pref' ? 'pref' : 'rest');
/** a day of time off (cfg.breaks) */
export const inBreak = (d: DateKey, breaks = store.cfg.breaks) => !!breaks?.some(({from, to}) => from <= d && d <= to);
/** a day the plan trains on: a Lift day of the usual week or a forced one, outside time off */
export const isLiftDay = (d: DateKey, {on, breaks}: PlanMarks = store.cfg) =>
  !inBreak(d, breaks) && (dayMode(d) === 'pref' || !!on[d]);

/* ---------- sessions ---------- */
let lastFinished: Session[] = [];
const finished = $derived.by(() => {
  const now = [...(store.cfg.legacy ? SEED : []), ...Object.values(store.sess)]
    .filter((s) => s.done)
    // same-day workouts in the order they finished, so every device agrees
    .sort((a, b) =>
      a.date !== b.date ? (a.date < b.date ? -1 : 1) : (a.finished ?? 0) - (b.finished ?? 0) || (a.id < b.id ? -1 : 1),
    );
  // the same workouts: the same array, so starting or dropping an open one doesn't re-read years of history
  if (now.length !== lastFinished.length || now.some((s, i) => s !== lastFinished[i])) lastFinished = now;
  return lastFinished;
});
/** finished sessions, oldest first */
export const doneList = (): Session[] => finished;
/** a workout is already finished on this date: one a day, the next waits for tomorrow */
export const trainedOn = (d: DateKey) => doneList().some((s) => s.date === d);
/** the next workout due: the one chosen for it (cfg.chosenWorkouts), else the queue's */
export function nextTpl(): TemplateId {
  const d = doneList(),
    chosen = store.cfg.chosenWorkouts?.[d.length];
  if (chosen) return chosen;
  if (!d.length) return ORDER[0];
  // the last one finished, not the latest date: flying west (or a clock set back) dates a workout before the last one
  const last = d.reduce((a, b) => ((b.finished ?? 0) >= (a.finished ?? 0) ? b : a));
  return ORDER[(ORDER.indexOf(last.tpl) + 1) % ORDER.length];
}
export const loggedSets = (s: Session, i: number) => (s.log[logKey(s.tpl, i)] || []).filter(Boolean).length;
export const totalLogged = (s: Pick<Session, 'log'>) => Object.values(s.log).flat().filter(Boolean).length;
/** How long a finished workout took, in minutes (null when unknown): from the start to the finish, but a workout left
    open (carried into the next day) counts from shortly before its first logged set to shortly after its last. */
export function workoutMinutes(s: Pick<Session, 'log' | 'started' | 'finished'>): number | null {
  if (!s.started || !s.finished) return null;
  const {started, finished} = s,
    setTimes = Object.values(s.log)
      .flat()
      .map((x) => x?.ts)
      // a set time outside the workout's own span is not a time to measure by
      .filter((ts): ts is number => !!ts && ts >= started && ts <= finished),
    timeAroundSetsMs = 15 * 60000,
    startedAt = setTimes.length ? Math.max(started, Math.min(...setTimes) - timeAroundSetsMs) : started,
    finishedAt = setTimes.length ? Math.min(finished, Math.max(...setTimes) + timeAroundSetsMs) : finished;
  return Math.max(1, Math.round((finishedAt - startedAt) / 60000));
}
const hasLoggedSets = (s: Session) => Object.values(s.log || {}).some((x) => Array.isArray(x) && x.some(Boolean));
/** a workout opened but never logged: no trace is kept of it once today is skipped or another workout starts
    (app/session.ts removes it) */
export const isUnloggedWorkout = (s: Session) => !s.done && !hasLoggedSets(s);
/** today's open workout while nothing is logged in it yet: it can still be skipped (it is removed) */
export const unloggedSessionToday = (): Session | undefined => {
  const live = liveSession();
  return live?.date === today() && !totalLogged(live) ? live : undefined;
};
/** a started session is live if it is today's or has sets logged (its date can be ahead: started before flying west);
    one opened on another day and never logged is ignored */
export const liveSession = (): Session | undefined =>
  Object.values(store.sess).find((s) => !s.done && s.started && (s.date === today() || hasLoggedSets(s)));
