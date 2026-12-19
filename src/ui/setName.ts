import type {Slot} from '../model/types.ts';

/** "Set 2", or "Left"/"Right 2" when the slot alternates sides */
export const setName = (sl: Pick<Slot, 'sides' | 'sets'>, k: number) =>
  sl.sides ? (k % 2 ? 'Right' : 'Left') + (sl.sets > 2 ? ' ' + (1 + (k >> 1)) : '') : 'Set ' + (k + 1);

/** a superset's set: "A2", or "A2 L"/"A2 R" when each set is done once per side */
export const pairSetName = (letter: string, sl: Pick<Slot, 'sides'>, k: number) =>
  sl.sides ? letter + (1 + (k >> 1)) + ' ' + (k % 2 ? 'R' : 'L') : letter + (k + 1);

/** "2 sets", or "2 sets per side" when each set is done once per side (4 in all) */
export const setsLabel = (sl: Pick<Slot, 'sides' | 'sets'>) => {
  const n = sl.sides ? sl.sets / 2 : sl.sets;
  return `${n} set${n === 1 ? '' : 's'}${sl.sides ? ' per side' : ''}`;
};
