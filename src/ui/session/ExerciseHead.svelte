<script lang="ts">
  import {fade} from 'svelte/transition';
  import {loadAndReps, plural} from '../../lib/format.ts';
  import {EX} from '../../model/catalog.ts';
  import {warmupPlan} from '../../model/progression.svelte.ts';
  import {warmupSets} from '../../model/select.svelte.ts';
  import {loggedSets} from '../../model/store.svelte.ts';
  import type {Session, SlotView} from '../../model/types.ts';
  import {DEMO} from '../demo/form.ts';
  import Muscle from '../demo/Muscle.svelte';
  import RepPreview from '../demo/RepPreview.svelte';
  import Icon from '../Icon.svelte';
  import SetPips from '../parts/SetPips.svelte';
  import {setsLabel} from '../setName.ts';
  import {demoSheet} from '../sheets/exercise.ts';
  import ShortName from '../ShortName.svelte';

  let {
    session: s,
    page: pg,
    half: ei,
    firstRoundLogged,
    mainDone,
  }: {
    session: Session;
    page: SlotView[];
    /** which of the screen's exercises: a superset's A (0) or B (1) */
    half: number;
    firstRoundLogged: boolean;
    mainDone: boolean;
  } = $props();
  const pair = $derived(pg.length > 1);
  const {sl, i, ex} = $derived(pg[ei]);
  const e = $derived(EX[ex]);

  // before a slot's first set: the warm-up weights, or how many when there is no weight to take a share of
  const warmupLabel = (s: Session, slotIndex: number) => {
    const count = loggedSets(s, slotIndex) ? 0 : warmupSets(s, slotIndex),
      steps = count ? warmupPlan(s, slotIndex) : [];
    return steps.length ? 'Warm-up ' + steps.map(loadAndReps).join(', ') : count ? plural(count, 'warm-up') : '';
  };
  const warmup = $derived(warmupLabel(s, i));
</script>

<!-- one header for an exercise and for each half of a superset: the set tabs below switch between A and B -->
<div id="exHead" data-ex={ex}>
  {#if pair}
    <p class="ssNote pairNote">
      <Icon name="link" size={14} /><b>Superset</b><span class="partner">
        with <ShortName ex={pg[1 - ei].ex} />
      </span>{#if !firstRoundLogged}<span class="nw">&nbsp;· no rest</span>{/if}
    </p>
  {:else if sl.optional}
    <p class="ssNote" id="optionalNote">
      <b>Optional</b>
      <span>
        {mainDone ? 'Main work done. Finish any time.' : 'Extra work. Skip any time.'}
      </span>
    </p>
  {/if}
  <div class="exerciseHead">
    {#if DEMO[ex]}
      <button class="exThumb" aria-label="Exercise form: {e.n}" onclick={() => demoSheet(ex)}>
        <RepPreview key={ex} live />
        <span class="playMark"><Icon name="play" size={9} /></span>
      </button>
    {:else}
      <Muscle group={e.g} delt={e.delt} />
    {/if}
    <div>
      <h1>
        {#if pair}<span class="exLetter">
            {'AB'[ei]}
          </span>{/if}<ShortName {ex} />
      </h1>
      <div class="meta">
        <span>
          <span class="nw">
            <SetPips total={sl.sets} logged={loggedSets(s, i)} />{setsLabel(sl)}
          </span>{e.m ? ' · ' + e.m : ''}
        </span>
        {#if warmup}<span class="warmup" in:fade={{duration: 150}}>{warmup}</span>{/if}
      </div>
    </div>
  </div>
</div>
