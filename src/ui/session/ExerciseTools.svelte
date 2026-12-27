<script lang="ts">
  /* The rows under the logger: history, machine setup, swap. */
  import type {TransitionConfig} from 'svelte/transition';
  import {isSwapped} from '../../app/session.ts';
  import {plural} from '../../lib/format.ts';
  import {stationKey} from '../../model/keys.ts';
  import {exHistory, strengthTrendPercent} from '../../model/progression.svelte.ts';
  import {loggedSets} from '../../model/store.svelte.ts';
  import type {Session, SlotView} from '../../model/types.ts';
  import Icon from '../Icon.svelte';
  import {grow} from '../motion.ts';
  import SetupRow from '../parts/SetupRow.svelte';
  import {openExerciseSheet, openMachineSetup} from '../sheets/exercise.ts';

  let {
    session: s,
    slot,
    arrive,
    onswap,
    onundo,
  }: {
    session: Session;
    slot: SlotView;
    /** how the rows of another exercise come in */
    arrive: (rows: Element) => TransitionConfig;
    onswap: () => void;
    onundo: () => void;
  } = $props();
  const {i, ex} = $derived(slot);
  const key = $derived(stationKey(ex, s.gym));

  const historySummary = (station: string, s: Session) => {
    const history = exHistory(station, s.id),
      percent = strengthTrendPercent(history);
    return plural(history.length, 'workout') + (percent ? ` · ${percent > 0 ? '+' : '−'}${Math.abs(percent)}%` : '');
  };
</script>

<!-- a superset's A/B pick swaps the reference rows: they rise in for the other exercise -->
{#key key}
  <div class="exRef exTools" in:arrive>
    {#if exHistory(key, s.id).length}
      <button class="row" id="exHistory" onclick={() => openExerciseSheet(ex, s.gym)}>
        <Icon name="hist" />
        <span class="name">History<small>{historySummary(key, s)}</small></span>
        <Icon name="right" size={17} />
      </button>
    {/if}
    <SetupRow station={key} onclick={() => openMachineSetup(key)} />
    <!-- until its first set is logged; last, so nothing moves up when it goes -->
    {#if isSwapped(s, i)}
      <div class="row" id="swapped" transition:grow>
        <Icon name="swap" />
        <span class="name">Swapped for today</span>
        <button class="text" id="undoSwap" onclick={onundo}>Undo</button>
      </div>
    {:else if !loggedSets(s, i)}
      <button class="row" id="swapExercise" transition:grow onclick={onswap}>
        <Icon name="swap" />
        <span class="name">Swap exercise</span>
        <Icon name="right" size={17} />
      </button>
    {/if}
  </div>
{/key}
