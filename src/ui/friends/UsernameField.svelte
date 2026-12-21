<!-- Picking or changing your username: typed as it will be stored, checked as you type, then Save. -->
<script lang="ts">
  import {onMount} from 'svelte';
  import {
    checkHandle,
    handleProblem,
    myHandle,
    normalizeHandle,
    setHandle,
    suggestHandle,
    type HandleCheck,
  } from '../../app/friends.svelte.ts';
  import Icon from '../Icon.svelte';
  import {popIn, pulse, shake} from '../motion.ts';

  let {id, onsaved}: {id: string; onsaved?: (handle: string) => void} = $props();

  let typed = $state(myHandle());
  let checked = $state<{handle: string; result: HandleCheck} | null>(null);
  let refused = $state('');
  let busy = $state(false);
  let field = $state<HTMLElement>();
  const handle = $derived(normalizeHandle(typed));
  const status = $derived(
    !handle
      ? 'empty'
      : handle === myHandle()
        ? 'current'
        : handleProblem(handle)
          ? 'problem'
          : checked?.handle === handle
            ? checked.result
            : 'checking',
  );
  const message = $derived(
    refused ||
      {
        empty: '3 to 20 letters, numbers or _',
        current: '3 to 20 letters, numbers or _',
        problem: handleProblem(handle),
        checking: 'Checking…',
        free: 'Available',
        mine: 'Your username',
        taken: 'Taken. Try another.',
        failed: 'Couldn’t check. Try saving.',
      }[status],
  );
  const tone = $derived(
    refused || status === 'taken' || (status === 'problem' && handleProblem(handle) === 'Not available')
      ? 'bad'
      : status === 'free'
        ? 'good'
        : '',
  );

  // looked up a moment after typing stops
  $effect(() => {
    const now = handle;
    if (!now || now === myHandle() || handleProblem(now)) return;
    const timer = setTimeout(async () => {
      const result = await checkHandle(now);
      if (normalizeHandle(typed) === now) checked = {handle: now, result};
    }, 350);
    return () => clearTimeout(timer);
  });
  // a first username starts as a free one made from your name
  onMount(async () => {
    if (typed) return;
    const suggested = await suggestHandle();
    if (!typed && suggested) {
      typed = suggested;
      checked = {handle: suggested, result: 'free'};
    }
  });

  function input(event: Event & {currentTarget: HTMLInputElement}) {
    // shown as it will be stored: lower case, no spaces or symbols
    const clean = normalizeHandle(event.currentTarget.value);
    if (clean !== event.currentTarget.value) event.currentTarget.value = clean;
    typed = clean;
    refused = '';
  }
  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (busy || status === 'current') return;
    busy = true;
    const problem = await setHandle(handle);
    busy = false;
    if (problem) {
      refused = problem;
      shake(field);
      return;
    }
    onsaved?.(handle);
  }
</script>

<form class="handleForm" onsubmit={save}>
  <div class="handleRow">
    <label class="handleField" bind:this={field}>
      <span class="at" aria-hidden="true">@</span>
      <input
        {id}
        value={typed}
        oninput={input}
        aria-label="Username"
        aria-describedby="{id}Status"
        placeholder="username"
        autocomplete="off"
        autocapitalize="none"
        spellcheck="false"
        enterkeyhint="done"
        maxlength="20"
      />
      <span class="fieldMark" aria-hidden="true">
        {#if busy || status === 'checking'}
          <i class="spinner"></i>
        {:else if status === 'free'}
          <span class="good" in:popIn use:pulse={handle}><Icon name="check" size={18} /></span>
        {:else if status === 'taken' || refused}
          <span class="bad" in:popIn><Icon name="close" size={18} /></span>
        {/if}
      </span>
    </label>
    <button
      class="saveHandle"
      id="{id}Save"
      disabled={busy || status === 'current' || !['free', 'failed'].includes(status)}
    >
      Save
    </button>
  </div>
  <p class={['handleStatus', tone]} id="{id}Status" aria-live="polite">{message}</p>
</form>
