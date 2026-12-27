/* Level, streak and badges, and how a week or a block went. */
import {markWeekRecapSeen} from '../../app/recaps.ts';
import {openSheet, type SheetArrival} from '../../app/sheet.svelte.ts';
import {blockRecap, weekRecap} from '../../model/recap.ts';
import {loadLazySheet} from './lazy.ts';

/** level, streak, this week and badges; its code loads on first open */
export async function openProgress(arrival: SheetArrival = 'forward') {
  const {default: ProgressSheet} = await loadLazySheet('Progress', () => import('./ProgressSheet.svelte'));
  return openSheet('Progress', ProgressSheet, {}, {arrival});
}
/** how last week went; its card on Today goes once it is open */
export async function openWeekRecap() {
  const {default: WeekRecapSheet} = await loadLazySheet('Last week', () => import('./WeekRecapSheet.svelte'));
  const recap = weekRecap();
  if (!recap) return;
  markWeekRecapSeen();
  return openSheet('Last week', WeekRecapSheet, {recap});
}
/** a finished block, screen by screen; Back returns to `back` (Progress), else Close */
export async function openBlockRecap(blockId: string, back?: () => void) {
  const recap = blockRecap(blockId),
    title = recap.block.name;
  const {default: BlockRecapSheet} = await loadLazySheet(title, () => import('./BlockRecapSheet.svelte'));
  return openSheet(title, BlockRecapSheet, {recap}, {onClose: back});
}
