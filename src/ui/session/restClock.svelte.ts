/* The rest's countdown on the workout screen, and what happens there when it ends. */
import {ui} from '../../app/ui.svelte.ts';
import {animate, EASE} from '../../lib/motion.ts';

/** the rest running in this workout; make it while the screen's component is being set up (it runs effects) */
export function restClock(sessionId: () => string | undefined) {
  // the rest digits update four times a second while it runs; the ring drains as one CSS animation (RestRing.svelte)
  const rest = $derived(ui.rest && ui.rest.session_id === sessionId() ? ui.rest : null);
  let now = $state(Date.now());
  $effect(() => {
    if (!rest?.ends_at || rest.finished) return;
    now = Date.now();
    const timer = setInterval(() => (now = Date.now()), 250);
    return () => clearInterval(timer);
  });
  // a running rest gates the next set: its weight and reps can be set, but its RIR and Log set wait for the rest's end
  const resting = $derived(!!rest?.ends_at && !rest.finished);
  // the screen stays on while a rest runs, so the countdown is there at a glance (iOS drops the lock when hidden)
  $effect(() => {
    if (!resting || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | null = null,
      asking = false,
      live = true;
    const hold = () => {
      if (asking || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      asking = true;
      navigator.wakeLock.request('screen').then(
        (l) => {
          asking = false;
          if (live) lock = l;
          else l.release().catch(() => {});
        },
        () => (asking = false),
      );
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', hold);
      lock?.release().catch(() => {});
    };
  });
  const secondsLeft = $derived(
    rest?.ends_at && !rest.finished ? Math.max(0, Math.ceil(Math.min(rest.total_ms, rest.ends_at - now) / 1000)) : 0,
  );
  return {
    get rest() {
      return rest;
    },
    get resting() {
      return resting;
    },
    get secondsLeft() {
      return secondsLeft;
    },
  };
}
// rest over (run out or skipped) on the screen it gates: Log set unlocks with a sweep of light and a lift, and a
// ring that ran out pops
export function showRestOver(clock: ReturnType<typeof restClock>, pageIndex: () => number) {
  let gatedPage: number | null = null;
  $effect(() => {
    const unlocked = gatedPage === pageIndex() && !clock.resting;
    gatedPage = clock.resting && clock.rest ? clock.rest.page : null;
    if (!unlocked) return;
    animate(
      document.querySelector('#log .sheen'),
      [{transform: 'translateX(-100%)'}, {transform: 'translateX(260%)'}],
      // even speed across the middle, so the light is seen travelling, not just arriving
      {duration: 950, easing: 'cubic-bezier(.45,.05,.35,1)'},
    );
    animate(
      document.getElementById('log'),
      [{transform: 'none'}, {transform: 'translateY(-3px) scale(1.025)', offset: 0.35}, {transform: 'none'}],
      {duration: 560, easing: EASE.spring},
    );
    animate(
      document.querySelector('#rest.done .restRing'),
      [
        {transform: 'rotate(-90deg)'},
        {transform: 'rotate(-90deg) scale(1.16)', offset: 0.4},
        {transform: 'rotate(-90deg)'},
      ],
      {duration: 520, easing: EASE.spring},
    );
  });
}
