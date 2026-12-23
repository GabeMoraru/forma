<!-- A finished workout: how long, where, and every set of each exercise. -->
<script lang="ts">
  import {fmtL, plural} from '../../lib/format.ts';
  import {rirLabel} from '../../model/catalog.ts';
  import {slotIndexOfLogKey, templateOfLogKey} from '../../model/keys.ts';
  import {slotAt} from '../../model/plan.svelte.ts';
  import {exerciseOfLoggedSlot, slotsOf} from '../../model/select.svelte.ts';
  import {sideOfSet} from '../../model/sets.ts';
  import {gymName, totalLogged, workoutMinutes} from '../../model/store.svelte.ts';
  import type {Session, SetEntry} from '../../model/types.ts';
  import RepPreview from '../demo/RepPreview.svelte';
  import ShortName from '../ShortName.svelte';

  let {session}: {session: Session} = $props();
  const minutes = $derived(workoutMinutes(session));
  // in the workout's order; `setIndex` is the set's place in the log (skipped ones leave holes)
  const exercises = $derived.by(() => {
    const order = slotsOf(session).map(({i}) => i);
    return Object.entries(session.log)
      .map(([slotKey, entries]) => {
        const slotIndex = slotIndexOfLogKey(slotKey);
        return {
          slotKey,
          slotIndex,
          exercise: exerciseOfLoggedSlot(session, templateOfLogKey(slotKey), slotIndex),
          sides: !!slotAt(session, slotIndex)?.sides,
          sets: entries
            .map((entry, setIndex) => ({entry, setIndex}))
            .filter((x): x is {entry: SetEntry; setIndex: number} => !!x.entry),
        };
      })
      .filter((x): x is typeof x & {exercise: string} => !!x.exercise && x.sets.length > 0)
      .sort((a, b) => order.indexOf(a.slotIndex) - order.indexOf(b.slotIndex));
  });
</script>

<p class="note" id="workoutFacts">
  {[minutes && minutes + ' min', gymName(session.gym), plural(totalLogged(session), 'set')].filter(Boolean).join(' · ')}
</p>
{#if exercises.length}
  <p class="setKey"><span>Weight × reps</span><span>RIR</span></p>
{/if}
<ul class="workoutLog">
  {#each exercises as x (x.slotKey)}
    <li class="row" data-slot={x.slotKey}>
      <RepPreview key={x.exercise} />
      <div class="name">
        <ShortName ex={x.exercise} />
        <ol class={['loggedSets', x.sides && 'perSide']}>
          {#each x.sets as { entry, setIndex } (setIndex)}
            <li data-set={setIndex}>
              {#if x.sides}<small>{sideOfSet(setIndex) === 'left' ? 'L' : 'R'}</small>{/if}
              <span>{entry.load ? `${fmtL(entry.load)} × ${entry.reps}` : plural(entry.reps, 'rep')}</span>
              <i>{rirLabel(entry.rir)}</i>
            </li>
          {/each}
        </ol>
      </div>
    </li>
  {:else}
    <li class="empty">No sets saved for this workout.</li>
  {/each}
</ul>
