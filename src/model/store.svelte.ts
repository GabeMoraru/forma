/* The app's data (config + sessions) as deep reactive state, its migration, and saving. */
import {today} from '../lib/clock.svelte.ts';
import {add, dow} from '../lib/dates.ts';
import {toast} from '../lib/feedback.svelte.ts';
import {MYDAYS, MYGYMS, ORDER} from './data.ts';
import type {AppData, Config, DateKey, Gym, Session, TemplateId} from './types.ts';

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
/** Everything the app saves. Mutate it in place, then call saveCfg() or saveSess(id). */
export const store: AppData = $state({cfg: emptyConfig(), sess: {}});

const LOCAL_KEY = 'wp1';
/** Loads the device copy; true if it holds a finished setup. */
export function loadLocal(): boolean {
  try {
    const json = localStorage.getItem(LOCAL_KEY);
    if (json) {
      const saved = JSON.parse(json) as Partial<AppData>;
      store.sess = saved.sess || {};
      store.cfg = norm(saved.cfg || {});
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
    c.maxRow = 2;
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
  return c;
}

export function saveLocal(): boolean {
  try {
    // a plain copy serializes several times faster than walking the deep $state proxy
    localStorage.setItem(LOCAL_KEY, JSON.stringify($state.snapshot(store)));
    return true;
  } catch {
    return false;
  }
}
/** Forgets the data in memory (another account signed in). */
export function resetStore() {
  store.cfg = emptyConfig();
  store.sess = {};
}
export function clearLocal() {
  try {
    localStorage.removeItem(LOCAL_KEY);
    // the workout that was open (app/resume.svelte.ts) belongs to the same account
    localStorage.removeItem('wp1r');
  } catch {
    // nothing to clear
  }
}

/** Writes one document ('cfg' or a session id) to the account; set by the sync service once signed in. */
export type RemoteWriter = (docId: string, value: unknown) => Promise<void>;
let remote: RemoteWriter | null = null;
// documents saved before the account connected (the device copy shows first): sent once it does
const unsent = new Set<string>();
export function setRemoteWriter(writer: RemoteWriter | null) {
  remote = writer;
  if (!writer) return;
  const ids = [...unsent];
  unsent.clear();
  for (const id of ids) if (id === 'cfg' || store.sess[id]) void save(id);
}
/** Drops saves waiting for an account (the device copy was another account's). */
export const forgetUnsent = () => unsent.clear();
let warnedDeviceOnly = false;
async function save(docId: string) {
  const cached = saveLocal();
  if (!remote) {
    unsent.add(docId);
    if (!cached) toast('Storage unavailable. Keep this screen open.');
    return;
  }
  try {
    await remote(docId, $state.snapshot(docId === 'cfg' ? store.cfg : store.sess[docId]));
  } catch {
    // when the server refuses writes (Firestore rules) every save fails: say it once per visit
    if (!cached) toast('Unable to save. Keep this screen open.');
    else if (!warnedDeviceOnly) {
      warnedDeviceOnly = true;
      toast('Saving on this device only');
    }
  }
}
export const saveCfg = () => save('cfg');
export const saveSess = (id: string) => save(id);

/* ---------- gyms and days ---------- */
export const gyms = (): Gym[] => store.cfg.gyms || [];
// a one-off visit to another gym is stored per date ('x_'+date) with its own equipment; its sets never feed your gyms' history
export const gymById = (id: string | null | undefined): Gym | undefined =>
  id ? gyms().find((g) => g.id === id) || store.cfg.visits?.[id] : undefined;
export const isVisit = (id: string | null | undefined) => !!id && !!store.cfg.visits?.[id];
export const gymName = (id: string | null | undefined) => gymById(id)?.name || 'Removed gym';
export const gymIcon = (id: string | null | undefined) => gymById(id)?.ic || 'pin';
/** the gym a date trains at: today's override, else its weekday's, else the first gym */
export const gymFor = (d: DateKey): string => {
  const g = store.cfg.gym[d] || store.cfg.days?.[dow(d)]?.g;
  return gymById(g) ? (g as string) : gyms()[0]?.id;
};
export const dayMode = (d: DateKey) => (store.cfg.days?.[dow(d)]?.s === 'pref' ? 'pref' : 'rest');

/* ---------- sessions ---------- */
// sessions done before the app (no logs; they only set the queue and the rest-day rule)
const SEED: Session[] = [
  {id: 'th1', tpl: 'UA', date: '2026-12-15', gym: 'work', done: true, log: {}, blk: 'm4', micro: 9},
  {id: 'th2', tpl: 'LA', date: '2026-12-16', gym: 'work', done: true, log: {}, blk: 'm4', micro: 9},
];
const finished = $derived(
  [...(store.cfg.legacy ? SEED : []), ...Object.values(store.sess)]
    .filter((s) => s.done)
    // same-day workouts in the order they finished, so every device agrees
    .sort((a, b) =>
      a.date !== b.date ? (a.date < b.date ? -1 : 1) : (a.finished ?? 0) - (b.finished ?? 0) || (a.id < b.id ? -1 : 1),
    ),
);
/** finished sessions, oldest first */
export const doneList = (): Session[] => finished;
/** a workout is already finished on this date: one a day, the next waits for tomorrow */
export const trainedOn = (d: DateKey) => doneList().some((s) => s.date === d);
export function nextTpl(): TemplateId {
  const d = doneList();
  if (!d.length) return 'UA';
  return ORDER[(ORDER.indexOf(d[d.length - 1].tpl) + 1) % 4];
}
export const loggedSets = (s: Session, i: number) => (s.log[s.tpl + ':' + i] || []).filter(Boolean).length;
export const totalLogged = (s: Pick<Session, 'log'>) => Object.values(s.log).flat().filter(Boolean).length;
const hasLoggedSets = (s: Session) => Object.values(s.log || {}).some((x) => Array.isArray(x) && x.some(Boolean));
/** a started session is live if it is today's or has sets logged; one opened on an earlier day and never logged is ignored */
export const liveSession = (): Session | undefined =>
  Object.values(store.sess).find(
    (s) => !s.done && s.started && (s.date === today() || (s.date < today() && hasLoggedSets(s))),
  );
