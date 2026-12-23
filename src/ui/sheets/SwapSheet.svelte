<!-- What can stand in for an exercise today: same job, at this gym, not in today's workout -->
<script lang="ts">
  import {closeSheet} from '../../app/sheet.svelte.ts';
  import {loadAndReps} from '../../lib/format.ts';
  import {exAt} from '../../model/select.svelte.ts';
  import {onlyMachineOf, swapCandidates} from '../../model/swap.ts';
  import type {Session} from '../../model/types.ts';
  import RepPreview from '../demo/RepPreview.svelte';
  import Icon from '../Icon.svelte';
  import {grow} from '../motion.ts';
  import Switch from '../parts/Switch.svelte';
  import ShortName from '../ShortName.svelte';

  let {
    session,
    slotIndex,
    onswap,
    onlater,
  }: {
    session: Session;
    slotIndex: number;
    onswap: (exercise: string, gym_lacks_machine: boolean) => void;
    /** leaves it for the end; null: nothing else is left to do */
    onlater: (() => void) | null;
  } = $props();
  let gymLacksMachine = $state(false);
  const candidates = $derived(swapCandidates(session, slotIndex, gymLacksMachine));
</script>

{#each candidates as { exercise, last } (exercise)}
  <button
    class="row"
    data-swap={exercise}
    transition:grow
    onclick={() => {
      closeSheet();
      onswap(exercise, gymLacksMachine);
    }}
  >
    <RepPreview key={exercise} />
    <span class="name">
      <ShortName ex={exercise} /><small>{last ? 'Last ' + loadAndReps(last.sets[0]) : 'New'}</small>
    </span>
    <Icon name="right" size={17} />
  </button>
{:else}
  <p class="note" transition:grow>Nothing else at this gym does the same job.</p>
{/each}
{#if onlater}
  <button
    class="row swapLater"
    id="swapLater"
    onclick={() => {
      closeSheet();
      onlater();
    }}
  >
    <Icon name="clock" />
    <span class="name">Do it later<small>Come back before you finish</small></span>
    <Icon name="right" size={17} />
  </button>
{/if}
{#if onlyMachineOf(exAt(session, slotIndex))}
  <Switch
    id="gymLacksMachine"
    on={gymLacksMachine}
    label="This gym doesn’t have it"
    detail="Swap it here from now on"
    onchange={() => (gymLacksMachine = !gymLacksMachine)}
  />
{/if}
