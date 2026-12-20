<script lang="ts">
  import {tick, untrack} from 'svelte';
  import {goTo} from '../../app/navigation.ts';
  import {nextWorkout, startSess} from '../../app/session.ts';
  import {openSheet} from '../../app/sheet.svelte.ts';
  import {syncWidget} from '../../app/widget.ts';
  import {today} from '../../lib/clock.svelte.ts';
  import {dow, monday, nice, pd} from '../../lib/dates.ts';
  import {toast} from '../../lib/feedback.svelte.ts';
  import {DAYS} from '../../model/catalog.ts';
  import {ORDER} from '../../model/program.ts';
  import {TPL} from '../../model/legacy.ts';
  import {blockOf, preview, templatesOf} from '../../model/plan.svelte.ts';
  import {plan} from '../../model/schedule.svelte.ts';
  import {countSets, slotsOf} from '../../model/select.svelte.ts';
  import {
    gymFor,
    gymName,
    isVisit,
    liveSession,
    nextTpl,
    saveCfg,
    saveSess,
    store,
    totalLogged,
    trainedOn,
  } from '../../model/store.svelte.ts';
  import type {PlannedSession, TemplateId} from '../../model/types.ts';
  import {dumbbell} from '../art/dumbbell.ts';
  import Contours from '../Contours.svelte';
  import Icon from '../Icon.svelte';
  import {grow, pulse, reveal} from '../motion.ts';
  import ExerciseRows from '../parts/ExerciseRows.svelte';
  import {openGymSheet} from '../sheets/gym.ts';
  import {chooseGym} from '../sheets/gymChoice.ts';
  import UpcomingSheet from '../sheets/UpcomingSheet.svelte';
  import {openFriends, openProgress} from '../sheets/index.ts';
  import {canShare, dismissShareOffer} from '../../app/friends.svelte.ts';
  import {sheet} from '../../app/sheet.svelte.ts';
  import {ui} from '../../app/ui.svelte.ts';
  import {arrive} from '../../lib/motion.ts';
  import {points, SKIPS_EXCUSED} from '../../model/points.svelte.ts';

  const live = $derived(liveSession());
  const planned = $derived(plan(4));
  const next = $derived(live || planned[0]);
  const session = $derived(live || (next ? preview(next as PlannedSession) : null));
  const isToday = $derived(session?.date === today());
  const early = $derived(!live && !isToday);
  const doneToday = $derived(!live && trainedOn(today()));
  const upcoming = $derived(planned.slice(1));
  const slotCount = $derived(session ? slotsOf(session).length : 0);
  const allSets = $derived(session ? countSets(session) : 0);
  const block = $derived(session ? blockOf(session) : null);
  // workouts the planner passed over: their exercises need equipment this gym lacks (the queue moves on)
  const skippedTpls = $derived.by(() => {
    const skipped: TemplateId[] = [];
    if (live || !next) return skipped;
    let tpl = nextTpl();
    for (let step = 0; step < ORDER.length && tpl !== next.tpl; step++) {
      skipped.push(tpl);
      tpl = ORDER[(ORDER.indexOf(tpl) + 1) % ORDER.length];
    }
    return skipped;
  });

  $effect(() => {
    if (session) syncWidget(session);
  });
  function start() {
    if (!next) return;
    if (early) chooseGym(gymFor(today()), undefined, () => startSess(next));
    else startSess(next);
  }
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
  // a workout opened today with nothing logged yet can still be skipped: it goes back to not started
  const unloggedToday = $derived(live?.date === today() && !totalLogged(live) ? live : undefined);
  function skipToday() {
    const skippedDate = today(),
      unstarted = unloggedToday,
      startedAt = unstarted?.started;
    if (unstarted) {
      delete unstarted.started;
      saveSess(unstarted.id);
    }
    store.cfg.skip[skippedDate] = 1;
    saveCfg();
    redrawn();
    const moved = nextWorkout(),
      // one announced skip a week keeps the streak; say so when this one is past that
      skipsThisWeek = Object.keys(store.cfg.skip).filter((d) => monday(d) === monday(skippedDate)).length,
      risk = skipsThisWeek > SKIPS_EXCUSED ? ' · Streak at risk' : '';
    toast((moved ? `${moved.name} moved to ${moved.day}` : 'Moved to the next available day') + risk, {
      action_label: 'Undo',
      on_action: () => {
        delete store.cfg.skip[skippedDate];
        saveCfg();
        if (unstarted && startedAt) {
          unstarted.started = startedAt;
          saveSess(unstarted.id);
        }
        redrawn();
      },
    });
  }
  function openUpcoming(n: number) {
    const x = preview(upcoming[n] as PlannedSession, n + 1);
    openSheet(templatesOf(x)[x.tpl].name, UpcomingSheet, {session: x});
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
        <h2 id="heroName" use:pulse={session.tpl}>{templatesOf(session)[session.tpl].name}</h2>
        {#if early}<p class="when" id="heroWhen">{nice(session.date)}</p>{/if}
        {#if live || isToday}
          <button class="place" id="place" use:pulse={session.gym} onclick={() => chooseGym(session.gym, live)}>
            <Icon name="pin" size={17} />{gymName(session.gym)}<Icon
              name={live && totalLogged(live) ? 'lock' : 'down'}
              size={15}
            />
          </button>
        {:else}
          <span class="place"><Icon name="pin" size={17} />{gymName(session.gym)}</span>
        {/if}
        <div class="counts" id="heroCounts" use:pulse={slotCount + ':' + allSets}>
          {slotCount} exercise{slotCount === 1 ? '' : 's'} <i></i>
          {live ? totalLogged(live) + '/' : ''}{allSets} set{allSets === 1 ? '' : 's'}
        </div>
      </div>
      {#if noExercises && !early}
        <button class="start" id="start" onclick={() => chooseGym(session.gym, live)}>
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
    {#if isToday && (!live || unloggedToday)}<button class="text skipDay" id="skipT" onclick={skipToday}>
        Can’t train today?
      </button>{/if}
    <section class="up">
      <div class="heading">
        <h2>Up next</h2>
        <button class="text" id="openWeek" onclick={() => goTo('week')}>
          Schedule <Icon name="arrow" size={16} />
        </button>
      </div>
      <div class="surface">
        {#each upcoming as x, i (x.date)}
          <button class="row" data-next={i} id="up{x.date}" onclick={() => openUpcoming(i)}>
            <span class="datebox">{DAYS[dow(x.date)]}<b>{pd(x.date).getDate()}</b></span><span class="name">
              {TPL[x.tpl].name}<small>{gymName(x.gym)}</small>
            </span><span class="tag {x.tpl[0]}">{countSets(preview(x as PlannedSession, i + 1))} sets</span><Icon
              name="right"
              size={17}
            />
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
        {skippedTpls.map((x) => templatesOf(session)[x].name).join(', ')} skipped: no exercises at {gymName(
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
            onclick={() => (isVisit(session.gym) ? chooseGym(session.gym, live) : openGymSheet(session.gym))}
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
