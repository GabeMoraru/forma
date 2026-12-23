<!-- The ring that drains over a rest: in the rest bar, and in the header's chip on other screens -->
<script lang="ts">
  let {ends_at, total_ms}: {ends_at: number; total_ms: number} = $props();
  // the ring's animation clock can stop while the phone sleeps: back in front, it starts again from the deadline
  let ringSync = $state(0);
  $effect(() => {
    const sync = () => document.visibilityState === 'visible' && ringSync++;
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  });
</script>

<svg class="restRing" viewBox="0 0 44 44" aria-hidden="true">
  <circle cx="22" cy="22" r="19" />
  {#key ringSync}
    <circle
      class="drain"
      cx="22"
      cy="22"
      r="19"
      pathLength="1"
      style:animation-duration="{total_ms}ms"
      style:animation-delay="{ends_at - total_ms - Date.now()}ms"
    />
  {/key}
</svg>
