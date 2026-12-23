<script lang="ts">
  import {timeLabel} from '../../lib/dates.ts';
  import type {SlotView} from '../../model/types.ts';
  import Icon from '../Icon.svelte';

  // how a superset runs, drawn as a flow: A, straight into B, then the rest
  let {page}: {page: SlotView[]} = $props();
  const rest = $derived(Math.max(...page.map((x) => x.sl.rest || 0)));
</script>

<div class="ssFlow" role="img" aria-label="A then B with no rest, then {timeLabel(rest)} rest">
  <b>A</b><i><span>No rest</span></i><b>B</b><i></i><strong>
    <Icon name="clock" size={14} />{timeLabel(rest)}<small>rest</small>
  </strong>
</div>
