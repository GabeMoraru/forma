<script lang="ts">
  import {today} from '../../lib/clock.svelte.ts';
  import {nice} from '../../lib/dates.ts';
  import {visitGymId} from '../../model/keys.ts';
  import {addVisitGym, gymById, gymFor, gyms, store} from '../../model/store.svelte.ts';
  import type {DateKey, Gym} from '../../model/types.ts';
  import EquipmentChecks from '../parts/EquipmentChecks.svelte';
  import {pill} from '../motion.ts';

  // a one-off gym for one date: its own equipment, its sets kept apart
  let {date, done}: {date: DateKey; done: (id: string) => void} = $props();
  // read once, as the form's starting values
  const start = $derived(store.cfg.visits[visitGymId(date)] || (gymById(gymFor(date)) as Gym | undefined) || gyms()[0]);
  let form: HTMLFormElement;
  let copied = $state('');

  function copy(g: Gym) {
    form.querySelectorAll<HTMLInputElement>('[name=eq]').forEach((c) => (c.checked = g.eq.includes(c.value)));
    (form.querySelector('[name=db]') as HTMLInputElement).value = String(g.db);
    copied = g.id;
  }
  function submit(e: SubmitEvent) {
    e.preventDefault();
    const f = new FormData(form);
    done(addVisitGym(date, {db: Number(f.get('db')), eq: f.getAll('eq').map(String)}));
  }
</script>

<form id="visitForm" bind:this={form} onsubmit={submit}>
  <p class="note">Untick what it lacks. Missing equipment swaps to an equivalent.</p>
  {#if gyms().length}
    <div class="pair" use:pill>
      {#each gyms() as g (g.id)}
        <button type="button" data-copy={g.id} aria-pressed={copied === g.id} onclick={() => copy(g)}>
          Copy {g.name}
        </button>
      {/each}
    </div>
  {/if}
  <label>
    Heaviest dumbbell (lb)<input name="db" type="number" min="5" step="5" inputmode="numeric" value={start.db} />
  </label>
  <EquipmentChecks checked={start.eq} />
  <button class="primary">{date === today() ? 'Use for today' : 'Use on ' + nice(date)}</button>
</form>
