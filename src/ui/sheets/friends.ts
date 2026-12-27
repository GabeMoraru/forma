/* Friends and one friend's progress. */
import {friends} from '../../app/friends.svelte.ts';
import {openSheet, type SheetArrival} from '../../app/sheet.svelte.ts';
import {loadLazySheet} from './lazy.ts';

// where Friends' Back leads: the sheet it was opened from, if any (else it shows Close); kept while a friend's sheet is open
let friendsBack: (() => void) | undefined;
/** sharing, your username, friend requests, this week's board and cheers; Back returns to `back` (Progress), else Close */
export async function openFriends(arrival: SheetArrival = 'forward', back?: () => void) {
  // coming back from a friend's sheet keeps where Friends itself was opened from
  if (arrival !== 'back') friendsBack = back;
  const {default: FriendsSheet} = await loadLazySheet('Friends', () => import('../friends/FriendsSheet.svelte'));
  return openSheet('Friends', FriendsSheet, {}, {arrival, onClose: friendsBack});
}
/** one friend's progress; Back returns to Friends */
export async function openFriend(uid: string, arrival: SheetArrival = 'forward') {
  const name = friends.list.find((f) => f.uid === uid)?.name || 'Friend';
  const {default: FriendSheet} = await loadLazySheet(name, () => import('../friends/FriendSheet.svelte'));
  return openSheet(name, FriendSheet, {uid}, {arrival, onClose: () => openFriends('back')});
}
