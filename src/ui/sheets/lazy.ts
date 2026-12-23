/* Loading a sheet's code on first open. With the service worker, app/update.ts loads it all once the app is idle
   (index.ts `warmLazySheets`), so a tap doesn't wait and it opens offline too. */
import {openSheet} from '../../app/sheet.svelte.ts';
import {isReloadingForNewBuild} from '../../app/update.ts';
import UnavailableSheet from './UnavailableSheet.svelte';

export const whyNotLoaded = () => (navigator.onLine ? 'Unable to open. Try again.' : 'Offline. Try again online.');
/** a lazy sheet's code; when it can't load (offline before it was ever cached) the sheet opens saying why, then it
    fails */
export async function loadLazySheet<Module>(title: string, load: () => Promise<Module>): Promise<Module> {
  try {
    return await load();
  } catch (error) {
    // after a deploy the app reloads onto the new build instead (app/update.ts)
    if (!isReloadingForNewBuild())
      openSheet(title, UnavailableSheet, {
        message: whyNotLoaded(),
      });
    throw error;
  }
}
/** the everyday sheets the first screen doesn't need, in one file (moreSheets.ts) */
export const loadMoreSheets = () => import('./moreSheets.ts');
