/** a load in lb, to one decimal, or a dash */
export const fmtL = (l: number | null | undefined) => (l == null ? '—' : Math.round(l * 10) / 10 + '');

/** a set's weight and reps: "95 × 6", or "8 reps" with no weight */
export const loadAndReps = ({load, reps}: {load: number | null; reps: number}) =>
  load ? fmtL(load) + ' × ' + reps : plural(reps, 'rep');

/** the word for a count: "set" for 1, else "sets" (or `pluralForm` for an irregular word) */
export const countWord = (count: number, singular: string, pluralForm = singular + 's') =>
  count === 1 ? singular : pluralForm;
/** a count and its word: "1 set", "2 sets" */
export const plural = (count: number, singular: string, pluralForm?: string) =>
  count + ' ' + countWord(count, singular, pluralForm);
