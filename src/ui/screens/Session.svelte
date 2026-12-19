<script lang="ts">
  import {tick} from 'svelte';
  import type {Action} from 'svelte/action';
  import {cubicOut} from 'svelte/easing';
  import {slide} from 'svelte/transition';
  import {goTo} from '../../app/navigation.ts';
  import {endRest, finish, skipRest, startRest} from '../../app/session.ts';
  import {openSheet} from '../../app/sheet.svelte.ts';
  import {ui} from '../../app/ui.svelte.ts';
  import {timeLabel} from '../../lib/dates.ts';
  import {fmtL} from '../../lib/format.ts';
  import {toast} from '../../lib/feedback.svelte.ts';
  import {animate, EASE, reducedMotion} from '../../lib/motion.ts';
  import {EX, PAST_FAILURE, RIRS, rirLabel} from '../../model/data.ts';
  import {HOW} from '../../model/how.ts';
  import {templatesOf} from '../../model/plan.svelte.ts';
  import {
    countSets,
    exHistory,
    pagesOf,
    prescribe,
    prevEntry,
    setSeq,
    stepOf,
    verdict,
    warmupSets,
  } from '../../model/select.svelte.ts';
  import {loggedSets, saveSess, store, totalLogged} from '../../model/store.svelte.ts';
  import type {Session, SetEntry, SlotView} from '../../model/types.ts';
  import {DEMO} from '../demo/form.ts';
  import Muscle from '../demo/Muscle.svelte';
  import RepPreview from '../demo/RepPreview.svelte';
  import Icon from '../Icon.svelte';
  import {pill, pulse, rise} from '../motion.ts';
  import HistBox from '../parts/HistBox.svelte';
  import SetPips from '../parts/SetPips.svelte';
  import SetupRow from '../parts/SetupRow.svelte';
  import SsFlow from '../parts/SsFlow.svelte';
  import SsPicker from '../parts/SsPicker.svelte';
  import {pairSetName, setName, setsLabel} from '../setName.ts';
  import {demoSheet, openMachineSetup} from '../sheets/index.ts';
  import FinishSheet from '../sheets/FinishSheet.svelte';
  import JumpSheet from '../sheets/JumpSheet.svelte';

  const s = $derived(ui.session.id ? store.sess[ui.session.id] : undefined);
  const pages = $derived(s ? pagesOf(s) : []);
  $effect(() => {
    if (!s || s.done) goTo('today');
    else if (!pages.length) {
      toast('Check gym equipment to resume');
      goTo('today');
    }
  });
  // a screen is one exercise or a superset pair; its sets run A1, B1, A2, B2…
  const pageIndex = $derived(Math.max(0, Math.min(ui.session.page, pages.length - 1)));
  const pg = $derived(pages[pageIndex] as SlotView[] | undefined);

  // what each reps-in-reserve pick means, said plainly under the choices
  const RIR_MEANING: Record<number, string> = {
    [PAST_FAILURE]: 'a rep failed. Stop 1 rep sooner',
    0: 'nothing left',
    0.5: 'maybe one left',
    1: 'one rep left',
    1.5: 'one or two left',
    2: 'two reps left',
  };
  const warmupLabel = (n: number) => (n ? n + (n > 1 ? ' warm-ups' : ' warm-up') : '');
  const beatLabel = (current: SetEntry, previous: SetEntry) =>
    current.load > previous.load
      ? `+${Math.round((current.load - previous.load) * 10) / 10} lb vs last`
      : current.reps > previous.reps
        ? `+${current.reps - previous.reps} rep${current.reps - previous.reps > 1 ? 's' : ''} vs last`
        : 'Beat last time';

  // the rest digits update four times a second while it runs; the ring drains as one CSS animation (app.css)
  const rest = $derived(ui.rest && s && ui.rest.session_id === s.id ? ui.rest : null);
  let now = $state(Date.now());
  $effect(() => {
    if (!rest?.ends_at || rest.finished) return;
    now = Date.now();
    const timer = setInterval(() => (now = Date.now()), 250);
    return () => clearInterval(timer);
  });
  // a running rest gates the next set: its numbers show (to set up the machine) but it logs only once rest ends
  const resting = $derived(!!rest?.ends_at && !rest.finished);
  // the ring's animation clock can stop while the phone sleeps: back in front, it starts again from the deadline
  let ringSync = $state(0);
  $effect(() => {
    if (!resting) return;
    const sync = () => document.visibilityState === 'visible' && ringSync++;
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  });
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
  // the rest bar fades and rises into place (no layout each frame); Log set below it glides down to make room
  const REST_BAR_MS = 260;
  const restIn = (node: HTMLElement) => {
    if (reducedMotion.matches) return {duration: 0};
    const look = getComputedStyle(node),
      room = node.offsetHeight + parseFloat(look.marginTop) + parseFloat(look.marginBottom);
    animate(document.getElementById('log'), [{transform: `translateY(${-room}px)`}, {transform: 'none'}], {
      duration: REST_BAR_MS,
      easing: EASE.out,
    });
    return {
      duration: REST_BAR_MS,
      easing: cubicOut,
      css: (t: number) => `opacity:${t};transform:translateY(${(t - 1) * 10}px)`,
    };
  };
  // leaving, it folds away so what is below closes the gap
  const restOut = (node: Element) => (reducedMotion.matches ? {duration: 0} : slide(node, {duration: REST_BAR_MS}));

  // a stepper button: tap = one step; hold = repeats, faster and faster (400 ms down to 90 ms)
  const holdToRepeat: Action<HTMLButtonElement, () => void> = (button, initialStep) => {
    let stepOnce = initialStep,
      timer: ReturnType<typeof setTimeout> | undefined,
      delay = 400,
      repeated = false;
    const stop = () => clearTimeout(timer);
    const repeat = () => {
      repeated = true;
      stepOnce();
      delay = Math.max(90, delay * 0.72);
      timer = setTimeout(repeat, delay);
    };
    const start = (ev: PointerEvent) => {
      if (ev.button) return;
      stop();
      repeated = false;
      delay = 400;
      timer = setTimeout(repeat, delay);
    };
    // the click after a hold is not one more step
    const click = () => {
      if (!repeated) stepOnce();
      repeated = false;
    };
    const noMenu = (ev: Event) => ev.preventDefault();
    button.addEventListener('pointerdown', start);
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(type, stop);
    button.addEventListener('click', click);
    button.addEventListener('contextmenu', noMenu);
    return {
      update: (next) => (stepOnce = next),
      destroy() {
        stop();
        button.removeEventListener('pointerdown', start);
        for (const type of ['pointerup', 'pointerleave', 'pointercancel']) button.removeEventListener(type, stop);
        button.removeEventListener('click', click);
        button.removeEventListener('contextmenu', noMenu);
      },
    };
  };

  // swipe between screens: the card follows the finger, rubber-bands at the ends
  let swipe: {x: number; y: number; time: number; axis: 'x' | 'y' | null; dx: number} | null = null;
</script>

{#if s && !s.done && pg}
  {@render logger(s, pg)}
{/if}

{#snippet logger(s: Session, pg: SlotView[])}
  {@const pair = pg.length > 1}
  {@const seq = setSeq(pg)}
  {@const isLogged = ({e, k}: {e: number; k: number}) => !!(s.log[s.tpl + ':' + pg[e].i] || [])[k]}
  {@const next = seq.findIndex((x) => !isLogged(x))}
  {@const pos = Math.min(ui.session.set ?? (next < 0 ? seq.length - 1 : next), seq.length - 1)}
  {@const {e: ei, k} = seq[pos]}
  {@const {sl, i, ex} = pg[ei]}
  {@const e = EX[ex]}
  {@const key = ex + '@' + s.gym}
  {@const lg = s.log[s.tpl + ':' + i] || []}
  {@const id = i + '_' + k}
  {@const done = lg[k]}
  {@const p = prescribe(s, i, k)}
  {@const L = ui.draft[id + 'L'] ?? done?.load ?? p.load ?? ''}
  {@const R = ui.draft[id + 'R'] ?? done?.reps ?? p.reps}
  {@const rv = ui.draft[id + 'I'] ?? done?.rir}
  {@const count = totalLogged(s)}
  {@const total = countSets(s)}
  {@const last = pageIndex === pages.length - 1}
  {@const all = count === total}
  {@const pageLeft = (q: SlotView[]) => q.some((x) => loggedSets(s, x.i) < x.sl.sets)}
  {@const pageLogged = (q: SlotView[]) => q.reduce((t, x) => t + loggedSets(s, x.i), 0)}
  {@const tabName = ({e: x, k: j}: {e: number; k: number}) =>
    pair ? pairSetName('AB'[x], pg[x].sl, j) : setName(sl, j)}
  {@const move = (n: number, j?: number, fromExercise = ei) => {
    if (n < 0 || n >= pages.length) return;
    const dir = n - pageIndex,
      swap = !dir && j != null && seq[j]?.e !== fromExercise;
    // a superset's "Go: B" (no countdown) belongs to its own screen: leaving that screen ends it
    if (dir && rest && !rest.ends_at && !rest.nothing_left_to_log) endRest();
    ui.session.page = n;
    ui.session.set = j;
    if (dir) scrollTo(0, 0);
    tick().then(() =>
      animate(document.getElementById(dir ? 'exercise' : swap && !pair ? 'exHead' : 'entry'), [
        {
          opacity: 0.25,
          transform: dir
            ? `translateX(${Math.sign(dir) * 38}px) rotateY(${-7 * Math.sign(dir)}deg)`
            : 'translateY(8px)',
        },
        {opacity: 1, transform: 'none'},
      ]),
    );
  }}
  {@const field = (t: 'L' | 'R') => document.getElementById(t) as HTMLInputElement}
  {@const setField = (t: 'L' | 'R', value: number, sign: number) => {
    const inp = field(t);
    ui.draft[id + t] = inp.value = String(value);
    // the number rolls: up on +, down on −
    animate(
      inp,
      [
        {transform: `translateY(${sign * 45}%)`, opacity: 0},
        {transform: 'none', opacity: 1},
      ],
      180,
    );
  }}
  {@const step = (t: 'L' | 'R', sign: number) => {
    const inp = field(t),
      inc = t === 'L' ? stepOf(key) : 1;
    const val = Number(inp.value.replace(',', '.')) || 0;
    // an empty weight starts from the prescription, else a light first guess (4 steps), not from 0
    const nextValue =
      t === 'L' && !inp.value.trim()
        ? (p.load ?? inc * 4)
        : Math.max(t === 'L' ? 0 : 1, Math.round((val + inc * sign) * 10) / 10);
    setField(t, nextValue, sign);
  }}
  {@const log = () => {
    // {@const} values are live: take the set being logged before the log changes them
    const at = {
      pos,
      ei,
      k,
      i,
      ex,
      id,
      done,
      seq,
      pair,
      page: pageIndex,
      name: tabName(seq[pos]),
      partnerName: pair ? EX[pg[1 - ei].ex].n : '',
      restSeconds: Math.max(...pg.map((x) => x.sl.rest)),
      sides: !!sl.sides,
      sideRestSeconds: sl.rest,
    };
    const load = Number(field('L').value.replace(',', '.')),
      reps = Number(field('R').value),
      rir = (ui.draft[at.id + 'I'] as number | undefined) ?? at.done?.rir;
    if (!field('L').value.trim() || !Number.isFinite(load) || load < 0) {
      field('L').focus();
      return toast('Enter a weight in lb');
    }
    if (!Number.isInteger(reps) || reps < 1) {
      field('R').focus();
      return toast('Enter whole reps');
    }
    if (rir == null) {
      animate(document.getElementById('rir'), [
        {transform: 'translateX(-6px)'},
        {transform: 'translateX(6px)'},
        {transform: 'none'},
      ]);
      return toast('Choose reps in reserve');
    }
    const slotKey = s.tpl + ':' + at.i,
      previousEntry = s.log[slotKey]?.[at.k],
      // updating a set keeps the mark of a rest skipped after it
      entry: SetEntry = {load, reps, rir, ts: Date.now(), ...(previousEntry?.restSkipped && {restSkipped: 1 as const})};
    // compared before saving: once today's set is in, the station's history no longer includes the seeded entries
    const before = prevEntry(at.ex + '@' + s.gym, at.k, s.id),
      beat_last = before && verdict(entry, before) === 'up' ? beatLabel(entry, before) : undefined;
    s.log[slotKey] ??= [];
    s.log[slotKey][at.k] = entry;
    s.ex = {...s.ex, [at.i]: at.ex};
    for (const t of ['L', 'R', 'I']) delete ui.draft[at.id + t];
    saveSess(s.id);
    const completed = at.page,
      remaining = pages.findIndex(pageLeft),
      moving_on = !at.done && remaining >= 0;
    const receipt = `${load} × ${reps} · RIR ${rirLabel(rir)}`,
      past_failure = rir === PAST_FAILURE;
    let rest_seconds: number | null = null,
      headline = 'All sets logged';
    if (at.done) {
      // an update leaves a running rest alone; if the rest follows this very set, its bar shows the new numbers
      const r = ui.rest;
      if (r?.session_id === s.id && r.logged.slot === slotKey && r.logged.k === at.k)
        Object.assign(r, {receipt, beat_last, past_failure, logged: {...r.logged, ts: entry.ts}});
    } else if (moving_on) {
      // next set on this screen (wrapping, so a skipped set isn't lost), else the next screen with sets left
      const here = [...at.seq.slice(at.pos + 1), ...at.seq.slice(0, at.pos)].find((x) => !isLogged(x)),
        following = pages.findIndex((q, n) => n > at.page && pageLeft(q));
      move(here ? at.page : following < 0 ? remaining : following, here ? at.seq.indexOf(here) : undefined, at.ei);
      // a superset's A goes straight to B; everything else rests
      const straightToPartner = at.pair && here && here.e !== at.ei && at.ei === 0;
      // between the two sides of a set: that exercise's own rest, even inside a superset
      rest_seconds = straightToPartner ? null : here?.e === at.ei && at.sides ? at.sideRestSeconds : at.restSeconds;
      headline = straightToPartner ? 'Go: ' + at.partnerName : 'Next set';
    }
    // the bar under Log set shows what was logged (a toast there would cover the controls)
    if (!at.done)
      startRest({
        session_id: s.id,
        seconds: rest_seconds,
        headline,
        nothing_left_to_log: !moving_on,
        receipt,
        beat_last,
        past_failure,
        logged: {slot: slotKey, k: at.k, ts: entry.ts as number},
      });
    toast(
      past_failure
        ? 'Past failure: stop a rep sooner'
        : at.done
          ? at.name + ' updated'
          : moving_on
            ? at.name + ' logged'
            : headline,
    );
    tick().then(() => {
      // the set's check draws itself (again, for an update)
      const drawCheck = () =>
        animate(
          document.querySelector(`.setTabs [data-set="${at.pos}"] path`),
          [
            {strokeDasharray: 24, strokeDashoffset: 24},
            {strokeDasharray: 24, strokeDashoffset: 0},
          ],
          280,
        );
      if (at.done) {
        // an update: the numbers just saved grow and settle back, and the set's tab with them
        const pop = [{transform: 'none'}, {transform: 'scale(1.06)', offset: 0.4}, {transform: 'none'}];
        animate(document.querySelector('#entry .steps'), pop, {duration: 420, easing: EASE.spring});
        animate(document.querySelector(`.setTabs [data-set="${at.pos}"]`), pop, {duration: 420, easing: EASE.spring});
        drawCheck();
      } else {
        // a screen whose sets are all in: its pill fills with mint from the left
        const pill = document.querySelector(`.track i.ok[data-page="${completed}"] span`);
        animate(pill, [{transform: 'scaleX(0)'}, {transform: 'none'}], 420);
        animate(document.getElementById('list'), [{transform: 'scale(1.15)'}, {transform: 'none'}]);
        if (pageIndex === at.page) drawCheck();
      }
      animate(document.getElementById('log'), [
        {transform: 'scale(.95)'},
        {transform: 'scale(1.015)'},
        {transform: 'none'},
      ]);
    });
  }}
  {@const jump = () =>
    openSheet(templatesOf(s)[s.tpl].name, JumpSheet, {
      session: s,
      pages,
      current: pageIndex,
      onjump: (n: number) => move(n),
    })}
  {@const snapBack = (card: HTMLElement) => {
    const from = card.style.transform;
    card.style.transform = '';
    if (from) animate(card, [{transform: from}, {transform: 'none'}], {duration: 320, easing: EASE.spring});
  }}

  <header class="sbar">
    <button class="round" id="back" aria-label="Back to Today" onclick={() => goTo('today')}>
      <Icon name="left" />
    </button>
    <span id="dayName">{templatesOf(s)[s.tpl].name}</span><button
      class="text"
      id="finish"
      onclick={() => {
        if (!count) return toast('Log a set before finishing');
        if (all) return finish(s);
        openSheet('Finish session?', FinishSheet, {count, total, onconfirm: () => finish(s)});
      }}
    >
      Finish
    </button>
  </header>
  <div class="track">
    {#each pages as q, n (n)}
      {@const a = pageLogged(q)}
      {@const z = q.reduce((t, x) => t + x.sl.sets, 0)}
      <!-- a screen's pill: mint once its sets are all in; the open one glows -->
      <i data-page={n} class={[n === pageIndex && 'on', a >= z && 'ok']}><span></span></i>
    {/each}
  </div>
  <article
    id="exercise"
    ontouchstart={(ev) => {
      const touch = ev.touches[0];
      swipe =
        ev.touches.length === 1 && !(ev.target as Element).closest('input,button')
          ? {x: touch.clientX, y: touch.clientY, time: ev.timeStamp, axis: null, dx: 0}
          : null;
    }}
    ontouchmove={(ev) => {
      if (!swipe) return;
      const touch = ev.touches[0],
        dx = touch.clientX - swipe.x,
        dy = touch.clientY - swipe.y;
      if (!swipe.axis && Math.hypot(dx, dy) > 8) swipe.axis = Math.abs(dx) > Math.abs(dy) * 1.4 ? 'x' : 'y';
      if (swipe.axis !== 'x') return;
      swipe.dx = dx;
      if (reducedMotion.matches) return;
      const atEnd = (dx > 0 && pageIndex === 0) || (dx < 0 && pageIndex === pages.length - 1),
        shown = atEnd ? dx * 0.25 : dx;
      ev.currentTarget.style.transform = `translateX(${shown}px) rotateY(${shown * -0.03}deg)`;
    }}
    ontouchend={(ev) => {
      const gesture = swipe;
      swipe = null;
      if (!gesture || gesture.axis !== 'x') return;
      const card = ev.currentTarget,
        dx = gesture.dx,
        velocity = Math.abs(dx) / Math.max(1, ev.timeStamp - gesture.time),
        target = pageIndex - Math.sign(dx);
      if (target >= 0 && target < pages.length && (Math.abs(dx) > 70 || (velocity > 0.45 && Math.abs(dx) > 24))) {
        card.style.transform = '';
        move(target);
      } else snapBack(card);
    }}
    ontouchcancel={(ev) => {
      swipe = null;
      snapBack(ev.currentTarget);
    }}
  >
    <!-- the card fills the screen; Next docks at its foot -->
    <div class="exBody">
      {#if pair}
        <h1 class="visuallyHidden">Superset: {EX[pg[0].ex].n} and {EX[pg[1].ex].n}</h1>
        <div class="ssHead" id="exHead" data-ex={ex}>
          <SsFlow page={pg} />
          <SsPicker
            page={pg}
            selected={ei}
            onpick={(n) => {
              const j = seq.findIndex((x) => x.e === n && !isLogged(x));
              move(pageIndex, j < 0 ? seq.findLastIndex((x) => x.e === n) : j);
            }}
          >
            {#snippet meta(x)}
              {@const warmups = warmupLabel(warmupSets(s, x.i))}
              {EX[x.ex].m + (warmups ? ' · ' : '')}<span class="warmups">{warmups}</span>
            {/snippet}
            {#snippet side(x)}
              {@const n = loggedSets(s, x.i)}
              <span class={['ssCount', n >= x.sl.sets && 'ok']}>
                {#if n >= x.sl.sets}<Icon name="check" size={14} />{/if}{n}/{x.sl.sets}
              </span>
            {/snippet}
          </SsPicker>
        </div>
      {:else}
        <div class="exerciseHead" id="exHead" data-ex={ex}>
          {#if DEMO[ex]}
            <button class="exThumb" aria-label="Exercise form: {e.n}" onclick={() => demoSheet(ex)}>
              <RepPreview key={ex} live />
            </button>
          {:else}
            <Muscle group={e.g} delt={e.delt} />
          {/if}
          <div>
            <h1>{e.n}</h1>
            <div class="meta">
              <span>
                <span class="nw">
                  <SetPips total={sl.sets} logged={loggedSets(s, i)} />{setsLabel(sl)}
                </span>{[e.m, timeLabel(sl.rest) + ' rest']
                  .filter(Boolean)
                  .map((part) => ' · ' + part)
                  .join('') + (warmupSets(s, i) ? ' · ' : '')}<span class="nw">{warmupLabel(warmupSets(s, i))}</span>
              </span>
            </div>
          </div>
        </div>
      {/if}
      {#if e.uni && !sl.sides}<p class="note">Train both sides, resting between each. Log the weaker side.</p>{/if}
      <div class="surface logger">
        {#if seq.length > 1}
          <div class={['pair setTabs', pair && 'ss']} use:pill>
            {#each seq as x, j (j)}
              <button data-set={j} data-e={x.e} aria-pressed={j === pos} onclick={() => move(pageIndex, j)}>
                {#if isLogged(x)}<Icon name="check" size={16} />{/if}{tabName(x)}
              </button>
            {/each}
          </div>
        {/if}
        <div id="entry">
          <div class={['setFields', resting && !done && 'gated']} inert={resting && !done}>
            <div class="steps">
              {@render stepper('L', 'Weight (lb)', L, p.load)}{@render stepper('R', 'Reps', R, p.reps)}
            </div>
            <div class="fieldRow">
              <span class="fieldLabel" id="rirLabel">RIR</span>
              <!-- before a pick it says the target; a pick says what it means -->
              <span class={['rirCaption', rv === PAST_FAILURE && 'over', rv == null && 'goalCaption']} use:pulse={rv}>
                {rv == null
                  ? 'Target ' + rirLabel(p.rir) + ' · ' + RIR_MEANING[p.rir]
                  : rirLabel(rv as number) + ' · ' + RIR_MEANING[rv as number]}
              </span>
            </div>
            <div class="choices" id="rir" role="group" aria-label="Reps in reserve" use:pill>
              {#each RIRS as r (r.v)}
                <button
                  data-rir={r.v}
                  aria-label="RIR {r.l}"
                  aria-pressed={rv === r.v}
                  class={[p.rir === r.v && 'goal', r.v === PAST_FAILURE && 'over']}
                  onclick={() => {
                    ui.draft[id + 'I'] = r.v;
                  }}
                >
                  {r.l}
                </button>
              {/each}
            </div>
          </div>
          {#if rest}
            {@const left = rest.finished || !rest.ends_at ? 0 : Math.max(0, rest.ends_at - now)}
            <div
              id="rest"
              class={['restBar', rest.finished && 'done', !rest.ends_at && 'go', rest.beat_last && 'beat']}
              in:restIn
              out:restOut
              onintroend={() =>
                // once grown, the bar and its Skip may sit below the fold on a small phone (logging scrolls to the top)
                document
                  .getElementById('log')
                  ?.scrollIntoView({block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth'})}
            >
              {#if rest.ends_at}
                <svg class="restRing" viewBox="0 0 44 44" aria-hidden="true">
                  <circle cx="22" cy="22" r="19" />
                  {#key ringSync}
                    <circle
                      class="drain"
                      cx="22"
                      cy="22"
                      r="19"
                      pathLength="1"
                      style:animation-duration="{rest.total_ms}ms"
                      style:animation-delay="{rest.ends_at - rest.total_ms - Date.now()}ms"
                    />
                  {/key}
                </svg>
              {:else}
                <span class="restGo" aria-hidden="true">
                  <Icon name={rest.nothing_left_to_log ? 'check' : 'right'} />
                </span>
              {/if}
              <div class="restText" role="timer" aria-label={rest.ends_at ? 'Rest' : 'Next'}>
                <b use:pulse={rest.ends_at}>
                  {rest.ends_at ? timeLabel(Math.ceil(left / 1000)) : rest.headline}
                </b>
                <small class={[rest.past_failure && 'over']}>
                  {rest.receipt}{#if rest.beat_last}<span class="beatChip">{rest.beat_last}</span>{/if}
                </small>
              </div>
              {#if resting}<button id="restSkip" aria-label="Skip rest: the set earns half XP" onclick={skipRest}>
                  Skip<small>½ XP</small>
                </button>{/if}
            </div>
          {/if}
          <button class="primary" id="log" disabled={resting && !done} onclick={log}>
            {#if resting && !done}<Icon name="lock" />Log {tabName(seq[pos])} after rest{:else}<Icon
                name="check"
              />{done ? 'Update set' : 'Log set'}{/if}
          </button>
        </div>
      </div>
      <!-- a superset's A/B pick swaps the history and reference rows below: they rise in for the other exercise -->
      {#key key}
        <div class="exRef" in:rise>
          <HistBox
            history={exHistory(key, s.id).slice().reverse()}
            first_time_hint="First time: pick a weight you can lift {p.reps}× with {rirLabel(p.rir)} left."
          />
          <!-- the exercise's reference rows, one grouped card; the bar below is navigation, set apart -->
          <div class="exTools">
            <SetupRow station={key} onclick={() => openMachineSetup(key)} />
            {#if DEMO[ex]}
              <button class="text cueLine" id="form" onclick={() => demoSheet(ex)}>
                <span class="cuePlay" aria-hidden="true"><Icon name="play" size={14} /></span><span>
                  <strong>Exercise form</strong>{HOW[ex]?.s[0] || 'How to do it'}
                </span><Icon name="right" size={17} />
              </button>
            {/if}
          </div>
        </div>
      {/key}
    </div>
    <div class="nextBar">
      <button
        class="round"
        id="prev"
        aria-label="Previous exercise"
        disabled={pageIndex === 0}
        onclick={() => move(pageIndex - 1)}
      >
        <Icon name="left" />
      </button>
      <button class="text" id="list" onclick={jump}>
        <Icon name="list" size={18} />{pages.slice(0, pageIndex).flat().length + ei + 1}/{pages.flat().length} exercises
      </button>
      <button id="next" onclick={() => (all ? finish(s) : move(last ? pages.findIndex(pageLeft) : pageIndex + 1))}>
        {all ? 'Finish' : last ? 'Missed sets' : 'Next'}
        <Icon name="right" size={17} />
      </button>
    </div>
  </article>

  {#snippet stepper(t: 'L' | 'R', label: string, value: string | number, target: number | null | undefined)}
    {@const shown = String(value).trim()}
    <!-- the prescription fills the box and wears the mint target ring; moved off it with - + or typing, the label
         gives way to the target, which puts it back on tap -->
    {@const offTarget = target != null && (!shown || Number(shown.replace(',', '.')) !== target)}
    <div class={['step', target != null && !offTarget && 'onTarget', offTarget && 'offTarget']}>
      <button data-t={t} data-add="-1" aria-label="Decrease {label}" use:holdToRepeat={() => step(t, -1)}>
        <Icon name="minus" />
      </button>
      <label>
        <span class="fieldLabel">{label}</span><input
          name={t}
          id={t}
          inputmode={t === 'L' ? 'decimal' : 'numeric'}
          autocomplete="off"
          {value}
          placeholder="0"
          oninput={(ev) => (ui.draft[id + t] = ev.currentTarget.value)}
          onfocus={(ev) => ev.currentTarget.select()}
          onkeydown={(ev) => {
            if (ev.key === 'Enter') ev.currentTarget.blur();
          }}
        />
      </label>
      <button data-t={t} data-add="1" aria-label="Increase {label}" use:holdToRepeat={() => step(t, 1)}>
        <Icon name="plus" />
      </button>
      {#if target != null}
        <button
          class="toTarget"
          data-target={t}
          tabindex={offTarget ? 0 : -1}
          aria-hidden={!offTarget}
          aria-label="Back to target {target}{t === 'L' ? ' lb' : ' reps'}"
          onclick={() => setField(t, target, target > (Number(shown.replace(',', '.')) || 0) ? 1 : -1)}
        >
          Target {fmtL(target)}{t === 'L' ? ' lb' : ''}
        </button>
      {/if}
    </div>
  {/snippet}
{/snippet}
