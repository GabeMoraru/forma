<script lang="ts">
  import {closeSheet} from '../../app/sheet.svelte.ts';
  import {EX} from '../../model/catalog.ts';
  import {exerciseOfStation, gymOfStation} from '../../model/keys.ts';
  import {stepOf} from '../../model/progression.svelte.ts';
  import {gymName, saveCfg, store} from '../../model/store.svelte.ts';
  import {DEMO} from '../demo/form.ts';
  import {SETUP_LABELS} from './setupLabels.ts';

  let {station, back}: {station: string; back?: () => void} = $props();
  const gym = $derived(gymOfStation(station));
  const EXAMPLES: Record<string, string> = {
    Seat: 'e.g. 4',
    Back: 'e.g. 2nd notch',
    Pad: 'e.g. Hole 3',
    Cable: 'e.g. 12',
    Handle: 'e.g. Rope',
    Other: 'e.g. Feet high, elbows in',
  };
  // only the settings this station has (from its demo's setup), plus any saved before
  const settingsOfStation = $derived.by(() => {
    const exercise = exerciseOfStation(station),
      spec = DEMO[exercise],
      machine = EX[exercise].eq === 'stack' || EX[exercise].eq === 'plate',
      cable = !!spec?.cable || EX[exercise].eq === 'cable';
    if (!spec) return ['Other', 'Seat', 'Back', 'Pad', 'Cable', 'Handle'];
    return [
      'Other',
      ...(spec.seat ? ['Seat'] : []),
      ...(spec.back ? ['Back'] : []),
      ...(machine || spec.chest ? ['Pad'] : []),
      ...(cable ? ['Cable', 'Handle'] : []),
    ];
  });
  const fields = $derived({
    ...Object.fromEntries(settingsOfStation.map((field) => [field, ''])),
    ...store.cfg.setup[station],
  });

  function submit(e: SubmitEvent) {
    e.preventDefault();
    const data = new FormData(e.currentTarget as HTMLFormElement);
    store.cfg.steps[station] = Number(data.get('step'));
    data.delete('step');
    store.cfg.setup[station] = Object.fromEntries([...data].map(([a, b]) => [a, String(b).trim()]));
    saveCfg();
    // the Setup and notes row shows what was saved
    if (back) back();
    else closeSheet();
  }
</script>

<p class="note">{gymName(gym)}</p>
<form id="machine" onsubmit={submit}>
  <div class="fields">
    {#each Object.entries(fields) as [field, value] (field)}
      <label class={{noteField: field === 'Other'}}>
        {SETUP_LABELS[field] || field}
        {#if field === 'Other'}<textarea rows="2" name={field} placeholder={EXAMPLES[field]} {value}></textarea>
        {:else}<input autocomplete="off" name={field} placeholder={EXAMPLES[field]} {value} />{/if}
      </label>
    {/each}
  </div>
  <label>
    Weight increment (lb)<input
      name="step"
      required
      type="number"
      min="0.1"
      step="0.1"
      inputmode="decimal"
      value={stepOf(station)}
    />
  </label>
  <button class="primary">Save settings</button>
</form>
