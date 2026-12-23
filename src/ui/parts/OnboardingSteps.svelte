<script lang="ts">
  import {goTo} from '../../app/navigation.ts';
  import Icon from '../Icon.svelte';

  // first-run progress: which of the two setup screens this is; the step done is the way back to it
  let {current}: {current: 1 | 2} = $props();
</script>

<ol class="obSteps" aria-label="Setup steps">
  {#each ['Gym', 'Week'] as label, i (label)}
    <li class={[i + 1 < current && 'done']} aria-current={i + 1 === current ? 'step' : undefined}>
      {#if i + 1 < current}
        <button id="stepBack" onclick={() => goTo('setup')}><b><Icon name="check" size={13} /></b>{label}</button>
      {:else}<b>{i + 1}</b>{label}{/if}
    </li>
  {/each}
</ol>
