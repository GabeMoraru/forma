<script lang="ts">
  import {tick} from 'svelte';
  import type {Action} from 'svelte/action';
  import {slide} from 'svelte/transition';
  import {goTo} from '../../app/navigation.ts';
  import {addRest, endRest, finish, startRest} from '../../app/session.ts';
  import {openSheet} from '../../app/sheet.svelte.ts';
  import {ui} from '../../app/ui.svelte.ts';
  import {timeLabel} from '../../lib/dates.ts';
  import {buzz, toast} from '../../lib/feedback.svelte.ts';
  import {animate, EASE, reducedMotion} from '../../lib/motion.ts';
  import {EX, RIRS, rirLabel, SIDE_REST} from '../../model/data.ts';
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
  import {gymName, loggedSets, saveSess, store, totalLogged} from '../../model/store.svelte.ts';
  import type {Session, SetEntry, SlotView} from '../../model/types.ts';
  import {DEMO} from '../demo/form.ts';
  import Muscle from '../demo/Muscle.svelte';
  import RepPreview from '../demo/RepPreview.svelte';
  import Icon from '../Icon.svelte';
  import {pill, pulse} from '../motion.ts';
  import HistBox from '../parts/HistBox.svelte';
  import SetupRow from '../parts/SetupRow.svelte';
  import SsFlow from '../parts/SsFlow.svelte';
  import SsPicker from '../parts/SsPicker.svelte';
  import {setName} from '../setName.ts';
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
    [-1]: 'a rep past failure',
    0: 'nothing left',
    0.5: 'maybe one left',
    1: 'one rep left',
    1.5: 'one or two left',
    2: 'two reps left',
  };
  const tempoLabel = (tempo: string) => tempo.split('').join('-');
  const warmupLabel = (n: number) => (n ? n + (n > 1 ? ' warm-ups' : ' warm-up') : '');
  const beatLabel = (current: SetEntry, previous: SetEntry) =>
    current.load > previous.load
      ? `+${Math.round((current.load - previous.load) * 10) / 10} lb vs last`
      : current.reps > previous.reps
        ? `+${current.reps - previous.reps} rep${current.reps - previous.reps > 1 ? 's' : ''} vs last`
        : 'Beat last time';

  // the rest countdown redraws four times a second while it runs
  const rest = $derived(ui.rest && s && ui.rest.session_id === s.id ? ui.rest : null);
  let now = $state(Date.now());
  $effect(() => {
    if (!rest?.ends_at || rest.finished) return;
    now = Date.now();
    const timer = setInterval(() => (now = Date.now()), 250);
    return () => clearInterval(timer);
  });
  const restIn = (node: Element) => (reducedMotion.matches ? {duration: 0} : slide(node, {duration: 260}));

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
  {@const tabName = ({e: x, k: j}: {e: number; k: number}) => (pair ? 'AB'[x] + (j + 1) : setName(sl, j))}
  {@const move = (n: number, j?: number, fromExercise = ei, play_haptic = true) => {
    if (n < 0 || n >= pages.length) return;
    const dir = n - pageIndex,
      swap = !dir && j != null && seq[j]?.e !== fromExercise;
    ui.session.page = n;
    ui.session.set = j;
    if (play_haptic) buzz(5);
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
  {@const step = (t: 'L' | 'R', sign: number) => {
    const inp = field(t),
      inc = t === 'L' ? stepOf(key) : 1;
    const val = Number(inp.value.replace(',', '.')) || 0;
    // an empty weight starts from the prescription, else a light first guess (4 steps), not from 0
    const nextValue =
      t === 'L' && !inp.value.trim()
        ? (p.load ?? inc * 4)
        : Math.max(t === 'L' ? 0 : 1, Math.round((val + inc * sign) * 10) / 10);
    ui.draft[id + t] = inp.value = String(nextValue);
    buzz(6);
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
      // a unilateral set's first side rests briefly before the other side
      restSeconds: sl.sides && k % 2 === 0 ? SIDE_REST : Math.max(...pg.map((x) => x.sl.rest || 0)),
      loggedOnPage: pageLogged(pg),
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
      previousPins = s.ex,
      entry: SetEntry = {load, reps, rir, ts: Date.now()};
    // compared before saving: once today's set is in, the station's history no longer includes the seeded entries
    const before = prevEntry(at.ex + '@' + s.gym, at.k, s.id),
      beat_last = before && verdict(entry, before) === 'up' ? beatLabel(entry, before) : undefined;
    s.log[slotKey] ??= [];
    s.log[slotKey][at.k] = entry;
    s.ex = {...s.ex, [at.i]: at.ex};
    for (const t of ['L', 'R', 'I']) delete ui.draft[at.id + t];
    saveSess(s.id);
    buzz([10, 40, 18]);
    const undo = () => {
      if (s.done) return;
      const sets = s.log[slotKey];
      if (previousEntry) sets[at.k] = previousEntry;
      else delete sets[at.k];
      if (!sets.some(Boolean)) delete s.log[slotKey];
      s.ex = previousPins;
      saveSess(s.id);
      // the numbers come back to the fields, ready to fix and log again
      Object.assign(ui.draft, {[at.id + 'L']: String(load), [at.id + 'R']: String(reps), [at.id + 'I']: rir});
      endRest();
      move(at.page, at.pos);
    };
    const completed = at.page,
      remaining = pages.findIndex(pageLeft),
      moving_on = !at.done && remaining >= 0;
    let rest_seconds: number | null = null,
      headline = at.done ? 'Set updated' : 'All sets logged';
    if (moving_on) {
      // next set on this screen (wrapping, so a skipped set isn't lost), else the next screen with sets left
      const here = [...at.seq.slice(at.pos + 1), ...at.seq.slice(0, at.pos)].find((x) => !isLogged(x)),
        following = pages.findIndex((q, n) => n > at.page && pageLeft(q));
      move(
        here ? at.page : following < 0 ? remaining : following,
        here ? at.seq.indexOf(here) : undefined,
        at.ei,
        false,
      );
      // a superset's A goes straight to B; everything else rests
      const straightToPartner = at.pair && here && here.e !== at.ei && at.ei === 0;
      rest_seconds = straightToPartner ? null : at.restSeconds;
      headline = straightToPartner ? 'Go: ' + at.partnerName : 'Next set';
    }
    // the bar under Log set shows what was logged and holds Undo (a toast there would cover the controls)
    startRest({
      session_id: s.id,
      seconds: rest_seconds,
      headline,
      nothing_left_to_log: !moving_on,
      receipt: `${load} × ${reps} · RIR ${rirLabel(rir)}`,
      beat_last,
      undo_last_log: undo,
    });
    toast(moving_on ? at.name + ' logged' : headline);
    tick().then(() => {
      if (!at.done) {
        // the page's bar grows from what was logged before to what is logged now
        animate(
          document.querySelectorAll('.track i span')[completed],
          [{transform: `scaleX(${at.loggedOnPage / (at.loggedOnPage + 1)})`}, {transform: 'none'}],
          420,
        );
        animate(document.getElementById('list'), [{transform: 'scale(1.15)'}, {transform: 'none'}]);
        // the logged set's check draws itself
        if (pageIndex === at.page)
          animate(
            document.querySelector(`.setTabs [data-set="${at.pos}"] path`),
            [
              {strokeDasharray: 24, strokeDashoffset: 24},
              {strokeDasharray: 24, strokeDashoffset: 0},
            ],
            280,
          );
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
    <button id="jump" onclick={jump}>{templatesOf(s)[s.tpl].name} <Icon name="down" size={16} /></button><button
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
      <i data-page={n} class={[n === pageIndex && 'on', a >= z && 'ok']}>
        <span style="width:{(100 * a) / z}%"></span>
      </i>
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
            {[
              e.m,
              e.tempo && 'Tempo ' + tempoLabel(e.tempo),
              gymName(s.gym),
              timeLabel(sl.rest) + ' rest',
              warmupLabel(warmupSets(s, i)),
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
      </div>
    {/if}
    {#if e.uni && !sl.sides}<p class="note">Train both sides, 60–90 s rest between. Log the weaker side.</p>{/if}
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
        <div class="steps">
          {@render stepper('L', 'Weight (lb)', L)}{@render stepper('R', 'Reps', R)}
        </div>
        {#if !p.feeler}
          <p class="coach">
            <span>{p.why}</span>{#if p.last}<span>
                Last: {p.last.load} × {p.last.reps} @ {rirLabel(p.last.rir)}
              </span>{/if}
          </p>
        {/if}
        <div class="fieldRow">
          <span class="fieldLabel" id="rirLabel">Reps in reserve</span>
          <span class="rirTarget">Target {rirLabel(p.rir)}</span>
        </div>
        <div class="choices" id="rir" role="group" aria-labelledby="rirLabel" use:pill>
          {#each RIRS as r (r.v)}
            <button
              data-rir={r.v}
              aria-label="RIR {r.l}"
              aria-pressed={rv === r.v}
              class={p.rir === r.v ? 'goal' : ''}
              onclick={() => {
                ui.draft[id + 'I'] = r.v;
                buzz(6);
              }}
            >
              {r.l}
            </button>
          {/each}
        </div>
        <p class="rirCaption" use:pulse={rv}>
          {rv == null
            ? 'Gun to your head, how many more reps? Most guess too many.'
            : rirLabel(rv as number) + ' · ' + RIR_MEANING[rv as number]}
        </p>
        {#if rest}
          {@const left = rest.finished || !rest.ends_at ? 0 : Math.max(0, rest.ends_at - now)}
          <div
            id="rest"
            class={['restBar', rest.finished && 'done', !rest.ends_at && 'go', rest.beat_last && 'beat']}
            transition:restIn
            onintroend={() =>
              // once grown, the bar and its Undo may sit below the fold on a small phone (logging scrolls to the top)
              document
                .getElementById('log')
                ?.scrollIntoView({block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth'})}
          >
            {#if rest.ends_at}
              <svg class="restRing" viewBox="0 0 44 44" aria-hidden="true">
                <circle cx="22" cy="22" r="19" />
                <circle
                  class="drain"
                  cx="22"
                  cy="22"
                  r="19"
                  pathLength="1"
                  style:stroke-dashoffset={1 - left / rest.total_ms}
                />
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
              <small>
                {rest.receipt}{#if rest.beat_last}<span class="beatChip">{rest.beat_last}</span>{/if}<button
                  id="restUndo"
                  onclick={rest.undo_last_log}
                >
                  Undo
                </button>
              </small>
            </div>
            {#if rest.ends_at && !rest.finished}
              <button id="restAdd" aria-label="Add 30 seconds" onclick={() => addRest(30)}>+30s</button>
              <button id="restSkip" onclick={endRest}>Skip</button>
            {/if}
          </div>
        {/if}
        <button class="primary" id="log" onclick={log}><Icon name="check" />{done ? 'Update set' : 'Log set'}</button>
      </div>
    </div>
    <HistBox
      history={exHistory(key, s.id).slice().reverse()}
      first_time_hint="First time: pick a weight you can lift {p.reps}× with {rirLabel(p.rir)} left."
    />
    <SetupRow station={key} onclick={() => openMachineSetup(key)} />
    {#if DEMO[ex]}
      <button class="text cueLine" id="form" onclick={() => demoSheet(ex)}>
        <span class="cuePlay" aria-hidden="true"><Icon name="play" size={14} /></span><span>
          <strong>Exercise form</strong>{HOW[ex]?.s[0] || 'How to do it'}
        </span><Icon name="right" size={17} />
      </button>
    {/if}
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

  {#snippet stepper(t: 'L' | 'R', label: string, value: string | number)}
    <div class="step">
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
    </div>
  {/snippet}
{/snippet}
