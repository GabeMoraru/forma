<!-- A finished workout: how long, where, and every set of each exercise. A tap on a set corrects or removes it. -->
<script lang="ts">
  import {fmtL, plural} from '../../lib/format.ts';
  import {rirLabel} from '../../model/catalog.ts';
  import {slotIndexOfLogKey, templateOfLogKey} from '../../model/keys.ts';
  import {slotAt} from '../../model/plan.svelte.ts';
  import {exerciseOfLoggedSlot, slotsOf} from '../../model/select.svelte.ts';
  import {muscleSets, totalSets} from '../../model/muscles.ts';
  import {sideOfSet} from '../../model/sets.ts';
  import {gymName, workoutMinutes} from '../../model/store.svelte.ts';
  import type {Session, SetEntry} from '../../model/types.ts';
  import {tick} from 'svelte';
  import {animate, EASE, scrollIntoSight} from '../../lib/motion.ts';
  import RepPreview from '../demo/RepPreview.svelte';
  import {grow, popIn} from '../motion.ts';
  import SetEditor from '../parts/SetEditor.svelte';
  import ShortName from '../ShortName.svelte';

  let {session}: {session: Session} = $props();
  const minutes = $derived(workoutMinutes(session));
  /** the set being corrected, and the last one removed (its exercise keeps its place, with Undo) */
  let editing = $state<{slotKey: string; setIndex: number} | null>(null);
  let removed = $state<{slotKey: string; undo: () => void} | null>(null);
  const isEditing = (slotKey: string, setIndex: number) =>
    editing?.slotKey === slotKey && editing.setIndex === setIndex;
  // the numbers just saved grow in their chip and settle back
  function saved(slotKey: string, setIndex: number) {
    editing = null;
    void tick().then(() =>
      animate(
        document.querySelector(`[data-slot="${slotKey}"] [data-set="${setIndex}"]`),
        [{transform: 'none'}, {transform: 'scale(1.1)', offset: 0.4}, {transform: 'none'}],
        {duration: 420, easing: EASE.spring},
      ),
    );
  }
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
      .filter(
        (x): x is typeof x & {exercise: string} =>
          !!x.exercise && (x.sets.length > 0 || x.slotKey === removed?.slotKey),
      )
      .sort((a, b) => order.indexOf(a.slotIndex) - order.indexOf(b.slotIndex));
  });
</script>

<p class="note" id="workoutFacts">
  {[minutes && minutes + ' min', gymName(session.gym), plural(totalSets(muscleSets([session])), 'set')]
    .filter(Boolean)
    .join(' · ')}
</p>
{#if exercises.length}
  <p class="setKey"><span>Tap a set to correct it</span><span>Weight × reps · RIR</span></p>
{/if}
<ul class="workoutLog">
  {#each exercises as x (x.slotKey)}
    <li class="row" data-slot={x.slotKey}>
      <RepPreview key={x.exercise} />
      <div class="name">
        <ShortName ex={x.exercise} />
        <ol class={['loggedSets', x.sides && 'perSide']}>
          {#each x.sets as { entry, setIndex } (setIndex)}
            <li transition:popIn>
              <button
                data-set={setIndex}
                aria-expanded={isEditing(x.slotKey, setIndex)}
                onclick={() => (editing = isEditing(x.slotKey, setIndex) ? null : {slotKey: x.slotKey, setIndex})}
              >
                {#if x.sides}<small>{sideOfSet(setIndex) === 'left' ? 'L' : 'R'}</small>{/if}
                <span>{entry.load ? `${fmtL(entry.load)} × ${entry.reps}` : plural(entry.reps, 'rep')}</span>
                <i>{rirLabel(entry.rir)}</i>
              </button>
            </li>
          {/each}
        </ol>
        {#if removed?.slotKey === x.slotKey}
          <p class="note setRemoved" role="status" transition:grow>
            Set removed<button
              class="text"
              id="undoRemove"
              onclick={() => {
                removed?.undo();
                removed = null;
              }}
            >
              Undo
            </button>
          </p>
        {/if}
      </div>
      {#each x.sets.filter(({setIndex}) => isEditing(x.slotKey, setIndex)) as { entry, setIndex } (setIndex)}
        <SetEditor
          {session}
          slotIndex={x.slotIndex}
          {setIndex}
          {entry}
          exercise={x.exercise}
          onsaved={() => saved(x.slotKey, setIndex)}
          onremoved={(undo) => {
            editing = null;
            removed = {slotKey: x.slotKey, undo};
            // its row, with Undo, can be above what the fields filled
            void tick().then(() => scrollIntoSight(document.querySelector(`[data-slot="${x.slotKey}"]`)));
          }}
        />
      {/each}
    </li>
  {:else}
    <li class="empty">No sets saved for this workout.</li>
  {/each}
</ul>
