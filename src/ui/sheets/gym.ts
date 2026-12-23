import {openSheet} from '../../app/sheet.svelte.ts';
import {gymById} from '../../model/store.svelte.ts';
import {loadLazySheet, loadMoreSheets} from './lazy.ts';

/** a gym's name, icon, heaviest dumbbell and equipment; no id adds a new gym */
export async function openGymSheet(id?: string) {
  const title = gymById(id) ? 'Edit gym' : 'New gym',
    {GymSheet} = await loadLazySheet(title, loadMoreSheets);
  return openSheet(title, GymSheet, {id});
}
