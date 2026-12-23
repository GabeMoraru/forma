<script lang="ts">
  import {shortDate} from '../../lib/dates.ts';
  import {fmtL} from '../../lib/format.ts';
  import {sparkPts, strength, type HistoryEntry} from '../../model/progression.svelte.ts';

  // oldest first
  let {history}: {history: HistoryEntry[]} = $props();
  const last = $derived(history.at(-1));
  const first = $derived(last?.sets[0]);
</script>

{#if history.length >= 2 && last && first}
  <div class="trend">
    <div class="hint">Estimated strength <strong>{fmtL(strength(first.load, first.reps, first.rir))} lb</strong></div>
    <svg viewBox="0 0 300 80" aria-hidden="true">
      <defs>
        <linearGradient id="area" x2="0" y2="1">
          <stop stop-color="var(--mint)" stop-opacity=".24" /><stop
            offset="1"
            stop-color="var(--mint)"
            stop-opacity="0"
          />
        </linearGradient>
      </defs>
      <polygon points="3,80 {sparkPts(history, 300, 80)} 297,80" fill="url(#area)" />
      <polyline
        pathLength="1"
        points={sparkPts(history, 300, 80)}
        fill="none"
        stroke="var(--mint)"
        stroke-width="2.5"
      />
    </svg>
    <div class="hint"><small>{shortDate(history[0].date)}</small><small>{shortDate(last.date)}</small></div>
  </div>
{/if}
