<!-- The header's level: a ring that fills toward the next level. Opens Progress.
     New XP shows once no sheet covers the ring: it fills to the new mark and glows. -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {sheet} from '../../app/sheet.svelte.ts';
  import {ui} from '../../app/ui.svelte.ts';
  import {reducedMotion} from '../../lib/motion.ts';
  import {animate, EASE} from '../../lib/motion.ts';
  import {points} from '../../model/points.svelte.ts';
  import {pulse} from '../motion.ts';
  import {openProgress} from '../sheets/progress.ts';
  import {unseenCheers, waitingRequests} from '../../app/friends.svelte.ts';

  // new cheers and friend requests waiting: a dot on the ring
  const news = $derived(unseenCheers() + waitingRequests() > 0);

  const progress = $derived(points());
  let shown = $state<{xp: number; level: number; filled: number} | null>(null);
  let gained = $state(false);
  let button: HTMLButtonElement;
  let fill: SVGCircleElement;
  // the number on the ring: on a new level it changes as the fill wraps round, not before
  let shownLevel = $state(0);
  let wrapTimer: ReturnType<typeof setTimeout> | undefined;
  let baseline = false;
  $effect(() => {
    const {xp, level, from, to} = progress,
      was = untrack(() => shown),
      filled = (xp - from) / (to - from);
    // while the account's data loads, and the first time it is in, XP arriving is not XP gained
    const loading = ui.booting || !baseline;
    if (!ui.booting) baseline = true;
    if (loading || !was) {
      shown = {xp, level, filled};
      shownLevel = level;
      return;
    }
    if (sheet.open) return;
    const grew = xp > was.xp;
    shown = {xp, level, filled};
    clearTimeout(wrapTimer);
    if (!grew || level <= was.level || reducedMotion.matches) shownLevel = level;
    if (!grew) return;
    // a new level fills the ring all the way round, then starts the next one (never drains backwards)
    if (level > was.level) {
      wrapTimer = setTimeout(() => (shownLevel = level), 540);
      animate(
        fill,
        [
          {strokeDashoffset: 1 - was.filled},
          {strokeDashoffset: 0, offset: 0.45},
          {strokeDashoffset: 1, offset: 0.46},
          {strokeDashoffset: 1 - filled},
        ],
        {duration: 1200, easing: 'ease-in-out'},
      );
    }
    gained = false;
    requestAnimationFrame(() => (gained = true));
    animate(button, [{transform: 'scale(1)'}, {transform: 'scale(1.14)'}, {transform: 'none'}], {
      duration: 520,
      delay: 380,
      easing: EASE.spring,
    });
  });
</script>

<button
  id="levelBtn"
  class={['round', gained && 'gained']}
  aria-label="Level {progress.level}: progress{news ? ', news from friends' : ''}"
  bind:this={button}
  onclick={() => openProgress()}
  onanimationend={() => (gained = false)}
>
  <svg class="levelRing" viewBox="0 0 44 44" aria-hidden="true">
    <circle cx="22" cy="22" r="19" />
    <circle
      class="fill"
      bind:this={fill}
      cx="22"
      cy="22"
      r="19"
      pathLength="1"
      style:stroke-dashoffset={1 - (shown?.filled ?? 0)}
      style:opacity={shown?.filled ? 1 : 0}
    />
  </svg>
  <b use:pulse={shownLevel}><small>Lv</small>{shownLevel || progress.level}</b>
  {#if news}<i class="ringDot" aria-hidden="true"></i>{/if}
</button>
