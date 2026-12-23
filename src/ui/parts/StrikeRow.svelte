<!-- A new medal: its blank waits in this row, flies up to the stage, is struck there, and comes back to its place. -->
<script lang="ts">
  import {animate, EASE, reducedMotion} from '../../lib/motion.ts';
  import type {MedalLook} from '../art/medal.ts';
  import Icon from '../Icon.svelte';

  let {
    look,
    name,
    before,
    kind,
    ready,
    onspotlight,
  }: {
    look: MedalLook;
    name: string;
    /** what the row says until it is struck */
    before: string;
    kind: string;
    /** its moment has come: it leaves for the stage */
    ready: boolean;
    /** the medal has the stage (true), or gives it back */
    onspotlight: (on: boolean) => void;
  } = $props();

  // struck large, at rest small: one canvas at the large size, scaled
  const STAGE_SIZE = 176,
    ROW_SIZE = 56,
    // it stays on the stage until it has rocked to rest
    HOLD_MS = 1150;
  const medalCode = import('./Medal.svelte');
  let medal = $state<'loading' | 'loaded' | 'failed'>('loading');
  medalCode.then(
    () => (medal = 'loaded'),
    () => (medal = 'failed'),
  );
  let slot: HTMLElement;
  // nothing may move: the row is as it ends, the medal fading in
  const still = reducedMotion.matches;
  let phase = $state<'blank' | 'striking' | 'struck'>(still ? 'struck' : 'blank');
  // the name takes over once the medal has cleared its place
  let named = $state(still);
  let flies = false;
  let flight: HTMLElement;
  const timers: ReturnType<typeof setTimeout>[] = [];
  $effect(() => () => timers.forEach(clearTimeout));
  const resting = `scale(${ROW_SIZE / STAGE_SIZE})`;
  // scrolled past the stage, it is struck where it is, only larger
  let onStage = 'scale(.44)';
  $effect(() => {
    if (!ready || still || medal === 'loading') return;
    // its code can't load (offline before it was ever cached): the row names it, and the stage keeps its light
    if (medal === 'failed') {
      phase = 'struck';
      named = true;
      return;
    }
    const stage = slot.closest('.sheetBody')?.querySelector('.stage')?.getBoundingClientRect(),
      panel = slot.closest('dialog')?.getBoundingClientRect(),
      from = slot.getBoundingClientRect();
    if (stage && panel && stage.top + stage.height / 3 > panel.top) {
      onStage = `translate(${stage.left + stage.width / 2 - from.left - from.width / 2}px,${stage.top + stage.height / 2 - from.top - from.height / 2}px)`;
      flies = true;
      onspotlight(true);
    }
    phase = 'striking';
    animate(flight, [{transform: resting}, {transform: onStage}], {duration: 460, fill: 'forwards'});
  });
  function struck() {
    if (still) return;
    timers.push(
      setTimeout(() => {
        phase = 'struck';
        onspotlight(false);
        for (const running of flight.getAnimations()) running.cancel();
        animate(flight, [{transform: onStage}, {transform: resting}], {duration: 620, easing: EASE.sheet});
      }, HOLD_MS),
      setTimeout(() => (named = true), HOLD_MS + (flies ? 300 : 0)),
    );
  }
</script>

<div class="strikeRow" data-phase={phase} data-named={named || undefined}>
  <span class="strikeSlot" bind:this={slot}>
    {#if medal === 'failed'}<Icon name="star" size={28} />{/if}
    <span class="strikeFlight" style:transform={resting} bind:this={flight}>
      {#if medal === 'loaded'}
        {#await medalCode then { default: Medal }}
          <Medal
            look={{...look, earned: phase !== 'blank'}}
            mode={phase === 'blank' ? 'still' : 'strike'}
            size={STAGE_SIZE}
            onStrike={struck}
          />
        {/await}
      {/if}
    </span>
  </span>
  {#key named}
    <span class="name">
      {#if named}{name}<small>{kind}</small>{:else}{before}{/if}
    </span>
  {/key}
</div>
