<script lang="ts">
  import {animate, EASE} from '../../lib/motion.ts';

  // a ticking number ("2:29"): each character that changes rolls in from above while the old one drops out below,
  // rightmost first, like an odometer counting down. One transform per changed character: no layout, no per-frame JS.
  // `from`: what it rolls from as it first shows, `delay_ms` later
  let {value, from = '', delay_ms = 0}: {value: string; from?: string; delay_ms?: number} = $props();

  const characters = $derived([...value]);
  let row = $state<HTMLElement>();
  // svelte-ignore state_referenced_locally
  let previous = from;
  $effect(() => {
    const next = value,
      before = previous;
    previous = next;
    if (before === next || !row) return;
    // matched from the right, so "10:00" → "9:59" rolls the last four and drops the first
    const cells = [...row.children] as HTMLElement[];
    let rightmost_first_delay = delay_ms;
    for (let fromRight = 1; fromRight <= Math.min(before.length, next.length); fromRight++) {
      const was = before[before.length - fromRight],
        cell = cells[cells.length - fromRight];
      if (!cell || was === next[next.length - fromRight]) continue;
      cell.dataset.was = was;
      animate(cell, [{transform: 'translateY(-100%)'}, {transform: 'none'}], {
        duration: 460,
        delay: rightmost_first_delay,
        easing: EASE.spring,
        fill: 'backwards',
      });
      rightmost_first_delay += 45;
    }
  });
</script>

<span class="rollingDigits" bind:this={row}>
  {#each characters as character, index (characters.length - index)}<span class="rollingDigit">{character}</span>{/each}
</span>
