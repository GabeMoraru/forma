<script lang="ts">
  import {plural} from '../../lib/format.ts';

  // an exercise's sets at a glance: one pip per set, mint once logged
  let {total, logged = 0}: {total: number; logged?: number} = $props();
</script>

<span class="setPips" role="img" aria-label="{logged ? logged + ' of ' : ''}{plural(total, 'set')}">
  {#each {length: total}, k (k)}<i class={[k < logged && 'on']}></i>{/each}
</span>
