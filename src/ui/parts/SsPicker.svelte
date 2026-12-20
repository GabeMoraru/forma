<script lang="ts">
  import type {Snippet} from 'svelte';
  import {EX} from '../../model/catalog.ts';
  import type {SlotView} from '../../model/types.ts';
  import Muscle from '../demo/Muscle.svelte';
  import {pill} from '../motion.ts';

  // the A/B switch of a superset: each exercise with its muscles, the pick sliding between them
  let {
    page,
    selected,
    onpick,
    meta,
    side,
  }: {
    page: SlotView[];
    selected: number;
    onpick: (n: number) => void;
    meta: Snippet<[SlotView]>;
    side?: Snippet<[SlotView]>;
  } = $props();
</script>

<div class="ssPick" role="group" aria-label="Superset exercises" use:pill>
  {#each page as x, n (x.i)}
    {#if n}<span class="ssGap" aria-hidden="true"></span>{/if}
    <button class="ssEx" data-pick={n} aria-pressed={n === selected} onclick={() => onpick(n)}>
      <span class="ssMus"><Muscle group={EX[x.ex].g} delt={EX[x.ex].delt} /><b>{'AB'[n]}</b></span><span class="ssTxt">
        {EX[x.ex].n}<small>{@render meta(x)}</small>
      </span>{@render side?.(x)}
    </button>
  {/each}
</div>
