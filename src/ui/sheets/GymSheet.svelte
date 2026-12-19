<script lang="ts">
  import {onMount, tick, untrack} from 'svelte';
  import {closeSheet, openSheet} from '../../app/sheet.svelte.ts';
  import {toast} from '../../lib/feedback.svelte.ts';
  import {animate} from '../../lib/motion.ts';
  import {EQALL} from '../../model/data.ts';
  import {gymById, gyms, saveCfg, store} from '../../model/store.svelte.ts';
  import type {Gym} from '../../model/types.ts';
  import Icon from '../Icon.svelte';
  import {pulse} from '../motion.ts';
  import EquipmentChecks from '../parts/EquipmentChecks.svelte';
  import RemoveGymSheet from './RemoveGymSheet.svelte';

  let {id}: {id?: string} = $props();
  // the gym as it was when the sheet opened; a new one starts with everything selected
  const old = untrack(() => gymById(id));
  const gym: Gym = old || {
    id: 'g' + Date.now().toString(36),
    name: 'Gym ' + (gyms().length + 1),
    ic: 'pin',
    db: 100,
    eq: [...EQALL],
  };
  let ic = $state(gym.ic);
  let iconButton: HTMLButtonElement;
  let form: HTMLFormElement;
  let all = $state(true);
  const boxes = () => [...form.querySelectorAll<HTMLInputElement>('[name=eq]')];
  const updateEquipment = () => (all = boxes().every((box) => box.checked));
  onMount(updateEquipment);

  function toggleAll() {
    const check = !all;
    boxes().forEach((box) => (box.checked = check));
    updateEquipment();
  }
  // tap the icon in the name field to cycle it
  function cycleIcon() {
    const icons: Gym['ic'][] = ['home', 'work', 'pin'];
    ic = icons[(icons.indexOf(ic) + 1) % 3];
    animate(iconButton, [{scale: 0.7}, {scale: 1}], 220);
  }
  async function submit(e: SubmitEvent) {
    e.preventDefault();
    const f = new FormData(form);
    Object.assign(gym, {
      name: String(f.get('name')).trim() || 'Gym',
      ic,
      db: Number(f.get('db')) || 100,
      eq: f.getAll('eq').map(String),
    });
    if (!old) {
      (store.cfg.gyms ??= []).push(gym);
      store.cfg.days?.forEach((x) => {
        if (!gymById(x.g)) x.g = gyms()[0].id;
      });
    }
    saveCfg();
    closeSheet();
    toast('Gym saved');
    await tick();
    animate(
      document.querySelector(`[data-gid="${gym.id}"]`) || document.getElementById('place'),
      [{backgroundColor: '#85efd137'}, {backgroundColor: 'transparent'}],
      650,
    );
  }
</script>

<form id="gymForm" bind:this={form} onchange={updateEquipment} onsubmit={submit}>
  <label for="gName">Name</label>
  <div class="nameIc">
    <button type="button" id="gIc" aria-label="Change icon" bind:this={iconButton} onclick={cycleIcon}>
      <Icon name={ic} />
    </button><input id="gName" name="name" required maxlength="30" autocomplete="off" value={gym.name} />
  </div>
  <label>
    Heaviest dumbbell (lb)<input name="db" type="number" min="5" step="5" inputmode="numeric" value={gym.db} />
  </label>
  <div class="heading equipment">
    <h3>Equipment</h3>
    <button class="text" type="button" id="toggleEq" use:pulse={all} onclick={toggleAll}>
      {all ? 'Clear all' : 'Select all'}
    </button>
  </div>
  <EquipmentChecks checked={gym.eq} />
  <button class="primary">Save gym</button>
  {#if old && gyms().length > 1}
    <button
      type="button"
      class="text"
      id="rmGym"
      onclick={() => openSheet('Remove ' + gym.name + '?', RemoveGymSheet, {id: gym.id})}
    >
      Remove gym
    </button>
  {/if}
</form>
