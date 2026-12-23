/* Keeping the weeks in cfg (model/points.svelte.ts): which workouts were planned, which one is due, and how each ended
   week went. */
import {untrack} from 'svelte';
import {settleWeeks, stampPlanned, weekSummary} from '../model/points.svelte.ts';
import {nextDue} from '../model/schedule.svelte.ts';
import {saveCfg, saveSess, store} from '../model/store.svelte.ts';
import {ui} from './ui.svelte.ts';

/** From App (its effect): the weeks are kept in cfg once the account's data is in from the server (a cached copy may
    be stale), and again whenever the plan, a skip or the date changes; a week that just ended says how it went.
    Not during first-run setup: the usual week isn't chosen yet. */
export function keepWeeksSettled() {
  $effect(() => {
    if (!ui.serverData || !store.cfg.gyms || store.cfg.onboarding) return;
    untrack(() => stampPlanned()).forEach((id) => saveSess(id));
    const due = nextDue(),
      ended = settleWeeks();
    if (due) store.cfg.due = due;
    if (due || ended) saveCfg();
    const last = ended?.at(-1);
    if (last) untrack(() => (ui.endedWeekSummary = weekSummary(last)));
  });
}
