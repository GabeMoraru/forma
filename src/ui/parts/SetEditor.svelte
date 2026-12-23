<!-- One set of a finished workout, put right with the logger's own steppers and RIR choices. -->
<script lang="ts">
  import {flushSync} from 'svelte';
  import {correctSet, isLastSet, removeSet} from '../../app/session.ts';
  import {animate, scrollIntoSight} from '../../lib/motion.ts';
  import {PAST_FAILURE, RIRS, rirLabel, rirMeaning} from '../../model/catalog.ts';
  import {stationKey} from '../../model/keys.ts';
  import {stepOf} from '../../model/progression.svelte.ts';
  import {readSetEntry} from '../../model/sets.ts';
  import type {Session, SetEntry} from '../../model/types.ts';
  import Icon from '../Icon.svelte';
  import {grow, holdToRepeat, pill, pulse, shake} from '../motion.ts';

  let {
    session,
    slotIndex,
    setIndex,
    entry,
    exercise,
    onsaved,
    onremoved,
  }: {
    session: Session;
    slotIndex: number;
    setIndex: number;
    entry: SetEntry;
    exercise: string;
    onsaved: () => void;
    onremoved: (undo: () => void) => void;
  } = $props();

  // the set as it was when tapped
  // svelte-ignore state_referenced_locally
  const values = $state({load: String(entry.load), reps: String(entry.reps)});
  // svelte-ignore state_referenced_locally
  let rir = $state(entry.rir);
  let problem = $state('');
  let editor: HTMLElement;
  const PROBLEMS = {load: 'Enter a weight in lb', reps: 'Enter whole reps', rir: 'How many reps were left?'};

  function step(name: 'load' | 'reps', sign: number) {
    const by = name === 'load' ? stepOf(stationKey(exercise, session.gym)) : 1,
      now = Number(values[name].replace(',', '.')) || 0;
    flushSync(
      () => (values[name] = String(Math.max(name === 'load' ? 0 : 1, Math.round((now + by * sign) * 10) / 10))),
    );
    animate(
      editor.querySelector(`[name="${name}"]`),
      [
        {transform: `translateY(${sign * 45}%)`, opacity: 0},
        {transform: 'none', opacity: 1},
      ],
      180,
    );
  }
  function save() {
    const read = readSetEntry(values.load, values.reps, rir);
    if ('invalidField' in read) {
      problem = PROBLEMS[read.invalidField];
      editor.querySelector<HTMLElement>(`[name="${read.invalidField}"]`)?.focus();
      return;
    }
    correctSet(session.id, slotIndex, setIndex, read);
    onsaved();
  }
  function remove(e: MouseEvent) {
    if (isLastSet(session)) {
      problem = 'A workout needs one set.';
      shake(e.currentTarget as HTMLElement);
      return;
    }
    onremoved(removeSet(session.id, slotIndex, setIndex));
  }
</script>

{#snippet stepper(name: 'load' | 'reps', label: string)}
  <div class="step">
    <button aria-label="Decrease {label}" use:holdToRepeat={() => step(name, -1)}><Icon name="minus" /></button>
    <label>
      <span class="fieldLabel">{label}</span><input
        {name}
        inputmode={name === 'load' ? 'decimal' : 'numeric'}
        autocomplete="off"
        bind:value={values[name]}
        onfocus={(e) => e.currentTarget.select()}
        onkeydown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
    </label>
    <button aria-label="Increase {label}" use:holdToRepeat={() => step(name, 1)}><Icon name="plus" /></button>
  </div>
{/snippet}

<!-- opened past the sheet's edge: once grown, it scrolls into view -->
<div class="setEditor" bind:this={editor} transition:grow onintroend={() => scrollIntoSight(editor)}>
  <div class="steps">{@render stepper('load', 'Weight (lb)')}{@render stepper('reps', 'Reps')}</div>
  <div class="fieldRow">
    <span class="fieldLabel">RIR</span>
    <span class={['rirCaption', rir === PAST_FAILURE && 'over']} role="status" use:pulse={rir}>
      {rirLabel(rir)} · {rirMeaning(rir)}
    </span>
  </div>
  <div class="choices" id="rir" role="group" aria-label="Reps in reserve" use:pill>
    {#each RIRS as r (r.v)}
      <button
        data-rir={r.v}
        aria-label="RIR {r.l}"
        aria-pressed={rir === r.v}
        class={[r.v === PAST_FAILURE && 'over']}
        onclick={() => (rir = r.v)}
      >
        {r.l}
      </button>
    {/each}
  </div>
  {#if problem}<p class="note refusal" id="setProblem" role="alert" transition:grow>{problem}</p>{/if}
  <button class="primary" id="saveSet" onclick={save}>Save</button>
  <button class="text quietAction" id="removeFinishedSet" onclick={remove}>Remove set</button>
</div>
