<!-- Under a set's weight and reps: what this set was last time, or how to start on a new machine -->
<script lang="ts">
  import {loadAndReps} from '../../lib/format.ts';
  import {PAST_FAILURE, rirLabel} from '../../model/catalog.ts';
  import {lastTime} from '../../model/progression.svelte.ts';
  import type {Prescription, Session, Slot} from '../../model/types.ts';
  import {setName} from '../setName.ts';

  let {
    session,
    slotIndex,
    setIndex,
    slot,
    target,
    logged,
  }: {
    session: Session;
    slotIndex: number;
    setIndex: number;
    slot: Slot;
    target: Prescription;
    /** the set is logged: why its target was lower no longer matters */
    logged: boolean;
  } = $props();
  const before = $derived(lastTime(session, slotIndex, setIndex));
  /** why the target is under last time's set: it follows a set logged today ("lighter after set 1") */
  const lowerBecause = $derived.by(() => {
    if (before.kind !== 'lastTime' || !before.targetFollowsToday || logged) return '';
    const {load, reps} = before.entry,
      follows = setName(slot, setIndex - (slot.sides ? 2 : 1)).toLowerCase();
    if ((target.load ?? 0) < load) return 'lighter after ' + follows;
    return target.load === load && target.reps < reps ? 'fewer reps after ' + follows : '';
  });
</script>

<p class="lastTime">
  {#if before.kind === 'lastTime'}
    Last time{before.isFirstSetInstead ? ', ' + setName(slot, 0).toLowerCase() + ':' : ''}
    <b>{loadAndReps(before.entry)}</b>
    <span class="nw">
      · {lowerBecause || (before.entry.rir === PAST_FAILURE ? 'failed' : rirLabel(before.entry.rir) + ' left')}
    </span>
  {:else if target.load == null}
    First time: pick a weight you can lift {target.reps}× with {rirLabel(target.rir)} left.
  {:else}
    {target.why}
  {/if}
</p>
