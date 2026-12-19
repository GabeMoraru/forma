/* Starting and finishing a workout session. */
import {today} from '../lib/clock.svelte.ts';
import {weekdayAndDayOfMonth} from '../lib/dates.ts';
import {toast} from '../lib/feedback.svelte.ts';
import {curBlock, microNo, preview, templatesOf} from '../model/plan.svelte.ts';
import {badges, points, sessionPoints} from '../model/points.svelte.ts';
import {plan} from '../model/schedule.svelte.ts';
import {countSets, exAt, freezeVer, pagesOf, prevEntry, slotsOf, verdict} from '../model/select.svelte.ts';
import {
  gymFor,
  gymName,
  liveSession,
  loggedSets,
  saveCfg,
  saveSess,
  store,
  totalLogged,
  trainedOn,
} from '../model/store.svelte.ts';
import type {PlannedSession, Session} from '../model/types.ts';
import CompleteSheet from '../ui/sheets/CompleteSheet.svelte';
import {goTo} from './navigation.ts';
import {openSheet} from './sheet.svelte.ts';
import {ui, type RestState} from './ui.svelte.ts';

/** Opens the logger for the next workout, creating today's session (and freezing its block) on first start. */
export function startSess(next: PlannedSession) {
  // only the open workout carries on (today's, or an earlier day's with sets logged); one opened on an earlier day and
  // never logged stays behind, so today's workout is dated today and trains at today's gym
  const live = liveSession();
  let s = live?.tpl === next.tpl ? live : undefined;
  if (!s) {
    if (!slotsOf(preview({...next, gym: gymFor(today())})).length)
      return toast('No exercises available. Check gym equipment.');
    if (trainedOn(today())) return toast('One workout a day. The next one is tomorrow.');
    const id = 's_' + today() + '_' + next.tpl,
      b = curBlock();
    store.sess[id] = {
      id,
      tpl: next.tpl,
      date: today(),
      gym: gymFor(today()),
      log: {},
      started: Date.now(),
      blk: b.id,
      micro: microNo(),
      unilateralSetsPerSide: 1,
    };
    s = store.sess[id];
    if (b.gen && !store.cfg.frozen?.[b.id]) {
      store.cfg.frozen = {...store.cfg.frozen, [b.id]: b.tpl};
      saveCfg();
    }
    if (freezeVer(b)) saveCfg();
    if (store.cfg.skip[today()]) {
      delete store.cfg.skip[today()];
      saveCfg();
    }
    saveSess(id);
  }
  const session = s;
  const first = pagesOf(session).findIndex((pg) => pg.some(({sl, i}) => loggedSets(session, i) < sl.sets));
  if (ui.session.id !== session.id) {
    endRest();
    ui.session = {id: session.id, page: first < 0 ? 0 : first, set: undefined};
    ui.draft = {};
  }
  goTo('sess');
}

/* ---------- rest between sets ---------- */
let restFinishTimer: ReturnType<typeof setTimeout> | undefined;
let restClearTimer: ReturnType<typeof setTimeout> | undefined;
let restSerial = 0;

/** Starts the rest after a logged set (seconds null: no rest, go straight to the superset partner). */
export function startRest({
  seconds,
  ...details
}: {seconds: number | null} & Omit<RestState, 'ends_at' | 'total_ms' | 'finished'>) {
  endRest();
  const total_ms = (seconds ?? 0) * 1000;
  ui.rest = {...details, ends_at: seconds ? Date.now() + total_ms : null, total_ms, finished: false};
  scheduleRestEnd();
}
/** A rest saved before iOS closed the app (app/resume.svelte.ts) carries on from its deadline. */
export function resumeRest(rest: RestState) {
  endRest();
  ui.rest = rest;
  scheduleRestEnd();
}
// the stored copy of the set a rest follows, while it is still that log of an open session
function loggedEntry(r: RestState) {
  const s = store.sess[r.session_id],
    entry = s?.log[r.logged.slot]?.[r.logged.k];
  return s && !s.done && entry && entry.ts === r.logged.ts ? {s, entry} : null;
}
/** The rest bar's Skip: ends the rest early and marks the set, which earns fewer points. */
export function skipRest() {
  const found = ui.rest && loggedEntry(ui.rest);
  if (found) {
    found.entry.restSkipped = 1;
    saveSess(found.s.id);
  }
  endRest();
}
export function endRest() {
  clearTimeout(restFinishTimer);
  clearTimeout(restClearTimer);
  restSerial++;
  ui.rest = null;
}
// at the deadline: say so wherever the user is, then fold the rest away.
// iOS pauses a Home Screen app as soon as it is swiped away, and its timers with it (they run late on return,
// by however long the phone slept): coming back to the front measures the deadline again.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && ui.rest && !ui.rest.finished) scheduleRestEnd();
});
function scheduleRestEnd() {
  clearTimeout(restFinishTimer);
  const endsAt = ui.rest?.ends_at,
    serial = restSerial;
  if (!endsAt) return;
  restFinishTimer = setTimeout(
    () => {
      if (serial !== restSerial || !ui.rest) return;
      ui.rest.finished = true;
      toast('Rest done');
      restClearTimer = setTimeout(() => serial === restSerial && endRest(), 6000);
    },
    Math.max(0, endsAt - Date.now()),
  );
}

/** The next planned workout's name and day ("Sat 19"), e.g. after skipping today or finishing. */
export function nextWorkout(): {name: string; day: string} | null {
  const next = plan(1)[0];
  if (!next) return null;
  const session = preview(next as PlannedSession);
  return {name: templatesOf(session)[session.tpl].name, day: weekdayAndDayOfMonth(session.date)};
}

/** Marks a session done and shows how its sets compare with last time. */
export function finish(s: Session) {
  endRest();
  let up = 0,
    same = 0,
    down = 0,
    volume = 0;
  Object.entries(s.log).forEach(([key, arr]) => {
    const i = +key.split(':')[1],
      station = exAt(s, i) + '@' + s.gym;
    arr.forEach((x, j) => {
      if (!x) return;
      volume += x.load * x.reps;
      const result = verdict(x, prevEntry(station, j, s.id));
      if (result === 'up') up++;
      else if (result === 'down') down++;
      else if (result) same++;
    });
  });
  const xpBefore = points().xp,
    earnedBefore = new Set(
      badges()
        .filter((b) => b.earned)
        .map((b) => b.id),
    );
  s.planned = countSets(s);
  s.done = true;
  s.finished = Date.now();
  saveSess(s.id);
  // the time it took: from the start to the finish, but a workout left open (carried into the next day) counts from
  // shortly before its first logged set to shortly after its last
  const setTimes = Object.values(s.log)
      .flat()
      .map((x) => x?.ts)
      .filter((ts): ts is number => !!ts),
    timeAroundSetsMs = 15 * 60000,
    startedAt = setTimes.length ? Math.max(s.started ?? 0, Math.min(...setTimes) - timeAroundSetsMs) : s.started,
    finishedAt = setTimes.length ? Math.min(s.finished, Math.max(...setTimes) + timeAroundSetsMs) : s.finished;
  goTo('today');
  openSheet(templatesOf(s)[s.tpl].name + ' complete', CompleteSheet, {
    sets: totalLogged(s),
    gym: gymName(s.gym),
    up,
    same,
    down,
    volume: Math.round(volume),
    minutes: startedAt ? Math.max(1, Math.round((finishedAt - startedAt) / 60000)) : null,
    next: nextWorkout(),
    earned: sessionPoints(s.id) ?? null,
    xpBefore,
    streak: points().streak,
    newBadges: badges()
      .filter((b) => b.earned && !earnedBefore.has(b.id))
      .map((b) => b.name),
  });
}
