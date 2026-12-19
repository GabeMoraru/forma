<script lang="ts">
  import {today} from '../../lib/clock.svelte.ts';
  import {gymById, gymFor, gyms, store} from '../../model/store.svelte.ts';
  import type {Gym} from '../../model/types.ts';
  import EquipmentChecks from '../parts/EquipmentChecks.svelte';
  import {pill} from '../motion.ts';

  // a one-off gym for today: its own equipment, its sets kept apart
  let {done}: {done: (id: string) => void} = $props();
  const id = 'x_' + today();
  const start = store.cfg.visits[id] || (gymById(gymFor(today())) as Gym | undefined) || gyms()[0];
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
    store.cfg.visits = {
      ...store.cfg.visits,
      [id]: {id, name: 'Other gym', ic: 'pin', db: Number(f.get('db')) || 50, eq: f.getAll('eq').map(String)},
    };
    done(id);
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
  <button class="primary">Use for today</button>
</form>
