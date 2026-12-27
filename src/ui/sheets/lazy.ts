/* Loading a sheet's code on first open. With the service worker, app/update.ts loads it all once the app is idle
   (`warmLazySheets`), so a tap doesn't wait and it opens offline too. */
import {untrack} from 'svelte';
import {openSheet, sheet} from '../../app/sheet.svelte.ts';
import {ui} from '../../app/ui.svelte.ts';
import {isReloadingForNewBuild} from '../../app/update.ts';
import UnavailableSheet from './UnavailableSheet.svelte';

let latestRequest = 0;
/** Call it on the tap; the function it returns tells, once the code is there, whether the tap still counts: nothing
    was asked for since, no sheet opened or closed, and it is still the screen it was made on. */
export function trackRequest(): () => boolean {
  const request = ++latestRequest,
    shown = () => untrack(() => [ui.view, sheet.open, sheet.content]),
    before = shown();
  return () => request === latestRequest && shown().every((x, i) => x === before[i]);
}
export const whyNotLoaded = () => (navigator.onLine ? 'Unable to open. Try again.' : 'Offline. Try again online.');
/** a lazy sheet's code; when it can't load (offline before it was ever cached) the sheet opens saying why, then it
    fails. A late one (see trackRequest) never settles: nothing opens. */
export async function loadLazySheet<Module>(title: string, load: () => Promise<Module>): Promise<Module> {
  const stillWanted = trackRequest(),
    dropped = new Promise<never>(() => {});
  try {
    const module = await load();
    return stillWanted() ? module : dropped;
  } catch (error) {
    if (!stillWanted()) return dropped;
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
/** the Gyms screen (App.svelte) */
export const loadSetupScreen = () => import('../screens/Setup.svelte');
/** every lazy sheet's code, and what is drawn inside them: a new one that loads on its own goes here too */
export const warmLazySheets = () =>
  Promise.all([
    loadSetupScreen(),
    loadMoreSheets(),
    import('../guide/GuideSheet.svelte'),
    import('../guide/GuideSection.svelte'),
    import('../guide/content.ts'),
    import('./CompleteSheet.svelte'),
    import('./ProgressSheet.svelte'),
    import('./WeekRecapSheet.svelte'),
    import('./BlockRecapSheet.svelte'),
    import('../parts/BodyMap.svelte'),
    import('../parts/Medal.svelte'),
    import('../friends/FriendsSheet.svelte'),
    import('../friends/FriendSheet.svelte'),
  ]);
