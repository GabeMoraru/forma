<!-- One day of the plan: what it holds, and what can change there. Nothing changes until an action is tapped; what it
     did, and its undo, then shows on the screen behind (ui.planChange). -->
<script lang="ts">
  import {changeWorkout, endTimeOff, planAgain, skipDay, skipWarning, trainOn} from '../../app/planChanges.svelte.ts';
  import {closeSheet} from '../../app/sheet.svelte.ts';
  import {today} from '../../lib/clock.svelte.ts';
  import {nice, weekdayAndDayOfMonth} from '../../lib/dates.ts';
  import {plural} from '../../lib/format.ts';
  import {preview, workoutName} from '../../model/plan.svelte.ts';
  import {
    afterMissed,
    clearedMarks,
    currentBreak,
    dayStatus,
    landsOn,
    missedWorkout,
    offWeekOf,
    plan,
    skipMarks,
    workoutsFor,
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

  let {date}: {date: DateKey} = $props();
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
      choices: changeable ? workoutsFor(date) : [],
      missed: missedWorkout(),
      next: plan(1)[0],
    };
  };
  const {kind, live, session, locked, lands, warning, skipped, offWeek, timeOff, choices, missed, next} = readDay();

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
    <!-- what the day holds: a workout or rest. The one it holds now just closes the sheet -->
    <div class="dayChoices" role="group" aria-label="Workout">
      {#each choices as x (x.tpl)}
        <button
          data-workout={x.tpl}
          aria-pressed={x.tpl === session.tpl}
          onclick={() => (x.tpl === session.tpl ? closeSheet() : leave(() => changeWorkout(date, x.tpl)))}
        >
          {workoutName(x)}
        </button>
      {/each}
      <button id="skipDay" aria-pressed="false" onclick={() => leave(() => skipDay(date))}>Rest</button>
    </div>
    <p class="note" id="dayChoicesNote">
      Rest moves {workoutName(session)}
      {lands ? 'to ' + weekdayAndDayOfMonth(lands) : 'on'}.{choices.length > 1 ? ' Another workout skips it.' : ''}
      {#if warning}<em class="skipWarning">Rest: {warning}</em>{/if}
    </p>
    <div class="dayActions">
      <button
        class="row"
        id="changeGym"
        onclick={() => chooseGym(session.gym, {date, live, back: () => openDay(date, 'back')})}
      >
        <Icon name="pin" /><span class="name">Change gym<small>{gymName(session.gym)}</small></span>
        <Icon name="right" size={17} />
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
