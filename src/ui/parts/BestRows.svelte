<!-- Personal bests: what the exercise's best was, then the new one rolling over it. -->
<script lang="ts">
  import {loadAndReps} from '../../lib/format.ts';
  import type {PersonalBest} from '../../model/bests.ts';
  import ShortName from '../ShortName.svelte';

  // `delay`: ms until the first one rolls
  let {bests, delay = 0}: {bests: PersonalBest[]; delay?: number} = $props();
  const SHOWN = 3;
</script>

<ul class="bestRows" aria-label="New bests">
  {#each bests.slice(0, SHOWN) as { exercise, entry, previous }, i (exercise)}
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
{#if bests.length > SHOWN}<p class="note bestMore">+{bests.length - SHOWN} more</p>{/if}
