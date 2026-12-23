<script lang="ts">
  import {closeSheet} from '../../app/sheet.svelte.ts';
  import {removeGym, saveCfg} from '../../model/store.svelte.ts';

  let {id}: {id: string} = $props();

  function remove() {
    removeGym(id);
    saveCfg();
    // its row in Gym setup folds away
    closeSheet();
  }
</script>

<p class="note">Its logged sets stay in your history.</p>
<button class="primary danger" id="rmYes" onclick={remove}>Remove gym</button>
