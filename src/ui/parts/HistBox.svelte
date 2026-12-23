<script lang="ts">
  import type {HistoryEntry} from '../../model/progression.svelte.ts';
  import Icon from '../Icon.svelte';
  import HistTable from './HistTable.svelte';
  import Trend from './Trend.svelte';

  // an exercise card's history at one gym (newest first): the latest session, the rest folded away
  let {history, first_time_hint = 'No sets yet.'}: {history: HistoryEntry[]; first_time_hint?: string} = $props();
</script>

<section class="histBox">
  <h2 class="fieldLabel">History</h2>
  {#if history.length}
    <HistTable history={history.slice(0, 1)} />
    {#if history.length > 1}
      <details>
        <summary>{history.length - 1} more <Icon name="down" size={15} /></summary>
        <HistTable history={history.slice(1)} noHead />
        <Trend history={history.slice().reverse()} />
      </details>
    {/if}
  {:else}
    <p class="histEmpty">{first_time_hint}</p>
  {/if}
</section>
