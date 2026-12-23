/* UI state that is not saved: the open screen, the session cursor and unsaved set entries. */
import type {DateKey} from '../model/types.ts';

export type View = 'today' | 'week' | 'hist' | 'setup' | 'sess';
export const TABS = {today: 'Today', week: 'Schedule', hist: 'Exercises'} as const;
export type Tab = keyof typeof TABS;

/** the set a rest follows, as plain data (saved with the open workout), for the rest bar's Skip */
export interface LoggedSet {
  /** where it is in the session's log: s.log[slot][k], and its ts, so Skip marks only this log */
  slot: string;
  k: number;
  ts: number;
}
/** the rest after a logged set, shown in place of the log controls; absolute times so it survives navigation,
 * the app being swiped away and (saved with the open workout, app/resume.svelte.ts) iOS closing it */
export interface RestState {
  session_id: string;
  /** Date.now() when rest ends; null = no rest: go straight to the next exercise (superset A to B) */
  ends_at: number | null;
  total_ms: number;
  finished: boolean;
  /** shown instead of a countdown when there is no rest, e.g. "Go: Kelso shrug" or "All sets logged" */
  headline: string;
  /** true once nothing is left to log after this set (it was an update, or the last set): the bar shows a check */
  nothing_left_to_log: boolean;
  logged: LoggedSet;
  /** the session screen the rest leads into: its bar shows there, gating that set; other screens show a header chip */
  page: number;
}

export const ui = $state({
  view: 'today' as View,
  /** waiting for the account's data: the first screen shows the animated logo */
  booting: true,
  /** the account's documents came from the server (or there is no account): safe to derive and save from them */
  serverData: false,
  /** why the account isn't in sync right now ('' when it is; worded by syncProblemMessage in app/sync.svelte.ts) */
  syncProblem: '' as '' | 'unreachable' | 'paused' | 'failed',
  /** how the week that just ended went (points.svelte.ts weekSummary), shown once on Today */
  endedWeekSummary: '',
  /** the last change to the plan (app/planChanges.svelte.ts), said that day on the screen it was made from,
      with its undo (`shownPlanChange`) */
  planChange: null as {text: string; view: View; date: DateKey; undo: () => void} | null,
  /** the open session: which screen (page) and which set on it */
  session: {id: null as string | null, page: 0, set: undefined as number | undefined},
  /** typed but not yet logged values, by "<slot>_<set>" + L (load), R (reps) or I (RIR) */
  draft: {} as Record<string, string | number>,
  rest: null as RestState | null,
  /** first day of the month shown in Schedule */
  calendarMonth: '' as DateKey,
  library: {query: '', muscle: ''},
});
