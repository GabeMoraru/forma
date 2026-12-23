import {viewTransition} from '../lib/motion.ts';
import {newUserConfig, saveCfg, store} from '../model/store.svelte.ts';
import {sheet} from './sheet.svelte.ts';
import {ui, type View} from './ui.svelte.ts';

// a pushed or popped screen changes a frame later (View Transition): a repeat goTo to it is a no-op, a newer one wins
let pending_view: View | null = null,
  navigation_serial = 0;
/** Opens a screen. Onboarding (gym setup, then the schedule) ends at the first other screen. */
export function goTo(view: View) {
  if (pending_view === view) return;
  const serial = ++navigation_serial;
  pending_view = null;
  if (store.cfg.onboarding && view !== 'setup' && view !== 'week') {
    delete store.cfg.onboarding;
    saveCfg();
  }
  const show = () => {
    if (serial !== navigation_serial) return;
    pending_view = null;
    ui.view = view;
    scrollTo(0, 0);
  };
  // opening a workout pushes it in (its title morphs from Today's), Back pops it; other screens slide in App.svelte
  const push = view === 'sess' && ui.view !== 'sess',
    pop = ui.view === 'sess' && view === 'today';
  if (push || pop) {
    pending_view = view;
    const transition = viewTransition(push ? 'push' : 'pop', show);
    // a sheet opened with the screen change (finishing a workout) covers it: no transition under it
    queueMicrotask(() => {
      if (sheet.open) transition?.skipTransition();
    });
  } else show();
}
/** A new user's first step: the gym. Unsaved until they go on, so an account's own settings arriving late still win. */
export function beginSetup() {
  store.cfg = {...newUserConfig(), ...store.cfg};
  ui.view = 'setup';
}
