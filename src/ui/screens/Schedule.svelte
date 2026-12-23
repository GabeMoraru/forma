<script lang="ts">
  import {goTo} from '../../app/navigation.ts';
  import {today} from '../../lib/clock.svelte.ts';
  import {nice} from '../../lib/dates.ts';
  import {preview, timeline, workoutName} from '../../model/plan.svelte.ts';
  import {plan} from '../../model/schedule.svelte.ts';
  import {store} from '../../model/store.svelte.ts';
  import type {PlannedSession} from '../../model/types.ts';
  import Icon from '../Icon.svelte';
  import {pulse} from '../motion.ts';
  import Calendar from '../parts/Calendar.svelte';
  import OnboardingSteps from '../parts/OnboardingSteps.svelte';
  import Timeline from '../parts/Timeline.svelte';
  import UsualWeek from '../parts/UsualWeek.svelte';

  const first = $derived(store.cfg.onboarding ? plan(1)[0] : undefined);
</script>

{#if store.cfg.onboarding}
  <!-- first run: only the week; the calendar and the training plan are there once it has made them -->
  <OnboardingSteps current={2} />
  <div class="heading"><h1>Your week</h1></div>
  <UsualWeek />
  <div class="obNext">
    <p class="firstWorkout" id="firstWorkout" role="status">
      <span use:pulse={first?.date}>
        {#if first}First workout: <b>{workoutName(preview(first as PlannedSession))}</b>,
          {first.date === today() ? 'today' : nice(first.date)}{:else}Pick a day to train{/if}
      </span>
    </p>
    <button class="primary" id="viewPlan" disabled={!first} onclick={() => goTo('today')}>
      Start my plan <Icon name="arrow" />
    </button>
  </div>
{:else}
  <div class="heading">
    <h1>Schedule</h1>
    <button class="text" id="gd" onclick={() => goTo('setup')}><Icon name="gear" size={16} />Gyms</button>
  </div>
  <div class="calendarLayout"><Calendar /><UsualWeek /></div>
  <section>
    <div class="heading"><h2>Training plan</h2></div>
    <Timeline entries={timeline()} />
  </section>
{/if}
