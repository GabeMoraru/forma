/* What each medal looks like: shape says the kind, metal the rank (DESIGN.md). Drawn by Medal.svelte. */
import type {Badge, BadgeFamilyId} from '../../model/points.svelte.ts';
import type {MedalLook, MedalMetal, MedalShape} from '../art/medal.ts';

const METALS: MedalMetal[] = ['iron', 'steel', 'bright'];
const LOOKS: Record<BadgeFamilyId, [shape: MedalShape, mark?: string]> = {
  workouts: ['round'],
  rest: ['round'],
  streak: ['hexagon'],
  company: ['hexagon'],
  weeks: ['square'],
  blocks: ['square'],
  everySet: ['round', 'ALL'],
  comeback: ['hexagon', 'C'],
  visit: ['square', 'G'],
};
export function badgeLook({family, need, rank, earned}: Badge): MedalLook {
  const [shape, mark = (family === 'blocks' ? '×' : '') + need] = LOOKS[family];
  return {shape, mark, metal: METALS[rank], earned};
}
export const levelLook = (level: number): MedalLook => ({
  shape: 'round',
  mark: '' + level,
  metal: METALS[Math.min(2, Math.floor(level / 10))],
  earned: true,
});
/** a finished block's own medal: its number */
export const blockLook = (name: string): MedalLook => ({
  shape: 'square',
  mark: name.replace(/\D/g, ''),
  metal: 'bright',
  earned: true,
});
