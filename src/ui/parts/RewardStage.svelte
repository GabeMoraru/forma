<!-- The figure on its stage, what was trained igniting, with up to four numbers beside it that count up as it turns.
     Finish and both recaps open on it. `dimmed`: something in front has the light. -->
<script lang="ts" module>
  export interface StageStat {
    label: string;
    value: number;
    /** a target met or work done: mint */
    won?: boolean;
  }
</script>

<script lang="ts">
  import type {Action} from 'svelte/action';
  import {reducedMotion} from '../../lib/motion.ts';
  import type {MuscleGroup} from '../../model/types.ts';
  import Icon from '../Icon.svelte';

  let {
    heat,
    stats,
    dimmed = false,
  }: {heat: Partial<Record<MuscleGroup, number>>; stats: StageStat[]; dimmed?: boolean} = $props();

  // a number counts up from 0 after the sheet has slid in (shown final at once with reduced motion)
  const countUp: Action<HTMLElement, number> = (element, target) => {
    if (reducedMotion.matches || !target) return;
    const startAt = performance.now() + 260,
      duration = 1100;
    let frame = 0;
    const draw = (time: number) => {
      const progress = Math.min(1, Math.max(0, (time - startAt) / duration));
      element.textContent = Math.round(target * (1 - (1 - progress) ** 3)).toLocaleString();
      if (progress < 1) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return {destroy: () => cancelAnimationFrame(frame)};
  };
</script>

<div class="stage" data-dimmed={dimmed || undefined}>
  {#await import('./BodyMap.svelte') then { default: BodyMap }}
    <BodyMap {heat} mode="reveal" />
  {:catch}
    <!-- its code can't load (offline before it was ever cached): the finish mark stands in -->
    <span class="stageMark"><Icon name="check" size={72} /></span>
  {/await}
  <!-- counting numbers inside a live region (the block recap) would be read out at every step -->
  <dl class="finishStats" aria-live="off">
    {#each stats as { label, value, won }, i (label)}
      <div style="--i:{i}" class={[won && 'won']}>
        <dt>{label}</dt>
        <dd use:countUp={value}>{value.toLocaleString()}</dd>
      </div>
    {/each}
  </dl>
</div>
