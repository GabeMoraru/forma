<script lang="ts">
  import {goTo} from '../../app/navigation.ts';
  import {timeline} from '../../model/plan.svelte.ts';
  import {store} from '../../model/store.svelte.ts';
  import Icon from '../Icon.svelte';
  import Calendar from '../parts/Calendar.svelte';
  import OnboardingSteps from '../parts/OnboardingSteps.svelte';
  import Timeline from '../parts/Timeline.svelte';
  import UsualWeek from '../parts/UsualWeek.svelte';

  const entries = $derived(timeline());
</script>

{#if store.cfg.onboarding}<OnboardingSteps current={2} />{/if}
<div class="heading">
  <h1>Schedule</h1>
  <button class="text" id="gd" onclick={() => goTo('setup')}><Icon name="gear" size={16} />Gyms</button>
</div>
<!-- first run: set the usual week first, the calendar then shows the plan it makes -->
<div class="calendarLayout">
  {#if store.cfg.onboarding}<UsualWeek /><Calendar />{:else}<Calendar /><UsualWeek />{/if}
</div>
{#if store.cfg.onboarding}
  <button class="primary" id="viewPlan" onclick={() => goTo('today')}>Start my plan <Icon name="arrow" /></button>
{/if}
<section>
  <div class="heading"><h2>Training plan</h2></div>
  <Timeline {entries} />
</section>
