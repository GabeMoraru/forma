/* The Exercises tab's exercise card: form demo, and per gym its machine setup and history. */
import {openSheet, type SheetArrival} from '../../app/sheet.svelte.ts';
import {EX} from '../../model/catalog.ts';
import ExerciseSheet from './ExerciseSheet.svelte';

export function openExerciseSheet(ex: string, gym?: string, arrival: SheetArrival = 'forward') {
  openSheet(EX[ex].n, ExerciseSheet, {ex, gym}, {arrival});
}
