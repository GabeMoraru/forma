/* Points: XP for showing up and logging, levels, the weekly target and the streak.
   XP never goes down (except when a set is removed) and never depends on load, reps or RIR: an honest bad day must never cost points.
   Misses only cost the streak (and its bonus). Everything derives from finished sessions; a finished week's result
   freezes in cfg.weekTargets (settleWeeks) so later settings or a changed clock leave it alone. */
import {today} from '../lib/clock.svelte.ts';
import {add, monday} from '../lib/dates.ts';
import {plural} from '../lib/format.ts';
import {slotIndexOfLogKey} from './keys.ts';
import {blockEnd, blocks, doneOncePerSide} from './plan.svelte.ts';
import {DELOAD_DAYS, MAX_TRAINING_DAYS_IN_A_ROW, MAX_TRAINING_DAYS_PER_WEEK} from './program.ts';
import {countSets} from './select.svelte.ts';
import {roundOfSet} from './sets.ts';
import {dayMode, doneList, inBreak, isLiftDay, isVisit, liveSession, store} from './store.svelte.ts';
import type {DateKey, PlanMarks, Session, SetEntry} from './types.ts';

/** XP per event, before the streak bonus */
export const POINTS = {
  set: 10,
  /** a set whose rest was cut short with Skip */
  setRestSkipped: 5,
  finish: 50,
  /** every prescribed set logged */
  allSets: 25,
  /** the week's target reached */
  week: 100,
  /** the last workout of a block */
  block: 300,
  /** the first workout after a missed week: the week target it lost, so missing one on purpose never pays */
  comeback: 100,
} as const;
/** training days a week, when the usual week, the days-in-a-row limit and deload weeks allow that many */
export const WEEK_TARGET = MAX_TRAINING_DAYS_PER_WEEK;
/** streak bonus: +10% per week on target, up to +50% */
export const STREAK_STEP = 0.1,
  STREAK_MAX_WEEKS = 5;
/** weeks on target that earn a streak saver (one held at most): it keeps the streak through one short week */
export const STREAK_SAVER_WEEKS = 4;
const LEVEL_XP = 500;

export const multiplierFor = (streak: number) => 1 + STREAK_STEP * Math.min(STREAK_MAX_WEEKS, streak);
/** XP at which a level starts: 0, 500, 1414, 2598, 4000… */
export const levelStart = (level: number) => Math.round(LEVEL_XP * (level - 1) ** 1.5);
export function levelOf(xp: number) {
  let level = 1;
  while (levelStart(level + 1) <= xp) level++;
  return level;
}

/* ---------- weeks ---------- */
/** hit: target reached; held: short, but only by announced skips or time off (streak holds; this week can still be hit); saved: short, with a workout done, and
    a streak saver spent (streak holds); missed: streak resets; rest: nothing to do (deload, no lift days); open: this week, target not reached yet */
export type WeekResult = 'hit' | 'held' | 'saved' | 'missed' | 'rest' | 'open';
export interface Week {
  monday: DateKey;
  target: number;
  /** the target with announced skips (Rest picked for a planned day) and time off taken out: this many hold the streak */
  excused: number;
  done: number;
  result: WeekResult;
  /** weeks on target in a row once this week counts */
  streak: number;
  /** the streak bonus this week's workouts earn (from the streak before it) */
  multiplier: number;
  /** a streak saver is ready once this week counts */
  saver: boolean;
  /** a missed week came before, with no workout since: this week's first one earns the comeback bonus */
  comeback: boolean;
}

// the dead (deload) week after each block's last workout
const deadDays = $derived.by(() => {
  const done = doneList(),
    out = new Set<DateKey>();
  for (const b of blocks()) {
    const last = b.gen && b.start > 0 ? done[b.start - 1] : undefined;
    if (last) for (let i = 1; i <= DELOAD_DAYS; i++) out.add(add(last.date, i));
  }
  return out;
});
/** a day of a deload week (no target, no workouts) */
export const isDeadDay = (d: DateKey) => deadDays.has(d);
const forcedDay = (d: DateKey, {on, skip, breaks}: PlanMarks) =>
  !!on[d] && !skip[d] && !deadDays.has(d) && !inBreak(d, breaks);
/** announced skips (Rest picked for a planned day) a week forgives: more than this and the week is judged as missed */
export const SKIPS_EXCUSED = 1;
/** The week's plan days, Monday first: lift days from the first workout on, outside deload, time off or not. This week's days that have
    passed keep what they were when last seen (cfg.weekLiftDays), so a later change of plan (usual week, forced days, a
    deload starting) re-judges only the days left and never forgives a day already missed. */
function planDaysOf(week: DateKey, first: DateKey, marks: PlanMarks = store.cfg): boolean[] {
  const seen = store.cfg.weekLiftDays,
    kept = seen?.monday === week ? seen.days : null;
  return [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const d = add(week, i);
    return kept && d < today() ? !!kept[i] : d >= first && !deadDays.has(d) && isLiftDay(d, {...marks, breaks: []});
  });
}
/* The training days the planner (computePlan) could fit in the week, at most WEEK_TARGET: plan days, never more than MAX_TRAINING_DAYS_IN_A_ROW in a row
   counting the days trained before and the forced days just after (into next week too). A day already trained always
   counts, whatever the settings say now, so the target never drops below what was done. `excused` skipped days count
   as closed (the target after announced skips); other skips stay open. */
function capacity(week: DateKey, planDays: boolean[], trained: Set<DateKey>, excused: number, marks: PlanMarks) {
  let run = 0,
    n = 0;
  while (run < MAX_TRAINING_DAYS_IN_A_ROW && trained.has(add(week, -run - 1))) run++;
  for (let i = 0; i < 7; i++) {
    const d = add(week, i);
    let open = trained.has(d) || planDays[i];
    if (open && !trained.has(d) && marks.skip[d] && excused > 0) {
      open = false;
      excused--;
    }
    let ahead = 0;
    while (ahead < MAX_TRAINING_DAYS_IN_A_ROW && forcedDay(add(d, ahead + 1), marks)) ahead++;
    if (open && (trained.has(d) || run + ahead < MAX_TRAINING_DAYS_IN_A_ROW)) {
      n++;
      run++;
    } else run = 0;
  }
  return Math.min(WEEK_TARGET, n);
}
/** An open week's target as its plan days still allow, never above the target first seen (cfg.weekTargets), and that
    target with time off and announced skips taken out: SKIPS_EXCUSED, plus one for each extra day added that week (a
    workout moved off its day is no skip). Time off never lowers the target itself, or it would earn XP and streak. */
function openWeekTargets(week: DateKey, first: DateKey, trained: Set<DateKey>, marks: PlanMarks) {
  const planDays = planDaysOf(week, first, marks),
    daysNotOff = planDays.map((planned, i) => planned && !inBreak(add(week, i), marks.breaks)),
    extraDays = [0, 1, 2, 3, 4, 5, 6]
      .map((i) => add(week, i))
      .filter((d) => forcedDay(d, marks) && dayMode(d) !== 'pref').length,
    target = Math.min(
      store.cfg.weekTargets?.[week]?.[0] ?? WEEK_TARGET,
      capacity(week, planDays, trained, 0, {...marks, breaks: []}),
    );
  return {target, excused: Math.min(target, capacity(week, daysNotOff, trained, SKIPS_EXCUSED + extraDays, marks))};
}
/** the training days that keep the streak in the week of `date` (this one or a later one), were the plan marked so */
export function daysToKeepStreak(date: DateKey, marks: PlanMarks = store.cfg): number {
  const done = doneList();
  return openWeekTargets(monday(date), done[0]?.date ?? today(), new Set(done.map((s) => s.date)), marks).excused;
}
/** distinct training days, by week: two workouts on one day count once */
const daysIn = (done: Session[]) => {
  const out = new Map<DateKey, Set<DateKey>>();
  done.forEach((s) => {
    const m = monday(s.date);
    if (!out.has(m)) out.set(m, new Set());
    out.get(m)?.add(s.date);
  });
  return out;
};
/** a week whose result is final: settled once it ended, or from older saves ([target, excused], up to weeksFinal) */
const sealedEntry = (m: DateKey) => {
  const entry = store.cfg.weekTargets?.[m];
  return entry && (entry.length === 3 || m <= (store.cfg.weeksFinal ?? '')) ? entry : undefined;
};
const allWeeks = $derived.by(() => {
  const done = doneList(),
    first = done[0]?.date ?? today(),
    now = monday(today()),
    trained = new Set(done.map((s) => s.date)),
    days = daysIn(done),
    stillOpen = weekWithOpenWorkout();
  const out: Week[] = [];
  let streak = 0,
    saver = false,
    weeksTowardSaver = 0,
    comeback = false;
  // from the first workout's week (this week at the latest: a workout dated ahead of this device's clock waits)
  for (let m = monday(first < today() ? first : today()); m <= now; m = add(m, 7)) {
    // A sealed week keeps its target, excused and count for good (today's settings and clock never rewrite history).
    const sealed = sealedEntry(m),
      {target, excused} = sealed
        ? {target: sealed[0], excused: sealed[1]}
        : openWeekTargets(m, first, trained, store.cfg),
      count = sealed?.[2] ?? days.get(m)?.size ?? 0,
      multiplier = multiplierFor(streak);
    const result: WeekResult =
        target === 0
          ? 'rest'
          : count >= target
            ? 'hit'
            : excused < target && count >= excused
              ? 'held'
              : (m === now || m === stillOpen) && !sealed
                ? 'open'
                : saver && streak && count
                  ? 'saved'
                  : 'missed',
      earnsComeback = comeback;
    if (result === 'hit') {
      streak++;
      if (!saver && ++weeksTowardSaver === STREAK_SAVER_WEEKS) {
        saver = true;
        weeksTowardSaver = 0;
      }
    } else if (result === 'saved') saver = false;
    else if (result === 'missed') streak = weeksTowardSaver = 0;
    comeback = result === 'missed' || (comeback && !count);
    out.push({
      monday: m,
      target,
      excused,
      done: count,
      result,
      streak,
      multiplier,
      saver,
      comeback: earnsComeback,
    });
  }
  return out;
});
/** the week of a workout still open from an earlier day (carried past midnight with sets logged): that week stays
    open until it is finished, so finishing it counts */
const weekWithOpenWorkout = () => {
  const date = liveSession()?.date;
  return date && date < today() ? monday(date) : undefined;
};
/** every week from the first workout's to this one, oldest first */
export const weeks = (): Week[] => allWeeks;

/** Coming back after missed weeks, until the first workout: how many there were, and whether they ended a streak. */
export function comeback(): {weeksMissed: number; streakEnded: boolean} | null {
  const thisWeek = allWeeks.at(-1);
  if (!thisWeek?.comeback || thisWeek.done) return null;
  let weeksMissed = 0,
    streakEnded = false;
  for (const w of allWeeks.slice(0, -1).reverse()) {
    if (w.result !== 'missed') {
      // a week with nothing to do, or time off
      if (!w.done) continue;
      break;
    }
    weeksMissed++;
    // the bonus it paid came from the streak it then ended
    streakEnded = w.multiplier > 1;
    // trained in it: the weeks before were another absence
    if (w.done) break;
  }
  return {weeksMissed, streakEnded};
}
/** One line on how a finished week went, shown once on Today when it ends. A missed week gets none: Today's note
    looks ahead instead (schedule.svelte.ts `planNote`). */
export function weekSummary(w: Week): string {
  if (w.result === 'hit') return `Week on target: ${w.streak}-week streak`;
  if (w.result === 'held') {
    if (!w.streak) return '';
    const hadTimeOff = [0, 1, 2, 3, 4, 5, 6].some((i) => inBreak(add(w.monday, i)));
    return `Streak kept: ${hadTimeOff ? 'time off never breaks it' : 'you told Forma about the skip'}`;
  }
  if (w.result === 'saved') return `Streak saved. Hit ${STREAK_SAVER_WEEKS} weeks on target to earn another saver.`;
  return w.result === 'missed' ? '' : 'Off week done';
}
const sameNumbers = (a: readonly number[] | undefined, b: readonly number[]) =>
  !!a && a.length === b.length && a.every((x, i) => x === b[i]);
/** Keeps the weeks in cfg (call only once the account's data is in, and after the first workout: a new user's week
    starts with it): each open week's target as it stands (it only ever drops), this week's plan days, and a week's
    final [target, excused, done] once it ends. Returns the weeks that ended since the last call (to say how they went;
    none the first time, when all of history settles at once), or null when nothing changed. */
export function settleWeeks(): Week[] | null {
  const done = doneList();
  if (!done.length) return null;
  const now = monday(today()),
    final = store.cfg.weeksFinal,
    firstTime = !store.cfg.weekTargets,
    stillOpen = weekWithOpenWorkout(),
    all = weeks(),
    targets = {...store.cfg.weekTargets},
    ended: Week[] = [];
  let changed = false;
  for (const w of all) {
    if (store.cfg.weekTargets?.[w.monday]?.length === 3) continue;
    const over = w.monday < now && w.monday !== stillOpen;
    const entry: [number, number] | [number, number, number] = over
      ? [w.target, w.excused, w.done]
      : [w.target, w.excused];
    if (over) ended.push(w);
    if (sameNumbers(targets[w.monday], entry)) continue;
    targets[w.monday] = entry;
    changed = true;
  }
  const planDays = planDaysOf(now, done[0].date).map((x) => +x);
  const kept = store.cfg.weekLiftDays;
  // (a later week's, kept while the clock is set back, stays: setting it back can't rewrite days already past)
  if (!kept || kept.monday < now || (kept.monday === now && !sameNumbers(kept.days, planDays))) {
    store.cfg.weekLiftDays = {monday: now, days: planDays};
    changed = true;
  }
  if (!changed) return null;
  store.cfg.weekTargets = targets;
  // weeksFinal stops short of a week still open: older 2-number entries up to it count as sealed
  const lastEnded = ended.filter((w) => !stillOpen || w.monday < stillOpen).at(-1)?.monday;
  if (lastEnded && lastEnded > (final ?? '')) store.cfg.weeksFinal = lastEnded;
  return firstTime ? [] : ended.filter((w) => w.monday > (final ?? ''));
}

/** Records the sets prescribed on finished workouts saved before that was kept, so their "every set" bonus stops
    following today's equipment. Returns the ids to save. */
export function stampPlanned(): string[] {
  const ids: string[] = [];
  for (const s of Object.values(store.sess))
    if (s.done && s.planned === undefined && loggedEntries(s).length) {
      s.planned = countSets(s);
      ids.push(s.id);
    }
  return ids;
}

/* ---------- XP ---------- */
export interface PointsLine {
  label: string;
  xp: number;
}
export interface SessionPoints {
  id: string;
  lines: PointsLine[];
  total: number;
}
const loggedEntries = (s: Session): SetEntry[] => Object.values(s.log).flat().filter(Boolean) as SetEntry[];
/** the sets XP counts: a unilateral exercise's two sides (Left, Right) are one set, its rest skipped if either side's was */
function setsForXp(s: Session) {
  let full = 0,
    skipped = 0;
  for (const [key, entries] of Object.entries(s.log)) {
    const perSide = doneOncePerSide(s, slotIndexOfLogKey(key)),
      sets = new Map<number, boolean>();
    entries.forEach((x, j) => {
      if (!x) return;
      const set = perSide ? roundOfSet(j) : j;
      sets.set(set, !!sets.get(set) || !!x.restSkipped);
    });
    sets.forEach((restSkipped) => (restSkipped ? skipped++ : full++));
  }
  return {full, skipped};
}

// each finished workout's sets, read once for the XP and the badges
const finishedSets = $derived(new Map(doneList().map((s) => [s.id, loggedEntries(s)])));
// what each finished workout earns on its own (sets, finishing, every set): week inputs (usual week, skips, the date)
// don't touch it, so changing them only re-runs the cheap part below
const ownLines = $derived.by(() => {
  const out = new Map<string, PointsLine[]>(),
    firstOfDay = new Set<DateKey>();
  doneList().forEach((s) => {
    const sets = finishedSets.get(s.id) ?? [];
    // sessions from before the app (no sets) only count toward their week
    if (!sets.length) return;
    const {full, skipped} = setsForXp(s),
      lines: PointsLine[] = [];
    if (full) lines.push({label: plural(full, 'set'), xp: full * POINTS.set});
    if (skipped) lines.push({label: plural(skipped, 'set') + ', rest skipped', xp: skipped * POINTS.setRestSkipped});
    // finishing pays once a day: a second workout the same day earns its sets
    if (!firstOfDay.has(s.date)) {
      firstOfDay.add(s.date);
      lines.push({label: 'Finished', xp: POINTS.finish});
      if (loggedEverySet(s)) lines.push({label: 'Every set', xp: POINTS.allSets});
    }
    out.set(s.id, lines);
  });
  return out;
});
const ledger = $derived.by(() => {
  const all = weeks(),
    byWeek = new Map(all.map((w) => [w.monday, w])),
    lastWeek = all.at(-1),
    // the first workout dated after this week (the clock was set back) keeps its comeback bonus too
    comebackAhead = lastWeek && (lastWeek.result === 'missed' || (lastWeek.comeback && !lastWeek.done)),
    firstDateAhead = doneList().find((s) => lastWeek && monday(s.date) > lastWeek.monday)?.date,
    lastOfBlock = new Set(blocks().map(blockEnd)),
    daysSoFar = new Map<DateKey, Set<DateKey>>(),
    out = new Map<string, SessionPoints>();
  doneList().forEach((s, index) => {
    const m = monday(s.date),
      week = byWeek.get(m),
      seen = daysSoFar.get(m) ?? new Set<DateKey>(),
      newDay = !seen.has(s.date);
    seen.add(s.date);
    daysSoFar.set(m, seen);
    // a workout dated after this week (the clock was set back) keeps this week's bonus, so XP never drops
    const own = ownLines.get(s.id),
      bonusWeek = week ?? (lastWeek && m > lastWeek.monday ? lastWeek : undefined);
    if (!own || !bonusWeek) return;
    const lines = [...own];
    if (week?.result === 'hit' && newDay && seen.size === week.target)
      lines.push({label: 'Week target', xp: POINTS.week});
    if ((week ? week.comeback : comebackAhead && s.date === firstDateAhead) && newDay && seen.size === 1)
      lines.push({label: 'Comeback', xp: POINTS.comeback});
    if (lastOfBlock.has(index)) lines.push({label: 'Block done', xp: POINTS.block});
    const base = lines.reduce((sum, x) => sum + x.xp, 0),
      bonus = Math.round(base * (bonusWeek.multiplier - 1));
    if (bonus) lines.push({label: `Streak ×${bonusWeek.multiplier.toFixed(1)}`, xp: bonus});
    out.set(s.id, {id: s.id, lines, total: base + bonus});
  });
  return out;
});
/** what a finished session earned, line by line */
export const sessionPoints = (id: string): SessionPoints | undefined => ledger.get(id);

export interface Progress {
  xp: number;
  level: number;
  /** XP where this level starts and the next one does */
  from: number;
  to: number;
  streak: number;
  best: number;
  /** a streak saver is ready */
  saver: boolean;
  /** this week: its target and its streak bonus (`week.multiplier`) */
  week: Week;
  workouts: number;
}
const progress = $derived.by((): Progress => {
  let xp = 0;
  ledger.forEach((x) => (xp += x.total));
  const all = weeks(),
    level = levelOf(xp),
    // a week still open keeps the streak it started with; settled weeks set it
    streak = all.at(-1)?.streak ?? 0;
  return {
    xp,
    level,
    from: levelStart(level),
    to: levelStart(level + 1),
    streak,
    best: Math.max(0, ...all.map((w) => w.streak)),
    saver: !!all.at(-1)?.saver,
    week: all.at(-1) as Week,
    workouts: ledger.size,
  };
});
export const points = (): Progress => progress;

/* ---------- badges ---------- */
/* A family is one count and its tiers (badge id -> the count it takes). Ids are a contract: shared profiles hold them.
   None rewards load, bests, or training more than planned. */
const BADGE_FAMILIES = {
  workouts: {
    name: 'Workouts',
    hint: 'Finish workouts.',
    tiers: {first: 1, w10: 10, w25: 25, w50: 50, w100: 100, w200: 200},
    title: (n: number) => (n === 1 ? 'First workout' : n + ' workouts'),
  },
  streak: {
    name: 'Streak',
    hint: 'Reach your target week after week.',
    tiers: {s4: 4, s12: 12, s26: 26},
    title: (n: number) => n + '-week streak',
  },
  weeks: {
    name: 'On target',
    hint: 'Weeks on target, in a row or not.',
    tiers: {t4: 4, t12: 12, t26: 26, t52: 52},
    title: (n: number) => n + ' weeks on target',
  },
  blocks: {
    name: 'Blocks',
    hint: 'Finish whole blocks.',
    tiers: {block: 1, b3: 3, b6: 6},
    title: (n: number) => (n === 1 ? 'Block done' : n + ' blocks'),
  },
  rest: {
    name: 'Full rest',
    hint: 'Workouts with no rest skipped.',
    tiers: {r5: 5, r25: 25, r100: 100},
    title: (n: number) => n + ' fully rested',
  },
  company: {
    name: 'Good company',
    hint: 'Cheer your friends’ workouts.',
    tiers: {c1: 1, c10: 10, c50: 50},
    title: (n: number) => plural(n, 'cheer') + ' sent',
  },
  everySet: {
    name: 'Every set',
    hint: 'Log every set of every workout in a week on target.',
    tiers: {full: 1},
    title: () => 'Every set for a week',
  },
  comeback: {
    name: 'Comeback',
    hint: 'Train again after a missed week.',
    tiers: {comeback: 1},
    title: () => 'Comeback',
  },
  visit: {name: 'Guest gym', hint: 'Train at another gym.', tiers: {visit: 1}, title: () => 'Guest gym'},
} as const;
export type BadgeFamilyId = keyof typeof BADGE_FAMILIES;
export interface Badge {
  id: string;
  family: BadgeFamilyId;
  name: string;
  /** the family's count that earns it */
  need: number;
  /** its place in its family, low to high in three steps: the medal's metal */
  rank: 0 | 1 | 2;
  earned: boolean;
}
export interface BadgeFamily {
  id: BadgeFamilyId;
  name: string;
  hint: string;
  /** how far the next tier is counted */
  count: number;
  tiers: Badge[];
}
/** every prescribed set logged */
export const loggedEverySet = (s: Session) => loggedEntries(s).length >= (s.planned ?? countSets(s));
const badgeFamilies = $derived.by((): BadgeFamily[] => {
  const {workouts, best, streak} = progress,
    done = doneList(),
    real = done.filter((s) => finishedSets.get(s.id)?.length),
    hitWeeks = weeks().filter((w) => w.result === 'hit'),
    counts: Record<BadgeFamilyId, number> = {
      workouts,
      streak,
      weeks: hitWeeks.length,
      blocks: blocks().filter((b) => done.length > blockEnd(b)).length,
      rest: real.filter((s) => finishedSets.get(s.id)?.every((x) => !x.restSkipped)).length,
      company: store.cfg.cheered?.length ?? 0,
      everySet: +hitWeeks.some((w) => done.filter((s) => monday(s.date) === w.monday).every(loggedEverySet)),
      comeback: +[...ledger.values()].some(({lines}) => lines.some((x) => x.label === 'Comeback')),
      visit: +real.some((s) => isVisit(s.gym)),
    };
  return Object.entries(BADGE_FAMILIES).map(([key, {name, hint, tiers, title}]) => {
    const id = key as BadgeFamilyId,
      // a streak that ended still earned its badge
      reached = id === 'streak' ? best : counts[id],
      needs = Object.entries(tiers);
    return {
      id,
      name,
      hint,
      count: counts[id],
      tiers: needs.map(([badge, need], i) => ({
        id: badge,
        family: id,
        name: title(need),
        need,
        rank: Math.floor((i * 3) / needs.length) as Badge['rank'],
        earned: reached >= need,
      })),
    };
  });
});
export const badgesByFamily = (): BadgeFamily[] => badgeFamilies;
export const badges = (): Badge[] => badgeFamilies.flatMap((family) => family.tiers);
/** A badge's name by its id. A friend's newer build can have tiers this one lacks: a family's next one is named by its
    rule, an unknown family just "Badge". */
export function badgeName(id: string): string {
  const known = badges().find((badge) => badge.id === id);
  if (known) return known.name;
  const [, letter, count] = /^([a-z])(\d{1,4})$/.exec(id) ?? [],
    family = Object.values(BADGE_FAMILIES).find(({tiers}) =>
      Object.keys(tiers).some((tier) => RegExp(`^${letter}\\d`).test(tier)),
    );
  return family && count ? family.title(Number(count)) : 'Badge';
}
export interface NextBadge {
  badge: Badge;
  count: number;
}
/** a family's next tier, and how far it is */
export const nextTier = ({tiers, count}: BadgeFamily): NextBadge | null => {
  const badge = tiers.find((tier) => !tier.earned);
  return badge ? {badge, count} : null;
};
/** The nearest badge that takes counting. Never cheers: nobody is asked to send them. */
export const nextBadge = (): NextBadge | null =>
  badgeFamilies
    .filter(({id, tiers}) => tiers.length > 1 && id !== 'company')
    .flatMap((family) => nextTier(family) ?? [])
    .reduce<NextBadge | null>((a, b) => (a && a.count / a.badge.need >= b.count / b.badge.need ? a : b), null);
