<script lang="ts">
  import {closeSheet} from '../../app/sheet.svelte.ts';
  import {toast} from '../../lib/feedback.svelte.ts';
  import {removeGym, saveCfg} from '../../model/store.svelte.ts';

  let {id}: {id: string} = $props();

  function remove() {
    removeGym(id);
    saveCfg();
    closeSheet();
    toast('Gym removed');
  }
</script>

<p class="note">Its logged sets stay in your history.</p>
<button class="primary" id="rmYes" onclick={remove}>Remove gym</button>
