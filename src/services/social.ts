/* Friends and sharing in Firestore, beside the account's own documents. firestore.rules decides who reads what:
   share/<uid>                     {j: JSON of the shared profile}: the owner and their friends read it
   share/<uid>/friends/<friendUid> {name, since}: who may read; added on accepting a request, either side removes
   share/<uid>/requests/<from>     {name, handle, at}: a friend request to <uid>; the two of them read and remove it
   share/<uid>/cheers/<from>_<id>  {from, name, session, label, at}: a friend's cheer on a workout; only the owner reads
   share/<uid>/blocked/<who>       {at}: accounts the owner declined; their requests are refused
   handles/<handle>                {uid, name}: a username, read one at a time by its exact name, never listed; name repeats
                                   the username (older ones hold the name their owner chose before)
   handleOf/<uid>                  {handle}: the one username an account holds, only it reads it */
import {isDateKey} from '../lib/dates.ts';
import {errorCode, reportUnlessConnectionError, within} from '../lib/errors.ts';
import {badges, levelOf, multiplierFor, POINTS, STREAK_MAX_WEEKS, WEEK_TARGET} from '../model/points.svelte.ts';
import type {Config} from '../model/types.ts';
import {signedInBackend} from './cloud.svelte.ts';
import type {SyncBackend} from './backend.ts';

/** what friends see: activity only, never loads, reps or RIR */
export interface SharedProfile {
  name: string;
  level: number;
  xp: number;
  streak: number;
  best: number;
  week: {monday: string; done: number; target: number};
  /** XP earned in `week`: older builds rank their board by it */
  weekXp: number;
  /** the finished weeks since the last missed one, before `week`, newest last: h = on target, k = kept
      (app/friendsWeek.ts; profiles from older builds have none) */
  weeks?: string;
  recent: {id: string; date: string; label: string; sets: number; minutes: number | null}[];
  badges: string[];
  /** the username, also in name (profiles shared before usernames have none) */
  handle?: string;
}
export interface Friend {
  uid: string;
  name: string;
}
/** someone behind a username: the username is the name they go by */
export interface Person {
  uid: string;
  handle: string;
}
/** a friend request received */
export interface FriendRequest extends Person {
  at: number;
}
export interface Cheer {
  from: string;
  name: string;
  session: string;
  label: string;
  at: number;
}

// firestore.rules checks the same pattern and refuses the same reserved names
export const HANDLE_MIN = 3;
export const HANDLE_MAX = 20;
const HANDLE_PATTERN = /^[a-z][a-z0-9_]{2,19}$/;
/** usernames that would pass for the app itself: nobody may take them */
const RESERVED_HANDLES = ['forma', 'liftforma', 'admin', 'support', 'official'];
/** a freely chosen name (older friends, cheers) holding one of them; firestore.rules has the same check */
export const passesForTheApp = (name: string) => /forma|admin|support|official/i.test(name);
export const reservedHandle = (handle: string) => RESERVED_HANDLES.includes(handle);
export const validHandle = (handle: string) => HANDLE_PATTERN.test(handle) && !reservedHandle(handle);
/** what was typed as a username: lower case, no @, only letters, digits and _ */
export const normalizeHandle = (typed: string) =>
  typed
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, HANDLE_MAX);

type Documents = Pick<
  SyncBackend,
  'setDocument' | 'rewriteDocument' | 'getDocument' | 'listDocuments' | 'deleteDocument' | 'writeBatch'
>;
const DAY_MS = 864e5;
/** a document the rules refuse to show reads as missing; any other failure (no connection) rejects */
const nullWhenRefused = (error: unknown) => {
  if (errorCode(error) === 'permission-denied') return null;
  throw error;
};
function signedIn(): {backend: Documents; uid: string} {
  const sync = signedInBackend(),
    uid = sync?.currentUser?.uid;
  if (!sync || !uid) throw new Error('Sign in to use friends');
  return {
    uid,
    backend: {
      setDocument: (path, value) => within(sync.setDocument(path, value)),
      rewriteDocument: (path, sourcePath, rewrite) => within(sync.rewriteDocument(path, sourcePath, rewrite)),
      getDocument: (path) => within(sync.getDocument(path)),
      listDocuments: (path, newestFirst) => within(sync.listDocuments(path, newestFirst)),
      deleteDocument: (path) => within(sync.deleteDocument(path)),
      writeBatch: (writes) => within(sync.writeBatch(writes)),
    },
  };
}
/** Publishes your profile, unless the account's settings say sharing is off (another device turned it off): then only
    with `sharingTurnedOnHere`. */
export async function publishProfile(profile: SharedProfile, sharingTurnedOnHere: () => boolean) {
  const {backend, uid} = signedIn();
  await backend.rewriteDocument('share/' + uid, `data/users/${uid}/cfg`, (settings) =>
    sharingTurnedOnHere() || accountShares(settings) ? {set: {j: JSON.stringify(profile)}} : 'keep',
  );
}
function accountShares(settings: unknown): boolean {
  const json = (settings as {j?: unknown} | null)?.j;
  return isText(json) && !!(JSON.parse(json) as Partial<Config> | null)?.share?.on;
}
export async function unpublishProfile() {
  const {backend, uid} = signedIn();
  await backend.deleteDocument('share/' + uid);
}
const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isText = (x: unknown): x is string => typeof x === 'string';
/** a whole number from lowest to highest */
const clampWhole = (x: number, lowest: number, highest: number) => Math.min(highest, Math.max(lowest, Math.round(x)));
/** far more than any planned workout holds: a shared count past it is made up */
const MAX_SETS_PER_WORKOUT = 100;
/** a year of weeks at most (app/friendsWeek.ts MAX_SHARED_WEEKS) */
const SHARED_WEEKS = /^[hk]{0,52}$/;
/** far past any real XP (a workout earns a few hundred), best streak (weeks) and workout name */
const MAX_SHARED_XP = 10_000_000;
const MAX_SHARED_STREAK = 2000;
const MAX_LABEL_LENGTH = 40;
/** workouts a friend's profile lists (the app shares its last 5) */
const MAX_RECENT_SHARED = 5;
/** the most XP one day's workout can earn: every set, finishing, every set done, the week's target, a block's end and a comeback,
    at the top streak bonus (one workout a day) */
const MAX_XP_PER_WORKOUT = Math.round(
  (MAX_SETS_PER_WORKOUT * POINTS.set + POINTS.finish + POINTS.allSets + POINTS.week + POINTS.block + POINTS.comeback) *
    multiplierFor(STREAK_MAX_WEEKS),
);
/** A shared profile as another account wrote it: null unless every field has the shape the screens read. The rules
    can't check what's inside, so what can't be true is cut back to what can: the level is the XP's, the streak no
    longer than the best, a week's XP no more than its workouts could earn, and each workout and badge listed once
    (the screens key them). */
export function parseProfile(json: string): SharedProfile | null {
  let p: Partial<SharedProfile>;
  try {
    p = JSON.parse(json);
  } catch {
    return null;
  }
  const fine =
    !!p &&
    isText(p.name) &&
    [p.level, p.xp, p.streak, p.best, p.weekXp].every(isNumber) &&
    !!p.week &&
    isDateKey(p.week.monday) &&
    isNumber(p.week.done) &&
    isNumber(p.week.target) &&
    Array.isArray(p.recent) &&
    p.recent.every(
      (w) =>
        !!w &&
        isText(w.id) &&
        isDateKey(w.date) &&
        isText(w.label) &&
        isNumber(w.sets) &&
        (w.minutes === null || isNumber(w.minutes)),
    ) &&
    Array.isArray(p.badges) &&
    p.badges.every(isText) &&
    (p.handle === undefined || isText(p.handle));
  if (!fine) return null;
  const shared = p as SharedProfile,
    xp = clampWhole(shared.xp, 0, MAX_SHARED_XP),
    best = clampWhole(shared.best, 0, MAX_SHARED_STREAK),
    workoutsThisWeek = clampWhole(shared.week.done, 0, 7);
  return {
    ...shared,
    xp,
    level: levelOf(xp),
    best,
    streak: clampWhole(shared.streak, 0, best),
    week: {
      monday: shared.week.monday,
      done: workoutsThisWeek,
      target: clampWhole(shared.week.target, 0, WEEK_TARGET),
    },
    weeks: isText(shared.weeks) && SHARED_WEEKS.test(shared.weeks) ? shared.weeks : undefined,
    weekXp: clampWhole(shared.weekXp, 0, Math.min(xp, workoutsThisWeek * MAX_XP_PER_WORKOUT)),
    recent: shared.recent
      .filter((w, i) => shared.recent.findIndex((other) => other.id === w.id) === i)
      .slice(0, MAX_RECENT_SHARED)
      .map((w) => ({
        ...w,
        label: w.label.slice(0, MAX_LABEL_LENGTH),
        sets: clampWhole(w.sets, 0, MAX_SETS_PER_WORKOUT),
        minutes: w.minutes === null ? null : clampWhole(w.minutes, 1, 24 * 60),
      })),
    badges: badges()
      .map((b) => b.id)
      .filter((id) => shared.badges.includes(id)),
  };
}
/** A friend's profile; null while they don't share (or the rules refuse it, or it is malformed). Rejects when the
    server can't be reached: that says nothing about their sharing. */
export async function readProfile(friendUid: string): Promise<SharedProfile | null> {
  const {backend} = signedIn();
  const raw = (await backend.getDocument('share/' + friendUid).catch(nullWhenRefused)) as {j?: unknown} | null;
  return isText(raw?.j) ? parseProfile(raw.j) : null;
}

/** who has this username; null when nobody does */
export async function lookUpHandle(handle: string): Promise<Person | null> {
  const {backend} = signedIn();
  const found = (await backend.getDocument('handles/' + handle)) as {uid?: string} | null;
  return found?.uid ? {uid: found.uid, handle} : null;
}
/** Older usernames also hold the name their owner chose before, readable by anyone who looks the username up: it
    becomes the username. */
export async function tidyHandleName(handle: string) {
  const {backend, uid} = signedIn();
  const held = (await backend.getDocument('handles/' + handle)) as {uid?: unknown; name?: unknown} | null;
  if (held?.uid === uid && held.name !== handle) await backend.setDocument('handles/' + handle, {uid, name: handle});
}
export class HandleTaken extends Error {}
/** the username this account holds, as the server has it (another device may have changed it) */
export async function heldHandle(): Promise<string> {
  const {backend, uid} = signedIn();
  const held = (await backend.getDocument('handleOf/' + uid)) as {handle?: unknown} | null;
  return isText(held?.handle) ? held.handle : '';
}
/** Takes a username and lets the old one go, in one batch: an account holds one. HandleTaken when someone else has it. */
export async function claimHandle(handle: string, previous?: string) {
  const {backend, uid} = signedIn();
  if (!validHandle(handle)) throw new Error('Not a username: ' + handle);
  const holder = await lookUpHandle(handle);
  if (holder && holder.uid !== uid) throw new HandleTaken(handle);
  // whatever this account holds now goes, even one another device took
  const old = [...new Set([previous, await heldHandle()])].filter((h): h is string => !!h && h !== handle),
    stillMine = await Promise.all(old.map(async (h) => (await lookUpHandle(h))?.uid === uid));
  try {
    await backend.writeBatch([
      {path: 'handles/' + handle, set: {uid, name: handle}},
      {path: 'handleOf/' + uid, set: {handle}},
      ...old.filter((_, i) => stillMine[i]).map((h) => ({path: 'handles/' + h, delete: true as const})),
    ]);
  } catch (e) {
    // taken a moment ago by someone else: the rules refuse writing over another account's username
    if (errorCode(e) === 'permission-denied' && (await lookUpHandle(handle))?.uid !== uid)
      throw new HandleTaken(handle);
    throw e;
  }
}

/** a request is good for this long; an older one can no longer make you friends (firestore.rules) */
const REQUEST_DAYS = 30;
/** Asks someone to be friends (or asks again) under your username, with the name stored on it (the rules check both
    match). Refused (permission-denied) while they don't share or have declined you. Asking someone you declined
    lets their requests through again. */
export async function sendRequest(to: string, handle: string) {
  const {backend, uid} = signedIn();
  if (to === uid) throw new Error('That’s you');
  const mine = (await backend.getDocument('handles/' + handle)) as {uid?: string; name?: string} | null;
  if (mine?.uid !== uid) throw new Error('Not your username: ' + handle);
  await backend.deleteDocument(`share/${uid}/blocked/${to}`);
  await backend.setDocument(`share/${to}/requests/${uid}`, {name: String(mine.name), handle, at: Date.now()});
}
/** their request to you, if one waits */
export async function requestFrom(them: string): Promise<FriendRequest | null> {
  const {backend, uid} = signedIn();
  const r = (await backend.getDocument(`share/${uid}/requests/${them}`)) as {handle?: unknown; at?: unknown} | null;
  return r && Number(r.at) >= Date.now() - REQUEST_DAYS * DAY_MS
    ? {uid: them, handle: String(r.handle ?? ''), at: Number(r.at)}
    : null;
}
/** whether a request you sent is still waiting; one too old to accept is taken back */
export async function requestWaiting(to: string): Promise<boolean> {
  const {backend, uid} = signedIn(),
    path = `share/${to}/requests/${uid}`,
    sent = (await backend.getDocument(path)) as {at?: unknown} | null;
  if (!sent) return false;
  if (Number(sent.at) >= Date.now() - REQUEST_DAYS * DAY_MS) return true;
  await backend.deleteDocument(path);
  return false;
}
export async function cancelRequest(to: string) {
  const {backend, uid} = signedIn();
  await backend.deleteDocument(`share/${to}/requests/${uid}`);
}
/** requests received, oldest first; expired ones are cleared */
export async function listRequests(): Promise<FriendRequest[]> {
  const {backend, uid} = signedIn(),
    oldest = Date.now() - REQUEST_DAYS * DAY_MS;
  const all = (await backend.listDocuments(`share/${uid}/requests`)).map((d) => {
    const r = d.data() as {handle?: unknown; at?: unknown};
    return {uid: d.id, handle: String(r.handle ?? ''), at: Number(r.at) || 0};
  });
  all
    .filter((r) => r.at < oldest)
    // still expired next time if this fails: cleared then
    .forEach((r) =>
      backend
        .deleteDocument(`share/${uid}/requests/${r.uid}`)
        .catch((error: unknown) => reportUnlessConnectionError('Could not clear an expired friend request', error)),
    );
  return all.filter((r) => r.at >= oldest).sort((a, b) => a.at - b.at);
}
/** Each side may then read the other: their list (the rules check their request to you) and your own, and the
    requests between you go, all in one batch (a cancel in between can't leave one side half added). A side already
    there (friends before) is left as it is. */
export async function acceptRequest(from: Person, myName: string) {
  const {backend, uid} = signedIn(),
    since = Date.now(),
    theirs = `share/${from.uid}/friends/${uid}`,
    mine = `share/${uid}/friends/${from.uid}`,
    [hasTheirs, hasMine] = await Promise.all([backend.getDocument(theirs), backend.getDocument(mine)]);
  await backend.writeBatch([
    ...(hasTheirs ? [] : [{path: theirs, set: {name: myName, since}}]),
    ...(hasMine ? [] : [{path: mine, set: {name: from.handle, since}}]),
    // theirs to you, and yours to them if you both asked: neither may bring a removed friend back later
    {path: `share/${uid}/requests/${from.uid}`, delete: true},
    {path: `share/${from.uid}/requests/${uid}`, delete: true},
  ]);
}
/** Their request goes, and they can't send another until you ask them. They aren't told. */
export async function declineRequest(from: string) {
  const {backend, uid} = signedIn();
  await backend.writeBatch([
    {path: `share/${uid}/requests/${from}`, delete: true},
    {path: `share/${uid}/blocked/${from}`, set: {at: Date.now()}},
  ]);
}
export async function listFriends(): Promise<Friend[]> {
  const {backend, uid} = signedIn();
  return (await backend.listDocuments(`share/${uid}/friends`)).map((d) => ({
    uid: d.id,
    name: String((d.data() as {name?: unknown}).name ?? ''),
  }));
}
/** Both sides go, any request between you and their cheers (on these workouts), in one batch: coming back takes a new
    request. */
export async function removeFriend(friendUid: string, cheeredSessions: string[]) {
  const {backend, uid} = signedIn();
  await backend.writeBatch([
    {path: `share/${uid}/friends/${friendUid}`, delete: true},
    {path: `share/${friendUid}/friends/${uid}`, delete: true},
    {path: `share/${uid}/requests/${friendUid}`, delete: true},
    {path: `share/${friendUid}/requests/${uid}`, delete: true},
    ...cheeredSessions.map((session) => ({path: cheerPath(uid, friendUid, session), delete: true as const})),
  ]);
}

const cheerPath = (to: string, from: string, session: string) => `share/${to}/cheers/${from}_${session}`;
export async function removeCheer(cheer: Cheer) {
  const {backend, uid} = signedIn();
  await backend.deleteDocument(cheerPath(uid, cheer.from, cheer.session));
}
export async function sendCheer(friendUid: string, session: string, label: string, myName: string) {
  const {backend, uid} = signedIn();
  await backend.setDocument(cheerPath(friendUid, uid, session), {
    from: uid,
    name: myName,
    session,
    // the rules' limit; workout names are far shorter
    label: label.slice(0, MAX_LABEL_LENGTH),
    at: Date.now(),
  });
}
/** Whether you are still in the friend's list (the rules let a friend read their own entry there, so a refusal is
    never an answer). Rejects when the server can't be reached. */
export async function stillFriendOf(friendUid: string): Promise<boolean> {
  const {backend, uid} = signedIn();
  return !!(await backend.getDocument(`share/${friendUid}/friends/${uid}`));
}
const CHEERS_KEPT_DAYS = 30;
/** cheers read at a time: the screens show far fewer */
const CHEERS_READ = 50;
/** The newest cheers received, newest first. A time ahead of this clock reads as now; cheers older than a month are
    cleared. */
export async function listCheers(): Promise<Cheer[]> {
  const {backend, uid} = signedIn(),
    now = Date.now(),
    docs = await backend.listDocuments(`share/${uid}/cheers`, {byField: 'at', maxDocuments: CHEERS_READ}),
    old = docs.filter((d) => (d.data() as Cheer).at < now - CHEERS_KEPT_DAYS * DAY_MS);
  // still old next time if this fails: cleared then
  old.forEach((d) =>
    backend
      .deleteDocument(`share/${uid}/cheers/${d.id}`)
      .catch((error: unknown) => reportUnlessConnectionError('Could not clear an old cheer', error)),
  );
  return docs
    .filter((d) => !old.includes(d))
    .map((d) => {
      const cheer = d.data() as Cheer;
      return {...cheer, at: Math.min(cheer.at, now)};
    })
    .sort((a, b) => b.at - a.at);
}
