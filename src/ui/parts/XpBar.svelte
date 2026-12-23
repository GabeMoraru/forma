<!-- Progress through a level. It fills from `from` to `to` (0-1); a level-up fills to the end, then starts the new level. -->
<script lang="ts">
  import type {Action} from 'svelte/action';
  import {animate, EASE} from '../../lib/motion.ts';

  let {
    from = 0,
    to,
    levelUp = false,
    delay = 250,
    label = 'Level progress',
  }: {from?: number; to: number; levelUp?: boolean; delay?: number; label?: string} = $props();

  // the fill slides in at full size, so its rounded end keeps its shape
  const at = (share: number) => `translateX(${(share - 1) * 100}%)`;
  const fill: Action<HTMLElement> = (bar) => {
    const frames = levelUp
      ? [
          {transform: at(from), easing: EASE.out},
          {transform: at(1), offset: 0.55},
          {transform: at(0), offset: 0.56, easing: EASE.out},
          {transform: at(to)},
        ]
      : [{transform: at(from)}, {transform: at(to)}];
    // once full, a shine sweeps across it
    animate(bar, frames, {
      duration: levelUp ? 1300 : 800,
      delay,
      // a level-up eases each of its two fills, so the crossing comes at its offset
      easing: levelUp ? 'linear' : EASE.out,
      fill: 'backwards',
    })
      ?.finished.then(() =>
        animate(bar.firstElementChild, [{transform: 'translateX(-100%)'}, {transform: 'translateX(260%)'}], {
          duration: 750,
          easing: EASE.in,
        }),
      )
      .catch(() => {});
  };
</script>

<span class="xpBar" role="progressbar" aria-label={label} aria-valuenow={Math.round(to * 100)}>
  <b style:transform={at(to)} use:fill><i class="shine"></i></b>
</span>
