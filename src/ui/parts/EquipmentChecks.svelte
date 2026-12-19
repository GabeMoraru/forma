<script lang="ts">
  import {EQ, EQUIPMENT_DEMO_EXERCISE, EX} from '../../model/data.ts';
  import RepPreview from '../demo/RepPreview.svelte';
  import Icon from '../Icon.svelte';
  import {grow} from '../motion.ts';

  // a gym's equipment as checkboxes (form field "eq"), grouped like the setup screen;
  // each has a play button that opens a looping demo below it, for anyone who doesn't know the machine by name
  let {checked}: {checked: string[]} = $props();
  let shownEquipment: string | undefined = $state();
  const toggleDemo = (id: string) => (shownEquipment = shownEquipment === id ? undefined : id);
</script>

{#each EQ as [heading, items] (heading)}
  <h3 class="cueHead">{heading}</h3>
  <div class="checks eqGrid">
    {#each Object.entries(items) as [id, label] (id)}
      <div class="eqItem">
        <label><input type="checkbox" name="eq" value={id} checked={checked.includes(id)} />{label}</label>
        <button
          type="button"
          class="showMachine"
          data-eq={id}
          aria-label={'Show ' + label}
          aria-expanded={shownEquipment === id}
          onclick={() => toggleDemo(id)}
        >
          <Icon name="play" size={14} />
        </button>
      </div>
      {#if shownEquipment === id}
        {@const ex = EQUIPMENT_DEMO_EXERCISE[id]}
        <div class="machineDemo" data-eq={id} transition:grow>
          <RepPreview key={ex} live width={640} height={360} />
          <small>{EX[ex].n}</small>
        </div>
      {/if}
    {/each}
  </div>
{/each}
