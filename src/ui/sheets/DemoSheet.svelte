<script lang="ts">
  import {HOW} from '../../model/how.ts';
  import {EX} from '../../model/catalog.ts';
  import Cues from '../demo/Cues.svelte';
  import DemoPlayer from '../demo/DemoPlayer.svelte';
  import Icon from '../Icon.svelte';

  let {ex, back}: {ex: string; back?: () => void} = $props();
</script>

{#if back}<button class="text" id="dmBack" onclick={back}><Icon name="left" size={16} />Back</button>{/if}
<p class="note">{HOW[ex]?.w || EX[ex].m}</p>
<DemoPlayer key={ex} />
<Cues {ex} />
