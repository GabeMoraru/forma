/* Opening each sheet. Components call these instead of importing each other's sheets. */
import type {ComponentProps} from 'svelte';
import {closeSheet, openSheet, type SheetArrival} from '../../app/sheet.svelte.ts';
import {finish} from '../../app/session.ts';
import {timeLabel} from '../../lib/dates.ts';
import {EX} from '../../model/catalog.ts';
import {exerciseOfStation} from '../../model/keys.ts';
import {DEMO} from '../demo/form.ts';
import {shortName} from '../names.ts';
import type {Session} from '../../model/types.ts';
import {friends} from '../../app/friends.svelte.ts';
import {isReloadingForNewBuild} from '../../app/update.ts';
import {isHomeScreenApp} from '../../lib/platform.ts';
import CompleteSheet from './CompleteSheet.svelte';
import DemoSheet from './DemoSheet.svelte';
import InstallSheet from './InstallSheet.svelte';
import MachineSetupSheet from './MachineSetupSheet.svelte';
import SlotSheet from './SlotSheet.svelte';
import SwapSheet from './SwapSheet.svelte';
import UnavailableSheet from './UnavailableSheet.svelte';
import {slotAt} from '../../model/plan.svelte.ts';
import {exAt, pagesOf} from '../../model/select.svelte.ts';

type SwapActions = Pick<ComponentProps<typeof SwapSheet>, 'onswap' | 'onlater'>;
/** a station's machine settings, note and weight step; Back returns to the sheet it came from (`back`), else closes */
export function openMachineSetup(station: string, back?: () => void) {
  openSheet(EX[exerciseOfStation(station)].n, MachineSetupSheet, {station, back}, {onClose: back ?? closeSheet});
}
/** what can take a slot's exercise today; a tap swaps at once (`onswap`) or leaves it for later */
export function openSwapSheet(session: Session, slotIndex: number, actions: SwapActions) {
  openSheet('Swap ' + shortName(exAt(session, slotIndex)), SwapSheet, {session, slotIndex, ...actions});
}
/** Finishes a workout and shows how it went (how its sets compare with last time, XP, the next workout). */
export function finishWorkout(s: Session) {
  const {name, ...summary} = finish(s);
  openSheet(name + ' complete', CompleteSheet, summary);
}
/** an exercise's form demo and cues */
export function demoSheet(ex: string, back?: () => void) {
  if (!DEMO[ex]) return;
  return openSheet(EX[ex].n, DemoSheet, {ex, back});
}
/** a planned slot's targets, history, setup and form; a superset opens as one sheet with an A/B switch */
export function openSlotSheet(session: Session, index: number, pick = 0, arrival: SheetArrival = 'forward') {
  const page = pagesOf(session).find((q) => q.some((x) => x.i === index));
  const pair = !!page && page.length > 1;
  openSheet(
    pair ? 'Superset' : EX[exAt(session, index)].n,
    SlotSheet,
    {session, index: pair ? page[pick].i : index, note: pair ? '' : timeLabel(slotAt(session, index).rest)},
    {arrival},
  );
}
/** in Safari on an iPhone or iPad, not opened from the Home Screen: Forma can be added to it */
export function canAddToHomeScreen() {
  const agent = navigator.userAgent,
    iOS = /iP(hone|ad|od)/.test(agent) || (agent.includes('Macintosh') && navigator.maxTouchPoints > 1);
  return iOS && !isHomeScreenApp();
}
/** how to add Forma to the Home Screen: the demo, on request anywhere (Gym setup) */
export const openHomeScreenGuide = () => openSheet('Add to Home Screen', InstallSheet, {});
/** where Forma can be added to the Home Screen, unasked (a new user's first screen, App.svelte): how to */
export function offerHomeScreen() {
  if (canAddToHomeScreen()) openHomeScreenGuide();
}
/* Sheets whose code loads on first open. With the service worker, app/update.ts loads them all once the app is idle,
   so they open offline too. */
const loadGuideSheet = () => import('../guide/GuideSheet.svelte'),
  loadGuideSection = () => import('../guide/GuideSection.svelte'),
  loadGuideContent = () => import('../guide/content.ts'),
  loadProgressSheet = () => import('./ProgressSheet.svelte'),
  loadFriendsSheet = () => import('../friends/FriendsSheet.svelte'),
  loadFriendSheet = () => import('../friends/FriendSheet.svelte');
export const warmLazySheets = () =>
  Promise.all([
    loadGuideSheet(),
    loadGuideSection(),
    loadGuideContent(),
    loadProgressSheet(),
    loadFriendsSheet(),
    loadFriendSheet(),
  ]);
/** a lazy sheet's code; when it can't load (offline before it was ever cached) the sheet opens saying why, then it
    fails */
async function loadLazySheet<Module>(title: string, load: () => Promise<Module>): Promise<Module> {
  try {
    return await load();
  } catch (error) {
    // after a deploy the app reloads onto the new build instead (app/update.ts)
    if (!isReloadingForNewBuild())
      openSheet(title, UnavailableSheet, {
        message: navigator.onLine ? 'Unable to open. Try again.' : 'Offline. Try again online.',
      });
    throw error;
  }
}

/** the Guide's contents; its code loads on first open */
export async function openGuide(arrival: SheetArrival = 'forward') {
  const {default: GuideSheet} = await loadLazySheet('Guide', loadGuideSheet);
  return openSheet('Guide', GuideSheet, {}, {arrival});
}
/** one Guide section; Back returns to the contents, or to `back` when opened from elsewhere */
export async function openGuideSection(
  id: string,
  arrival: SheetArrival = 'forward',
  back: () => void = () => openGuide('back'),
) {
  const [{default: GuideSection}, {GUIDE}] = await loadLazySheet('Guide', () =>
    Promise.all([loadGuideSection(), loadGuideContent()]),
  );
  const section = GUIDE.find((s) => s.id === id);
  if (!section) throw new Error(`No guide section "${id}"`);
  return openSheet(section.title, GuideSection, {section}, {arrival, onClose: back});
}
/** level, streak, this week and badges; its code loads on first open */
export async function openProgress(arrival: SheetArrival = 'forward') {
  const {default: ProgressSheet} = await loadLazySheet('Progress', loadProgressSheet);
  return openSheet('Progress', ProgressSheet, {}, {arrival});
}
// where Friends' Back leads: the sheet it was opened from, if any (else it shows Close); kept while a friend's sheet is open
let friendsBack: (() => void) | undefined;
/** sharing, your username, friend requests, this week's board and cheers; Back returns to `back` (Progress), else Close */
export async function openFriends(arrival: SheetArrival = 'forward', back?: () => void) {
  // coming back from a friend's sheet keeps where Friends itself was opened from
  if (arrival !== 'back') friendsBack = back;
  const {default: FriendsSheet} = await loadLazySheet('Friends', loadFriendsSheet);
  return openSheet('Friends', FriendsSheet, {}, {arrival, onClose: friendsBack});
}
/** one friend's progress; Back returns to Friends */
export async function openFriend(uid: string, arrival: SheetArrival = 'forward') {
  const name = friends.list.find((f) => f.uid === uid)?.name || 'Friend';
  const {default: FriendSheet} = await loadLazySheet(name, loadFriendSheet);
  return openSheet(name, FriendSheet, {uid}, {arrival, onClose: () => openFriends('back')});
}
