<!-- An exercise's history at one gym, newest first: its strength trend, the latest workouts, the rest folded away -->
<script lang="ts">
  import type {HistoryEntry} from '../../model/progression.svelte.ts';
  import Icon from '../Icon.svelte';
  import {grow} from '../motion.ts';
  import HistTable from './HistTable.svelte';
  import Trend from './Trend.svelte';

  const WORKOUTS_SHOWN = 3;
  let {history}: {history: HistoryEntry[]} = $props();
  let showsAll = $state(false);
</script>

<section class="histBox">
  <h2 class="fieldLabel">History</h2>
  {#if history.length}
    <Trend history={history.slice().reverse()} />
    <HistTable history={history.slice(0, WORKOUTS_SHOWN)} />
    {#if history.length > WORKOUTS_SHOWN}
      {#if showsAll}
        <div transition:grow><HistTable history={history.slice(WORKOUTS_SHOWN)} noHead /></div>
      {/if}
      <button class="text" id="histAll" aria-expanded={showsAll} onclick={() => (showsAll = !showsAll)}>
        All {history.length}
        <Icon name="down" size={15} />
      </button>
    {/if}
  {:else}
    <p class="histEmpty">No sets yet.</p>
  {/if}
</section>
