/* The open workout survives iOS closing the app in the background: its screen, typed values and rest are saved
   when the app is hidden and put back at the next launch. Logged sets are already saved (model/store.svelte.ts). */
import {liveSession, store} from '../model/store.svelte.ts';
import {endRest, resumeRest} from './session.ts';
import {ui, type RestState} from './ui.svelte.ts';

export const RESUME_KEY = 'wp1r';
/** older than this, a launch opens on Today as usual */
const KEEP_MS = 6 * 3600_000;

interface Saved {
  at: number;
  session: typeof ui.session;
  draft: typeof ui.draft;
  rest: RestState | null;
}

/** Saves the open workout, or forgets it when none is open. */
export function saveResume() {
  try {
    if (ui.view === 'sess' && ui.session.id) {
      const saved: Saved = {at: Date.now(), ...$state.snapshot({session: ui.session, draft: ui.draft, rest: ui.rest})};
      localStorage.setItem(RESUME_KEY, JSON.stringify(saved));
    } else localStorage.removeItem(RESUME_KEY);
  } catch {
    // no storage: a relaunch opens on Today
  }
}
// iOS may close a hidden app without another word, so save as it goes
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && saveResume());
addEventListener('pagehide', saveResume);

let tried = false;
/** Once the data is loaded: reopens the workout that was open when iOS closed the app. */
export function restoreResume() {
  if (tried) return;
  tried = true;
  let saved: Saved | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(RESUME_KEY) || 'null');
  } catch {
    // unreadable: start on Today
  }
  const id = saved?.session.id;
  if (!saved || !id || Date.now() - saved.at > KEEP_MS || liveSession()?.id !== id || !store.sess[id]) return;
  // the user already moved on during the launch
  if (ui.view !== 'today' || ui.session.id) return;
  ui.session = saved.session;
  ui.draft = saved.draft;
  endRest();
  // a rest that had already run out and was folding away stays gone
  // (saved before rests knew their screen: the screen that was open)
  if (saved.rest?.session_id === id && !saved.rest.finished)
    resumeRest({...saved.rest, page: saved.rest.page ?? saved.session.page});
  ui.view = 'sess';
}
