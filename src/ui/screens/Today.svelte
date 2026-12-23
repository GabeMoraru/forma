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
  import {currentBreak, passedOverTemplates, plan, planNote} from '../../model/schedule.svelte.ts';
  import {countLoggedSets, countSets, slotsOf} from '../../model/select.svelte.ts';
  import {
    gymFor,
    gymName,
    inBreak,
    isVisit,
    liveSession,
    store,
    totalLogged,
    trainedOn,
    unloggedSessionToday,
  } from '../../model/store.svelte.ts';
  import type {PlannedSession, Session} from '../../model/types.ts';
  import {dumbbell} from '../art/dumbbell.ts';
  import Contours from '../Contours.svelte';
  import Icon from '../Icon.svelte';
  import {grow, pulse, reveal} from '../motion.ts';
  import ExerciseRows from '../parts/ExerciseRows.svelte';
  import {openGymSheet} from '../sheets/gym.ts';
  import {chooseGym} from '../sheets/gymChoice.ts';
  import FinishSheet from '../sheets/FinishSheet.svelte';
  import {finishWorkout, openFriends, openProgress} from '../sheets/index.ts';
  import {openDay, openTimeOff} from '../sheets/schedule.ts';
  import PlanChange from '../parts/PlanChange.svelte';
  import CheerCard from '../friends/CheerCard.svelte';
  import {canShare, dismissShareOffer} from '../../app/friends.svelte.ts';
  import {sheet} from '../../app/sheet.svelte.ts';
  import {ui} from '../../app/ui.svelte.ts';
  import {arrive} from '../../lib/motion.ts';
  import {points} from '../../model/points.svelte.ts';

  const live = $derived(liveSession());
  const planned = $derived(plan(4));
  const next = $derived(live || planned[0]);
  const session = $derived(live || (next ? preview(next as PlannedSession) : null));
  const isToday = $derived(session?.date === today());
  const early = $derived(!live && !isToday);
  // time off under way: the hero says until when
  const timeOff = $derived(!live && inBreak(today()) ? currentBreak() : undefined);
  // a workout left open since an earlier day: it can be finished as it is
  const leftOpen = $derived(live && live.date < today() ? live : undefined);
  const doneToday = $derived(!live && trainedOn(today()));
  const upcoming = $derived(planned.slice(1));
  // the workout's size leaves out its optional exercises: the list below sets them apart
  const slotCount = $derived(session ? slotsOf(session).filter((x) => !x.sl.optional).length : 0);
  const allSets = $derived(session ? countSets(session) : 0);
  const block = $derived(session ? blockOf(session) : null);
  // workouts the planner passed over: their exercises need equipment this gym lacks (the queue moves on)
  const skippedTpls = $derived(live || !next ? [] : passedOverTemplates(next.tpl));
  // under Start, one thing at a time: why Start or the gym couldn't change, else what the last change to the plan did
  // (with Undo), else a missed workout or a welcome back
  let refusal = $state('');
  const refuse = (text: string) => (refusal = text);
  const planChange = $derived(shownPlanChange());
  const note = $derived(refusal || planChange ? null : planNote());
  function start() {
    if (!next) return;
    refusal = '';
    if (early) chooseGym(gymFor(today()), {then: () => refuse(startSess(next))});
    else refuse(startSess(next));
  }
  const changeGym = (gym: string) => refuse(chooseGym(gym, {live}));
  // how last week went: seen once, here (app/weeks.svelte.ts)
  onDestroy(() => (ui.endedWeekSummary = ''));
  // skipping today (or its Undo) puts another day's workout here: the overview and its plan settle in again (the
  // overview's parts: it is display: contents, with no box to move)
  let overview = $state<HTMLElement>(),
    planSection = $state<HTMLElement>();
  const redrawn = () =>
    tick().then(() => {
      for (const part of [...(overview?.children ?? []), planSection])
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
    openSheet('Finish session?', FinishSheet, {
      count: countLoggedSets(s),
      total: countSets(s),
      onconfirm: () => finishWorkout(s),
    });
  }
  const progress = $derived(points());
  // what the week chip shows: held while a sheet is open (the finish sheet plays the result first)
  let week = $state({target: 0, done: 0, streak: 0});
  $effect(() => {
    const {target, done} = progress.week,
      streak = progress.streak;
    if (sheet.open && untrack(() => week.target)) return;
    week = {target, done, streak};
  });
</script>

{#snippet title()}
  <div class="heading">
    <h1>Today</h1>
    <button class="text" id="date" onclick={() => goTo('week')}><Icon name="week" size={17} />{nice(today())}</button>
  </div>
  {#if week.target}
    <!-- this week against its target at a glance; opens Progress. It catches up once no sheet covers it, so the
         finish sheet's reward isn't given away behind it -->
    <button class="weekChip" id="weekChip" onclick={() => openProgress()}>
      <span class="weekPips" aria-hidden="true">
        {#each {length: week.target}, k (k)}<i class={[k < week.done && 'on']}></i>{/each}
      </span>
      <span use:pulse={week.done}>
        {week.done >= week.target ? 'Week on target' : `${week.done} of ${week.target} this week`}
      </span>
      {#if week.streak}<span class="chipStreak"><Icon name="flame" size={14} />{week.streak}</span>{/if}
    </button>
  {/if}
  {#if ui.endedWeekSummary && !note}
    <p class="note weekResult" id="weekResult" role="status" transition:grow>{ui.endedWeekSummary}</p>
  {/if}
  {#if canShare() && !store.cfg.share && ui.serverData}
    <!-- signed in and never set up sharing (as the server's settings tell): invite them once, until they open Friends
         or close this -->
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

{#if !next || !session || !block}
  <div>
    {@render title()}
    <p class="empty">
      {store.cfg.days?.some((d) => d.s === 'pref') ? 'No days available this week.' : 'No lift days set.'}
    </p>
    <button class="primary" id="openWeek" onclick={() => goTo('week')}>Edit schedule</button>
  </div>
{:else}
  {@const noExercises = !slotCount}
  <div class="overview" bind:this={overview}>
    {@render title()}
    <section class="hero">
      <Contours />
      <button class="model" aria-label="Rotate dumbbell">
        <canvas width="912" height="768" {@attach dumbbell}></canvas>
      </button>
      <div class="copy">
        <h2 id="heroName" use:pulse={timeOff ? 'off' : session.tpl}>{timeOff ? 'Time off' : workoutName(session)}</h2>
        {#if timeOff}<p class="when" id="heroWhen">Until {nice(timeOff.to)}</p>
        {:else if leftOpen}<p class="when" id="heroWhen">Started {nice(leftOpen.date)}</p>
        {:else if early}<p class="when" id="heroWhen">{nice(session.date)}</p>{/if}
        {#if timeOff}
          <p class="backWith">Next: {workoutName(session)}<br />{nice(session.date)}</p>
        {:else if live || isToday}
          <button class="place" id="place" use:pulse={session.gym} onclick={() => changeGym(session.gym)}>
            <Icon name="pin" size={17} /><span class="placeName">{gymName(session.gym)}</span><Icon
              name={live && totalLogged(live) ? 'lock' : 'down'}
              size={15}
            />
          </button>
        {:else}
          <span class="place"><Icon name="pin" size={17} /><span class="placeName">{gymName(session.gym)}</span></span>
        {/if}
        {#if !timeOff}
          <div class="counts" id="heroCounts" use:pulse={slotCount + ':' + allSets}>
            {plural(slotCount, 'exercise')} <i></i>
            {live ? countLoggedSets(live) + '/' : ''}{plural(allSets, 'set')}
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
        <!-- one workout a day: once today's is done, the next one waits for its day -->
        <button class="start" id="start" disabled={doneToday} onclick={start}>
          {#if doneToday}<Icon name="check" size={18} />Done for today{:else}<Icon name="play" size={18} />{live
              ? 'Resume session'
              : early
                ? 'Start early'
                : 'Start session'}{/if}
        </button>
      {/if}
    </section>
    {#if refusal}
      <p class="note heroNote refusal" id="heroNote" role="status" transition:grow>{refusal}</p>
    {:else if planChange}
      <div class="heroNote" transition:grow>
        <PlanChange id="heroNote" />
        {#if session.date > today() && !timeOff}<button class="text" id="awayLonger" onclick={openTimeOff}>
            Away longer?
          </button>{/if}
      </div>
    {:else if note}
      <p class="note heroNote" id="missedNote" transition:grow>
        {note.text}{#if note.add}{@const day = note.add}<button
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
    {#if isToday && (!live || unloggedToday)}<button class="text skipDay" id="skipT" onclick={skipToday}>
        Can’t train today?
      </button>{/if}
    <CheerCard />
    <section class="up">
      <div class="heading">
        <h2>Up next</h2>
        <button class="text" id="openWeek" onclick={() => goTo('week')}>
          Schedule <Icon name="arrow" size={16} />
        </button>
      </div>
      <div class="surface">
        {#each upcoming as x, i (x.date)}
          <button class="row" data-next={i} id="up{x.date}" onclick={() => openDay(x.date)}>
            <span class="datebox">{WEEKDAYS[dow(x.date)]}<b>{pd(x.date).getDate()}</b></span><span class="name">
              {workoutName(x)}<small>{gymName(x.gym)}</small>
            </span><span class="tag {x.tpl[0]}">
              {plural(countSets(preview(x as PlannedSession, i + 1)), 'set')}
            </span><Icon name="right" size={17} />
          </button>
        {:else}
          <p class="empty">No later sessions planned</p>
        {/each}
      </div>
    </section>
  </div>
  <section class="plan" bind:this={planSection}>
    <div class="heading">
      <h2>Session plan</h2>
      <small class="weekMeter">
        Week {session.micro} of {block.len}<span aria-hidden="true">
          {#each {length: block.len}, i (i)}<i
              style="--i:{i}"
              class={i + 1 < session.micro ? 'elapsed' : i + 1 === session.micro ? 'active' : ''}
            ></i>{/each}
        </span>
      </small>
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
