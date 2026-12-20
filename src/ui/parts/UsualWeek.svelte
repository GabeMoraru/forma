<script lang="ts">
  import {animate} from '../../lib/motion.ts';
  import {WEEKDAYS} from '../../lib/dates.ts';
  import {MAX_TRAINING_DAYS_IN_A_ROW, MAX_TRAINING_DAYS_PER_WEEK} from '../../model/program.ts';
  import {gymById, gyms, saveCfg, store} from '../../model/store.svelte.ts';
  import type {DayMode} from '../../model/types.ts';
  import {pill} from '../motion.ts';

  // Gyms & days: a mode per weekday, and its gym when there are several
  const MODES: [DayMode, string][] = [
    ['pref', 'Lift'],
    ['rest', 'No lift'],
  ];
  const WEEK = [1, 2, 3, 4, 5, 6, 0];
  const days = $derived(store.cfg.days || []);
  const gymOf = (d: number) => (gymById(days[d]?.g) ? (days[d].g as string) : gyms()[0].id);

  function changed(field: HTMLElement) {
    saveCfg();
    field.focus({preventScroll: true});
    animate(field, [{scale: '.94'}, {scale: '1'}], 260);
  }
  function setMode(e: MouseEvent, d: number, mode: DayMode) {
    if ((days[d].s === 'pref') === (mode === 'pref')) return;
    days[d].s = mode;
    changed(e.currentTarget as HTMLElement);
  }
  function setGym(e: Event, d: number) {
    const select = e.currentTarget as HTMLSelectElement;
    days[d].g = select.value;
    changed(select);
  }
</script>

<section>
  <div class="heading"><h2>Usual week</h2></div>
  <p class="note">
    Choose your available lifting days. The plan uses at most {MAX_TRAINING_DAYS_PER_WEEK} a week, never more than {MAX_TRAINING_DAYS_IN_A_ROW}
    in a row.
  </p>
  <div class="surface">
    {#each WEEK as d (d)}
      {@const mode = days[d]?.s === 'pref' ? 'pref' : 'rest'}
      <div class="row wk">
        <span class="wkDay">{WEEKDAYS[d]}</span>
        <div class="wkBody">
          <div class="choices" use:pill>
            {#each MODES as [k, l] (k)}
              <button
                aria-label="{WEEKDAYS[d]} · {l}"
                data-wd={d}
                data-mode={k}
                aria-pressed={mode === k}
                onclick={(e) => setMode(e, d, k)}
              >
                {l}
              </button>
            {/each}
          </div>
          {#if gyms().length > 1}
            <!-- always present with several gyms: it fades in and out in place, so nothing around it jumps -->
            <select
              class:away={mode !== 'pref'}
              inert={mode !== 'pref'}
              data-wg={d}
              aria-label="{WEEKDAYS[d]} gym"
              value={gymOf(d)}
              onchange={(e) => setGym(e, d)}
            >
              {#each gyms() as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
            </select>
          {/if}
        </div>
      </div>
    {/each}
  </div>
</section>
