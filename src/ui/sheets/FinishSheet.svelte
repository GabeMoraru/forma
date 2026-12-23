<script lang="ts">
  import {fade} from 'svelte/transition';

  let {count, total, onconfirm}: {count: number; total: number; onconfirm: () => Promise<void>} = $props();
  // while the next sheet's code loads; Close calls it off
  let finishing = $state(false);
  async function confirm() {
    finishing = true;
    await onconfirm();
    finishing = false;
  }
</script>

<p class="note">{count} of {total} sets logged. The rest won’t count.</p>
<button class="primary" id="confirmFinish" disabled={finishing} onclick={confirm}>
  {#key finishing}<span in:fade={{duration: 150}}>{finishing ? 'Finishing…' : 'Finish workout'}</span>{/key}
</button>
