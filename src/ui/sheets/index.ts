/* Opening each sheet. Components call these instead of importing each other's sheets. */
import {closeSheet, openSheet, type SheetArrival} from '../../app/sheet.svelte.ts';
import {timeLabel} from '../../lib/dates.ts';
import {EX} from '../../model/data.ts';
import {DEMO} from '../demo/form.ts';
import type {Session} from '../../model/types.ts';
import {friends} from '../../app/friends.svelte.ts';
import DemoSheet from './DemoSheet.svelte';
import InstallSheet from './InstallSheet.svelte';
import MachineSetupSheet from './MachineSetupSheet.svelte';
import SlotSheet from './SlotSheet.svelte';
import {slotAt} from '../../model/plan.svelte.ts';
import {exAt, pagesOf} from '../../model/select.svelte.ts';

/** a station's machine settings and weight step; Back returns to the sheet it came from (`back`), else closes */
export function openMachineSetup(station: string, back?: () => void) {
  openSheet(EX[station.split('@')[0]].n, MachineSetupSheet, {station, back}, {onClose: back ?? closeSheet});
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
    iOS = /iP(hone|ad|od)/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
  return iOS && !(navigator as Navigator & {standalone?: boolean}).standalone;
}
/** where Forma can be added to the Home Screen: how to */
export function offerHomeScreen() {
  if (canAddToHomeScreen()) openSheet('Add to Home Screen', InstallSheet, {});
}
/** the Guide's contents; its code loads on first open */
export async function openGuide(arrival: SheetArrival = 'forward') {
  const {default: GuideSheet} = await import('../guide/GuideSheet.svelte');
  return openSheet('Guide', GuideSheet, {}, {arrival});
}
/** one Guide section; Back returns to the contents, or to `back` when opened from elsewhere */
export async function openGuideSection(
  id: string,
  arrival: SheetArrival = 'forward',
  back: () => void = () => openGuide('back'),
) {
  const [{default: GuideSection}, {GUIDE}] = await Promise.all([
    import('../guide/GuideSection.svelte'),
    import('../guide/content.ts'),
  ]);
  const section = GUIDE.find((s) => s.id === id);
  if (!section) throw new Error(`No guide section "${id}"`);
  return openSheet(section.title, GuideSection, {section}, {arrival, onClose: back});
}
/** level, streak, this week and badges; its code loads on first open */
export async function openProgress(arrival: SheetArrival = 'forward') {
  const {default: ProgressSheet} = await import('./ProgressSheet.svelte');
  return openSheet('Progress', ProgressSheet, {}, {arrival});
}
// where Friends' Back leads: the sheet it was opened from, if any (else it shows Close); kept while a friend's sheet is open
let friendsBack: (() => void) | undefined;
/** sharing, your username, friend requests, this week's board and cheers; Back returns to `back` (Progress), else Close */
export async function openFriends(arrival: SheetArrival = 'forward', back?: () => void) {
  // coming back from a friend's sheet keeps where Friends itself was opened from
  if (arrival !== 'back') friendsBack = back;
  const {default: FriendsSheet} = await import('../friends/FriendsSheet.svelte');
  return openSheet('Friends', FriendsSheet, {}, {arrival, onClose: friendsBack});
}
/** one friend's progress; Back returns to Friends */
export async function openFriend(uid: string, arrival: SheetArrival = 'forward') {
  const {default: FriendSheet} = await import('../friends/FriendSheet.svelte');
  const name = friends.list.find((f) => f.uid === uid)?.name || 'Friend';
  return openSheet(name, FriendSheet, {uid}, {arrival, onClose: () => openFriends('back')});
}
