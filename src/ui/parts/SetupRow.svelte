<script lang="ts">
  import {stepOf} from '../../model/progression.svelte.ts';
  import {store} from '../../model/store.svelte.ts';
  import Icon from '../Icon.svelte';
  import {SETUP_LABELS} from '../sheets/setupLabels.ts';

  // nothing saved: one line with the weight increments; saved: a tile per value (and the step), sharing the card's width
  let {station, onclick}: {station: string; onclick: () => void} = $props();
  const saved = $derived(Object.entries(store.cfg.setup[station] || {}).filter(([, v]) => v));
  const step = $derived(stepOf(station) + '\u00a0lb');
</script>

<button class={['row setupRow', saved.length && 'filled']} id="exSetup" {onclick}>
  <Icon name="gear" />
  <span class="name">
    Machine setup{#if saved.length}<span class="setupVals">
        {#each [...saved.map( ([a, b]) => [SETUP_LABELS[a] || a, b] ), ['Weight increments', step]] as [label, value] (label)}<span>
            <small>{label}</small><b>{value}</b>
          </span>{/each}
      </span>{:else}<small>No seat or pad settings · {step} steps</small>{/if}
  </span>
  <Icon name="right" size={17} />
</button>
