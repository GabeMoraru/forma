/* The recaps waiting on Today, and what ends them. What they hold: model/recap.ts. */
import {points} from '../model/points.svelte.ts';
import {blockJustFinished, weekRecap} from '../model/recap.ts';
import {saveCfg, store} from '../model/store.svelte.ts';
import {ui} from './ui.svelte.ts';

/** last week's, until it is opened or closed, or this week's first workout is done */
export function waitingWeekRecap() {
  // settings from the account's cached copy may not know it was seen
  if (!ui.serverData || points().week.done) return null;
  const recap = weekRecap();
  return recap && store.cfg.recapSeen !== recap.week.monday ? recap : null;
}
export function markWeekRecapSeen() {
  const recap = waitingWeekRecap();
  if (!recap) return;
  store.cfg.recapSeen = recap.week.monday;
  saveCfg();
}
/** the block just finished, through its off week, until its card is closed */
export function waitingBlock() {
  const block = ui.serverData ? blockJustFinished() : null;
  return block && store.cfg.blockRecapSeen !== block.id ? block : null;
}
export function closeBlockCard() {
  const block = waitingBlock();
  if (!block) return;
  store.cfg.blockRecapSeen = block.id;
  saveCfg();
}
