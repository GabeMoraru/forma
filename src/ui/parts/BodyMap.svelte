<!-- The 3D body map (demo/bodyMap.ts). Explore: turn the figure, tap a muscle or its button. Reveal: the muscles just
     trained ignite as it turns. Load it lazily: import('../parts/BodyMap.svelte'). -->
<script lang="ts">
  import '../../styles/body-map.css';
  import type {Snippet} from 'svelte';
  import type {Attachment} from 'svelte/attachments';
  import {untrack} from 'svelte';
  import {reducedMotion} from '../../lib/motion.ts';
  import {MUSC} from '../../model/catalog.ts';
  import type {MuscleGroup} from '../../model/types.ts';
  import {pill} from '../motion.ts';
  import {mountBodyMap, type BodyMapView, type MuscleHeat} from '../demo/bodyMap.ts';

  let {
    heat,
    mode = 'explore',
    picked = $bindable(null),
    values = {},
    details,
  }: {
    /** how lit each muscle is, 0-1; in a reveal they ignite in the order of the keys */
    heat: MuscleHeat;
    mode?: 'explore' | 'reveal';
    /** explore: the muscle picked; null picks the most lit one */
    picked?: MuscleGroup | null;
    /** explore: short text on a muscle's button, e.g. "8/12"; muscles without one come last */
    values?: Partial<Record<MuscleGroup, string>>;
    /** explore: what to say about the picked muscle, beside the figure */
    details?: Snippet<[MuscleGroup]>;
  } = $props();

  const muscles = Object.keys(MUSC) as MuscleGroup[];
  const inOrder = $derived([...muscles.filter((m) => values[m]), ...muscles.filter((m) => !values[m])]);
  const hottest = $derived(muscles.reduce((best, muscle) => ((heat[muscle] ?? 0) > (heat[best] ?? 0) ? muscle : best)));
  const shown = $derived(mode === 'explore' ? (picked ?? hottest) : null);

  let view: BodyMapView | undefined;
  const map: Attachment<HTMLCanvasElement> = (canvas) =>
    untrack(() => {
      const mounted = (view = mountBodyMap(canvas, {heat, mode, picked: shown, onPick: (muscle) => (picked = muscle)}));
      return () => mounted.destroy();
    });
  $effect(() => view?.update({heat, picked: shown}));

  // the picked muscle's button comes into view in its strip
  let strip = $state<HTMLElement>();
  $effect(() => {
    const button = strip?.querySelector<HTMLElement>(`[data-muscle="${shown}"]`);
    if (strip && button)
      strip.scrollTo({
        left: button.offsetLeft - (strip.clientWidth - button.offsetWidth) / 2,
        behavior: reducedMotion.matches ? 'auto' : 'smooth',
      });
  });
</script>

<div class="bodyMap" data-mode={mode}>
  <!-- the picture repeats what the buttons (or, in a reveal, the sheet) say -->
  <canvas aria-hidden="true" {@attach map}></canvas>
  {#if shown}
    {@render details?.(shown)}
    <div class="bodyMuscles" role="group" aria-label="Muscles" bind:this={strip} use:pill>
      {#each inOrder as muscle (muscle)}
        <button data-muscle={muscle} aria-pressed={muscle === shown} onclick={() => (picked = muscle)}>
          <span>{MUSC[muscle]}</span>
          {#if values[muscle]}<small>{values[muscle]}</small>{/if}
          <i style:--heat={heat[muscle] ?? 0}></i>
        </button>
      {/each}
    </div>
  {/if}
</div>
