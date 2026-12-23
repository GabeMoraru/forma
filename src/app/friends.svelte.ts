/* Sharing with friends: the shared profile and keeping it published, your username, friend requests, friends and their
   progress, and cheers.
   Device-only saves (no sign-in) have none of it. Data access is services/social.ts. */
import {untrack} from 'svelte';
import {today} from '../lib/clock.svelte.ts';
import {add, monday} from '../lib/dates.ts';
import {errorCode, isConnectionError, isTimeout, reportUnlessConnectionError} from '../lib/errors.ts';
import {muscleSets, totalSets} from '../model/muscles.ts';
import {workoutName} from '../model/plan.svelte.ts';
import {badges, points, sessionPoints, weeks} from '../model/points.svelte.ts';
import {
  doneList,
  isUnreadableSession,
  saveCfg,
  sharingSwitchUnsent,
  store,
  totalLogged,
  workoutMinutes,
} from '../model/store.svelte.ts';
import type {SentRequest} from '../model/types.ts';
import {authState} from '../services/cloud.svelte.ts';
import * as social from '../services/social.ts';
import type {Cheer, FriendRequest, Person, SharedProfile} from '../services/social.ts';
import {latestWorkout, reachedTarget, weeksSinceMissed, weeksTogether} from './friendsWeek.ts';
import {OFFLINE_MESSAGE, THATS_YOU_MESSAGE} from './messages.ts';
import {ui} from './ui.svelte.ts';

// the screens take these from here, not from services/
export type {Cheer, FriendRequest, Person, SharedProfile};

const NAME_MAX = 24;
export const canShare = () => authState.signedIn;
export const sharing = () => authState.signedIn && !!store.cfg.share?.on;
/** the name friends see: your username. Before you pick one, the name an older save chose or your Google first name
    (capped: the rules refuse names past 40 characters) */
export const shareName = () =>
  myHandle() || (store.cfg.share?.name || authState.firstName || 'Friend').slice(0, NAME_MAX);
/* A friends action (switch, add, cancel, cheer…) resolves to '' when it worked, else a short message the sheet shows
   by the control that was tapped. */
/** the message with no connection (friends need the server), else '' */
const offlineProblem = () => (navigator.onLine ? '' : OFFLINE_MESSAGE);

/** what friends see: activity only, never loads, reps or RIR */
const profile = $derived.by((): SharedProfile => {
  const p = points(),
    week = monday(today());
  let weekXp = 0;
  const recent = doneList()
    .filter((s) => totalLogged(s))
    .slice(-5)
    .reverse()
    .map((s) => ({
      id: s.id,
      date: s.date,
      label: workoutName(s),
      sets: totalSets(muscleSets([s])),
      minutes: workoutMinutes(s),
    }));
  doneList().forEach((s) => {
    if (monday(s.date) === week) weekXp += sessionPoints(s.id)?.total ?? 0;
  });
  return {
    name: shareName(),
    level: p.level,
    xp: p.xp,
    streak: p.streak,
    best: p.best,
    week: {monday: week, done: p.week.done, target: p.week.excused && p.week.target},
    weekXp,
    weeks: weeksSinceMissed(weeks()),
    recent,
    badges: badges()
      .filter((b) => b.earned)
      .map((b) => b.id),
    handle: myHandle() || undefined,
  };
});
export const sharedProfile = (): SharedProfile => profile;

// published only when it changed, a moment after the last change (a finish changes several things at once)
let published = '';
let publishTimer: ReturnType<typeof setTimeout> | undefined;
// while the switch is turning sharing on or off, it alone writes the profile
let switchingSharing = false;
/** Keeps the shared profile current while sharing (App effect). */
export function keepPublished(next: SharedProfile) {
  const json = JSON.stringify(next);
  if (json === published) return;
  clearTimeout(publishTimer);
  publishTimer = setTimeout(() => {
    // offline: once back (publishLatest)
    if (switchingSharing || !sharing() || !navigator.onLine) return;
    social.publishProfile(next, sharingSwitchUnsent).then(
      () => {
        published = json;
        friends.publishFailed = false;
      },
      // refused: Friends says so by the switch (no connection: tried again once back)
      (e) => {
        if (!isConnectionError(e)) friends.publishFailed = true;
      },
    );
  }, 600);
}

/** Back online or in front: what couldn't be published goes now. */
function publishLatest() {
  if (sharing() && document.visibilityState === 'visible') keepPublished(profile);
}

/** Turns sharing on or off; off takes the profile down at once. */
export async function setSharing(on: boolean): Promise<string> {
  if (offlineProblem()) return offlineProblem();
  clearTimeout(publishTimer);
  switchingSharing = true;
  try {
    if (on) {
      const first = profile;
      await social.publishProfile(first, () => true);
      published = JSON.stringify(first);
    } else {
      await social.unpublishProfile();
      published = '';
    }
  } catch {
    // a write that timed out may still land: queue its undo after it
    if (on)
      social
        .unpublishProfile()
        .catch((error: unknown) => reportUnlessConnectionError('Could not undo publishing the profile', error));
    else {
      published = '';
      keepPublished(profile);
    }
    return on ? 'Couldn’t turn on sharing. Try again.' : 'Couldn’t stop sharing. Try again.';
  } finally {
    switchingSharing = false;
  }
  // only now: a snapshot from the server may have replaced store.cfg while the write was out
  const share = {...store.cfg.share};
  if (on) share.on = 1;
  else delete share.on;
  store.cfg.share = share;
  saveCfg();
  return '';
}

/* ---------- friends ---------- */
export interface FriendView {
  uid: string;
  name: string;
  /** null: not sharing right now (or not read: profileUnreadable) */
  profile: SharedProfile | null;
  /** their profile could not be read (no connection): no word on their sharing */
  profileUnreadable: boolean;
}
export const friends = $state({
  list: [] as FriendView[],
  loaded: false,
  loading: false,
  failed: false,
  /** the server refused the latest update of your shared profile: what friends see is out of date */
  publishFailed: false,
});
// the lists belong to one account
let listsOf: string | null = null;
function forThisAccount() {
  if (listsOf === authState.uid) return;
  listsOf = authState.uid;
  friends.list = [];
  friends.loaded = false;
  friendsLoadedAt = 0;
  cheers.list = [];
  requests.incoming = [];
  friends.publishFailed = false;
  handleNameTidied = false;
}
// "<uid> <username>" a lookup showed belongs to that friend (this visit)
const verifiedHandles: Record<string, true> = {};
/** The name a friend goes by: the username their profile names once a lookup shows it is theirs (a profile is
    written by its owner, who could name anyone), else the name on your list. */
async function friendName(friend: social.Friend, profile: SharedProfile | null): Promise<string> {
  // undefined: no answer (no connection), checked again next load
  const holderOf = async (handle: string) => {
    const key = friend.uid + ' ' + handle;
    if (verifiedHandles[key]) return friend.uid;
    const holder = await social.lookUpHandle(handle).then(
      (person) => person?.uid ?? null,
      () => undefined,
    );
    if (holder === friend.uid) verifiedHandles[key] = true;
    return holder;
  };
  const claimed = profile?.handle;
  if (claimed && social.validHandle(claimed) && (await holderOf(claimed)) === friend.uid) return claimed;
  // a friend who accepted you wrote the name on your list themself: not someone else's username
  if (social.validHandle(friend.name)) {
    const holder = await holderOf(friend.name);
    if (holder && holder !== friend.uid) return UNKNOWN_FRIEND;
  }
  return unverifiedName(friend.name);
}
const UNKNOWN_FRIEND = 'Friend';
/** a name its owner chose freely (from before usernames), unless it would pass for the app */
const unverifiedName = (name: string) =>
  social.passesForTheApp(name) ? UNKNOWN_FRIEND : name.slice(0, NAME_MAX) || UNKNOWN_FRIEND;
let loadInProgress: Promise<void> | undefined;
let friendsLoadedAt = 0;
/** Loads your friends and their profiles; a call while one is loading waits for that one. */
export function loadFriends(): Promise<void> {
  if (!sharing()) return Promise.resolve();
  loadInProgress ??= readFriends().finally(() => (loadInProgress = undefined));
  return loadInProgress;
}
async function readFriends() {
  forThisAccount();
  const startedAt = Date.now();
  friends.loading = true;
  try {
    const list = await social.listFriends();
    // each friend on their own: one profile that can't be read leaves the rest of the board
    friends.list = await Promise.all(
      list.map(async (f): Promise<FriendView> => {
        try {
          const p = await social.readProfile(f.uid);
          return {uid: f.uid, name: await friendName(f, p), profile: p, profileUnreadable: false};
        } catch (error) {
          reportUnlessConnectionError('Could not read a friend’s profile', error);
          return {uid: f.uid, name: unverifiedName(f.name), profile: null, profileUnreadable: true};
        }
      }),
    );
    friends.loaded = true;
    friendsLoadedAt = startedAt;
    friends.failed = false;
  } catch (error) {
    // the sheet offers Try again
    reportUnlessConnectionError('Could not load friends', error);
    friends.failed = true;
  } finally {
    friends.loading = false;
  }
}
/** a friend's share is from this week (a profile only updates while its owner opens the app) */
export const sharedThisWeek = (p: SharedProfile | null) => !!p && p.week.monday === monday(today());
/** a friend's streak as far as their last share tells: gone once a whole week passed without a share */
export const streakOf = (p: SharedProfile | null) => {
  const week = monday(today());
  // (a friend east of here can be a week ahead)
  return p && p.week.monday >= add(week, -7) && p.week.monday <= add(week, 7) ? p.streak : 0;
};
/** weeks in a row you and a friend both reached your targets */
export const weeksWith = (p: SharedProfile | null) => weeksTogether(profile, p, monday(today()));
/** The friends who reached this week's target like you did, each told once a week (Friends shows the moment), the most
    weeks together first. */
export function takeFinishedTogether(): FriendView[] {
  const week = monday(today());
  if (!ui.serverData || !reachedTarget(profile, week)) return [];
  const last = store.cfg.finishedTogether,
    celebrated = last?.monday === week ? last.friends : [],
    fresh = friends.list.filter((f) => !celebrated.includes(f.uid) && reachedTarget(f.profile, week));
  if (!fresh.length) return [];
  store.cfg.finishedTogether = {monday: week, friends: [...celebrated, ...fresh.map((f) => f.uid)]};
  saveCfg();
  return fresh.sort((a, b) => weeksWith(b.profile) - weeksWith(a.profile));
}

export async function removeFriend(uid: string): Promise<string> {
  if (offlineProblem()) return offlineProblem();
  try {
    await social.removeFriend(
      uid,
      cheers.list.filter((c) => c.from === uid).map((c) => c.session),
    );
    cheers.list = cheers.list.filter((c) => c.from !== uid);
    friends.list = friends.list.filter((f) => f.uid !== uid);
    return '';
  } catch {
    return 'Couldn’t remove. Try again.';
  }
}

/* ---------- your username ---------- */
export const myHandle = () => store.cfg.share?.handle ?? '';
export const normalizeHandle = social.normalizeHandle;
/** why a typed username can't be one, or '' when it can */
export function handleProblem(handle: string) {
  if (handle.length < social.HANDLE_MIN) return `At least ${social.HANDLE_MIN} characters`;
  if (!/^[a-z]/.test(handle)) return 'Start with a letter';
  if (social.reservedHandle(handle)) return 'Not available';
  return social.validHandle(handle) ? '' : 'Letters, numbers and _ only';
}
export type HandleCheck = 'mine' | 'free' | 'taken' | 'failed';
export async function checkHandle(handle: string): Promise<HandleCheck> {
  try {
    const holder = await social.lookUpHandle(handle);
    return !holder ? 'free' : holder.uid === authState.uid ? 'mine' : 'taken';
  } catch {
    return 'failed';
  }
}
/** a free username made from your name (with digits when that one is taken); '' when none could be checked */
export async function suggestHandle(): Promise<string> {
  let base = normalizeHandle(shareName()).replace(/^[^a-z]+/, '');
  if (base.length < social.HANDLE_MIN || social.reservedHandle(base)) base = 'lifter';
  base = base.slice(0, social.HANDLE_MAX - 3);
  for (let attempt = 0; attempt < 4; attempt++) {
    const tryHandle = attempt ? base + (10 + Math.floor(Math.random() * 990)) : base,
      check = await checkHandle(tryHandle);
    if (check === 'failed') return '';
    if (check !== 'taken') return tryHandle;
  }
  return '';
}
/** Takes a username, letting the old one go. The message says why not, '' when it worked. */
export async function setHandle(handle: string): Promise<string> {
  if (handle === myHandle()) return '';
  const problem = handleProblem(handle);
  if (problem) return problem;
  if (!navigator.onLine) return OFFLINE_MESSAGE;
  try {
    await social.claimHandle(handle, myHandle() || undefined);
  } catch (e) {
    if (e instanceof social.HandleTaken) return 'Taken. Try another.';
    // a slow batch may still have landed (it is all or nothing): then the username is yours
    const holder = await social.lookUpHandle(handle).catch(() => null);
    if (holder?.uid !== authState.uid) return 'Couldn’t save. Try again.';
  }
  store.cfg.share = {...store.cfg.share, handle};
  saveCfg();
  // requests still waiting carry the old username, which is free now: they are sent again under the new one
  // (one that fails, refused or offline, still waits under the old username: checkRequests settles it)
  sentRequests().forEach((p) =>
    social
      .sendRequest(p.uid, handle)
      .catch((error: unknown) => reportUnlessConnectionError('Could not resend a friend request', error)),
  );
  return '';
}
/** Hands an invitation with your username to the share sheet, or copies it where there is none. */
export async function sendInvitation(): Promise<'shared' | 'copied' | {problem: string}> {
  const handle = myHandle(),
    text = `Train with me on Forma. Add me: @${handle}`,
    url = profileLink(handle);
  if (navigator.share)
    try {
      await navigator.share({title: 'Forma', text, url});
      return 'shared';
    } catch (error) {
      // the share sheet was closed; one that couldn't open leaves copying
      if ((error as Error).name === 'AbortError') return 'shared';
    }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    return 'copied';
  } catch {
    return {problem: `Couldn’t share. Tell them your username: @${handle}`};
  }
}

/* A username link (#u=<handle>) opens Friends with that username looked up. It opens in Safari (iOS never hands
   links to a Home Screen app), which is where someone new starts anyway. */
const profileLink = (handle: string) => `${location.origin}/#u=${handle}`;
const LINKED_KEY = 'formaFind';
/** keeps a username from an opened link (#u=) until Friends shows it */
export function takeLinkedHandle() {
  const match = /^#u=([A-Za-z0-9_]+)/.exec(location.hash);
  if (!match) return;
  try {
    sessionStorage.setItem(LINKED_KEY, normalizeHandle(match[1]));
  } catch {
    // no storage: the link just opens the app
  }
  history.replaceState(null, '', location.pathname + location.search);
}
/** whether a linked username waits to be shown */
export const linkedHandleWaiting = () => {
  try {
    return !!sessionStorage.getItem(LINKED_KEY);
  } catch {
    return false;
  }
};
/** the linked username, once (Friends' search starts with it) */
export function takeLinkedHandleOnce(): string {
  try {
    const handle = sessionStorage.getItem(LINKED_KEY) ?? '';
    sessionStorage.removeItem(LINKED_KEY);
    return handle;
  } catch {
    return '';
  }
}

/* ---------- friend requests ---------- */
export const requests = $state({incoming: [] as FriendRequest[]});
/** requests sent that may still wait, newest first */
export const sentRequests = () => store.cfg.share?.sent ?? [];
function keepSent(sent: SentRequest[]) {
  store.cfg.share = {...store.cfg.share, sent};
  if (!sent.length) delete store.cfg.share.sent;
  saveCfg();
}
function forgetSent(uid: string) {
  if (sentRequests().some((p) => p.uid === uid)) keepSent(sentRequests().filter((p) => p.uid !== uid));
}
/** requests waiting for you: a dot on the level ring and a line on the Friends row */
export const waitingRequests = () => (sharing() ? requests.incoming.length : 0);
// an older username's stored name is made the username once a visit
let handleNameTidied = false;
/** Loads requests received (the level ring's dot shows them) and settles the ones you sent: accepted (they join the
    board) or gone. What it
    saves waits for the server's copy of the settings (ui.serverData): a cached copy saved over it would undo newer
    changes. */
export async function checkRequests() {
  if (!sharing()) return;
  forThisAccount();
  try {
    requests.incoming = await social.listRequests();
    // the username as the server has it: another device may have changed it
    const held = await social.heldHandle();
    if (held && held !== myHandle() && ui.serverData) {
      store.cfg.share = {...store.cfg.share, handle: held};
      saveCfg();
    }
    if (held && !handleNameTidied) {
      handleNameTidied = true;
      social
        .tidyHandleName(held)
        .catch((error: unknown) => reportUnlessConnectionError('Could not tidy the username’s name', error));
    }
  } catch (error) {
    // checked again when the app comes back to the front
    reportUnlessConnectionError('Could not check friend requests', error);
    return;
  }
  let accepted = false;
  // settling sent requests saves them: checked again next time
  if (ui.serverData)
    await Promise.all(
      sentRequests().map(async (p) => {
        try {
          if (await social.stillFriendOf(p.uid)) {
            accepted = true;
            forgetSent(p.uid);
          } else if (!(await social.requestWaiting(p.uid))) forgetSent(p.uid);
        } catch (error) {
          // checked again next time
          reportUnlessConnectionError('Could not settle a sent friend request', error);
        }
      }),
    );
  if (accepted) loadFriends();
}
export type PersonLookup = {ok: true; person: Person} | {ok: false; message: string};
/** who a typed username belongs to */
export async function findPerson(typed: string): Promise<PersonLookup> {
  const handle = normalizeHandle(typed);
  if (handleProblem(handle)) return {ok: false, message: 'Not a username'};
  if (handle === myHandle()) return {ok: false, message: THATS_YOU_MESSAGE};
  // short: it shows under the search field
  if (!navigator.onLine) return {ok: false, message: 'You’re offline'};
  let person: Person | null;
  try {
    person = await social.lookUpHandle(handle);
  } catch {
    return {ok: false, message: 'Couldn’t look. Try again.'};
  }
  if (!person) return {ok: false, message: 'No one has that username.'};
  if (person.uid === authState.uid) return {ok: false, message: THATS_YOU_MESSAGE};
  return {ok: true, person};
}
/** where you stand with someone: friends, they asked you, you asked them, or neither */
export const standingWith = (uid: string) =>
  friends.list.some((f) => f.uid === uid)
    ? 'friend'
    : requests.incoming.some((r) => r.uid === uid)
      ? 'asked'
      : sentRequests().some((p) => p.uid === uid)
        ? 'sent'
        : 'new';
/** Asks them to be friends; when they already asked you, accepts instead ('friends'); 'already' when you are. */
export async function requestFriend(person: Person): Promise<'sent' | 'friends' | 'already' | {problem: string}> {
  if (offlineProblem()) return {problem: offlineProblem()};
  try {
    // what the server knows now, not what this screen last loaded: friends already, or they asked you meanwhile
    if (await social.stillFriendOf(person.uid)) {
      if (!friends.list.some((f) => f.uid === person.uid)) loadFriends();
      return 'already';
    }
    const theirs = requests.incoming.find((r) => r.uid === person.uid) ?? (await social.requestFrom(person.uid));
    if (theirs) {
      const problem = await acceptRequest(theirs);
      return problem ? {problem} : 'friends';
    }
    await social.sendRequest(person.uid, myHandle());
  } catch (e) {
    // the rules refuse it while they don't share (or have declined you; that isn't told)
    return {
      problem:
        errorCode(e) === 'permission-denied'
          ? `${person.handle} isn’t taking requests right now`
          : 'Couldn’t send. Try again.',
    };
  }
  keepSent([{...person, at: Date.now()}, ...sentRequests().filter((p) => p.uid !== person.uid)]);
  return 'sent';
}
export async function cancelRequest(uid: string): Promise<string> {
  if (offlineProblem()) return offlineProblem();
  try {
    await social.cancelRequest(uid);
  } catch {
    return 'Couldn’t cancel. Try again.';
  }
  forgetSent(uid);
  return '';
}
/** Adds them as a friend: each of you sees the other. */
export async function acceptRequest(request: FriendRequest): Promise<string> {
  if (offlineProblem()) return offlineProblem();
  // the name they see is your username, which the rules check is yours
  if (!myHandle()) return 'Pick a username first.';
  try {
    await social.acceptRequest(request, myHandle());
  } catch (e) {
    return isTimeout(e) ? 'Slow connection. Tap again.' : 'Couldn’t add. Try again.';
  }
  requests.incoming = requests.incoming.filter((r) => r.uid !== request.uid);
  forgetSent(request.uid);
  // on the board at once; their progress fills in when it loads
  if (!friends.list.some((f) => f.uid === request.uid))
    friends.list = [...friends.list, {uid: request.uid, name: request.handle, profile: null, profileUnreadable: false}];
  social.readProfile(request.uid).then(
    (profile) => {
      const entry = friends.list.find((f) => f.uid === request.uid);
      if (entry && profile) entry.profile = profile;
    },
    // their row fills in at the next load of the list
    (error: unknown) => reportUnlessConnectionError('Could not load a new friend’s progress', error),
  );
  return '';
}
export async function declineRequest(request: FriendRequest): Promise<string> {
  if (offlineProblem()) return offlineProblem();
  try {
    await social.declineRequest(request.uid);
  } catch {
    return 'Couldn’t decline. Try again.';
  }
  requests.incoming = requests.incoming.filter((r) => r.uid !== request.uid);
  return '';
}

/* ---------- cheers ---------- */
export const cheered = (friendUid: string, session: string) => !!store.cfg.cheered?.includes(friendUid + '_' + session);
/** the server's clock, as our own site tells it; NaN when it doesn't */
const serverNow = () =>
  fetch('./', {method: 'HEAD', cache: 'no-store'}).then(
    (response) => Date.parse(response.headers.get('date') ?? ''),
    () => NaN,
  );
export async function cheer(friendUid: string, session: string, label: string): Promise<string> {
  if (offlineProblem()) return offlineProblem();
  try {
    await social.sendCheer(friendUid, session, label, shareName(), Date.now());
  } catch (error) {
    // refused: still friends means this cheer is already there (sent from another device), and it counts, or this
    // phone's clock is ahead (the rules allow a few minutes), and it goes with the server's time
    if (errorCode(error) !== 'permission-denied') return 'Couldn’t cheer. Try again.';
    let stillFriends: boolean;
    try {
      stillFriends = await social.stillFriendOf(friendUid);
    } catch (checkError) {
      // no answer (no connection) says nothing about the friendship
      reportUnlessConnectionError('Could not check a friendship', checkError);
      return 'Couldn’t cheer. Try again.';
    }
    if (!stillFriends) return 'You’re no longer friends';
    const at = await serverNow();
    if (at < Date.now())
      try {
        await social.sendCheer(friendUid, session, label, shareName(), at);
      } catch (retryError) {
        if (errorCode(retryError) !== 'permission-denied') return 'Couldn’t cheer. Try again.';
      }
  }
  store.cfg.cheered = [...(store.cfg.cheered ?? []), friendUid + '_' + session].slice(-200);
  saveCfg();
  return '';
}
export const cheers = $state({list: [] as Cheer[]});
/** who cheered: the name your friends list has for them (the one stored on the cheer is the sender's own) */
export const cheerName = (c: Cheer) => friends.list.find((f) => f.uid === c.from)?.name || unverifiedName(c.name);
/** cheers not looked at yet (Friends and Today's card mark them seen) */
export const newCheers = () => cheers.list.filter((c) => c.at > (store.cfg.cheersSeen ?? 0));
/** a dot on the level ring and a line on the Friends row */
export const unseenCheers = () => newCheers().length;
/** The cheers Today's card shows: once your friends list is in (it has their names and workouts, or couldn't be read),
    and while seeing them can be saved. */
export const cheersForToday = () => (ui.serverData && (friends.loaded || friends.failed) ? newCheers() : []);
/** a friend's workout can be cheered from the board this many days after its day, and in answer to a cheer this many */
const BOARD_CHEER_DAYS = 1,
  CHEER_BACK_DAYS = 6;
/** a friend's workout from today or yesterday, for the heart on the board */
export const workoutToCheer = (p: SharedProfile | null) => latestWorkout(p, today(), BOARD_CHEER_DAYS);
/** the latest workout of each friend who sent these cheers, if it is recent and you haven't cheered it */
export const cheersToReturn = (received: Cheer[]) =>
  received.flatMap(({from: uid}, i) => {
    if (received.findIndex((c) => c.from === uid) < i) return [];
    const workout = latestWorkout(friends.list.find((f) => f.uid === uid)?.profile ?? null, today(), CHEER_BACK_DAYS);
    return workout && !cheered(uid, workout.id) ? [{uid, workout}] : [];
  });
/** Cheers them all; the first that didn't go through says why. */
export async function returnCheers(toReturn: ReturnType<typeof cheersToReturn>): Promise<string> {
  const problems = await Promise.all(toReturn.map(({uid, workout}) => cheer(uid, workout.id, workout.label)));
  return problems.find(Boolean) ?? '';
}
/** Loads cheers received (new ones: the level ring's dot and Today's card, until seen). */
export async function checkCheers() {
  if (!sharing()) return;
  forThisAccount();
  try {
    const received = await social.listCheers(),
      // a friend can write any workout and any words on a cheer: only your own workouts count, by your own name for them
      real = received.filter((c) => store.sess[c.session]?.done);
    cheers.list = real.map((c) => ({...c, label: workoutName(store.sess[c.session])}));
    // Today's card names who cheered and knows their latest workout: read when a cheer is newer than the list
    if (newCheers().some((c) => c.at > friendsLoadedAt)) void loadFriends();
    // made-up ones go, or enough of them would hide the real ones (once every workout is here: ui.serverData)
    if (ui.serverData)
      for (const cheer of received)
        if (!store.sess[cheer.session] && !isUnreadableSession(cheer.session))
          social
            .removeCheer(cheer)
            .catch((error: unknown) => reportUnlessConnectionError('Could not clear a cheer', error));
  } catch (error) {
    // checked again when the app comes back to the front
    reportUnlessConnectionError('Could not check cheers', error);
  }
}
/** Friends is open, or Today's card answered: every cheer has been seen (saved only over the server's copy of the settings, ui.serverData). */
export function markCheersSeen() {
  if (!ui.serverData) return;
  const newest = cheers.list[0]?.at;
  // a cheer stamped ahead of this clock must not hide the ones after it
  if (!newest || newest <= (store.cfg.cheersSeen ?? 0)) return;
  store.cfg.cheersSeen = Math.min(newest, Date.now());
  saveCfg();
}

/** Cheers and friend requests received. Never rejects. Friends chains on checkCheers alone. */
export const checkFriendNews = () => Promise.all([checkCheers(), checkRequests()]);

/** Today's "Train with friends" card is answered: closed, or Friends opened. Saved only over the server's copy of the
    settings (ui.serverData): a cached copy without `share` saved now would wipe the account's sharing and username. */
export function dismissShareOffer() {
  if (store.cfg.share || !ui.serverData) return;
  store.cfg.share = {};
  saveCfg();
}

// a Home Screen app stays open for days: friend news is looked for again when it comes back to the front, at most
// this often
const FRIEND_NEWS_RECHECK_MS = 120_000;
/** From App (its effects): while sharing, friends see the latest progress; once signed in and set up, friend news is
    checked, and again on each return to the front; a username link this visit opened with opens Friends. */
export function watchFriends(openFriendsSheet: () => void) {
  $effect(() => {
    if (!ui.booting && store.cfg.gyms && sharing()) keepPublished(sharedProfile());
  });
  $effect(() => {
    addEventListener('online', publishLatest);
    document.addEventListener('visibilitychange', publishLatest);
    return () => {
      removeEventListener('online', publishLatest);
      document.removeEventListener('visibilitychange', publishLatest);
    };
  });
  let friendNewsCheckedAt = 0;
  $effect(() => {
    const checkOnReturn = () => {
      if (document.visibilityState !== 'visible' || Date.now() - friendNewsCheckedAt < FRIEND_NEWS_RECHECK_MS) return;
      friendNewsCheckedAt = Date.now();
      checkFriendNews();
    };
    document.addEventListener('visibilitychange', checkOnReturn);
    return () => document.removeEventListener('visibilitychange', checkOnReturn);
  });
  let greeted = false;
  $effect(() => {
    if (greeted || ui.booting || !store.cfg.gyms || store.cfg.onboarding || !authState.signedIn) return;
    greeted = true;
    untrack(() => {
      // after a moment: the first screen's own reads go first
      setTimeout(checkFriendNews, 3500);
      if (linkedHandleWaiting()) openFriendsSheet();
    });
  });
}
