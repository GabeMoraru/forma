<script lang="ts">
  import {today} from '../../lib/clock.svelte.ts';
  import {nice} from '../../lib/dates.ts';
  import {visitGymId} from '../../model/keys.ts';
  import {MAX_TRAINING_DAYS_IN_A_ROW} from '../../model/program.ts';
  import {daysInARowBefore} from '../../model/schedule.svelte.ts';
  import {gymIcon, gymName, gyms, isVisit, lastVisit} from '../../model/store.svelte.ts';
  import type {DateKey} from '../../model/types.ts';
  import Icon from '../Icon.svelte';

  let {
    current,
    date,
    early,
    pick,
    other,
  }: {current: string; date: DateKey; early: boolean; pick: (gym: string) => void; other: () => void} = $props();
  // starting early may break the days-in-a-row limit the plan keeps: allowed, and said
  const dayInARow = $derived(early ? daysInARowBefore(date) + 1 : 1);
  // the one-off gym used last, unless it is this date's own (its row opens the equipment)
  const visit = $derived(lastVisit());
  const reusable = $derived(visit && visit.id !== visitGymId(date) ? visit : undefined);
</script>

<p class="note">
  {early
    ? 'Where are you training today?'
    : (date === today() ? 'Today' : nice(date)) + ' only. Other days follow your usual week.'}
</p>
{#if dayInARow > MAX_TRAINING_DAYS_IN_A_ROW}
  <p class="note refusal" id="earlyWarning">Day {dayInARow} in a row. Expect fewer reps.</p>
{/if}
{#each gyms() as { id } (id)}
  <button class="row" data-gym={id} onclick={() => pick(id)}>
    <Icon name={gymIcon(id)} /><span class="name">{gymName(id)}</span>{#if current === id}<Icon name="check" />{/if}
  </button>
{/each}
{#if reusable}
  <button class="row" data-gym={reusable.id} onclick={() => pick(reusable.id)}>
    <Icon name="pin" /><span class="name">
      Other gym<small>Last used {nice(reusable.lastUsed)}</small>
    </span>{#if current === reusable.id}<Icon name="check" />{/if}
  </button>
{/if}
<button class="row" data-gym="" onclick={other}>
  <Icon name="pin" /><span class="name">
    {reusable ? 'New gym for one day' : 'Other gym'}<small>One-off. Its sets stay separate.</small>
  </span>{#if isVisit(current) && current !== reusable?.id}<Icon name="check" />{/if}
</button>
