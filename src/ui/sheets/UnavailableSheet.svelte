<!-- A lazy sheet whose code couldn't load (offline before it was ever cached): it opens anyway and says why. -->
<script lang="ts">
  let {message}: {message: string} = $props();
</script>

<p class="note problem" id="sheetUnavailable" role="alert">{message}</p>
