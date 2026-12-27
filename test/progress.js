// Progression regression tests. Run: node test/progress.js (needs Playwright + Chromium).
// Reps, then load: a set that reached the top of its rep range last time gets more weight next time.
/* global pastWorkout, openWorkout */
import open, {launch} from './support/app.js';
import GYMS from './support/gyms.js';
const cfg = {
  days: [0, 1, 2, 3, 4, 5, 6].map((d) => ({g: [2, 3, 4].includes(d) ? 'work' : 'home', s: 'pref'})),
  gyms: GYMS,
  legacy: 1,
  on: {},
  skip: {},
  keep: {},
  steps: {},
  gym: {},
  setup: {},
  eqv: 2,
};
let fail = 0;
const check = (ok, name, info = '') => {
  if (!ok) fail++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n  ' + info));
};
(async () => {
  const b = await launch(),
    p = await b.newPage();
  await p.clock.setFixedTime(new Date('2026-12-19T09:00:00'));
  await p.addInitScript((c) => localStorage.setItem('wp1', JSON.stringify({cfg: c, sess: {}})), cfg);
  await open(p, {settleMs: 400});
  const rx = async (prev) =>
    p.evaluate((prev) => {
      const st = T.store,
        s = {id: 't', tpl: 'UB', date: '2026-12-19', gym: 'home', log: {}, blk: 'm4', micro: 9};
      const i = st.cfg.legacy ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].find((i) => T.exAt(s, i) === 'kelsoH') : 0,
        ex = T.exAt(s, i);
      st.sess.h = {
        id: 'h',
        tpl: 'UB',
        date: '2026-12-16',
        gym: 'home',
        done: true,
        blk: 'm4',
        micro: 8,
        ex: {[i]: ex},
        log: {['UB:' + i]: [prev]},
      };

      return {ex, range: T.slotAt(s, i).range, ...T.prescribe(s, i, 0)};
    }, prev);
  // Gabe's case: Kelso shrug 230 x 6 @ 0-1 last time, 1 RIR this week
  let r = await rx({load: 230, reps: 6, rir: 0.5});
  check(r.ex === 'kelsoH' && r.range[1] === 6, 'case uses the Kelso shrug at 4-6', JSON.stringify(r));
  check(
    r.load > 230 && r.reps >= 4 && /add weight/.test(r.why),
    'top of range last time adds weight',
    JSON.stringify(r),
  );
  r = await rx({load: 230, reps: 5, rir: 1});
  check(r.load === 230 && r.reps === 6, 'below the top: same weight, one more rep', JSON.stringify(r));
  r = await rx({load: 230, reps: 6, rir: 2});
  check(r.load > 230, 'top of range with reps to spare adds weight', JSON.stringify(r));
  // a 10 lb step on 60 lb can't land in 4-6: reps go above the range until it can, instead of stalling at 60 x 6
  r = await rx({load: 60, reps: 6, rir: 1});
  check(
    r.load === 60 && r.reps === 7 && /\+1 rep, weight step too big/.test(r.why),
    'step too big: add a rep first',
    JSON.stringify(r),
  );
  r = await rx({load: 60, reps: 9, rir: 1});
  check(r.load === 60 && r.reps === 10, 'rep bridge climbs up to 4 over the range', JSON.stringify(r));
  // 4 over the range: the bridge is done, the weight goes up a step from the bottom of the range
  r = await rx({load: 60, reps: 10, rir: 1});
  check(
    r.load === 70 && r.reps === 4 && /add weight/.test(r.why),
    'after the rep bridge, add weight',
    JSON.stringify(r),
  );
  // no load (bodyweight neck curl): reps carry the progress, never NaN, then a plate goes on
  const neck = (sets) =>
    p.evaluate((sets) => {
      const st = T.store,
        s = {id: 't', tpl: 'LA', date: '2026-12-19', gym: 'home', log: {}, blk: 'm4', micro: 9},
        i = T.templatesOf(s).LA.slots.findIndex((_, k) => T.exAt(s, k) === 'neck');
      st.sess.h = {
        id: 'h',
        tpl: 'LA',
        date: '2026-12-16',
        gym: 'home',
        done: true,
        blk: 'm4',
        micro: 8,
        ex: {[i]: 'neck'},
        log: {['LA:' + i]: sets},
      };
      s.log = {['LA:' + i]: [sets[0]]};
      return {i, range: T.slotAt(s, i).range, first: T.prescribe({...s, log: {}}, i, 0), second: T.prescribe(s, i, 1)};
    }, sets);
  r = await neck([{load: 0, reps: 10, rir: 1}]);
  check(
    r.i >= 0 && r.first.load === 0 && r.first.reps === 11 && Number.isFinite(r.second.reps) && r.second.load === 0,
    'bodyweight: one more rep, no NaN',
    JSON.stringify(r),
  );
  r = await neck([{load: 0, reps: 16, rir: 1}]);
  check(
    r.first.load === 5 && r.first.reps === r.range[0],
    'bodyweight past the rep bridge: add a plate',
    JSON.stringify(r),
  );
  // a rep past failure is not a full rep: 6 @ +1 is 5 full reps, not the top of the range
  r = await rx({load: 230, reps: 6, rir: -1});
  check(
    r.load === 230 && !/add weight/.test(r.why),
    'a rep past failure does not count toward the top',
    JSON.stringify(r),
  );
  // generated blocks: 1-2 sets an exercise, accessories 1, every other exercise reaches 2 by the last week,
  // nothing prescribed past failure, free-weight compounds never below 0-1
  r = await p.evaluate(() => {
    const out = {
        over: [],
        acc: [],
        short: [],
        fail: [],
        free: [],
        focus: [],
        rest: [],
        uni: [],
        longRest: 0,
        rises: [],
        early: [],
        together: [],
      },
      accessory = (e) => T.ACCESSORY_MUSCLES.includes(e.g),
      maxSets = T.MAX_SETS_PER_EXERCISE,
      lastRir = {},
      stepsIn = {};
    for (const b of T.blocks().filter((x) => x.gen)) {
      const lower = ['quads', 'hams', 'calves'];
      if (!b.f1.some((g) => lower.includes(g)) || b.f1.every((g) => lower.includes(g))) out.focus.push(b.id);
      for (let m = 1; m <= b.len; m++)
        for (const tpl of T.ORDER)
          for (const gym of ['home', 'work']) {
            const s = {id: 'x', tpl, gym, date: '2027-06-01', log: {}, blk: b.id, micro: m},
              day = `${b.id} ${tpl} ${gym}`;
            b.tpl[tpl].slots.forEach((_, i) => {
              const ex = T.exAt(s, i);
              if (!ex) return;
              const sl = T.slotAt(s, i),
                n = sl.sides ? sl.sets / 2 : sl.sets,
                e = T.EX[ex],
                tag = `${b.id} m${m} ${tpl} ${ex}`;
              if (n > maxSets) out.over.push(tag);
              if (accessory(e) && n > T.MIN_SETS_PER_EXERCISE) out.acc.push(tag);
              else if (m === b.len && n < maxSets && !accessory(e)) out.short.push(tag);
              if (sl.rir.some((v) => v < 0)) out.fail.push(tag);
              if (
                e.c &&
                T.FREE_WEIGHT_LOADINGS.includes(e.eq) &&
                sl.rir.some((v) => v < T.FREE_WEIGHT_COMPOUND_MIN_RIR)
              )
                out.free.push(tag);
              const long = T.LONG_REST_EXERCISES.includes(ex);
              if (long) out.longRest++;
              const rest = long ? T.LONG_REST_SECONDS : sl.sides || e.uni ? T.UNILATERAL_REST_SECONDS : T.REST_SECONDS;
              if (sl.rest !== rest) out.rest.push(`${tag} ${sl.rest}s`);
              if (!!e.uni !== !!sl.sides || sl.sets !== sl.rir.length) out.uni.push(tag);
              // the last set's RIR, week by week: it only falls, and reaches the ladder's end only in the last week
              const last = sl.rir.at(-1),
                prev = (lastRir[day + i] ??= []).at(-1);
              if (prev !== undefined && last > prev) out.rises.push(tag);
              if (m > T.EASY_WEEKS) {
                if (last === T.RIR_LADDER.at(-1) && m < b.len) out.early.push(tag);
                if (m > T.EASY_WEEKS + 1 && last < prev && m < b.len) (stepsIn[`${day} m${m}`] ??= []).push(ex);
              }
              lastRir[day + i].push(last);
            });
          }
    }
    // the exercises step down in turn: never most of a workout in one week
    for (const [week, exs] of Object.entries(stepsIn)) if (exs.length > 2) out.together.push(`${week}: ${exs}`);
    return out;
  });
  check(!r.over.length, 'no exercise over the most sets a day', r.over.slice(0, 5).join('; '));
  check(!r.acc.length, 'accessories stay at the least sets', r.acc.slice(0, 5).join('; '));
  check(!r.short.length, 'every other exercise reaches the most sets by the last week', r.short.slice(0, 5).join('; '));
  check(!r.fail.length, 'no set prescribed past failure', r.fail.slice(0, 5).join('; '));
  check(!r.free.length, 'free-weight compounds stop at 0-1', r.free.slice(0, 5).join('; '));
  check(!r.focus.length, 'every block has an upper and a lower focus', r.focus.join('; '));
  check(!r.rises.length, 'a set never eases off as the block goes on', r.rises.slice(0, 5).join('; '));
  check(!r.early.length, 'the last RIR step comes only in the last week', r.early.slice(0, 5).join('; '));
  check(!r.together.length, 'RIR steps down a couple of exercises at a time', r.together.slice(0, 5).join('; '));
  check(
    r.longRest && !r.rest.length,
    'rest: leg presses and hack squat 5 min, unilateral 1 min, the rest 2:30',
    r.rest.slice(0, 5).join('; '),
  );
  check(!r.uni.length, 'unilateral exercises: each set once per side', r.uni.slice(0, 5).join('; '));
  // per side in the program too (UA's pushdown: 1 set, Left and Right); a workout started before keeps its one set
  r = await p.evaluate(() => {
    const at = (extra) => {
      const s = {id: 'u', tpl: 'UA', date: '2026-12-19', gym: 'home', log: {}, blk: 'm4', micro: 9, ...extra},
        i = T.slotsOf(s).find((x) => x.ex === 'pushdown').i,
        sl = T.slotAt(s, i);
      return [sl.sets, !!sl.sides];
    };
    return [at({}), at({started: 1, unilateralSetsPerSide: 1}), at({done: true})];
  });
  check(
    JSON.stringify(r) === '[[2,true],[2,true],[1,false]]',
    'program unilateral sets go per side; older workouts keep theirs',
    JSON.stringify(r),
  );
  // a station whose only history is its BASE seed keeps that seed as "last time" once today's session logs there
  r = await p.evaluate(() => {
    const st = T.store;
    delete st.sess.h;
    const s = {id: 't', tpl: 'UB', date: '2026-12-19', gym: 'home', log: {}, blk: 'm4', micro: 9};
    const i = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].find((i) => T.exAt(s, i) === 'kelsoH'),
      station = 'kelsoH@home';
    const before = T.prevEntry(station, 0, 't');
    st.sess.t = {...s, log: {['UB:' + i]: [{load: 240, reps: 5, rir: 1}]}};
    const after = T.prevEntry(station, 0, 't'),
      shown = T.exHistory(station, 't');
    delete st.sess.t;
    return {before, after, shown};
  });
  check(
    r.before?.load === 230 && r.after?.load === 230,
    "BASE stays last time after today's first set",
    JSON.stringify(r),
  );
  check(
    r.shown.length === 1 && r.shown[0].base,
    "history without today's session falls back to BASE",
    JSON.stringify(r),
  );
  // a set skipped or removed leaves the others in their place: Left follows Left, Right follows Right; a removed set
  // counts nowhere, and logging it again beats its removal
  r = await p.evaluate(() => {
    const st = T.store,
      s = {id: 'gap', tpl: 'UA', date: '2026-12-18', gym: 'home', blk: 'm4', micro: 9, started: 1},
      i = T.slotsOf({...s, log: {}, unilateralSetsPerSide: 1}).find((x) => x.ex === 'pushdown').i,
      key = 'UA:' + i,
      set = (load) => ({load, reps: 5, rir: 1, ts: 5}),
      loads = () => [0, 1, 2, 3].map((k) => T.prevEntry('pushdown@home', k)?.load);
    st.sess.gap = {
      ...s,
      unilateralSetsPerSide: 1,
      ex: {[i]: 'pushdown'},
      log: {[key]: [set(40), null, set(38), set(55)]},
    };
    const gap = st.sess.gap,
      skipped = loads();
    Object.assign(gap, {done: true, finished: 9, planned: 1});
    const before = T.sessionPoints('gap').lines[0].label;
    T.removeLoggedSet(gap, i, 2, 3);
    T.removeLoggedSet(gap, i, 3);
    const out = {
      skipped,
      removed: loads(),
      counted: [T.totalLogged(gap), T.sessionPoints('gap').lines[0].label, before],
      again: T.setLoggedAt(gap, key, 2, 1),
      removedAt: gap.removed[key][2],
    };
    // taken back in a finished workout, with its undo: an optional set leaves the "every set" count and returns to it
    const optional = T.slotsOf(gap).find((x) => x.sl.optional).i,
      optionalKey = T.logKey('UA', optional);
    gap.log[optionalKey] = [set(20)];
    gap.planned = 2;
    const undo = T.removeSet('gap', optional, 0);
    out.finished = [gap.planned, T.totalLogged(gap), T.isLastSet(gap)];
    undo();
    out.finished.push(gap.planned, T.totalLogged(gap));
    delete st.sess.gap;
    return out;
  });
  check(
    JSON.stringify([r.skipped, r.removed]) === '[[40,55,38,55],[40,40,40,40]]',
    'a skipped or removed set never shifts the ones after it',
    JSON.stringify(r),
  );
  check(
    JSON.stringify(r.counted) === '[1,"1 set","2 sets"]' && r.removedAt === 5 && r.again === 6,
    'a removed set counts nowhere; logged again, it is newer than its removal',
    JSON.stringify(r),
  );
  check(
    JSON.stringify(r.finished) === '[1,1,true,2,2]',
    'a set removed from a finished workout, and its Undo, keep the "every set" count right',
    JSON.stringify(r.finished),
  );
  // A started block keeps its shape (cfg.blockShapes): a save from before shapes were kept loads with the same blocks,
  // and a saved shape that differs from today's rules (as after a rule change) keeps the block as it started.
  r = await p.evaluate(() => {
    const saved = JSON.parse(JSON.stringify(T.store.cfg)),
      shape = (b) => b && {id: b.id, start: b.start, len: b.len, f1: b.f1, f2: b.f2},
      shapes = () => T.blocks().map(shape),
      live = shapes(),
      a1 = T.blocks().find((b) => b.id === 'a1'),
      frozen = {a1: JSON.parse(JSON.stringify(a1.tpl))};
    delete saved.blockShapes;
    T.store.cfg = T.norm({...saved, frozen});
    const old = {blocks: shapes(), kept: JSON.parse(JSON.stringify(T.store.cfg.blockShapes))};
    const again = T.norm(JSON.parse(JSON.stringify(T.store.cfg))).blockShapes;
    const other = T.ROTATION[1];
    T.store.cfg = T.norm({...saved, frozen, blockShapes: {a1: {weeks: 10, f1: other.f1, f2: other.f2}}});
    const changed = {
      a1: shape(T.blocks().find((b) => b.id === 'a1')),
      a2: shape(T.blocks().find((b) => b.id === 'a2')),
    };
    T.store.cfg = T.norm(saved);
    const fresh = T.blocks().find((b) => b.id === 'a1'),
      wrote = T.freezeBlock(fresh) && JSON.parse(JSON.stringify(T.store.cfg.blockShapes.a1));
    T.store.cfg = T.norm(saved);
    return {live, old, again, changed, wrote, sessionsPerWeek: T.SESSIONS_PER_WEEK};
  });
  check(
    JSON.stringify(r.old.blocks) === JSON.stringify(r.live) &&
      JSON.stringify(r.old.kept) === JSON.stringify({a1: {weeks: r.live[1].len, f1: r.live[1].f1, f2: r.live[1].f2}}) &&
      JSON.stringify(r.again) === JSON.stringify(r.old.kept),
    'an older save with frozen blocks loads with the same blocks, its shapes filled in once',
    JSON.stringify(r.old),
  );
  check(
    r.changed.a1.len === 10 &&
      JSON.stringify(r.changed.a1.f1) === JSON.stringify(r.live[2].f1) &&
      r.changed.a2.start === r.changed.a1.start + 10 * r.sessionsPerWeek,
    'a started block keeps its saved shape when the rules change, and the next block starts after it',
    JSON.stringify(r.changed),
  );
  check(
    r.wrote?.weeks === r.live[1].len && JSON.stringify(r.wrote.f1) === JSON.stringify(r.live[1].f1),
    'starting a block saves its shape with its workouts',
    JSON.stringify(r.wrote),
  );
  // a new user's plan (no legacy block): one gym, today Saturday 2026-12-19
  const plain = () =>
    p.evaluate((home) => {
      T.store.sess = {};
      T.store.cfg = T.norm({
        days: [0, 1, 2, 3, 4, 5, 6].map(() => ({g: 'home', s: 'pref'})),
        gyms: [structuredClone(home)],
        eqv: 2,
      });
      // a finished Upper A with the given sets on its first slot (the incline press); `at` = its week in the block
      window.pastWorkout = (date, sets, {slot = 0, micro = 5, ...extra} = {}) => {
        const s = {...T.createSession({tpl: 'UA', date, gym: 'home'}, date), blk: 'a1', micro, done: true, ...extra};
        s.id = 'past' + date;
        s.ex = {[slot]: T.exAt(s, slot)};
        s.log = {['UA:' + slot]: sets};
        T.store.sess[s.id] = s;
        return s;
      };
      window.openWorkout = (micro = 6) => {
        const s = {...T.createSession({tpl: 'UA', date: '2026-12-19', gym: 'home'}, '2026-12-19'), blk: 'a1', micro};
        T.store.sess[s.id] = s;
        return T.store.sess[s.id];
      };
    }, GYMS[0]);

  // back after 3+ weeks: lighter than last time and never to failure, only on stations not trained since
  await plain();
  r = await p.evaluate(() => {
    const set = {load: 100, reps: 5, rir: 1},
      run = (dates, micro = 12) => {
        T.store.sess = {};
        dates.forEach((date) => pastWorkout(date, [set, set]));
        const s = openWorkout(micro),
          {load, reps, rir, why} = T.prescribe(s, 0, 1);
        return {load, reps, rir, why, away: T.currentAbsence()};
      };
    const other = (dates) => {
      T.store.sess = {};
      pastWorkout('2026-11-01', [set]);
      dates.forEach((date) => pastWorkout(date, [set], {slot: 1}));
      return T.prescribe(openWorkout(), 0, 0);
    };
    return {
      short: run(['2026-11-29']),
      weeks3: run(['2026-11-28']),
      weeks6: run(['2026-11-07']),
      easyWeek: run(['2026-11-07'], 1),
      // trained elsewhere all along: a rotated exercise is not a layoff
      rotated: other(['2026-11-10', '2026-11-25', '2026-12-10']),
      // the layoff ended 9 days ago, this station still waits for its first session back
      waiting: other(['2026-12-10']),
      // it ended over 3 weeks ago
      over: other(['2026-11-26', '2026-12-10']),
    };
  });
  check(
    r.short.load === 100 && r.short.rir === 0 && r.short.away.days === 20 && r.short.away.lighterPercent === 0,
    'under 3 weeks away: as usual',
    JSON.stringify(r.short),
  );
  check(
    r.weeks3.load === 90 &&
      r.weeks3.rir === 1 &&
      /3 weeks off, start lighter/.test(r.weeks3.why) &&
      r.weeks3.away.lighterPercent === 5 &&
      r.weeks6.load === 90 &&
      r.weeks6.reps < r.weeks3.reps &&
      r.weeks6.away.lighterPercent === 10 &&
      r.easyWeek.rir === 2 &&
      /start lighter/.test(r.easyWeek.why),
    '3 and 6 weeks away: lighter, at least 1 RIR, and the absence says the same',
    JSON.stringify(r),
  );
  check(
    /beat it/.test(r.rotated.why) && /5 weeks off/.test(r.waiting.why) && /beat it/.test(r.over.why),
    'a layoff is days without any workout, for the stations not trained since, for 3 weeks',
    JSON.stringify(r),
  );

  // warm-up weights: down from the working weight in the station's steps
  await plain();
  r = await p.evaluate(() => {
    const s = openWorkout(),
      views = T.slotsOf(s),
      slot = (ex) => views.find((x) => x.ex === ex).i,
      at = (ex, load) => T.warmupPlan(s, slot(ex), load).map((x) => x.load + 'x' + x.reps);
    return {
      compound: at('incline', 100),
      offGrid: at('incline', 95),
      isolation: at('latM', 50),
      light: at('incline', 20),
      lightest: at('latM', 5),
      bodyweight: at('incline', 0),
      unknown: at('incline'),
      warm: at('pulldown', 100),
      superset: [at('kelsoH', 100), T.warmupSets(s, slot('kelsoH'))],
    };
  });
  check(
    JSON.stringify(r) ===
      JSON.stringify({
        compound: ['50x5', '70x3'],
        offGrid: ['45x5', '75x3'],
        isolation: ['35x4'],
        light: ['10x5'],
        lightest: [],
        bodyweight: [],
        unknown: [],
        warm: [],
        superset: [[], 0],
      }),
    'warm-up weights: lighter than the work, on its steps, no repeats, none for a superset’s second half',
    JSON.stringify(r),
  );

  // bests: load and reps only, against every earlier day here
  await plain();
  r = await p.evaluate(() => {
    const set = (load, reps, rir = 1) => ({load, reps, rir}),
      best = (days, today, {micro = 6, slot = 0} = {}) => {
        T.store.sess = {};
        days.forEach((sets, n) => pastWorkout('2026-12-0' + (n + 1), sets, {slot}));
        const s = openWorkout(micro);
        s.log = {['UA:' + slot]: today};
        return {
          moments: today.map((_, k) => !!T.personalBest(s, slot, k)),
          list: T.sessionBests(s).map((x) => [x.setIndex, x.entry.reps, x.previous.load, x.previous.reps]),
        };
      };
    const two = [[set(100, 6)], [set(100, 5)]],
      out = {
        best: best(two, [set(100, 7), set(100, 8)]),
        rirOnly: best(two, [set(100, 6, 2)]),
        failed: best(two, [set(110, 6, -1)]),
        oneDay: best(two.slice(0, 1), [set(100, 7)]),
        easyWeek: best(two, [set(100, 7)], {micro: 1}),
        bodyweight: best([[set(0, 10)], [set(0, 9)]], [set(0, 11)]),
        firstWeight: best([[set(0, 10)], [set(0, 9)]], [set(5, 8)]),
      };
    // a later day never changes what was a best then
    T.store.sess = {};
    pastWorkout('2026-12-01', [set(100, 5)]);
    pastWorkout('2026-12-02', [set(100, 5)]);
    const then = pastWorkout('2026-12-03', [set(100, 6)]);
    pastWorkout('2026-12-04', [set(200, 6)]);
    out.later = T.sessionBests(then).length;
    return out;
  });
  const none = (x) => !x.moments.some(Boolean) && !x.list.length;
  check(
    JSON.stringify(r.best) === '{"moments":[true,false],"list":[[1,8,100,6]]}' &&
      JSON.stringify(r.bodyweight.list) === '[[0,11,0,10]]' &&
      r.later === 1,
    'a best: once per exercise in the logger, its top set in the list, reps at bodyweight',
    JSON.stringify(r),
  );
  check(
    [r.rirOnly, r.failed, r.oneDay, r.easyWeek, r.firstWeight].every(none),
    'no best from RIR alone, a failed set, one earlier day, an easy week or the first added weight',
    JSON.stringify(r),
  );

  // last time, the RIR picked in advance, and the right side of a new machine
  await plain();
  r = await p.evaluate(() => {
    const set = (load, reps, rir = 1) => ({load, reps, rir}),
      s = openWorkout(),
      out = {first: T.lastTime(s, 0, 0).kind, firstPick: T.prePickedRir(s, 0, 0, {load: null, reps: 6})};
    // a new one-side exercise: left logged, right carries it
    const lat = T.slotsOf(s).find((x) => x.ex === 'latM').i;
    s.ex = {[lat]: 'latC'};
    s.log = {['UA:' + lat]: [set(20, 9, 2)]};
    const right = T.prescribe(s, lat, 1);
    out.right = [right.load, right.reps, T.prePickedRir(s, lat, 1, right) ?? null];
    pastWorkout('2026-12-15', [set(100, 5)]);
    const t = T.prescribe(s, 0, 0),
      line = (k) => {
        const x = T.lastTime(s, 0, k);
        return [x.entry.reps, x.isFirstSetInstead, x.targetFollowsToday];
      };
    out.picks = [
      T.prePickedRir(s, 0, 0, t) === t.rir,
      T.prePickedRir(s, 0, 0, {...t, reps: t.reps - 1}) ?? null,
      T.prePickedRir(s, 0, 0, {...t, load: t.load + 10}) ?? null,
    ];
    out.set1 = line(0);
    out.set2 = line(1);
    s.log['UA:0'] = [set(100, 6)];
    out.set2After1 = line(1);
    return out;
  });
  check(
    r.first === 'firstTime' &&
      r.firstPick === undefined &&
      r.right[0] === 20 &&
      r.right[1] >= 9 &&
      r.right[2] === null &&
      JSON.stringify(r.picks) === '[true,null,null]',
    'RIR is picked in advance only on target and with history; right follows left on a new machine',
    JSON.stringify(r),
  );
  check(
    JSON.stringify([r.set1, r.set2, r.set2After1]) === '[[5,false,false],[5,true,false],[5,true,true]]',
    'last time: the same set, else its first, and whether today’s set decides',
    JSON.stringify(r),
  );

  // sets per muscle: both sides are one set; the week's plan counts what is done, open and still to come
  await plain();
  r = await p.evaluate(() => {
    const set = {load: 20, reps: 5, rir: 1},
      s = pastWorkout('2026-12-15', [set, set], {slot: 0}),
      lat = T.slotsOf(s).find((x) => x.ex === 'latM').i;
    s.ex[lat] = 'latC';
    s.log['UA:' + lat] = [set, set, set];
    const sets = T.muscleSets([s]),
      week = T.weekMuscleSets('2026-12-14');
    return {
      chest: sets.get('chest').sets,
      delts: [sets.get('delts').sets, sets.get('delts').exercises.get('latC')],
      week: Object.fromEntries(week),
    };
  });
  check(
    r.chest === 2 &&
      r.delts.join() === '2,2' &&
      r.week.chest.done === 2 &&
      r.week.quads.done === 0 &&
      r.week.quads.planned > 0 &&
      !r.week.neck &&
      Object.values(r.week).every((x) => x.planned >= x.done),
    'sets per muscle: Left and Right are one, planned covers the workouts to come, optional work is no gap',
    JSON.stringify(r),
  );

  // swapping: the same role, doable here, not already in the workout, in every slot of every gym and block
  await plain();
  r = await p.evaluate((gyms) => {
    const out = {bad: [], duplicates: [], missing: [], swaps: 0},
      everything = {...gyms[0], eq: [...T.EQALL]};
    for (const gym of [...gyms, everything]) {
      T.store.cfg.gyms = [{...gym, id: 'home', eq: [...gym.eq]}];
      for (const b of T.blocks().slice(0, 3)) {
        const trained = new Set();
        for (const tpl of T.ORDER) {
          const s = {id: 'x', tpl, date: '2026-12-19', gym: 'home', log: {}, blk: b.id, micro: 9},
            today = T.slotsOf(s).map((x) => x.ex),
            tag = `${gym.name} ${b.id} ${tpl}`;
          today.forEach((ex) => trained.add(T.EX[ex].g));
          if (new Set(today).size < today.length) out.duplicates.push(tag);
          for (const {i, ex} of T.slotsOf(s)) {
            const offered = T.swapCandidates(s, i).map((x) => x.exercise);
            out.swaps += offered.length;
            if (
              offered.length > 4 ||
              offered.some((x) => today.includes(x) || !T.avail(x, T.gymById('home')) || T.EX[x].g !== T.EX[ex].g)
            )
              out.bad.push(`${tag} ${ex}: ${offered}`);
          }
        }
        const untrained = T.untrainedGroups(T.gymById('home').eq);
        for (const g of Object.keys(T.MUSC)) if (!trained.has(g) && !untrained.includes(g)) out.missing.push(b.id + g);
      }
    }
    return out;
  }, GYMS);
  check(
    r.swaps > 100 && !r.bad.length && !r.duplicates.length && !r.missing.length,
    'every workout trains its muscles without repeats, and offers only swaps that fit',
    JSON.stringify(r).slice(0, 600),
  );
  await plain();
  r = await p.evaluate(() => {
    const s = openWorkout(),
      out = {},
      gym = T.gymById('home'),
      has = () => gym.eq.includes('inclinePress') || T.gymById('home').eq.includes('inclinePress');
    T.ui.session = {id: s.id, page: 0, set: undefined};
    T.ui.draft = {'0_0L': '80', '1_0L': '90'};
    pastWorkout('2026-12-15', [{load: 100, reps: 5, rir: 1}], {slot: 0}).ex[0] = 'convpress';
    const options = T.swapCandidates(s, 0);
    out.first = [options[0].exercise, options.find((x) => x.exercise === 'convpress')?.last?.sets[0].load];
    out.swap = [T.swapExercise(s.id, 0, 'convpress'), T.exAt(s, 0), T.isSwapped(s, 0), Object.keys(T.ui.draft).join()];
    out.undo = [T.undoSwap(s.id, 0), T.exAt(s, 0), T.isSwapped(s, 0)];
    // the superset's second half swaps to another machine: out of the pair
    const pair = T.pagesOf(s).find((page) => page.length > 1);
    T.swapExercise(s.id, pair[1].i, 'smithShrug');
    out.pair = T.pagesOf(s).some((page) => page.length === 1 && page[0].ex === 'smithShrug');
    // the gym doesn't have it: unticked with the swap, ticked again by the undo
    out.machine = [T.onlyMachineOf('incline'), T.onlyMachineOf('pushdown'), T.onlyMachineOf('dbcurl')];
    T.swapExercise(s.id, 0, 'convpress', {gym_lacks_machine: true});
    out.unticked = [has(), T.exAt(s, 0), T.isSwapped(s, 0)];
    T.undoSwap(s.id, 0);
    out.ticked = [has(), T.exAt(s, 0)];
    // nothing on the missing machine itself
    const leg = T.slotAt({...s, tpl: 'LA'}, 0) && {...s, tpl: 'LA', ex: {}},
      legext = T.slotsOf(leg).find((x) => x.ex === 'legext').i;
    out.sameMachine = [T.swapOptions(leg, legext).join(), T.swapOptions(leg, legext, true).join()];
    T.logSet(s.id, {slotIndex: 0, setIndex: 0, load: 100, reps: 5, rir: 1});
    out.locked = [!!T.swapExercise(s.id, 0, 'convpress'), !!T.undoSwap(s.id, 0), T.exAt(s, 0)];
    try {
      T.swapExercise(s.id, 1, 'neck');
    } catch {
      out.refusedStranger = true;
    }
    return out;
  });
  check(
    r.first[1] === 100 &&
      JSON.stringify(r.swap) === '["","convpress",true,"1_0L"]' &&
      JSON.stringify(r.undo) === '["","incline",false]' &&
      r.pair,
    'a swap changes today’s exercise and drops its unsaved fields; Undo puts it back; a superset half swaps too',
    JSON.stringify(r),
  );
  check(
    JSON.stringify(r.machine) === '["inclinePress",null,null]' &&
      JSON.stringify(r.unticked) === '[false,"convpress",true]' &&
      JSON.stringify(r.ticked) === '[true,"incline"]' &&
      JSON.stringify(r.sameMachine) === '["legextU",""]',
    'a missing machine is unticked with the swap, and ticked again by its undo',
    JSON.stringify(r),
  );
  check(
    JSON.stringify(r.locked) === '[true,true,"incline"]' && r.refusedStranger,
    'no swap once a set is logged there, or to an exercise that doesn’t fit',
    JSON.stringify(r),
  );
  // a finished workout loaded from the device keeps a plain log (store.svelte.ts FinishedLog): changes still reach
  // everything read from it, and the device copy
  const saved = await p.evaluate(() => {
    T.store.sess = {};
    pastWorkout(
      '2026-12-08',
      [100, 95].map((load) => ({load, reps: 6, rir: 1, ts: 1})),
    );
    return JSON.stringify({cfg: T.store.cfg, sess: T.store.sess});
  });
  const reopened = await b.newPage();
  await reopened.clock.setFixedTime(new Date('2026-12-19T09:00:00'));
  await reopened.addInitScript((json) => localStorage.setItem('wp1', json), saved);
  await open(reopened, {settleMs: 400});
  r = await reopened.evaluate(async () => {
    const id = 'past2026-12-08',
      station = T.stationKey(T.exAt(T.store.sess[id], 0), 'home'),
      loads = async () => {
        await Promise.resolve();
        const kept = JSON.parse(localStorage.getItem('wp1')).sess[id].log['UA:0'];
        return [T.exHistory(station)[0].sets.map((x) => x.load), kept.map((x) => x && x.load), T.points().xp];
      };
    const out = [await loads()];
    T.correctSet(id, 0, 1, {load: 120, reps: 6, rir: 1});
    out.push(await loads());
    const undo = T.removeSet(id, 0, 0);
    out.push(await loads());
    undo();
    out.push(await loads());
    return out;
  });
  const [[, , xpAtFirst], [, , xpCorrected], [, , xpRemoved], [, , xpUndone]] = r;
  check(
    JSON.stringify(r.map(([history, kept]) => [history, kept])) ===
      '[[[100,95],[100,95]],[[100,120],[100,120]],[[120],[null,120]],[[100,120],[100,120]]]' &&
      xpCorrected === xpAtFirst &&
      xpRemoved < xpAtFirst &&
      xpUndone === xpAtFirst,
    'a set corrected, removed and put back in a workout loaded from the device shows in history, XP and the device copy',
    JSON.stringify(r),
  );
  await b.close();
  process.exit(fail ? 1 : 0);
})();
