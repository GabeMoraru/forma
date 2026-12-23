/* A summary doc for a future home-screen widget: the schedule as the app plans it, and the next session's first-set targets. */
import {today} from '../lib/clock.svelte.ts';
import {MUSC, EX, rirLabel} from '../model/catalog.ts';
import {curBlock, microNo, preview, timeline} from '../model/plan.svelte.ts';
import {plan} from '../model/schedule.svelte.ts';
import {prescribe} from '../model/progression.svelte.ts';
import {pagesOf} from '../model/select.svelte.ts';
import {setsPerSide} from '../model/sets.ts';
import {doneList, liveSession} from '../model/store.svelte.ts';
import type {Session} from '../model/types.ts';
import {accountDocs} from './sync.svelte.ts';

/** Keeps the widget doc on the workout Today shows: the open one, else the next planned. Runs from an App effect. */
export function syncWidgetWithNextWorkout() {
  const live = liveSession(),
    next = live || plan(1)[0];
  if (next) syncWidget(live || preview(next));
}
let lastWidget = '';
export function syncWidget(s: Session) {
  if (!accountDocs) return;
  const ex = pagesOf(s).flatMap((pg) =>
    pg.map(({sl, i, ex: k}, n) => {
      const p = prescribe(s, i, 0);
      return {
        n: EX[k].shortName || EX[k].n,
        sets: setsPerSide(sl),
        ...(sl.sides && {perSide: 1}),
        reps: sl.range.join('–'),
        load: p.load,
        rir: rirLabel(p.rir),
        ...(pg.length > 1 ? {ss: 'AB'[n]} : {}),
      };
    }),
  );
  const b = curBlock(),
    t = today(),
    dw = timeline().find((x) => x.dead && x.dead[1] >= t)?.dead;
  const d = {
      tpl: s.tpl,
      date: s.date,
      gym: s.gym,
      ex,
      plan: plan(8).map((x) => x.date + ':' + x.tpl + ':' + x.gym),
      live: liveSession() ? 1 : 0,
      done: doneList()
        .slice(-8)
        .map((x) => x.date + ':' + x.tpl),
      dead: dw ? dw[0] + ':' + dw[1] : '',
      meso: +b.name.replace(/\D/g, ''),
      micro: microNo(),
      len: b.len,
      focus: b.gen ? (b.f1 || []).map((g) => MUSC[g]) : [],
    },
    j = JSON.stringify(d);
  if (j === lastWidget) return;
  lastWidget = j;
  accountDocs.write('widget', {...d, at: new Date().toISOString()}).catch(() => {
    lastWidget = '';
  });
}
