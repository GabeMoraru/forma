/* Formats of the ids and keys the app saves. They are a data contract: saved sessions and settings hold them, so never
   change a format (read old ones in norm() if one must change). */
import type {DateKey, TemplateId} from './types.ts';

/** a station: one exercise at one gym ("<exercise>@<gym>"), which keeps its own history, weight step and setup */
export const stationKey = (exercise: string, gym: string) => exercise + '@' + gym;
export const exerciseOfStation = (station: string) => station.split('@')[0];
export const gymOfStation = (station: string) => station.split('@')[1];

/** a session log's key for a slot's sets ("<tpl>:<slot index>"): it indexes into the block's template, which is why a
    started block's templates freeze (cfg.frozen) */
export const logKey = (tpl: TemplateId, slotIndex: number) => tpl + ':' + slotIndex;
export const templateOfLogKey = (key: string) => key.split(':')[0] as TemplateId;
export const slotIndexOfLogKey = (key: string) => +key.split(':')[1];

/** a one-off visit to another gym, one per date ("x_<date>", in cfg.visits) */
export const visitGymId = (date: DateKey) => 'x_' + date;
/** the date of a one-off visit's gym id */
export const dateOfVisitGym = (visitId: string): DateKey => visitId.slice(2);

/** a new gym of your own ("g<time in base 36>") */
export const newGymId = () => 'g' + Date.now().toString(36);

/** a workout session ("s_<date>_<tpl>") */
export const sessionId = (date: DateKey, tpl: TemplateId) => 's_' + date + '_' + tpl;

/** the k-th generated block (0-based) is "a<k+1>" */
export const generatedBlockId = (index: number) => 'a' + (index + 1);
/** the 0-based index of a generated block id, or null for another block (the legacy "m4") */
export const generatedBlockIndex = (blockId: string): number | null =>
  /^a[1-9]\d*$/.test(blockId) ? +blockId.slice(1) - 1 : null;
