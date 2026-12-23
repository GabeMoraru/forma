/* Swapping an exercise for today: what can take its place. app/session.ts `swapExercise` makes the swap. */
import {EX, type EquipmentId} from './catalog.ts';
import {stationKey} from './keys.ts';
import {templatesOf} from './plan.svelte.ts';
import {exHistory, type HistoryEntry} from './progression.svelte.ts';
import {avail, candidates, exAt, primaryExercise, ROLEOF, ROLEX, slotsOf} from './select.svelte.ts';
import {gymById} from './store.svelte.ts';
import type {Session} from './types.ts';

const MAX_SWAP_CANDIDATES = 4;

/** The one machine an exercise needs, so "this gym doesn't have it" can only mean that one. Null when it needs several
    things or any one of several, and for dumbbells (a missing pair isn't a gym without dumbbells). */
export function onlyMachineOf(exercise: string): EquipmentId | null {
  const [needed, ...others] = EX[exercise].q;
  return !others.length && typeof needed === 'string' && needed !== 'db' ? needed : null;
}
/** Every exercise with the slot's role that the session's gym can do and today doesn't use, best first: the slot's own
    preferences, then compounds for a compound (isolations for an isolation); any on the same equipment, which may be
    what is taken, last. `gym_lacks_machine`: leaves out what needs the shown exercise's machine too. */
export function swapOptions(s: Session, slotIndex: number, gym_lacks_machine = false): string[] {
  const gym = gymById(s.gym),
    slot = templatesOf(s)[s.tpl].slots[slotIndex],
    shown = exAt(s, slotIndex);
  if (!gym || !slot || !shown) return [];
  const missing = gym_lacks_machine ? onlyMachineOf(shown) : null,
    equipment = {eq: gym.eq.filter((id) => id !== missing)},
    preferences = candidates(slot.ex, s.gym),
    role = slot.role ?? ROLEOF[primaryExercise(slot)],
    usedToday = new Set(slotsOf(s).map((x) => x.ex)),
    // dumbbells come in many pairs: another dumbbell exercise is not the same machine
    needs = (ex: string) => EX[ex].q.flat().filter((id) => id !== 'db' && gym.eq.includes(id)),
    shownNeeds = needs(shown),
    rank = (ex: string) =>
      +needs(ex).some((id) => shownNeeds.includes(id)) * 4 +
      +!preferences.includes(ex) * 2 +
      +(!!EX[ex].c !== !!EX[shown].c);
  return [...new Set([...preferences, ...(ROLEX[role] ?? [])])]
    .filter((ex) => EX[ex] && !usedToday.has(ex) && avail(ex, equipment))
    .sort((a, b) => rank(a) - rank(b));
}
export interface SwapCandidate {
  exercise: string;
  /** its latest day at this gym; null = new here */
  last: HistoryEntry | null;
}
/** the exercises to offer in place of a slot's, best first */
export const swapCandidates = (s: Session, slotIndex: number, gym_lacks_machine = false): SwapCandidate[] =>
  swapOptions(s, slotIndex, gym_lacks_machine)
    .slice(0, MAX_SWAP_CANDIDATES)
    .map((exercise) => ({exercise, last: exHistory(stationKey(exercise, s.gym), s.id).at(-1) ?? null}));
