/** a load in lb, to one decimal, or a dash */
export const fmtL = (l: number | null | undefined) => (l == null ? '—' : Math.round(l * 10) / 10 + '');

/** the word for a count: "set" for 1, else "sets" (or `pluralForm` for an irregular word) */
export const countWord = (count: number, singular: string, pluralForm = singular + 's') =>
  count === 1 ? singular : pluralForm;
/** a count and its word: "1 set", "2 sets" */
export const plural = (count: number, singular: string, pluralForm?: string) =>
  count + ' ' + countWord(count, singular, pluralForm);
