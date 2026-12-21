<script lang="ts">
  import {add, shortDate} from '../../lib/dates.ts';
  import {MUSC} from '../../model/catalog.ts';
  import {curBlock, microNo, type TimelineEntry} from '../../model/plan.svelte.ts';
  import type {DateKey, MuscleGroup} from '../../model/types.ts';
  import {pulse, reveal} from '../motion.ts';

  // the current and upcoming blocks, each followed by its dead week; rows rise in, the current block shows its progress
  let {entries}: {entries: TimelineEntry[]} = $props();
  const current = $derived(curBlock().id);
  const micro = $derived(microNo());
  const range = (a?: DateKey, z?: DateKey) => (a && z ? shortDate(a) + ' – ' + shortDate(z) : '');
  const focusName = (f: MuscleGroup[] = []) => {
    const n = f.map((g) => MUSC[g]);
    return (n.length > 1 ? n.slice(0, -1).join(', ') + ' & ' + n.at(-1) : n[0]) + ' focus';
  };
  // a block after an Off week starts the day after it, so the dates run on (its first workout may come a few days later)
  const startOf = (n: number) => {
    const offWeekBefore = entries[n - 1]?.dead;
    return offWeekBefore ? add(offWeekBefore[1], 1) : entries[n].a;
  };
</script>

<div class="surface timeline" use:reveal>
  {#each entries as { b, z, dead }, n (b.id)}
    {@const isCurrent = b.id === current}
    {@const a = startOf(n)}
    <div class={['row tl', isCurrent && 'current']} data-blk={b.id}>
      <i class="dot"></i><span class="name">
        {b.name} · {b.gen ? focusName(b.f1) : 'Overall'}<small use:pulse={range(a, z) + micro}>
          {range(a, z)}{#if isCurrent}<span>·</span>Week {micro} of {b.len}{/if}
        </small>
        {#if isCurrent}<i class="tlProgress" aria-hidden="true">
            <b style="width:{Math.min(1, micro / b.len) * 100}%"></b>
          </i>{/if}
      </span>
    </div>
    {#if dead}
      <div class="row tl dead" data-dead={b.id}>
        <i class="dot"></i><span class="name">
          Off week<small use:pulse={range(dead[0], dead[1])}>{range(dead[0], dead[1])}<span>·</span>No training</small>
        </span>
      </div>
    {/if}
  {/each}
</div>
