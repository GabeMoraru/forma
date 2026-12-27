<script lang="ts">
  import {shortDate} from '../../lib/dates.ts';
  import {glideFromHere} from '../../lib/motion.ts';
  import {EX} from '../../model/catalog.ts';
  import {HOW} from '../../model/how.ts';
  import {dateOfVisitGym, stationKey} from '../../model/keys.ts';
  import {exerciseGyms, exHistory} from '../../model/progression.svelte.ts';
  import {gymIcon, gymName, gyms, isVisit} from '../../model/store.svelte.ts';
  import Cues from '../demo/Cues.svelte';
  import DemoPlayer from '../demo/DemoPlayer.svelte';
  import Icon from '../Icon.svelte';
  import {pill, rise} from '../motion.ts';
  import HistBox from '../parts/HistBox.svelte';
  import SetupRow from '../parts/SetupRow.svelte';
  import {openExerciseSheet} from './exercise.ts';
  import {openMachineSetup} from './exercise.ts';

  // trained before: strength and history first, then form; new: form first
  let {ex, gym}: {ex: string; gym?: string} = $props();
  const gs = $derived(exerciseGyms(ex));
  const cur = $derived(gs.find((x) => x.g === gym) || gs[0]);
  const station = $derived(cur?.k || stationKey(ex, gym || gyms()[0].id));
  const trained = $derived(gs.some((x) => x.h.length));
  // the form below slides to make room for the other gym's history
  async function pickGym(chips: Element, pickedGym: string) {
    const below: Element[] = [];
    for (let next = chips.nextElementSibling; next; next = next.nextElementSibling) below.push(next);
    const slide = glideFromHere(below);
    await openExerciseSheet(ex, pickedGym, 'swap');
    slide(320);
  }
  // Back runs after this sheet is gone (its props are then undefined): read everything now
  function setup() {
    const [shownEx, shownGym] = [ex, cur?.g];
    openMachineSetup(station, () => openExerciseSheet(shownEx, shownGym, 'back'));
  }
</script>

{#if trained}{@render atGym()}{@render form()}{:else}{@render form()}{@render atGym()}{/if}

{#snippet form()}
  <p class="note">{HOW[ex]?.w || EX[ex].m}</p>
  {#key ex}<DemoPlayer key={ex} />{/key}
  <Cues {ex} />
{/snippet}

{#snippet atGym()}
  {#if gs.length > 1}
    <div class="pair exGym" use:pill>
      {#each gs as x (x.g)}
        <button data-xg={x.g} aria-pressed={x === cur} onclick={(e) => pickGym(e.currentTarget.parentElement!, x.g)}>
          <Icon name={gymIcon(x.g)} size={18} />{gymName(x.g)}{isVisit(x.g) ? ' ' + shortDate(dateOfVisitGym(x.g)) : ''}
        </button>
      {/each}
    </div>
  {:else}
    <p class="note">{gymName(cur?.g)}</p>
  {/if}
  <!-- another gym's chip: its history and setup rise in -->
  {#key station}
    <div in:rise>
      <HistBox history={exHistory(station).slice().reverse()} />
      <SetupRow {station} onclick={setup} />
    </div>
  {/key}
{/snippet}
