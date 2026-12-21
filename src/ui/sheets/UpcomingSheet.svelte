<script lang="ts">
  import {nice} from '../../lib/dates.ts';
  import {plural} from '../../lib/format.ts';
  import {countSets} from '../../model/select.svelte.ts';
  import {gymName} from '../../model/store.svelte.ts';
  import type {Session} from '../../model/types.ts';
  import ExerciseRows from '../parts/ExerciseRows.svelte';

  let {session}: {session: Session} = $props();
</script>

<p class="note">{nice(session.date)} · {gymName(session.gym)} · {plural(countSets(session), 'set')}</p>
<ExerciseRows {session} />
