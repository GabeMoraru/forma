<script lang="ts">
  import {flushSync, tick} from 'svelte';
  import {goTo} from '../../app/navigation.ts';
  import {endRest, setDraftKey, swapExercise, undoSwap} from '../../app/session.ts';
  import {ui} from '../../app/ui.svelte.ts';
  import {animate, arrive, EASE, glide, REDUCED_FADE_MS} from '../../lib/motion.ts';
  import {personalBest} from '../../model/bests.ts';
  import {EX} from '../../model/catalog.ts';
  import {countLoggedSets, countSets, pagesOf, setSeq} from '../../model/select.svelte.ts';
  import {isSetLogged, pageHasSetsLeft, type SetPosition} from '../../model/sets.ts';
  import {store, totalLogged} from '../../model/store.svelte.ts';
  import type {Session, SlotView} from '../../model/types.ts';
  import Icon from '../Icon.svelte';
  import {grow, pill, popIn, rise, shake} from '../motion.ts';
  import ExerciseHead from '../session/ExerciseHead.svelte';
  import ExerciseTools from '../session/ExerciseTools.svelte';
  import {restClock, showRestOver} from '../session/restClock.svelte.ts';
  import SessionHeader from '../session/SessionHeader.svelte';
  import SetEntry, {type EntryProblem} from '../session/SetEntry.svelte';
  import {swipeBetween} from '../session/swipe.ts';
  import {pairSetName, setName} from '../setName.ts';
  import {finishWorkout, openFinishSheet, openJumpSheet, openSwapSheet} from '../sheets/workout.ts';

  const s = $derived(ui.session.id ? store.sess[ui.session.id] : undefined);
  const pages = $derived(s ? pagesOf(s) : []);
  $effect(() => {
    // no exercises left at this gym: Today says so, with Change gym
    if (!s || s.done || !pages.length) goTo('today');
  });
  let entryProblem = $state<EntryProblem | null>(null);
  let swapProblem = $state('');
  // a screen is one exercise or a superset pair; its sets run A1, B1, A2, B2…
  const pageIndex = $derived(Math.max(0, Math.min(ui.session.page, pages.length - 1)));
  const pg = $derived(pages[pageIndex] as SlotView[] | undefined);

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

  const clock = restClock(() => s?.id);
  const rest = $derived(clock.rest);
  showRestOver(clock, () => pageIndex);
  const swipe = swipeBetween({
    get open() {
      return pageIndex;
    },
    get count() {
      return pages.length;
    },
    move: (to) => move(to),
  });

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
  function jump() {
    if (!s) return;
    openJumpSheet(s, {pages, current: pageIndex, onjump: (n: number) => move(n)});
  }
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
  // while the finished sheet's code loads
  let finishing = $state(false);
  async function finishNow(session: Session) {
    finishing = true;
    await finishWorkout(session);
    finishing = false;
  }
  function finishTapped(session: Session, mainDone: boolean) {
    if (!totalLogged(session)) {
      // said above Log set, where the first set is logged
      shake(document.getElementById('log'));
      const {e, k} = order[position];
      entryProblem = {set: setDraftKey((pg as SlotView[])[e].i, k), text: 'Log a set before finishing'};
      return;
    }
    if (mainDone) return void finishNow(session);
    openFinishSheet(session);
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
</script>

{#if s && !s.done && pg}
  {@render logger(s, pg)}
{/if}

{#snippet logger(s: Session, pg: SlotView[])}
  {@const pair = pg.length > 1}
  {@const seq = order}
  {@const pos = position}
  {@const {e: ei} = seq[pos]}
  {@const {sl, i, ex} = pg[ei]}
  {@const e = EX[ex]}
  {@const place = pages.slice(0, pageIndex).flat().length + ei + 1}
  {@const exerciseCount = pages.flat().length}
  {@const mainCount = pages.flat().filter((x) => !x.sl.optional).length}
  {@const last = pageIndex === pages.length - 1}
  <!-- every set the workout asks for is in; optional exercises may still wait -->
  {@const mainDone = countLoggedSets(s) >= countSets(s)}
  {@const ends = mainDone && (last || !pages.some((q) => pageHasSetsLeft(s, q)))}

  <SessionHeader
    session={s}
    {pages}
    {pageIndex}
    {rest}
    secondsLeft={clock.secondsLeft}
    {mainDone}
    {finishing}
    {move}
    onfinish={() => finishTapped(s, mainDone)}
  />
  <article
    id="exercise"
    ontouchstart={swipe.start}
    ontouchmove={swipe.move}
    ontouchend={swipe.end}
    ontouchcancel={swipe.cancel}
  >
    <!-- the card fills the screen; Next docks at its foot -->
    <div class="exBody">
      <ExerciseHead session={s} page={pg} half={ei} {firstRoundLogged} {mainDone} />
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
        <SetEntry
          session={s}
          page={pg}
          {pageIndex}
          {order}
          {position}
          setLabel={tabName(seq[pos])}
          {rest}
          resting={clock.resting}
          secondsLeft={clock.secondsLeft}
          {move}
          bind:problem={entryProblem}
        />
      </div>
      <ExerciseTools
        session={s}
        slot={pg[ei]}
        arrive={refsArrive}
        onswap={() => swap(i)}
        onundo={() => turnOver(-1, () => undoSwap(s.id, i))}
      />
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
        disabled={finishing}
        onclick={() =>
          ends ? void finishNow(s) : move(last ? pages.findIndex((q) => pageHasSetsLeft(s, q)) : pageIndex + 1)}
      >
        {ends ? 'Finish' : last ? 'Missed sets' : 'Next'}
        <Icon name="right" size={17} />
      </button>
    </div>
  </article>
{/snippet}
