<script lang="ts">
  import {closeSheet} from '../../app/sheet.svelte.ts';
  import {toast} from '../../lib/feedback.svelte.ts';
  import {stepOf} from '../../model/select.svelte.ts';
  import {gymName, saveCfg, store} from '../../model/store.svelte.ts';
  import {SETUP_LABELS} from './setupLabels.ts';

  let {station, back}: {station: string; back?: () => void} = $props();
  const gym = $derived(station.split('@')[1]);
  const EXAMPLES: Record<string, string> = {
    Seat: 'e.g. 4',
    Back: 'e.g. 2nd notch',
    Pad: 'e.g. Hole 3',
    Cable: 'e.g. 12',
    Handle: 'e.g. Rope',
    Other: 'e.g. Feet high',
  };
  const fields = $derived({Seat: '', Back: '', Pad: '', Cable: '', Handle: '', Other: '', ...store.cfg.setup[station]});

  function submit(e: SubmitEvent) {
    e.preventDefault();
    const data = new FormData(e.currentTarget as HTMLFormElement);
    store.cfg.steps[station] = Number(data.get('step'));
    data.delete('step');
    store.cfg.setup[station] = Object.fromEntries([...data].map(([a, b]) => [a, String(b).trim()]));
    saveCfg();
    toast('Settings saved');
    if (back) back();
    else closeSheet();
  }
</script>

<p class="note">{gymName(gym)} · Machine setup</p>
<form id="machine" onsubmit={submit}>
  <div class="fields">
    {#each Object.entries(fields) as [field, value] (field)}
      <label>
        {SETUP_LABELS[field] || field}<input autocomplete="off" name={field} placeholder={EXAMPLES[field]} {value} />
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
