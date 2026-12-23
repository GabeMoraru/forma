/* The Exercises tab's exercise card: history and setup per gym, and form demo. */
import {openSheet, type SheetArrival} from '../../app/sheet.svelte.ts';
import {EX} from '../../model/catalog.ts';
import ExerciseSheet from './ExerciseSheet.svelte';

export function openExerciseSheet(ex: string, gym?: string, arrival: SheetArrival = 'forward') {
  openSheet(EX[ex].n, ExerciseSheet, {ex, gym}, {arrival});
}
