import {setGymOn} from '../../app/planChanges.svelte.ts';
import {closeSheet, openSheet} from '../../app/sheet.svelte.ts';
import {today} from '../../lib/clock.svelte.ts';
import {totalLogged} from '../../model/store.svelte.ts';
import type {DateKey, Session} from '../../model/types.ts';
import {loadLazySheet, loadMoreSheets} from './lazy.ts';

/** One date's gym only: the others follow Usual week. Locked once a set is logged, so sets stay with the machine they
    were done on: returns why it can't change (Today shows it), '' when the sheet opened. `then`: starting early at the
    gym picked; `back`: the sheet this one was opened from. */
export function chooseGym(
  current: string,
  {date = today(), live, then, back}: {date?: DateKey; live?: Session; then?: () => void; back?: () => void} = {},
): string {
  if (live && totalLogged(live)) return 'Location is locked after the first logged set';
  // the pick outlives the sheet (Other gym opens another), so it closes over plain values, not component props
  const pick = (g: string) => {
    // Today's location pulses to the new gym
    closeSheet();
    setGymOn(date, g, live);
    then?.();
  };
  const choices = () => chooseGym(current, {date, live, then, back});
  const title = then ? 'Start early?' : 'Training location';
  void loadLazySheet(title, loadMoreSheets).then(({ChooseGymSheet, VisitGymSheet}) =>
    openSheet(
      title,
      ChooseGymSheet,
      {
        current,
        date,
        early: !!then,
        pick,
        other: () => openSheet('Other gym', VisitGymSheet, {date, done: pick}, {onClose: choices}),
      },
      {onClose: back},
    ),
  );
  return '';
}
