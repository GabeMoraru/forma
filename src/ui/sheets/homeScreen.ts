/* Adding Forma to the Home Screen. */
import {openSheet} from '../../app/sheet.svelte.ts';
import {isHomeScreenApp} from '../../lib/platform.ts';
import {loadLazySheet, loadMoreSheets} from './lazy.ts';

/** in Safari on an iPhone or iPad, not opened from the Home Screen: Forma can be added to it */
export function canAddToHomeScreen() {
  const agent = navigator.userAgent,
    iOS = /iP(hone|ad|od)/.test(agent) || (agent.includes('Macintosh') && navigator.maxTouchPoints > 1);
  return iOS && !isHomeScreenApp();
}
/** how to add Forma to the Home Screen: the demo (Welcome in Safari; Gyms anywhere) */
export async function openHomeScreenGuide() {
  const {InstallSheet} = await loadLazySheet('Add to Home Screen', loadMoreSheets);
  return openSheet('Add to Home Screen', InstallSheet, {});
}
