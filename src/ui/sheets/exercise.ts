/* The Exercises tab's exercise card: form demo, and per gym its machine setup and history. */
import {openSheet, type SheetArrival} from '../../app/sheet.svelte.ts';
import {EX} from '../../model/catalog.ts';
import {exHistory, stations} from '../../model/select.svelte.ts';
import {isVisit} from '../../model/store.svelte.ts';
import ExerciseSheet from './ExerciseSheet.svelte';

/** gyms an exercise is planned or logged at, most recently trained first */
export function exGyms(ex: string) {
  const gs = stations()
    .filter(([, o]) => o.ex === ex)
    .map(([k, o]) => ({k, g: o.g, h: exHistory(k)}));
  return gs.sort(
    (a, b) => +isVisit(a.g) - +isVisit(b.g) || (b.h.at(-1)?.date || '').localeCompare(a.h.at(-1)?.date || ''),
  );
}
export function openExerciseSheet(ex: string, gym?: string, arrival: SheetArrival = 'forward') {
  openSheet(EX[ex].n, ExerciseSheet, {ex, gym}, {arrival});
}
