<script lang="ts">
  import {tick} from 'svelte';
  import {TABS, ui} from '../../app/ui.svelte.ts';
  import {shortDate} from '../../lib/dates.ts';
  import {fmtL} from '../../lib/format.ts';
  import {animate} from '../../lib/motion.ts';
  import {EX, MUSC} from '../../model/catalog.ts';
  import {sparkPts, stations, strength, type HistoryEntry} from '../../model/select.svelte.ts';
  import type {MuscleGroup} from '../../model/types.ts';
  import RepPreview from '../demo/RepPreview.svelte';
  import Icon from '../Icon.svelte';
  import {reveal, revealRows} from '../motion.ts';
  import {SHORT_NAMES} from '../names.ts';
  import {exGyms, openExerciseSheet} from '../sheets/exercise.ts';

  /* Exercises: one list across gyms. An exercise's sheet holds its form demo, and per gym its machine setup and history. */
  const exercises = $derived([...new Set(stations().map(([, o]) => o.ex))]);
  const groups = $derived((Object.keys(MUSC) as MuscleGroup[]).filter((g) => exercises.some((ex) => EX[ex].g === g)));
  const muscle = $derived(groups.includes(ui.library.muscle as MuscleGroup) ? ui.library.muscle : '');
  const list = $derived.by(() => {
    const q = ui.library.query.toLowerCase().trim();
    return exercises.filter(
      (ex) =>
        (!muscle || EX[ex].g === muscle) &&
        [SHORT_NAMES[ex], EX[ex].n, EX[ex].m, MUSC[EX[ex].g]].join(' ').toLowerCase().includes(q),
    );
  });
  // the list under one sticky header per muscle group, in the filter's order
  const grouped = $derived(
    groups.map((g) => [g, list.filter((ex) => EX[ex].g === g)] as const).filter(([, exs]) => exs.length),
  );
  // estimated strength change over the history shown (first set each day, like the sparkline)
  const trendPercent = (h: HistoryEntry[]) => {
    if (h.length < 2) return null;
    const [a, z] = [h[0].sets[0], h[h.length - 1].sets[0]];
    const percent = Math.round((strength(z.load, z.reps, z.rir) / strength(a.load, a.reps, a.rir) - 1) * 100);
    // a 0 lb start (bodyweight logged as 0) has no ratio
    return Number.isFinite(percent) ? percent : null;
  };
  let matches: HTMLElement, resultCount: HTMLElement, queryField: HTMLInputElement;
</script>

<h1>{TABS.hist}</h1>
<div class="tools">
  <label class="search">
    <Icon name="search" /><input
      id="query"
      autocomplete="off"
      type="search"
      placeholder="Search exercises"
      aria-label="Find an exercise"
      value={ui.library.query}
      bind:this={queryField}
      oninput={(e) => {
        ui.library.query = e.currentTarget.value;
        animate(resultCount, [{color: '#85efd1'}, {color: 'var(--muted)'}], 320);
      }}
    />
  </label>
  <select
    id="muscleFilter"
    aria-label="Filter by muscle"
    value={muscle}
    onchange={(e) => {
      ui.library.muscle = e.currentTarget.value;
      tick().then(() => revealRows(matches));
    }}
  >
    <option value="">All muscles</option>
    {#each groups as g (g)}<option value={g}>{MUSC[g]}</option>{/each}
  </select>
</div>
<p id="resultCount" role="status" bind:this={resultCount}>{list.length} exercise{list.length === 1 ? '' : 's'}</p>
<div id="matches" bind:this={matches} use:reveal>
  {#each grouped as [g, exs] (g)}
    <section class="libGroup">
      <h2 class="libHead">{MUSC[g]}<small>{exs.length}</small></h2>
      {#each exs as ex (ex)}
        {@const e = EX[ex]}
        {@const h = exGyms(ex)[0]?.h || []}
        {@const last = h.at(-1)}
        {@const pts = sparkPts(h)}
        {@const trend = trendPercent(h)}
        <button class="row" data-x={ex} onclick={() => openExerciseSheet(ex)}>
          <RepPreview key={ex} />
          <span class="name">
            {SHORT_NAMES[ex] || e.n}<small>
              {#if last}Last {fmtL(last.sets[0].load)} × {last.sets[0].reps} · {shortDate(last.date)}{:else}{e.m}{/if}
            </small>
          </span>
          {#if pts}<span class={['libTrend', trend != null && trend < 0 && 'down']}>
              <svg aria-hidden="true" class="spark" viewBox="0 0 90 34">
                <polyline pathLength="1" points={pts} fill="none" stroke="currentColor" stroke-width="3" />
              </svg>{#if trend != null}<small>
                  <span class="visuallyHidden">Estimated strength</span>
                  {(trend > 0 ? '+' : trend < 0 ? '−' : '') + Math.abs(trend) + '%'}
                </small>{/if}
            </span>{/if}
          <Icon name="right" size={17} />
        </button>
      {/each}
    </section>
  {:else}
    <div class="empty">
      No matching exercises.<br /><button
        class="text"
        id="clearFilters"
        onclick={() => {
          ui.library.query = ui.library.muscle = '';
          tick().then(() => queryField.focus());
        }}
      >
        Clear search and filters
      </button>
    </div>
  {/each}
</div>
