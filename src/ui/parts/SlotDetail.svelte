<script lang="ts">
  import {fmtL} from '../../lib/format.ts';
  import {rirLabel} from '../../model/catalog.ts';
  import {logKey, stationKey} from '../../model/keys.ts';
  import {loggedSets} from '../../model/store.svelte.ts';
  import {slotAt} from '../../model/plan.svelte.ts';
  import {exHistory, prescribe} from '../../model/progression.svelte.ts';
  import {exAt} from '../../model/select.svelte.ts';
  import type {Session} from '../../model/types.ts';
  import Cues from '../demo/Cues.svelte';
  import DemoPlayer from '../demo/DemoPlayer.svelte';
  import {setName} from '../setName.ts';
  import HistBox from './HistBox.svelte';
  import SetupRow from './SetupRow.svelte';

  // a slot's set targets, history at this gym, machine setup and form
  let {session, index, onsetup}: {session: Session; index: number; onsetup: () => void} = $props();
  const slot = $derived(slotAt(session, index));
  const ex = $derived(exAt(session, index));
  const station = $derived(stationKey(ex, session.gym));
  // why the next set's target is what it is
  const nextSet = $derived(Math.min(loggedSets(session, index), slot.sets - 1));
  const why = $derived(loggedSets(session, index) >= slot.sets ? '' : prescribe(session, index, nextSet).why);
</script>

{#each {length: slot.sets}, k (k)}
  {@const entry = session.log[logKey(session.tpl, index)]?.[k]}
  {@const p = entry || prescribe(session, index, k)}
  <div class="target">
    <strong>{setName(slot, k)}{entry ? ' ✓' : ''}</strong><b>
      {p.load == null ? p.reps + ' reps' : fmtL(p.load) + ' lb × ' + p.reps} · {rirLabel(p.rir)} RIR
    </b>
  </div>
{/each}
{#if why}
  <p class="slotWhy">{why}</p>
{/if}
<HistBox history={exHistory(station).slice().reverse()} />
<SetupRow {station} onclick={onsetup} />
{#key ex}<DemoPlayer key={ex} />{/key}
<Cues {ex} />
