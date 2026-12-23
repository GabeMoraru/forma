// Progression regression tests. Run: node test/progress.js (needs Playwright + Chromium).
// Reps, then load: a set that reached the top of its rep range last time gets more weight next time.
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
  await b.close();
  process.exit(fail ? 1 : 0);
})();
