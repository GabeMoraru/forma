<script lang="ts">
  import {goTo} from '../../app/navigation.ts';
  import {timeline} from '../../model/plan.svelte.ts';
  import {store} from '../../model/store.svelte.ts';
  import Icon from '../Icon.svelte';
  import Calendar from '../parts/Calendar.svelte';
  import OnboardingSteps from '../parts/OnboardingSteps.svelte';
  import Timeline from '../parts/Timeline.svelte';
  import UsualWeek from '../parts/UsualWeek.svelte';
  import {canAddToHomeScreen, offerHomeScreen, openHomeScreenGuide} from '../sheets/index.ts';

  const entries = $derived(timeline());
  // always: in Safari it is the way to add Forma; anywhere else (the Home Screen app, a desktop) the demo watched again
  const homeScreenGuideLabel = canAddToHomeScreen() ? 'Add to Home Screen' : 'How to add to Home Screen';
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
<!-- the Home Screen guide from the end of onboarding, again -->
{#if !store.cfg.onboarding}
  <div class="surface homeScreenOffer">
    <button class="row" id="homeScreenGuide" onclick={openHomeScreenGuide}>
      <span class="guideNum" aria-hidden="true"><Icon name="share" size={17} /></span>
      <span class="name">{homeScreenGuideLabel}<small>Full screen, like an app</small></span>
      <Icon name="right" size={17} />
    </button>
  </div>
{/if}
