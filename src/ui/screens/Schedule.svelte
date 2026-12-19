<script lang="ts">
  import {goTo} from '../../app/navigation.ts';
  import {timeline} from '../../model/plan.svelte.ts';
  import {plan} from '../../model/schedule.svelte.ts';
  import {store} from '../../model/store.svelte.ts';
  import type {DateKey} from '../../model/types.ts';
  import Icon from '../Icon.svelte';
  import Calendar from '../parts/Calendar.svelte';
  import OnboardingSteps from '../parts/OnboardingSteps.svelte';
  import Timeline from '../parts/Timeline.svelte';
  import UsualWeek from '../parts/UsualWeek.svelte';
  import {canAddToHomeScreen, offerHomeScreen} from '../sheets/index.ts';

  const planned = $derived(plan(70));
  const entries = $derived(timeline());
  const dead = $derived((d: DateKey) => entries.some((x) => x.dead && d >= x.dead[0] && d <= x.dead[1]));
</script>

{#if store.cfg.onboarding}<OnboardingSteps current={2} />{/if}
<div class="heading">
  <h1>Schedule</h1>
  <button class="text" id="gd" onclick={() => goTo('setup')}><Icon name="gear" size={16} />Gyms</button>
</div>
<!-- first run: set the usual week first, the calendar then shows the plan it makes -->
<div class="calendarLayout">
  {#if store.cfg.onboarding}<UsualWeek /><Calendar {planned} {dead} />{:else}<Calendar {planned} {dead} /><UsualWeek
    />{/if}
</div>
<button
  class="primary"
  id="viewPlan"
  onclick={() => {
    // the last onboarding step: in Safari, show how to add Forma to the Home Screen (it opens over Today)
    if (store.cfg.onboarding) offerHomeScreen();
    goTo('today');
  }}
>
  {store.cfg.onboarding ? 'Start my plan' : 'View workout'}
  <Icon name="arrow" />
</button>
<section>
  <div class="heading"><h2>Training plan</h2></div>
  <Timeline {entries} />
</section>
<!-- in Safari: the Home Screen guide from the end of onboarding, again -->
{#if !store.cfg.onboarding && canAddToHomeScreen()}
  <div class="surface homeScreenOffer">
    <button class="row" id="homeScreenGuide" onclick={offerHomeScreen}>
      <span class="guideNum" aria-hidden="true"><Icon name="share" size={17} /></span>
      <span class="name">Add to Home Screen<small>Full screen, like an app</small></span>
      <Icon name="right" size={17} />
    </button>
  </div>
{/if}
