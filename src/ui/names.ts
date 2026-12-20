import {EX} from '../model/catalog.ts';

/** exercise -> its short label for scanning (`shortName` in the catalog); the logger keeps the exact equipment and technique */
export const SHORT_NAMES: Record<string, string> = Object.fromEntries(
  Object.entries(EX).flatMap(([key, exercise]) => (exercise.shortName ? [[key, exercise.shortName]] : [])),
);
/** an exercise's short label */
export const shortName = (ex: string) => EX[ex].shortName || EX[ex].n;
/** splits a label so hyphenated words ("T-bar") never break across lines */
export const nameParts = (label: string) => label.split(/(\S+-\S+)/).map((text, i) => ({text, nowrap: i % 2 === 1}));
