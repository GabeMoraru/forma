<!-- A struck-metal medal (art/medal.ts): a picture in a grid, one the finger turns, or one struck before your eyes.
     Its parent names it in text; the medal itself is a picture. Load it lazily: import('../parts/Medal.svelte'). -->
<script lang="ts">
  import '../../styles/medal.css';
  import {untrack} from 'svelte';
  import {mountMedal, type MedalOptions} from '../art/medal.ts';

  let {
    look,
    mode = 'still',
    delay = 0,
    onStrike,
    size = 72,
  }: Partial<MedalOptions> & {
    look: MedalOptions['look'];
    /** width and height, CSS px */
    size?: number;
  } = $props();
</script>

{#key [look.shape, look.metal, look.mark, look.earned, mode, size].join()}
  <span
    class="medal"
    data-mode={mode}
    data-metal={look.earned ? look.metal : 'blank'}
    aria-hidden="true"
    style:width="{size}px"
    {@attach (host) => untrack(() => mountMedal(host, {look, mode, delay, onStrike}))}
  ></span>
{/key}
