<!-- What the last change to the plan did, with Undo, on the screen it was made from. -->
<script lang="ts">
  import {ui} from '../../app/ui.svelte.ts';
  import {pulse} from '../motion.ts';

  let {id}: {id: string} = $props();
</script>

{#if ui.planChange}
  <p class="note planChange" {id} role="status">
    <span use:pulse={ui.planChange.text}>{ui.planChange.text}</span><button
      class="text"
      id="undoChange"
      onclick={() => ui.planChange?.undo()}
    >
      Undo
    </button>
  </p>
{/if}
