<!-- Personal bests: what the exercise's best was, then the new one rolling over it. -->
<script lang="ts">
  import {loadAndReps} from '../../lib/format.ts';
  import type {PersonalBest} from '../../model/bests.ts';
  import ShortName from '../ShortName.svelte';

  // `delay`: ms until the first one rolls
  let {bests, delay = 0, most = 3}: {bests: PersonalBest[]; delay?: number; most?: number} = $props();
</script>

<ul class="bestRows" aria-label="New bests">
  {#each bests.slice(0, most) as { exercise, entry, previous }, i (exercise)}
    <li style="--i:{i};--at:{delay + i * 170}ms">
      <span class="name">
        <span class="bestName"><ShortName ex={exercise} /></span><small>was {loadAndReps(previous)}</small>
      </span>
      <span class="bestNow">
        <i aria-hidden="true">{loadAndReps(previous)}</i><b>{loadAndReps(entry)}</b>
      </span>
    </li>
  {/each}
</ul>
