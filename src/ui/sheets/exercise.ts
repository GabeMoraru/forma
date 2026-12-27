/* One exercise: its card on the Exercises tab, form demo and machine settings. */
import {closeSheet, openSheet, type SheetArrival} from '../../app/sheet.svelte.ts';
import {EX} from '../../model/catalog.ts';
import {exerciseOfStation} from '../../model/keys.ts';
import {DEMO} from '../demo/form.ts';
import {loadLazySheet, loadMoreSheets} from './lazy.ts';

/** the Exercises tab's card: history and setup per gym, and form demo */
export async function openExerciseSheet(ex: string, gym?: string, arrival: SheetArrival = 'forward') {
  const {ExerciseSheet} = await loadLazySheet(EX[ex].n, loadMoreSheets);
  return openSheet(EX[ex].n, ExerciseSheet, {ex, gym}, {arrival});
}
/** an exercise's form demo and cues */
export async function demoSheet(ex: string, back?: () => void) {
  if (!DEMO[ex]) return;
  const {DemoSheet} = await loadLazySheet(EX[ex].n, loadMoreSheets);
  return openSheet(EX[ex].n, DemoSheet, {ex, back});
}
/** a station's machine settings, note and weight step; Back returns to the sheet it came from (`back`), else closes */
export async function openMachineSetup(station: string, back?: () => void) {
  const title = EX[exerciseOfStation(station)].n,
    {MachineSetupSheet} = await loadLazySheet(title, loadMoreSheets);
  return openSheet(title, MachineSetupSheet, {station, back}, {onClose: back ?? closeSheet});
}
