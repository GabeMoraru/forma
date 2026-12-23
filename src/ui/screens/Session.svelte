<script lang="ts">
  import {flushSync, tick} from 'svelte';
  import type {Action} from 'svelte/action';
  import {cubicOut} from 'svelte/easing';
  import {fade, slide} from 'svelte/transition';
  import {goTo} from '../../app/navigation.ts';
  import {endRest, logSet, setDraftKey, skipRest, startRest} from '../../app/session.ts';
  import {openSheet} from '../../app/sheet.svelte.ts';
  import {ui} from '../../app/ui.svelte.ts';
  import {timeLabel} from '../../lib/dates.ts';
  import {countWord, fmtL, plural} from '../../lib/format.ts';
  import {animate, arrive, EASE, glide, REDUCED_FADE_MS, reducedMotion} from '../../lib/motion.ts';
  import {EX, PAST_FAILURE, RIRS, rirLabel, rirMeaning} from '../../model/catalog.ts';
  import {HOW} from '../../model/how.ts';
  import {logKey, stationKey} from '../../model/keys.ts';
  import {workoutName} from '../../model/plan.svelte.ts';
  import {POINTS} from '../../model/points.svelte.ts';
  import {exHistory, prescribe, stepOf} from '../../model/progression.svelte.ts';
  import {countLoggedSets, countSets, pagesOf, setSeq, warmupSets} from '../../model/select.svelte.ts';
  import {isSetLogged, pageHasSetsLeft, readSetEntry, type SetPosition} from '../../model/sets.ts';
  import {loggedSets, store, totalLogged} from '../../model/store.svelte.ts';
  import type {Session, SlotView} from '../../model/types.ts';
  import {DEMO} from '../demo/form.ts';
  import Muscle from '../demo/Muscle.svelte';
  import RepPreview from '../demo/RepPreview.svelte';
  import Icon from '../Icon.svelte';
  import ShortName from '../ShortName.svelte';
  import {nameParts} from '../names.ts';
  import {flySpark, grow, pill, popIn, pulse, rise, shake} from '../motion.ts';
  import HistBox from '../parts/HistBox.svelte';
  import RollingDigits from '../parts/RollingDigits.svelte';
  import SetPips from '../parts/SetPips.svelte';
  import SetupRow from '../parts/SetupRow.svelte';
  import {pairSetName, setName, setsLabel} from '../setName.ts';
  import {demoSheet, finishWorkout, openMachineSetup} from '../sheets/index.ts';
  import FinishSheet from '../sheets/FinishSheet.svelte';
  import JumpSheet from '../sheets/JumpSheet.svelte';

  const s = $derived(ui.session.id ? store.sess[ui.session.id] : undefined);
  const pages = $derived(s ? pagesOf(s) : []);
  $effect(() => {
    // no exercises left at this gym: Today says so, with Change gym
    if (!s || s.done || !pages.length) goTo('today');
  });
  // why the last Log set (or Finish) tap didn't go through, above Log set, for the set it was about (by its draft key)
  let entryProblem = $state<{set: string; text: string} | null>(null);
  // a screen is one exercise or a superset pair; its sets run A1, B1, A2, B2…
  const pageIndex = $derived(Math.max(0, Math.min(ui.session.page, pages.length - 1)));
  const pg = $derived(pages[pageIndex] as SlotView[] | undefined);

  const warmupLabel = (n: number) => (n ? plural(n, 'warm-up') : '');
  // the share of a set's XP a skipped rest keeps (POINTS), for the Skip button: "½ XP"
  const skippedRestXpShare = POINTS.setRestSkipped / POINTS.set;
  const skippedRestXp =
    skippedRestXpShare === 0.5
      ? {short: '½', words: 'half'}
      : {short: Math.round(skippedRestXpShare * 100) + '%', words: Math.round(skippedRestXpShare * 100) + '%'};

  // the set the logger shows: the one picked (ui.session.set), else the screen's first set not logged yet
  const order = $derived(pg ? setSeq(pg) : []);
  const isLogged = ({e, k}: SetPosition) => !!s && !!pg && isSetLogged(s, pg[e].i, k);
  const position = $derived.by(() => {
    const firstLeft = order.findIndex((x) => !isLogged(x));
    return Math.min(ui.session.set ?? (firstLeft < 0 ? order.length - 1 : firstLeft), order.length - 1);
  });
  // a set's tab: "Set 2", "Left 2", or in a superset "A2", "A2 L"
  const tabName = ({e, k}: SetPosition) =>
    pg && pg.length > 1 ? pairSetName('AB'[e], pg[e].sl, k) : setName((pg as SlotView[])[e].sl, k);

  // the rest digits update four times a second while it runs; the ring drains as one CSS animation (session.css)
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
    if (reducedMotion.matches) return fade(node, {duration: REDUCED_FADE_MS});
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
  const restOut = (node: Element) =>
    reducedMotion.matches ? fade(node, {duration: REDUCED_FADE_MS}) : slide(node, {duration: REST_BAR_MS});
  // rest over (run out or skipped) on the screen it gates: Log set unlocks with a sweep of light and a lift, and a
  // ring that ran out pops
  let gatedPage: number | null = null;
  $effect(() => {
    const unlocked = gatedPage === pageIndex && !resting;
    gatedPage = resting && rest ? rest.page : null;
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

  // to screen n (and its set j): the card turns toward it; on the same screen, the set's fields rise in, and the
  // header with them when the set belongs to the superset's other exercise
  function move(n: number, j?: number, fromExercise = order[position]?.e) {
    if (n < 0 || n >= pages.length) return;
    const dir = n - pageIndex,
      swap = !dir && j != null && order[j]?.e !== fromExercise;
    // a superset's "Go: B" (no countdown) belongs to its own screen: leaving that screen ends it
    if (dir && rest && !rest.ends_at && !rest.nothing_left_to_log) endRest();
    const show = () => {
      ui.session.page = n;
      ui.session.set = j;
    };
    // the other half's header can be taller or shorter: what sits below it slides to its new place
    if (swap) glide(document.querySelectorAll('#exercise .logger, #exercise .nextBar'), () => flushSync(show));
    else show();
    // on a phone the workout scrolls inside main, not the window
    if (dir) document.querySelector('main')?.scrollTo(0, 0);
    const arrival = [
      {
        opacity: 0.25,
        transform: dir ? `translateX(${Math.sign(dir) * 38}px) rotateY(${-7 * Math.sign(dir)}deg)` : 'translateY(8px)',
      },
      {opacity: 1, transform: 'none'},
    ];
    tick().then(() => {
      for (const id of dir ? ['exercise'] : swap ? ['exHead', 'entry'] : ['entry'])
        arrive(document.getElementById(id), arrival);
    });
  }
  const field = (t: 'L' | 'R') => document.getElementById(t) as HTMLInputElement;
  // the shown set's unsaved field values (ui.draft)
  const shownSetDraftKey = () => {
    const {e, k} = order[position];
    return setDraftKey((pg as SlotView[])[e].i, k);
  };
  function setField(t: 'L' | 'R', value: number, sign: number) {
    const inp = field(t);
    ui.draft[shownSetDraftKey() + t] = inp.value = String(value);
    // the number rolls: up on +, down on −
    animate(
      inp,
      [
        {transform: `translateY(${sign * 45}%)`, opacity: 0},
        {transform: 'none', opacity: 1},
      ],
      180,
    );
  }
  function step(t: 'L' | 'R', sign: number) {
    if (!s || !pg) return;
    const {e, k} = order[position],
      {i, ex} = pg[e],
      inp = field(t),
      inc = t === 'L' ? stepOf(stationKey(ex, s.gym)) : 1;
    const val = Number(inp.value.replace(',', '.')) || 0;
    // an empty weight starts from the prescription, else a light first guess (4 steps), not from 0
    const nextValue =
      t === 'L' && !inp.value.trim()
        ? (prescribe(s, i, k).load ?? inc * 4)
        : Math.max(t === 'L' ? 0 : 1, Math.round((val + inc * sign) * 10) / 10);
    setField(t, nextValue, sign);
  }
  function log() {
    if (!s || !pg) return;
    // the shown set changes once it is logged: take what is needed first
    const {e: ei, k} = order[position],
      {i} = pg[ei],
      at = {pos: position, ei, page: pageIndex, id: setDraftKey(i, k)},
      done = s.log[logKey(s.tpl, i)]?.[k];
    const entry = readSetEntry(
      field('L').value,
      field('R').value,
      (ui.draft[at.id + 'I'] as number | undefined) ?? done?.rir,
    );
    if ('invalidField' in entry) {
      if (entry.invalidField === 'load') {
        field('L').focus();
        entryProblem = {set: at.id, text: 'Enter a weight in lb'};
      } else if (entry.invalidField === 'reps') {
        field('R').focus();
        entryProblem = {set: at.id, text: 'Enter whole reps'};
      } else {
        shake(document.getElementById('rir'));
        entryProblem = {set: at.id, text: 'Choose reps in reserve'};
      }
      return;
    }
    entryProblem = null;
    // where the tap was, before the screen moves on: a new set's spark flies from here
    const tappedAt = document.getElementById('log')!.getBoundingClientRect();
    const outcome = logSet(s.id, {slotIndex: i, setIndex: k, ...entry});
    if (outcome.next) move(outcome.next.page, outcome.next.position, at.ei);
    // what was logged shows where it went: the set's check draws, a spark flies to its pill, the rest bar opens
    // under Log set ("All sets logged" after the last one); an update pops the numbers just saved
    if (outcome.rest) startRest(outcome.rest);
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
      if (outcome.updated) {
        // an update: the numbers just saved grow and settle back, and the set's tab with them
        const pop = [{transform: 'none'}, {transform: 'scale(1.06)', offset: 0.4}, {transform: 'none'}];
        animate(document.querySelector('#entry .steps'), pop, {duration: 420, easing: EASE.spring});
        animate(document.querySelector(`.setTabs [data-set="${at.pos}"]`), pop, {duration: 420, easing: EASE.spring});
        drawCheck();
      } else {
        // a new set flies up into its screen's pill in the track, which takes it in as it lands: a screen whose sets
        // are all in fills with mint from the left, any other pill swells
        const pill = document.querySelector(`.track i[data-page="${at.page}"]`),
          landsIn = flySpark(tappedAt, pill);
        if (pill?.classList.contains('ok'))
          animate(pill.firstElementChild, [{transform: 'scaleX(0)'}, {transform: 'none'}], {
            duration: 420,
            delay: landsIn,
            fill: 'backwards',
          });
        else if (landsIn)
          animate(pill, [{transform: 'none'}, {transform: 'scaleY(2.2)', offset: 0.3}, {transform: 'none'}], {
            duration: 380,
            delay: landsIn - 40,
            easing: EASE.spring,
          });
        animate(document.getElementById('list'), [{transform: 'scale(1.15)'}, {transform: 'none'}]);
        if (pageIndex === at.page) drawCheck();
      }
      animate(document.getElementById('log'), [
        {transform: 'scale(.95)'},
        {transform: 'scale(1.015)'},
        {transform: 'none'},
      ]);
    });
  }
  function jump() {
    if (!s) return;
    openSheet(workoutName(s), JumpSheet, {session: s, pages, current: pageIndex, onjump: (n: number) => move(n)});
  }
  function snapBack(card: HTMLElement) {
    const from = card.style.transform;
    card.style.transform = '';
    if (from) animate(card, [{transform: from}, {transform: 'none'}], {duration: 320, easing: EASE.spring});
  }
</script>

{#if s && !s.done && pg}
  {@render logger(s, pg)}
{/if}

{#snippet logger(s: Session, pg: SlotView[])}
  {@const pair = pg.length > 1}
  {@const seq = order}
  {@const pos = position}
  {@const {e: ei, k} = seq[pos]}
  {@const {sl, i, ex} = pg[ei]}
  {@const e = EX[ex]}
  {@const key = stationKey(ex, s.gym)}
  {@const id = setDraftKey(i, k)}
  {@const done = s.log[logKey(s.tpl, i)]?.[k]}
  {@const p = prescribe(s, i, k)}
  {@const L = ui.draft[id + 'L'] ?? done?.load ?? p.load ?? ''}
  {@const R = ui.draft[id + 'R'] ?? done?.reps ?? p.reps}
  {@const rv = ui.draft[id + 'I'] ?? done?.rir}
  {@const restHere = !!rest && rest.page === pageIndex}
  {@const gated = resting && restHere && !done}
  {@const restLeft = rest?.ends_at && !rest.finished ? Math.max(0, rest.ends_at - now) : 0}
  {@const count = countLoggedSets(s)}
  {@const total = countSets(s)}
  {@const last = pageIndex === pages.length - 1}
  <!-- every set the workout asks for is in; optional exercises may still wait -->
  {@const mainDone = count >= total}
  {@const ends = mainDone && (last || !pages.some((q) => pageHasSetsLeft(s, q)))}
  {@const pageLogged = (q: SlotView[]) => q.reduce((t, x) => t + loggedSets(s, x.i), 0)}

  <header class="sbar">
    <button class="round" id="back" aria-label="Back to Today" onclick={() => goTo('today')}>
      <Icon name="left" />
    </button>
    <!-- away from the screen the rest leads into, its countdown rides in the header; a tap goes back -->
    <span class="sbarMid">
      {#if rest?.ends_at && !restHere}
        <!-- a rest that ran out stays a moment as "Rest done", until it folds away (app/session.ts) -->
        <button
          id="restChip"
          class={[rest.finished && 'done']}
          transition:fade={{duration: 150}}
          onclick={() => move(rest.page)}
        >
          {#if rest.finished}<span class="restDoneMark" in:popIn><Icon name="check" size={16} /></span><b>
              Rest done
            </b>{:else}{@render restRing(rest.ends_at, rest.total_ms)}<b>
              <RollingDigits value={timeLabel(Math.ceil(restLeft / 1000))} />
            </b>{/if}<span class="visuallyHidden"> rest: back to the next set </span>
        </button>
      {:else}
        <span id="dayName" transition:fade={{duration: 150}}>{workoutName(s)}</span>
      {/if}
    </span><button
      class={['text', mainDone && 'ready']}
      id="finish"
      use:pulse={mainDone}
      onclick={() => {
        if (!totalLogged(s)) {
          // said above Log set, where the first set is logged
          shake(document.getElementById('log'));
          entryProblem = {set: shownSetDraftKey(), text: 'Log a set before finishing'};
          return;
        }
        if (mainDone) return finishWorkout(s);
        openSheet('Finish session?', FinishSheet, {count, total, onconfirm: () => finishWorkout(s)});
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
      <i data-page={n} class={[n === pageIndex && 'on', a >= z && 'ok', q[0].sl.optional && 'optional']}>
        <span></span>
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
    <!-- the card fills the screen; Next docks at its foot -->
    <div class="exBody">
      <!-- one header for an exercise and for each half of a superset: the set tabs below switch between A and B -->
      <div id="exHead" data-ex={ex}>
        {#if pair}
          <p class="ssNote">
            <Icon name="link" size={14} /><b>Superset</b><span>
              with <ShortName ex={pg[1 - ei].ex} /> <span class="nw">· no rest between</span>
            </span>
          </p>
        {:else if sl.optional}
          <p class="ssNote" id="optionalNote">
            <b>Optional</b>
            <span>
              {mainDone ? 'Main work done. Finish any time.' : 'Extra work. Skip it any time.'}
            </span>
          </p>
        {/if}
        <div class="exerciseHead">
          {#if DEMO[ex]}
            <button class="exThumb" aria-label="Exercise form: {e.n}" onclick={() => demoSheet(ex)}>
              <RepPreview key={ex} live />
            </button>
          {:else}
            <Muscle group={e.g} delt={e.delt} />
          {/if}
          <div>
            <h1>
              {#if pair}<span class="exLetter">
                  {'AB'[ei]}
                </span>{/if}{#each nameParts(e.n) as part, n (n)}{#if part.nowrap}<span class="nw">
                    {part.text}
                  </span>{:else}{part.text}{/if}{/each}
            </h1>
            <div class="meta">
              <span>
                <span class="nw">
                  <SetPips total={sl.sets} logged={loggedSets(s, i)} />{setsLabel(sl)}
                </span>{(e.m ? ' · ' + e.m : '') + (warmupSets(s, i) ? ' ' : '')}{#if warmupSets(s, i)}<span class="nw">
                    · {warmupLabel(warmupSets(s, i))}
                  </span>{/if}
              </span>
            </div>
          </div>
        </div>
      </div>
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
          <div class={['setFields', gated && 'gated']} inert={gated}>
            <div class="steps">
              {@render stepper('L', 'Weight (lb)', L, p.load)}{@render stepper('R', 'Reps', R, p.reps)}
            </div>
            <div class="fieldRow">
              <span class="fieldLabel" id="rirLabel">RIR</span>
              <!-- before a pick it says the target; a pick says what it means -->
              <span class={['rirCaption', rv === PAST_FAILURE && 'over', rv == null && 'goalCaption']} use:pulse={rv}>
                {rv == null
                  ? `Target ${rirLabel(p.rir)} ${countWord(p.rir, 'rep')} left`
                  : rirLabel(rv as number) + ' · ' + rirMeaning(rv as number)}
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
          {#if rest && restHere}
            <div
              id="rest"
              class={['restBar', rest.finished && 'done', !rest.ends_at && 'go']}
              in:restIn
              out:restOut
              onintroend={() =>
                // once grown, the bar and its Skip may sit below the fold on a small phone (logging scrolls to the top)
                document
                  .getElementById('log')
                  ?.scrollIntoView({block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth'})}
            >
              {#if rest.ends_at}
                {@render restRing(rest.ends_at, rest.total_ms)}
              {:else}
                <span class="restGo" aria-hidden="true">
                  <Icon name={rest.nothing_left_to_log ? 'check' : 'right'} />
                </span>
              {/if}
              <div class="restText" role="timer" aria-label={rest.ends_at ? 'Rest' : 'Next'}>
                <b use:pulse={rest.ends_at}>
                  {#if rest.ends_at}<RollingDigits
                      value={timeLabel(Math.ceil(restLeft / 1000))}
                    />{:else}{rest.headline}{/if}
                </b>
              </div>
              {#if resting}<button
                  id="restSkip"
                  aria-label="Skip rest: the set earns {skippedRestXp.words} XP"
                  onclick={skipRest}
                >
                  Skip<small>{skippedRestXp.short} XP</small>
                </button>{/if}
            </div>
          {/if}
          {#if entryProblem?.set === id}
            <p class="note refusal entryProblem" id="entryProblem" role="alert" transition:grow={{duration: 220}}>
              {entryProblem.text}
            </p>
          {/if}
          <button class="primary" id="log" disabled={gated} onclick={log}>
            <i class="sheen" aria-hidden="true"></i>
            {#if gated}<Icon name="lock" />Log {tabName(seq[pos])} after rest{:else}<Icon name="check" />{done
                ? 'Update set'
                : 'Log set'}{/if}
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
      <button
        id="next"
        onclick={() =>
          ends ? finishWorkout(s) : move(last ? pages.findIndex((q) => pageHasSetsLeft(s, q)) : pageIndex + 1)}
      >
        {ends ? 'Finish' : last ? 'Missed sets' : 'Next'}
        <Icon name="right" size={17} />
      </button>
    </div>
  </article>

  {#snippet restRing(ends_at: number, total_ms: number)}
    <svg class="restRing" viewBox="0 0 44 44" aria-hidden="true">
      <circle cx="22" cy="22" r="19" />
      {#key ringSync}
        <circle
          class="drain"
          cx="22"
          cy="22"
          r="19"
          pathLength="1"
          style:animation-duration="{total_ms}ms"
          style:animation-delay="{ends_at - total_ms - Date.now()}ms"
        />
      {/key}
    </svg>
  {/snippet}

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
          placeholder={t === 'L' ? 'Pick a weight' : '–'}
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
