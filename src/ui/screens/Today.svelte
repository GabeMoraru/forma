<script module lang="ts">
  /* What the week chip shows. Kept past the screen: a workout is finished on another one, and the chip still has the
     week as it was when its sheet leaves. */
  let week = $state({target: 0, excused: 0, done: 0, streak: 0});
</script>

<script lang="ts">
  import {onDestroy, tick, untrack} from 'svelte';
  import {goTo} from '../../app/navigation.ts';
  import {endTimeOff, shownPlanChange, skipToday, trainOn} from '../../app/planChanges.svelte.ts';
  import {startSess} from '../../app/session.ts';
  import {openSheet} from '../../app/sheet.svelte.ts';
  import {today} from '../../lib/clock.svelte.ts';
  import {dow, nice, pd, weekdayAndDayOfMonth, WEEKDAYS} from '../../lib/dates.ts';
  import {plural} from '../../lib/format.ts';
  import {blockOf, preview, workoutName} from '../../model/plan.svelte.ts';
  import {currentBreak, offWeekOf, passedOverTemplates, plan, planNote} from '../../model/schedule.svelte.ts';
  import {sessionComparison} from '../../model/progression.svelte.ts';
  import {sessionBests} from '../../model/bests.ts';
  import {totalSets, muscleSets} from '../../model/muscles.ts';
  import {slotsOf} from '../../model/select.svelte.ts';
  import {setsAsked, setsAskedLogged} from '../../model/sets.ts';
  import {
    doneList,
    gymFor,
    gymName,
    inBreak,
    isVisit,
    liveSession,
    store,
    totalLogged,
    unloggedSessionToday,
  } from '../../model/store.svelte.ts';
  import type {PlannedSession, Session} from '../../model/types.ts';
  import {dumbbell} from '../art/dumbbell.ts';
  import Contours from '../Contours.svelte';
  import Icon from '../Icon.svelte';
  import {flySpark, grow, pulse, reveal} from '../motion.ts';
  import ExerciseRows from '../parts/ExerciseRows.svelte';
  import {openGymSheet} from '../sheets/gym.ts';
  import {chooseGym} from '../sheets/gymChoice.ts';
  import FinishSheet from '../sheets/FinishSheet.svelte';
  import {finishWorkout, openFriends, openProgress} from '../sheets/index.ts';
  import {openDay, openTimeOff, openWorkout} from '../sheets/schedule.ts';
  import PlanChange from '../parts/PlanChange.svelte';
  import RecapCard from '../parts/RecapCard.svelte';
  import CheerCard from '../friends/CheerCard.svelte';
  import {canShare, dismissShareOffer} from '../../app/friends.svelte.ts';
  import {sheet} from '../../app/sheet.svelte.ts';
  import {ui} from '../../app/ui.svelte.ts';
  import {animate, arrive, EASE} from '../../lib/motion.ts';
  import {points} from '../../model/points.svelte.ts';

  const live = $derived(liveSession());
  const planned = $derived(plan(4));
  const next = $derived(live || planned[0]);
  const session = $derived(live || (next ? preview(next as PlannedSession) : null));
  const isToday = $derived(session?.date === today());
  const early = $derived(!live && !isToday);
  // time off under way: the hero says until when, and the next workout waits below with the others
  const timeOff = $derived(!live && inBreak(today()) ? currentBreak() : undefined);
  const offWeek = $derived(offWeekOf(today()));
  // a workout left open since an earlier day: it can be finished as it is
  const leftOpen = $derived(live && live.date < today() ? live : undefined);
  // today's workout is done: the hero shows it, and the next one waits below for its day (one workout a day)
  const finishedToday = $derived(live ? undefined : doneList().findLast((s) => s.date === today()));
  const bests = $derived(finishedToday ? sessionBests(finishedToday).length : 0);
  const setsUp = $derived(finishedToday && !bests ? sessionComparison(finishedToday).up : 0);
  const upcoming = $derived(finishedToday ? planned : planned.slice(timeOff ? 0 : 1));
  // the workout's size leaves out its optional exercises: the list below sets them apart
  const slotCount = $derived(session ? slotsOf(session).filter((x) => !x.sl.optional).length : 0);
  const noExercises = $derived(!slotCount);
  const allSets = $derived(session ? setsAsked(session) : 0);
  const block = $derived(session ? blockOf(session) : null);
  // workouts the planner passed over: their exercises need equipment this gym lacks (the queue moves on)
  const skippedTpls = $derived(live || !next ? [] : passedOverTemplates(next.tpl));
  // under Start, one thing at a time: why Start or the gym couldn't change, else what the last change to the plan did
  // (with Undo), else a missed workout or a welcome back
  let refusal = $state('');
  const refuse = (text: string) => (refusal = text);
  const planChange = $derived(shownPlanChange());
  const note = $derived(refusal || planChange ? null : planNote());
  // the workout opens a frame later: until then the card still says Start, not Resume
  let opening = $state(false);
  const open = (workout: PlannedSession | Session) => {
    opening = !live;
    refuse(startSess(workout));
    if (refusal) opening = false;
  };
  function start() {
    if (!next) return;
    refusal = '';
    if (early) chooseGym(gymFor(today()), {then: () => open(next)});
    else open(next);
  }
  const changeGym = (gym: string) => refuse(chooseGym(gym, {live}));
  // how last week went: seen once, here (app/weeks.svelte.ts)
  onDestroy(() => (ui.endedWeekSummary = ''));
  // skipping today (or its Undo) puts another day's workout here: the card, its plan and what follows settle in again
  let overview = $state<HTMLElement>(),
    planSection = $state<HTMLElement>();
  const redrawn = () =>
    tick().then(() => {
      for (const part of [...(overview?.querySelectorAll('.hero, .heroNote, .up') ?? []), planSection])
        arrive(
          part,
          [
            {opacity: 0.5, transform: 'translateY(12px)'},
            {opacity: 1, transform: 'none'},
          ],
          340,
        );
    });
  // a workout opened today with nothing logged yet can still be skipped: it is removed
  const unloggedToday = $derived(unloggedSessionToday());
  // a change to the plan (or its Undo) puts another day's workout here
  let shown: unknown = ui.planChange;
  $effect(() => {
    const now = ui.planChange;
    if (now === shown) return;
    shown = now;
    refusal = '';
    void redrawn();
  });
  function finishLeftOpen(s: Session) {
    openSheet('Finish workout?', FinishSheet, {
      count: setsAskedLogged(s),
      total: setsAsked(s),
      onconfirm: () => finishWorkout(s),
    });
  }
  const progress = $derived(points());
  // the week chip holds while a sheet is open (the finish sheet plays the result first)
  $effect(() => {
    const {target, excused, done} = progress.week,
      streak = progress.streak;
    if (sheet.open && untrack(() => week.target)) return;
    const gained = untrack(() => week.target && done > week.done);
    week = {target, excused, done, streak};
    if (gained) {
      fillingPip = done - 1;
      void tick()
        .then(fillPip)
        .finally(() => (fillingPip = -1));
    }
  });
  // the finish sheet has left: the workout's check throws a spark into this week's pip, which takes it in
  // (hollow until then)
  let fillingPip = $state(-1);
  let heroCheck = $state<HTMLElement>(),
    pips = $state<HTMLElement>();
  async function fillPip() {
    const pip = pips?.children[week.done - 1];
    if (!heroCheck || !pip) return;
    // the screen settles in first, so the spark lands where the pip ends up
    await Promise.allSettled((document.getElementById('v')?.getAnimations() ?? []).map((a) => a.finished));
    if (!heroCheck || !pip.isConnected) return;
    const landsIn = flySpark(heroCheck.getBoundingClientRect(), pip);
    animate(
      pip,
      [
        {transform: 'none', background: 'transparent', boxShadow: 'inset 0 0 0 1.5px #beaaff8c'},
        {transform: 'scale(1.7)', offset: 0.45},
        {transform: 'none'},
      ],
      {duration: 460, delay: landsIn, easing: EASE.spring, fill: 'backwards'},
    );
  }
</script>

{#snippet chipStreak()}
  {#if week.streak}<span class="chipStreak"><Icon name="flame" size={14} />{week.streak}</span>{/if}
{/snippet}
{#snippet title()}
  <div class="heading">
    <h1>Today</h1>
    <span class="date">{nice(today())}</span>
  </div>
  {#if week.excused}
    <!-- this week against its target at a glance; opens Progress. It catches up once no sheet covers it, so the
         finish sheet's reward isn't given away behind it -->
    <button class="weekChip" id="weekChip" onclick={() => openProgress()}>
      <span class="weekPips" aria-hidden="true" bind:this={pips}>
        {#each {length: week.target}, k (k)}<i class={[k < week.done && k !== fillingPip && 'on']}></i>{/each}
      </span>
      <span use:pulse={week.done}>
        {week.done >= week.target
          ? 'Week on target'
          : week.streak && week.excused < week.target && week.done >= week.excused
            ? 'Streak kept'
            : `${week.done} of ${week.target} this week`}
      </span>
      {@render chipStreak()}
    </button>
  {:else if offWeek}
    <button class="weekChip" id="weekChip" onclick={() => openProgress()}>Off week {@render chipStreak()}</button>
  {/if}
{/snippet}

{#snippet recap()}<RecapCard otherwise={shareOffer} />{/snippet}
{#snippet shareOffer()}
  {#if canShare() && !store.cfg.share && ui.serverData && doneList().length}
    <!-- signed in and never set up sharing (as the server's settings tell): once there is a workout to
         share, invite them, until they open Friends or close this -->
    <!-- folds away, so Today below it closes the gap instead of jumping -->
    <div class="shareOffer" id="shareOffer" transition:grow>
      <button class="row" onclick={() => openFriends()}>
        <span class="guideNum" aria-hidden="true"><Icon name="friends" size={17} /></span>
        <span class="name">Train with friends<small>Share your level and streak. Never weights.</small></span>
      </button>
      <button class="round" id="shareOfferClose" aria-label="Not now" onclick={dismissShareOffer}>
        <Icon name="close" size={17} />
      </button>
    </div>
  {/if}
{/snippet}

{#if !finishedToday && (!next || !session || !block)}
  <div>
    {@render title()}
    <p class="empty">
      {store.cfg.days?.some((d) => d.s === 'pref') ? 'No days available this week.' : 'No lift days picked.'}
    </p>
    <button class="primary" id="openWeek" onclick={() => goTo('week')}>Edit schedule</button>
  </div>
{:else}
  <div class="overview" bind:this={overview}>
    {@render title()}
    <section class="hero">
      <Contours />
      <button class="model" id="heroModel" aria-label="Rotate dumbbell">
        <canvas width="912" height="768" {@attach dumbbell}></canvas>
      </button>
      {#if finishedToday}
        {@const done = finishedToday}
        <div class="copy">
          <h2 id="heroName">{workoutName(done)}</h2>
          <p class="when heroDone" id="heroWhen">
            <i bind:this={heroCheck}><Icon name="check" size={16} /></i>Done today
          </p>
          <div class="counts" id="heroCounts">
            {plural(totalSets(muscleSets([done])), 'set')}{#if bests}<i></i>{plural(bests, 'best')}{:else if setsUp}<i
              ></i>{setsUp} improved{/if}
          </div>
        </div>
        <button class="start" id="reviewWorkout" onclick={() => openWorkout(done.id)}>
          Review workout <Icon name="arrow" />
        </button>
      {:else if session}
        <div class="copy">
          <h2 id="heroName" use:pulse={timeOff ? 'off' : session.tpl}>{timeOff ? 'Time off' : workoutName(session)}</h2>
          {#if timeOff}<p class="when" id="heroWhen">Until {nice(timeOff.to)}</p>
          {:else if leftOpen}<p class="when" id="heroWhen">Started {nice(leftOpen.date)}</p>
          {:else if early}<p class="when" id="heroWhen">{nice(session.date)}</p>{/if}
          {#if live || (isToday && !timeOff)}
            <button class="place" id="place" use:pulse={session.gym} onclick={() => changeGym(session.gym)}>
              <Icon name="pin" size={17} /><span class="placeName">{gymName(session.gym)}</span><Icon
                name={live && totalLogged(live) ? 'lock' : 'down'}
                size={15}
              />
            </button>
          {:else if !timeOff}
            <span class="place">
              <Icon name="pin" size={17} /><span class="placeName">{gymName(session.gym)}</span>
            </span>
          {/if}
          {#if !timeOff}
            <div class="counts" id="heroCounts" use:pulse={slotCount + ':' + allSets}>
              {plural(slotCount, 'exercise')} <i></i>
              {live && !opening ? setsAskedLogged(live) + '/' : ''}{plural(allSets, 'set')}
            </div>
          {/if}
        </div>
        {#if timeOff}
          <button class="start" id="endTimeOff" onclick={endTimeOff}>I’m back <Icon name="arrow" /></button>
        {:else if noExercises && !early}
          <button class="start" id="start" onclick={() => changeGym(session.gym)}>
            Change gym <Icon name="arrow" />
          </button>
        {:else}
          <button class="start" id="start" onclick={start}>
            <Icon name="play" size={18} />{live && !opening
              ? 'Resume workout'
              : early
                ? 'Start early'
                : 'Start workout'}
          </button>
        {/if}
      {/if}
    </section>
    {#if refusal}
      <p class="note heroNote refusal" id="heroNote" role="status" transition:grow>{refusal}</p>
    {:else if planChange}
      <div class="heroNote" transition:grow>
        <PlanChange id="heroNote" />
        {#if session && session.date > today() && !timeOff}<button class="text" id="awayLonger" onclick={openTimeOff}>
            Away longer?
          </button>{/if}
      </div>
    {:else if note}
      <p class="note heroNote planChange" id="missedNote" transition:grow>
        <span>{note.text}</span>{#if note.add}{@const day = note.add}<button
            class="text"
            id="addDay"
            onclick={() => refuse(trainOn(day))}
          >
            Add {weekdayAndDayOfMonth(day)}
          </button>{/if}
      </p>
    {/if}
    {#if leftOpen}<button class="text skipDay" id="finishLeftOpen" onclick={() => finishLeftOpen(leftOpen)}>
        Finish it as it is
      </button>{/if}
    {#if isToday && (!live || unloggedToday)}<button
        class="text skipDay"
        id="skipT"
        transition:grow
        onclick={skipToday}
      >
        Can’t train today?
      </button>{/if}
    <!-- one card at most, under what today is about: a missed workout's note, else cheers, a recap, then the invite -->
    {#if !note}<CheerCard otherwise={recap} />{/if}
    <section class="up">
      <div class="heading"><h2>Up next</h2></div>
      <div class="surface">
        {#each upcoming as x, i (x.date)}
          <button class="row" data-next={i} id="up{x.date}" onclick={() => openDay(x.date)}>
            <span class="datebox">{WEEKDAYS[dow(x.date)]}<b>{pd(x.date).getDate()}</b></span><span class="name">
              {workoutName(x)}<small>{gymName(x.gym)}</small>
            </span><span class="tag">
              {plural(setsAsked(preview(x as PlannedSession, i + (finishedToday || timeOff ? 0 : 1))), 'set')}
            </span><Icon name="right" size={17} />
          </button>
        {:else}
          <p class="empty">No later workouts planned</p>
        {/each}
      </div>
    </section>
  </div>
  {#if session && block && !finishedToday && !timeOff}
    <section class="plan" bind:this={planSection}>
      <div class="heading">
        <h2>Workout plan</h2>
        {#if offWeek}<small>{block.name} · Week {session.micro}</small>{:else}
          <small class="weekMeter">
            Week {session.micro} of {block.len}<span aria-hidden="true">
              {#each {length: block.len}, i (i)}<i
                  style="--i:{i}"
                  class={i + 1 < session.micro ? 'elapsed' : i + 1 === session.micro ? 'active' : ''}
                ></i>{/each}
            </span>
          </small>
        {/if}
      </div>
      {#if skippedTpls.length}
        <p class="note" id="queueSkipped" transition:grow>
          {skippedTpls.map((tpl) => workoutName({blk: session.blk, tpl})).join(', ')} skipped: no exercises at {gymName(
            session.gym,
          )}.
        </p>
      {/if}
      <div class="surface" use:reveal>
        {#if noExercises}
          <p class="empty">
            No exercises match this gym’s equipment.<br /><button
              class="text"
              id="fixGym"
              onclick={() => (isVisit(session.gym) ? changeGym(session.gym) : openGymSheet(session.gym))}
            >
              Edit equipment
            </button>
          </p>
        {:else}
          <ExerciseRows {session} />
        {/if}
      </div>
    </section>
  {/if}
{/if}
