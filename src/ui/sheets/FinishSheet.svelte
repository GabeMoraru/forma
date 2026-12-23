<script lang="ts">
  let {count, total, onconfirm}: {count: number; total: number; onconfirm: () => void} = $props();
</script>

<p class="note">{count} of {total} sets logged. The rest won’t count.</p>
<button class="primary" id="confirmFinish" onclick={onconfirm}>Finish workout</button>
