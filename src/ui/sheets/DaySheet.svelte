<!-- One day of the plan: what it holds, and what can change there. Nothing changes until an action is tapped; what it
     did, and its undo, then shows on the screen behind (ui.planChange). -->
<script lang="ts">
  import {
    changeWorkout,
    endTimeOff,
    moveDay,
    planAgain,
    skipDay,
    skipWarning,
    trainOn,
  } from '../../app/planChanges.svelte.ts';
  import {closeSheet} from '../../app/sheet.svelte.ts';
  import {today} from '../../lib/clock.svelte.ts';
  import {nice, weekdayAndDayOfMonth} from '../../lib/dates.ts';
  import {plural} from '../../lib/format.ts';
  import {preview, workoutName} from '../../model/plan.svelte.ts';
  import {
    afterMissed,
    clearedMarks,
    currentBreak,
    daysToMoveTo,
    dayStatus,
    landsOn,
    missedWorkout,
    offWeekOf,
    otherWorkoutsFor,
    plan,
    skipMarks,
    workoutWith,
  } from '../../model/schedule.svelte.ts';
  import {setsAsked} from '../../model/sets.ts';
  import {doneList, gymName, totalLogged} from '../../model/store.svelte.ts';
  import type {DateKey, PlannedSession, Session} from '../../model/types.ts';
  import Icon from '../Icon.svelte';
  import {grow, shake} from '../motion.ts';
  import ExerciseRows from '../parts/ExerciseRows.svelte';
  import {chooseGym} from './gymChoice.ts';
  import {openDay} from './schedule.ts';

  let {date, choosing_workout}: {date: DateKey; choosing_workout: boolean} = $props();
  // read once, as the day was opened: a change shows on the screen behind, not in the sheet as it leaves
  const readDay = () => {
    const {kind, session: held, open, number} = dayStatus(date),
      live = open ? (held as Session) : undefined,
      session = live ?? (held && preview(held as PlannedSession, (number ?? 0) - doneList().length)),
      locked = !!live && totalLogged(live) > 0,
      changeable = kind === 'workout' && !locked;
    return {
      kind,
      live,
      session,
      locked,
      lands: changeable ? landsOn(date, skipMarks(date)) : null,
      warning: changeable ? skipWarning(date) : '',
      skipped: kind === 'skipped' ? workoutWith(date, clearedMarks(date)) : null,
      offWeek: kind === 'deload' ? offWeekOf(date) : null,
      timeOff: kind === 'break' ? currentBreak() : undefined,
      others: changeable ? otherWorkoutsFor(date) : [],
      missed: missedWorkout(),
      next: plan(1)[0],
    };
  };
  const {kind, live, session, locked, lands, warning, skipped, offWeek, timeOff, others, missed, next} = readDay();

  // worked out when asked for: it tries the plan on each day around
  let moveTo = $state<DateKey[] | null>(null);
  // svelte-ignore state_referenced_locally (only how the sheet opens)
  let choosing = $state(choosing_workout);
  let refusal = $state('');
  // the sheet leaves first, so the workouts are seen moving
  const leave = (act: () => void) => {
    closeSheet();
    act();
  };
  function train(e: MouseEvent) {
    refusal = trainOn(date);
    if (refusal) shake(e.currentTarget as HTMLElement);
    else closeSheet();
  }
</script>

{#if session}
  <p class="note" id="dayFacts">
    <b>{workoutName(session)}</b> · {gymName(session.gym)} · {plural(setsAsked(session), 'set')}{#if locked}
      · Started{/if}
  </p>
  {#if !locked}
    <div class="dayActions">
      <div>
        <button
          class="row"
          id="moveDay"
          aria-expanded={!!moveTo}
          onclick={() => (moveTo = moveTo ? null : daysToMoveTo(date))}
        >
          <Icon name="week" /><span class="name">Move to another day</span><Icon name="down" size={17} />
        </button>
        {#if moveTo}
          <div transition:grow>
            <div class="dayChoices">
              {#each moveTo as d (d)}
                <button data-move={d} onclick={() => leave(() => moveDay(date, d))}>
                  {d === today() ? 'Today' : weekdayAndDayOfMonth(d)}
                </button>
              {:else}
                <p class="note">No day nearby fits. Skip this one and it moves on.</p>
              {/each}
            </div>
          </div>
        {/if}
      </div>
      {#if others.length}
        <div>
          <button class="row" id="changeWorkout" aria-expanded={choosing} onclick={() => (choosing = !choosing)}>
            <Icon name="swap" /><span class="name">
              Change workout<small>Skips {workoutName(session)}. The order carries on.</small>
            </span><Icon name="down" size={17} />
          </button>
          {#if choosing}
            <div transition:grow>
              <div class="dayChoices">
                {#each others as x (x.tpl)}
                  <button data-workout={x.tpl} onclick={() => leave(() => changeWorkout(date, x.tpl))}>
                    {workoutName(x)}
                  </button>
                {/each}
              </div>
            </div>
          {/if}
        </div>
      {/if}
      <button
        class="row"
        id="changeGym"
        onclick={() => chooseGym(session.gym, {date, live, back: () => openDay(date, 'back')})}
      >
        <Icon name="pin" /><span class="name">Change gym<small>{gymName(session.gym)}</small></span>
        <Icon name="right" size={17} />
      </button>
      <button class="row" id="skipDay" onclick={() => leave(() => skipDay(date))}>
        <Icon name="close" /><span class="name">
          Skip this day<small>
            {lands ? `${workoutName(session)} moves to ${weekdayAndDayOfMonth(lands)}.` : 'The workout moves on.'}
            {#if warning}<em class="skipWarning">{warning}</em>{/if}
          </small>
        </span>
      </button>
    </div>
  {/if}
  <ExerciseRows {session} />
{:else if kind === 'break'}
  <p class="note" id="dayFacts">
    Time off{timeOff ? ' until ' + nice(timeOff.to) : ''}. No workouts, and your streak holds.
  </p>
  {#if timeOff}
    <button class="primary" id="endTimeOff" onclick={() => leave(endTimeOff)}>
      {timeOff.from <= today() ? 'I’m back' : 'Cancel time off'}
    </button>
  {/if}
{:else if offWeek}
  <p class="note" id="dayFacts">
    Off week until {nice(offWeek.until)}. Recover before {offWeek.blockName}.
  </p>
{:else if kind === 'missed'}
  <p class="note" id="dayFacts">
    {next && missed ? `${workoutName(missed)} was due. ${afterMissed(missed, next)}` : 'A workout was due.'}
  </p>
{:else if kind === 'skipped'}
  <p class="note" id="dayFacts">
    {skipped ? `Skipped. ${skipped.name} moved to ${weekdayAndDayOfMonth(skipped.nowOn)}.` : 'Skipped.'}
  </p>
  <button class="primary" id="planAgain" onclick={() => leave(() => planAgain(date))}>Plan this day again</button>
{:else}
  <p class="note" id="dayFacts">Rest day. Training here moves your next workout up.</p>
  <button class="primary" id="trainDay" onclick={train}>Train this day</button>
  {#if refusal}<p class="note refusal" id="dayRefusal" role="status" transition:grow>{refusal}</p>{/if}
{/if}
