<script lang="ts">
  import {shortDate} from '../../lib/dates.ts';
  import {EX} from '../../model/catalog.ts';
  import {HOW} from '../../model/how.ts';
  import {dateOfVisitGym, stationKey} from '../../model/keys.ts';
  import {exerciseGyms, exHistory} from '../../model/progression.svelte.ts';
  import {gymIcon, gymName, gyms, isVisit} from '../../model/store.svelte.ts';
  import Cues from '../demo/Cues.svelte';
  import DemoPlayer from '../demo/DemoPlayer.svelte';
  import Icon from '../Icon.svelte';
  import {pill, rise} from '../motion.ts';
  import HistTable from '../parts/HistTable.svelte';
  import SetupRow from '../parts/SetupRow.svelte';
  import Trend from '../parts/Trend.svelte';
  import {openExerciseSheet} from './exercise.ts';
  import {openMachineSetup} from './index.ts';

  let {ex, gym}: {ex: string; gym?: string} = $props();
  const gs = $derived(exerciseGyms(ex));
  const cur = $derived(gs.find((x) => x.g === gym) || gs[0]);
  const station = $derived(cur?.k || stationKey(ex, gym || gyms()[0].id));
  // Back runs after this sheet is gone (its props are then undefined): read everything now
  function setup() {
    const [shownEx, shownGym] = [ex, cur?.g];
    openMachineSetup(station, () => openExerciseSheet(shownEx, shownGym, 'back'));
  }
</script>

<p class="note">{HOW[ex]?.w || EX[ex].m}</p>
{#key ex}<DemoPlayer key={ex} />{/key}
<Cues {ex} />
{#if gs.length > 1}
  <div class="pair exGym" use:pill>
    {#each gs as x (x.g)}
      <button data-xg={x.g} aria-pressed={x === cur} onclick={() => openExerciseSheet(ex, x.g, 'swap')}>
        <Icon name={gymIcon(x.g)} size={18} />{gymName(x.g)}{isVisit(x.g) ? ' ' + shortDate(dateOfVisitGym(x.g)) : ''}
      </button>
    {/each}
  </div>
{:else}
  <p class="note">{gymName(cur?.g)}</p>
{/if}
<!-- another gym's chip: its setup and history rise in -->
{#key station}
  <div in:rise>
    <SetupRow {station} onclick={setup} />
    <Trend history={exHistory(station)} />
    <HistTable history={exHistory(station).slice().reverse()} />
  </div>
{/key}
