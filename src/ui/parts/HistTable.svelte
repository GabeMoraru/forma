<script lang="ts">
  import {shortDate} from '../../lib/dates.ts';
  import {loadAndReps} from '../../lib/format.ts';
  import {rirLabel} from '../../model/catalog.ts';
  import type {HistoryEntry} from '../../model/progression.svelte.ts';

  // newest first; pass a slice to show only some workouts
  let {history, noHead = false}: {history: HistoryEntry[]; noHead?: boolean} = $props();
</script>

<table>
  {#if !noHead}<thead><tr><th>Date</th><th>lb × reps</th><th>RIR</th></tr></thead>{/if}
  <tbody>
    {#each history as x, n (n)}
      <tr>
        <td>
          {shortDate(x.date)}
        </td>
        <td>
          {#each x.sets as s, k (k)}{#if k}<br />{/if}{loadAndReps(s)}{/each}
        </td>
        <td>
          {#each x.sets as s, k (k)}{#if k}<br />{/if}{rirLabel(s.rir)}{/each}
        </td>
      </tr>
    {/each}
  </tbody>
</table>
