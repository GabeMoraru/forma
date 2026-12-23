/* The Exercises tab's exercise card: history and setup per gym, and form demo. */
import {openSheet, type SheetArrival} from '../../app/sheet.svelte.ts';
import {EX} from '../../model/catalog.ts';
import {loadLazySheet, loadMoreSheets} from './lazy.ts';

export async function openExerciseSheet(ex: string, gym?: string, arrival: SheetArrival = 'forward') {
  const {ExerciseSheet} = await loadLazySheet(EX[ex].n, loadMoreSheets);
  return openSheet(EX[ex].n, ExerciseSheet, {ex, gym}, {arrival});
}
