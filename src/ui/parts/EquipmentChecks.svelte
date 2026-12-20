<script lang="ts">
  import {EQ, EQUIPMENT_DEMO_EXERCISE, EX} from '../../model/catalog.ts';
  import RepPreview from '../demo/RepPreview.svelte';
  import Icon from '../Icon.svelte';
  import {reducedMotion} from '../../lib/motion.ts';
  import {grow} from '../motion.ts';

  // a gym's equipment as checkboxes (form field "eq"), grouped like the setup screen;
  // each has a play button that opens a looping demo below it, for anyone who doesn't know the machine by name
  let {checked}: {checked: string[]} = $props();
  let shownEquipment: string | undefined = $state();
  const toggleDemo = (id: string) => (shownEquipment = shownEquipment === id ? undefined : id);

  // a demo that opened past the sheet's bottom edge: once grown, the sheet scrolls it into view
  // (not while it grows: the sheet can't scroll past content that isn't there yet)
  function scrollIntoSheet(event: Event) {
    const demo = event.currentTarget as HTMLElement,
      sheet = demo.closest('dialog');
    if (!sheet) throw new Error('equipment demo outside a sheet');
    const view = sheet.getBoundingClientRect(),
      box = demo.getBoundingClientRect(),
      // never so far that the demo's own row leaves the top
      scroll = Math.min(box.bottom + 12 - view.bottom, box.top - view.top - 64);
    if (scroll > 0) sheet.scrollBy({top: scroll, behavior: reducedMotion.matches ? 'instant' : 'smooth'});
  }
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
        <div class="machineDemo" data-eq={id} transition:grow onintroend={scrollIntoSheet}>
          <RepPreview key={ex} live width={640} height={360} />
          <small>{EX[ex].n}</small>
        </div>
      {/if}
    {/each}
  </div>
{/each}
