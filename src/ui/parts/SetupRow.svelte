<script lang="ts">
  import {stepOf} from '../../model/progression.svelte.ts';
  import {store} from '../../model/store.svelte.ts';
  import Icon from '../Icon.svelte';
  import {SETUP_LABELS} from '../sheets/setupLabels.ts';

  // nothing saved: one line saying what it is for; saved: the note as plain text, then a tile per setting (and the
  // weight step), sharing the card's width
  let {station, onclick}: {station: string; onclick: () => void} = $props();
  const setup = $derived(store.cfg.setup[station] ?? {});
  const settings = $derived(Object.entries(setup).filter(([field, value]) => value && field !== 'Other'));
</script>

<button class={['row setupRow', (settings.length || setup.Other) && 'filled']} id="exSetup" {onclick}>
  <Icon name="gear" />
  <span class="name">
    Setup and notes{#if setup.Other}<small class="setupNote">{setup.Other}</small>
    {:else if !settings.length}<small>Seat, pads, anything to remember</small>{/if}{#if settings.length}<span
        class="setupVals"
      >
        {#each [...settings.map( ([field, value]) => [SETUP_LABELS[field] || field, value] ), ['Weight increments', stepOf(station) + '\u00a0lb']] as [label, value] (label)}<span>
            <small>{label}</small><b>{value}</b>
          </span>{/each}
      </span>{/if}
  </span>
  <Icon name="right" size={17} />
</button>
