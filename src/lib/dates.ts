/* Dates as local "YYYY-MM-DD" strings (DateKey): they sort and compare as text. */
import type {DateKey} from '../model/types.ts';

/** weekday labels, Sunday first (as `Date.getDay()` and `dow()`) */
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** one-letter weekday labels, Sunday first */
export const WEEKDAY_LETTERS = WEEKDAYS.map((day) => day[0]);
export const pad = (n: number) => String(n).padStart(2, '0');
export const dateKey = (d: Date): DateKey => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
/** a real day written as a DateKey (data from another account or device may hold anything) */
export const isDateKey = (value: unknown): value is DateKey =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && dateKey(pd(value)) === value;
export const pd = (s: DateKey) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
// the scheduler adds days in tight loops; the same few hundred dates come up again and again
const added = new Map<string, DateKey>();
export const add = (s: DateKey, n: number): DateKey => {
  const memo = s + '+' + n;
  let out = added.get(memo);
  if (out === undefined) {
    const d = pd(s);
    d.setDate(d.getDate() + n);
    out = dateKey(d);
    if (added.size > 20000) added.clear();
    added.set(memo, out);
  }
  return out;
};
/** whole days from a to b */
export const daysBetween = (a: DateKey, b: DateKey) => Math.round((+pd(b) - +pd(a)) / 864e5);
const weekdays = new Map<DateKey, number>();
export const dow = (s: DateKey) => {
  let d = weekdays.get(s);
  if (d === undefined) weekdays.set(s, (d = pd(s).getDay()));
  return d;
};
export const monday = (s: DateKey) => add(s, -((dow(s) + 6) % 7));
// made once: a new formatter for every date is slow in a long list
const monthAndDay = new Intl.DateTimeFormat(undefined, {month: 'short', day: 'numeric'}),
  englishMonthAndDay = new Intl.DateTimeFormat('en-US', {month: 'short', day: 'numeric'});
export const nice = (s: DateKey) => {
  const d = pd(s);
  return WEEKDAYS[d.getDay()] + ', ' + monthAndDay.format(d);
};
/** "Sat 19" */
export const weekdayAndDayOfMonth = (s: DateKey) => WEEKDAYS[dow(s)] + ' ' + pd(s).getDate();
export const shortDate = (s: DateKey) => englishMonthAndDay.format(pd(s));
export const timeLabel = (seconds: number) => Math.floor(seconds / 60) + ':' + pad(seconds % 60);
