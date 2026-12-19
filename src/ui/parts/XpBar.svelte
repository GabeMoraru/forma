<!-- Progress through a level. It fills from `from` to `to` (0-1); a level-up fills to the end, then starts the new level. -->
<script lang="ts">
  import type {Action} from 'svelte/action';
  import {animate, EASE} from '../../lib/motion.ts';

  let {
    from = 0,
    to,
    levelUp = false,
    delay = 250,
  }: {from?: number; to: number; levelUp?: boolean; delay?: number} = $props();

  const fill: Action<HTMLElement> = (bar) => {
    const frames = levelUp
      ? [
          {transform: `scaleX(${from})`},
          {transform: 'scaleX(1)', offset: 0.55},
          {transform: 'scaleX(0)', offset: 0.56},
          {transform: `scaleX(${to})`},
        ]
      : [{transform: `scaleX(${from})`}, {transform: `scaleX(${to})`}];
    // once full, a shine sweeps across it
    animate(bar, frames, {duration: levelUp ? 1300 : 800, delay, easing: EASE.out, fill: 'backwards'})
      ?.finished.then(() =>
        animate(bar.firstElementChild, [{transform: 'translateX(-100%)'}, {transform: 'translateX(260%)'}], {
          duration: 750,
          easing: EASE.in,
        }),
      )
      .catch(() => {});
  };
</script>

<span class="xpBar" role="progressbar" aria-label="Level progress" aria-valuenow={Math.round(to * 100)}>
  <b style:transform="scaleX({to})" use:fill><i class="shine"></i></b>
</span>
