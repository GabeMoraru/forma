<!-- A cheer's heart: an outline that fills from the bottom once `full`; with `rising`, small hearts float up from it. -->
<script lang="ts">
  import '../../styles/cheers.css';
  import Icon from '../Icon.svelte';

  let {full, rising = false, size = 20}: {full: boolean; rising?: boolean; size?: number} = $props();
  // where each small heart drifts (px), how it leans, its size and when it leaves
  const RISING = [
    {x: -15, y: -44, lean: -18, size: 11, at: 120},
    {x: 5, y: -58, lean: 8, size: 14, at: 180},
    {x: 17, y: -38, lean: 22, size: 10, at: 250},
    {x: -5, y: -34, lean: -8, size: 9, at: 330},
  ];
</script>

<span class={['heartMark', full && 'full', rising && 'beat']} aria-hidden="true">
  <Icon name="heart" {size} />
  <span class="heartFill"><Icon name="heart" {size} /></span>
  {#if rising}
    <span class="heartsRising">
      {#each RISING as h (h.at)}
        <i style="--x:{h.x}px;--y:{h.y}px;--lean:{h.lean}deg;--at:{h.at}ms"><Icon name="heart" size={h.size} /></i>
      {/each}
    </span>
  {/if}
</span>
