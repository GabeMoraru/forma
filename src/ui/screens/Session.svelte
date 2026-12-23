<script lang="ts">
  import {flushSync, tick} from 'svelte';
  import {fade} from 'svelte/transition';
  import {goTo} from '../../app/navigation.ts';
  import {
    endRest,
    isSwapped,
    logSet,
    removeSet,
    setDraftKey,
    startRest,
    swapExercise,
    undoSwap,
  } from '../../app/session.ts';
  import {openSheet} from '../../app/sheet.svelte.ts';
  import {ui} from '../../app/ui.svelte.ts';
  import {timeLabel} from '../../lib/dates.ts';
  import {countWord, fmtL, loadAndReps, plural} from '../../lib/format.ts';
  import {animate, arrive, EASE, glide, REDUCED_FADE_MS, reducedMotion} from '../../lib/motion.ts';
  import {personalBest} from '../../model/bests.ts';
  import {EX, PAST_FAILURE, RIRS, rirLabel, rirMeaning} from '../../model/catalog.ts';
  import {logKey, stationKey} from '../../model/keys.ts';
  import {workoutName} from '../../model/plan.svelte.ts';
  import {
    exHistory,
    prePickedRir,
    prescribe,
    stepOf,
    strengthTrendPercent,
    warmupPlan,
  } from '../../model/progression.svelte.ts';
  import {countLoggedSets, countSets, exAt, pagesOf, setSeq, warmupSets} from '../../model/select.svelte.ts';
  import {
    isSetLogged,
    pageHasSetsLeft,
    readSetEntry,
    setsAsked,
    setsAskedLogged,
    type SetPosition,
  } from '../../model/sets.ts';
  import {loggedSets, store, totalLogged} from '../../model/store.svelte.ts';
  import type {Prescription, Session, SlotView} from '../../model/types.ts';
  import {DEMO} from '../demo/form.ts';
  import Muscle from '../demo/Muscle.svelte';
  import RepPreview from '../demo/RepPreview.svelte';
  import Icon from '../Icon.svelte';
  import ShortName from '../ShortName.svelte';
  import {flySpark, grow, holdToRepeat, pill, popIn, pulse, ringOut, rise, shake} from '../motion.ts';
  import LastTime from '../parts/LastTime.svelte';
  import RestBar from '../parts/RestBar.svelte';
  import RestRing from '../parts/RestRing.svelte';
  import RollingDigits from '../parts/RollingDigits.svelte';
  import SetPips from '../parts/SetPips.svelte';
  import SetupRow from '../parts/SetupRow.svelte';
  import {pairSetName, setName, setsLabel} from '../setName.ts';
  import {demoSheet, finishWorkout, openMachineSetup, openSwapSheet} from '../sheets/index.ts';
  import {openExerciseSheet} from '../sheets/exercise.ts';
  import FinishSheet from '../sheets/FinishSheet.svelte';
  import JumpSheet from '../sheets/JumpSheet.svelte';

  const s = $derived(ui.session.id ? store.sess[ui.session.id] : undefined);
  const pages = $derived(s ? pagesOf(s) : []);
  $effect(() => {
    // no exercises left at this gym: Today says so, with Change gym
    if (!s || s.done || !pages.length) goTo('today');
  });
  // why the last Log set (or Finish) tap didn't go through, for the set it was about (by its draft key): above Log set,
  // or with no RIR picked, the question by the RIR choices
  let entryProblem = $state<{set: string; text: string; asks_rir?: boolean} | null>(null);
  let swapProblem = $state('');
  // the set just taken back (by its draft key), with its undo
  let removedSet = $state.raw<{set: string; undo: () => void} | null>(null);
  // a screen is one exercise or a superset pair; its sets run A1, B1, A2, B2…
  const pageIndex = $derived(Math.max(0, Math.min(ui.session.page, pages.length - 1)));
  const pg = $derived(pages[pageIndex] as SlotView[] | undefined);

  // before a slot's first set: the warm-up weights, or how many when there is no weight to take a share of
  const warmupLabel = (s: Session, slotIndex: number) => {
    const count = loggedSets(s, slotIndex) ? 0 : warmupSets(s, slotIndex),
      steps = count ? warmupPlan(s, slotIndex) : [];
    return steps.length ? 'Warm-up ' + steps.map(loadAndReps).join(', ') : count ? plural(count, 'warm-up') : '';
  };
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

  // the first round of a superset is in: how it runs needs no more saying
  const firstRoundLogged = $derived(!!pg && order.filter(({e, k}) => k < (pg[e].sl.sides ? 2 : 1)).every(isLogged));

  // the rest digits update four times a second while it runs; the ring drains as one CSS animation (RestRing.svelte)
  const rest = $derived(ui.rest && s && ui.rest.session_id === s.id ? ui.rest : null);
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

  // swipe between screens: the card follows the finger, rubber-bands at the ends
  let swipe: {x: number; y: number; time: number; axis: 'x' | 'y' | null; dx: number} | null = null;

  // a change on the open screen, drawn at once. The workout stays scrolled where it was: laid out half changed, the page
  // can be too short for that for a moment
  function changeInPlace(change: () => void) {
    const main = document.querySelector('main'),
      scrolledTo = main?.scrollTop ?? 0;
    flushSync(change);
    main?.scrollTo({top: scrolledTo, behavior: 'instant'});
  }
  const BELOW_HEADER = '#exercise .logger,#log,#exercise .exRef,#exercise .nextBar';
  // to screen n (and its set j): the card turns toward it; on the same screen, the set's fields rise in, and the
  // header with them when the set belongs to the superset's other exercise
  function move(n: number, j?: number, fromExercise = order[position]?.e, alsoChange?: () => void) {
    if (n < 0 || n >= pages.length) return;
    const dir = n - pageIndex,
      swap = !dir && j != null && order[j]?.e !== fromExercise;
    // a superset's "Go: B" (no countdown) belongs to its own screen: leaving that screen ends it
    if (dir && rest && !rest.ends_at && !rest.nothing_left_to_log) endRest();
    const show = () => {
      ui.session.page = n;
      ui.session.set = j;
      alsoChange?.();
    };
    // on the same screen the header can get taller or shorter (the superset's other half, a warm-up line done with) and
    // a rest bar opens (`alsoChange`): what that moves slides to its new place
    if (dir) show();
    else
      glide(
        document.querySelectorAll(swap ? BELOW_HEADER : BELOW_HEADER + ',#exHead h1,#exHead .meta,#exHead .exThumb'),
        () => changeInPlace(show),
      );
    // on a phone the workout scrolls inside main, not the window
    if (dir) document.querySelector('main')?.scrollTo(0, 0);
    const arrival = [
      {
        // the next set of the same exercise is much the same screen: it only stirs
        opacity: dir || swap ? 0.25 : 0.6,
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
      at = {pos: position, ei, page: pageIndex, id: setDraftKey(i, k)};
    const entry = readSetEntry(
      field('L').value,
      field('R').value,
      pickedRir(s, i, k, {load: field('L').value, reps: field('R').value}),
    );
    if ('invalidField' in entry) {
      if (entry.invalidField === 'load') {
        field('L').focus();
        entryProblem = {set: at.id, text: 'Enter a weight in lb'};
      } else if (entry.invalidField === 'reps') {
        field('R').focus();
        entryProblem = {set: at.id, text: 'Enter whole reps'};
      } else {
        for (const part of document.querySelectorAll('#rir, .rirCaption')) shake(part);
        entryProblem = {set: at.id, text: ASKS_RIR, asks_rir: true};
      }
      return;
    }
    entryProblem = null;
    // where the tap was, before the screen moves on: a new set's spark flies from here
    const tappedAt = document.getElementById('log')!.getBoundingClientRect();
    const outcome = logSet(s.id, {slotIndex: i, setIndex: k, ...entry});
    const best = outcome.updated ? null : personalBest(s, i, k);
    const {next, rest: nextRest} = outcome;
    if (nextRest && next && next.page !== pageIndex) {
      // the rest starts after the move, which ends the rest of the screen it leaves
      move(next.page, next.position, at.ei);
      glide(document.querySelectorAll('#log,#exercise .exRef,#exercise .nextBar'), () =>
        flushSync(() => startRest(nextRest)),
      );
    } else if (nextRest) move(pageIndex, next?.position ?? at.pos, at.ei, () => startRest(nextRest));
    // what was logged shows where it went: the set's check draws, a spark flies to its pill, the rest bar opens
    // under Log set ("All sets logged" after the last one); an update pops the numbers just saved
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
          landsIn = flySpark(tappedAt, pill, !!best);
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
        // a personal best: the pill sends out one ring as the spark lands, and the rest bar says it (RestBar.svelte)
        if (best) ringOut(pill, landsIn);
        animate(document.getElementById('list'), [{transform: 'scale(1.15)'}, {transform: 'none'}]);
        if (pageIndex === at.page && !best) drawCheck();
      }
      animate(
        document.getElementById('log'),
        [{transform: 'scale(.95)'}, {transform: 'scale(1.015)'}, {transform: 'none'}],
        {duration: 340, composite: 'add'},
      );
    });
  }
  function remove(slotIndex: number, setIndex: number) {
    if (!s) return;
    // the logger stays on this set, now with its target
    const at = position;
    removedSet = {set: setDraftKey(slotIndex, setIndex), undo: removeSet(s.id, slotIndex, setIndex)};
    move(pageIndex, at);
  }
  function undoRemove() {
    const at = position;
    removedSet?.undo();
    removedSet = null;
    move(pageIndex, at);
  }
  function jump() {
    if (!s) return;
    openSheet(workoutName(s), JumpSheet, {session: s, pages, current: pageIndex, onjump: (n: number) => move(n)});
  }
  const ASKS_RIR = 'How many reps were left?';
  /** a set's RIR: the one picked, the one logged, else its target while the weight and reps are still the target's */
  const pickedRir = (
    s: Session,
    slotIndex: number,
    setIndex: number,
    entered: Record<'load' | 'reps', string | number>,
  ) =>
    (ui.draft[setDraftKey(slotIndex, setIndex) + 'I'] as number | undefined) ??
    s.log[logKey(s.tpl, slotIndex)]?.[setIndex]?.rir ??
    prePickedRir(s, slotIndex, setIndex, {
      load: Number(String(entered.load).replace(',', '.')),
      reps: Number(entered.reps),
    });
  // beside the RIR choices: what the pick means; before one, the target; with the target's weight or reps changed (or
  // Log set tapped without a pick), the question
  function rirCaption(s: Session, slotIndex: number, id: string, target: Prescription, rir?: number, gated = false) {
    if (rir != null) return {text: rirLabel(rir) + ' · ' + rirMeaning(rir), look: rir === PAST_FAILURE && 'over'};
    const trainedBefore = exHistory(stationKey(exAt(s, slotIndex), s.gym), s.id).length > 0,
      asked = entryProblem?.set === id && entryProblem.asks_rir;
    return !gated && (trainedBefore || asked)
      ? {text: ASKS_RIR, look: 'asking'}
      : {text: `Target ${rirLabel(target.rir)} ${countWord(target.rir, 'rep')} left`, look: 'goalCaption'};
  }
  const historySummary = (station: string, s: Session) => {
    const history = exHistory(station, s.id),
      percent = strengthTrendPercent(history);
    return plural(history.length, 'workout') + (percent ? ` · ${percent > 0 ? '+' : '−'}${Math.abs(percent)}%` : '');
  };

  /** the sheet a swap was picked in is mostly out of the way: the turn is seen whole */
  const SHEET_LEAVES_MS = 130;
  let turning = false;
  const refsArrive = (refs: Element) => (turning ? {duration: 0} : rise(refs));
  /** The screen turns over like a page (its foot too, which the new exercise can move) and shows the new exercise on its
      other side. */
  async function turnOver(direction: 1 | -1, change: () => string, delay = 0) {
    const card = document.getElementById('exercise'),
      turned = (degrees: number) => ({transform: `perspective(1100px) rotateY(${degrees * direction}deg)`});
    // short of edge-on (90): a sliver stays in sight while the other side is put on
    const EDGE = 84;
    const away = animate(card, [turned(0), turned(-EDGE)], {
      duration: 190,
      delay,
      easing: EASE.in,
      fill: 'forwards',
    });
    if (away) await away.finished.catch(() => {});
    else if (delay) await new Promise((done) => setTimeout(done, REDUCED_FADE_MS));
    // the new side is on, settled, before it shows: nothing on it fades or rises by itself
    turning = true;
    card?.classList.add('turning');
    flushSync(() => (swapProblem = change()));
    away?.cancel();
    const back = arrive(
      card,
      [
        {...turned(EDGE), opacity: 0.4},
        {...turned(0), opacity: 1},
      ],
      380,
    );
    await back?.finished.catch(() => {});
    turning = false;
    card?.classList.remove('turning');
  }
  function swap(slotIndex: number) {
    if (!s) return;
    const session = s,
      another = [...pages.keys()].filter((n) => n !== pageIndex && pageHasSetsLeft(session, pages[n])),
      later = another.find((n) => n > pageIndex) ?? another[0];
    openSwapSheet(session, slotIndex, {
      onswap: (exercise, gym_lacks_machine) =>
        void turnOver(1, () => swapExercise(session.id, slotIndex, exercise, {gym_lacks_machine}), SHEET_LEAVES_MS),
      onlater: later === undefined ? null : () => move(later),
    });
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
  {@const rv = pickedRir(s, i, k, {load: L, reps: R})}
  {@const restHere = !!rest && rest.page === pageIndex}
  {@const gated = resting && restHere && !done}
  {@const caption = rirCaption(s, i, id, p, rv, gated)}
  {@const warmup = warmupLabel(s, i)}
  {@const secondsLeft =
    rest?.ends_at && !rest.finished ? Math.max(0, Math.ceil(Math.min(rest.total_ms, rest.ends_at - now) / 1000)) : 0}
  {@const place = pages.slice(0, pageIndex).flat().length + ei + 1}
  {@const exerciseCount = pages.flat().length}
  {@const mainCount = pages.flat().filter((x) => !x.sl.optional).length}
  <!-- a logged set as it was saved: Update set has nothing to do yet -->
  {@const unchanged =
    !!done && Number(String(L).replace(',', '.')) === done.load && Number(R) === done.reps && rv === done.rir}
  {@const last = pageIndex === pages.length - 1}
  <!-- every set the workout asks for is in; optional exercises may still wait -->
  {@const mainDone = countLoggedSets(s) >= countSets(s)}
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
            </b>{:else}<RestRing ends_at={rest.ends_at} total_ms={rest.total_ms} /><b>
              <RollingDigits value={timeLabel(secondsLeft)} />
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
        openSheet('Finish workout?', FinishSheet, {
          count: setsAskedLogged(s),
          total: setsAsked(s),
          onconfirm: () => finishWorkout(s),
        });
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
          <p class="ssNote pairNote">
            <Icon name="link" size={14} /><b>Superset</b><span class="partner">
              with <ShortName ex={pg[1 - ei].ex} />
            </span>{#if !firstRoundLogged}<span class="nw">&nbsp;· no rest</span>{/if}
          </p>
        {:else if sl.optional}
          <p class="ssNote" id="optionalNote">
            <b>Optional</b>
            <span>
              {mainDone ? 'Main work done. Finish any time.' : 'Extra work. Skip any time.'}
            </span>
          </p>
        {/if}
        <div class="exerciseHead">
          {#if DEMO[ex]}
            <button class="exThumb" aria-label="Exercise form: {e.n}" onclick={() => demoSheet(ex)}>
              <RepPreview key={ex} live />
              <span class="playMark"><Icon name="play" size={9} /></span>
            </button>
          {:else}
            <Muscle group={e.g} delt={e.delt} />
          {/if}
          <div>
            <h1>
              {#if pair}<span class="exLetter">
                  {'AB'[ei]}
                </span>{/if}<ShortName {ex} />
            </h1>
            <div class="meta">
              <span>
                <span class="nw">
                  <SetPips total={sl.sets} logged={loggedSets(s, i)} />{setsLabel(sl)}
                </span>{e.m ? ' · ' + e.m : ''}
              </span>
              {#if warmup}<span class="warmup" in:fade={{duration: 150}}>{warmup}</span>{/if}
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
                {#if isLogged(x)}{#if personalBest(s, pg[x.e].i, x.k)}<span class="bestMark" in:popIn>
                      <Icon name="star" size={15} />
                    </span>{:else}<Icon name="check" size={16} />{/if}{/if}{tabName(x)}
              </button>
            {/each}
          </div>
        {/if}
        <div id="entry">
          <div class="setFields">
            <div class="steps">
              {@render stepper('L', 'Weight (lb)', L, p.load)}{@render stepper('R', 'Reps', R, p.reps)}
            </div>
            <LastTime session={s} slotIndex={i} setIndex={k} slot={sl} target={p} logged={!!done} />
          </div>
          <div class={['effort', gated && 'gated']} inert={gated}>
            <div class="fieldRow">
              <span class="fieldLabel" id="rirLabel">RIR</span>
              <span class={['rirCaption', caption.look]} role="status" use:pulse={caption.text}>{caption.text}</span>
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
            <RestBar {rest} {secondsLeft} />
          {/if}
          {#if entryProblem?.set === id && !entryProblem.asks_rir}
            <p class="note refusal entryProblem" id="entryProblem" role="alert" transition:grow={{duration: 220}}>
              {entryProblem.text}
            </p>
          {/if}
          <button
            class={['primary', unchanged && 'quiet']}
            id="log"
            disabled={gated}
            use:pulse={unchanged}
            onclick={log}
          >
            <i class="sheen" aria-hidden="true"></i>
            {#if gated}<Icon name="lock" />Log {pair ? tabName(seq[pos]) : tabName(seq[pos]).toLowerCase()} after rest{:else}<Icon
                name="check"
              />{done ? 'Update set' : 'Log set'}{/if}
          </button>
          <!-- one line for both: Remove set, then that it is gone -->
          {#if done || removedSet?.set === id}
            <p class="note afterLog" transition:grow>
              {#if done}
                <button class="text" id="removeSet" onclick={() => remove(i, k)}>Remove set</button>
              {:else}
                <span id="setRemoved" role="status">Set removed</span>
                <button class="text" id="undoRemove" onclick={undoRemove}>Undo</button>
              {/if}
            </p>
          {/if}
        </div>
      </div>
      <!-- a superset's A/B pick swaps the reference rows: they rise in for the other exercise -->
      {#key key}
        <div class="exRef exTools" in:refsArrive>
          {#if exHistory(key, s.id).length}
            <button class="row" id="exHistory" onclick={() => openExerciseSheet(ex, s.gym)}>
              <Icon name="hist" />
              <span class="name">History<small>{historySummary(key, s)}</small></span>
              <Icon name="right" size={17} />
            </button>
          {/if}
          <SetupRow station={key} onclick={() => openMachineSetup(key)} />
          <!-- until its first set is logged; last, so nothing moves up when it goes -->
          {#if isSwapped(s, i)}
            <div class="row" id="swapped" transition:grow>
              <Icon name="swap" />
              <span class="name">Swapped for today</span>
              <button class="text" id="undoSwap" onclick={() => turnOver(-1, () => undoSwap(s.id, i))}>Undo</button>
            </div>
          {:else if !loggedSets(s, i)}
            <button class="row" id="swapExercise" transition:grow onclick={() => swap(i)}>
              <Icon name="swap" />
              <span class="name">Swap exercise</span>
              <Icon name="right" size={17} />
            </button>
          {/if}
        </div>
      {/key}
      {#if swapProblem}<p class="note problem" role="alert" transition:grow>{swapProblem}</p>{/if}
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
        <Icon name="list" size={18} />{#if sl.optional}Optional {place - mainCount}/{exerciseCount -
            mainCount}{:else}{place}/{mainCount} exercises{/if}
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
