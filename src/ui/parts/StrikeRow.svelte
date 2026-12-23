<!-- A new medal: its blank waits in this row, flies up to the stage, is struck there, and comes back to its place. -->
<script lang="ts">
  import {animate, EASE, reducedMotion} from '../../lib/motion.ts';
  import type {MedalLook} from '../art/medal.ts';

  let {
    look,
    name,
    before,
    kind,
    delay,
    onspotlight,
  }: {
    look: MedalLook;
    name: string;
    /** what the row says until it is struck */
    before: string;
    kind: string;
    /** ms until it leaves for the stage */
    delay: number;
    /** the medal has the stage (true), or gives it back */
    onspotlight: (on: boolean) => void;
  } = $props();

  // struck large, at rest small: one canvas at the large size, scaled
  const STAGE_SIZE = 176,
    ROW_SIZE = 60,
    // it stays on the stage until it has rocked to rest
    HOLD_MS = 1150;
  let slot: HTMLElement;
  let phase = $state<'blank' | 'striking' | 'struck'>('blank');
  const timers: ReturnType<typeof setTimeout>[] = [];
  const resting = `scale(${ROW_SIZE / STAGE_SIZE})`;
  let onStage = resting;
  $effect(() => {
    timers.push(
      setTimeout(
        () => {
          const stage = slot.closest('.sheetBody')?.querySelector('.stage')?.getBoundingClientRect(),
            from = slot.getBoundingClientRect();
          if (stage && !reducedMotion.matches) {
            onStage = `translate(${stage.left + stage.width / 2 - from.left - from.width / 2}px,${stage.top + stage.height / 2 - from.top - from.height / 2}px)`;
            onspotlight(true);
          }
          phase = 'striking';
        },
        reducedMotion.matches ? 0 : delay,
      ),
    );
    return () => timers.forEach(clearTimeout);
  });
  const rise = (flight: HTMLElement) => {
    animate(flight, [{transform: resting}, {transform: onStage}], {duration: 460, fill: 'forwards'});
  };
  let flight = $state<HTMLElement>();
  function struck() {
    if (reducedMotion.matches) {
      phase = 'struck';
      return;
    }
    timers.push(
      setTimeout(() => {
        phase = 'struck';
        onspotlight(false);
        for (const running of flight?.getAnimations() ?? []) running.cancel();
        animate(flight, [{transform: onStage}, {transform: resting}], {duration: 620, easing: EASE.sheet});
      }, HOLD_MS),
    );
  }
</script>

<div class="strikeRow" data-phase={phase}>
  <span class="strikeSlot" bind:this={slot}>
    {#await import('./Medal.svelte') then { default: Medal }}
      {#if phase === 'blank'}
        <Medal look={{...look, earned: false}} size={ROW_SIZE} />
      {:else}
        <span class="strikeFlight" style:transform={resting} bind:this={flight} use:rise>
          <Medal {look} mode="strike" size={STAGE_SIZE} onStrike={struck} />
        </span>
      {/if}
    {/await}
  </span>
  {#key phase === 'struck'}
    <span class="name">{phase === 'struck' ? name : before}<small>{phase === 'struck' ? kind : '\u00a0'}</small></span>
  {/key}
</div>
