<!-- An on/off row: its label, and the switch, whose knob slides with a little spring. -->
<script lang="ts">
  let {
    id,
    on,
    label,
    detail = '',
    disabled = false,
    onchange,
  }: {id: string; on: boolean; label: string; detail?: string; disabled?: boolean; onchange: () => void} = $props();
</script>

<div class="row switchRow">
  <span class="name" id="{id}Label">
    {label}{#if detail}<small>{detail}</small>{/if}
  </span>
  <button {id} role="switch" aria-checked={on} aria-labelledby="{id}Label" {disabled} onclick={onchange}>
    <i></i>
  </button>
</div>
