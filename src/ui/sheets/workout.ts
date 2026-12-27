/* The sheets of an open or planned workout: its list, a planned slot, swapping an exercise, finishing. */
import type {ComponentProps} from 'svelte';
import {finish} from '../../app/session.ts';
import {closeSheet, openSheet, type SheetArrival} from '../../app/sheet.svelte.ts';
import {timeLabel} from '../../lib/dates.ts';
import {EX} from '../../model/catalog.ts';
import {slotAt, workoutName} from '../../model/plan.svelte.ts';
import {exAt, pagesOf} from '../../model/select.svelte.ts';
import {setsAsked, setsAskedLogged} from '../../model/sets.ts';
import type {Session} from '../../model/types.ts';
import {shortName} from '../names.ts';
import type JumpSheet from './JumpSheet.svelte';
import {loadLazySheet, loadMoreSheets, trackRequest} from './lazy.ts';
import type SwapSheet from './SwapSheet.svelte';

type SwapActions = Pick<ComponentProps<typeof SwapSheet>, 'onswap' | 'onlater'>;
/** what can take a slot's exercise today; a tap swaps at once (`onswap`) or leaves it for later */
export async function openSwapSheet(session: Session, slotIndex: number, actions: SwapActions) {
  const title = 'Swap ' + shortName(exAt(session, slotIndex)),
    {SwapSheet} = await loadLazySheet(title, loadMoreSheets);
  return openSheet(title, SwapSheet, {session, slotIndex, ...actions});
}
/** a workout's exercises, to jump to one */
export async function openJumpSheet(session: Session, view: Omit<ComponentProps<typeof JumpSheet>, 'session'>) {
  const {JumpSheet} = await loadLazySheet(workoutName(session), loadMoreSheets);
  return openSheet(workoutName(session), JumpSheet, {session, ...view});
}
/** a planned slot's targets, history, setup and form; a superset opens as one sheet with an A/B switch */
export async function openSlotSheet(session: Session, index: number, pick = 0, arrival: SheetArrival = 'forward') {
  const page = pagesOf(session).find((q) => q.some((x) => x.i === index));
  const pair = !!page && page.length > 1;
  const title = pair ? 'Superset' : EX[exAt(session, index)].n,
    {SlotSheet} = await loadLazySheet(title, loadMoreSheets);
  return openSheet(
    title,
    SlotSheet,
    {session, index: pair ? page[pick].i : index, note: pair ? '' : timeLabel(slotAt(session, index).rest)},
    {arrival},
  );
}
/** sets are missing: asks before finishing */
export async function openFinishSheet(session: Session) {
  const {FinishSheet} = await loadLazySheet('Finish workout?', loadMoreSheets);
  return openSheet('Finish workout?', FinishSheet, {
    count: setsAskedLogged(session),
    total: setsAsked(session),
    onconfirm: () => finishWorkout(session),
  });
}
const FINISH_WAITS_MS = 2500;
/** Finishes a workout and shows how it went. The sheet's code comes first, so both happen at once; when it can't load,
    the workout finishes without it (Today says so). Closing the sheet or leaving the screen meanwhile calls it off.
    Settles when it is over: until then the button tapped says it is working. */
export async function finishWorkout(s: Session): Promise<void> {
  const stillWanted = trackRequest(),
    loaded = await Promise.race([
      import('./CompleteSheet.svelte').catch(() => null),
      new Promise<null>((resolve) => setTimeout(resolve, FINISH_WAITS_MS, null)),
    ]);
  if (s.done || !stillWanted()) return;
  const {name, ...summary} = finish(s);
  if (loaded) void openSheet(name + ' complete', loaded.default, summary);
  else closeSheet();
}
