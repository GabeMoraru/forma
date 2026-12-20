import {plural} from '../lib/format.ts';
import {roundOfSet, setsPerSide, sideOfSet} from '../model/sets.ts';
import type {Slot} from '../model/types.ts';

/** "Set 2", or "Left"/"Right 2" when the slot alternates sides */
export const setName = (sl: Pick<Slot, 'sides' | 'sets'>, k: number) =>
  sl.sides
    ? (sideOfSet(k) === 'right' ? 'Right' : 'Left') + (sl.sets > 2 ? ' ' + (1 + roundOfSet(k)) : '')
    : 'Set ' + (k + 1);

/** a superset's set: "A2", or "A2 L"/"A2 R" when each set is done once per side */
export const pairSetName = (letter: string, sl: Pick<Slot, 'sides'>, k: number) =>
  sl.sides ? letter + (1 + roundOfSet(k)) + ' ' + (sideOfSet(k) === 'right' ? 'R' : 'L') : letter + (k + 1);

/** "2 sets", or "2 sets per side" when each set is done once per side (4 in all) */
export const setsLabel = (sl: Pick<Slot, 'sides' | 'sets'>) =>
  plural(setsPerSide(sl), 'set') + (sl.sides ? ' per side' : '');
