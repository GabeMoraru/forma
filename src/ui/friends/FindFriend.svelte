<!-- Adding a friend by username: looked up as you type, then Add sends a request (or accepts theirs). Requests you
     sent wait below until they answer. -->
<script lang="ts">
  import {
    cancelRequest,
    findPerson,
    handleProblem,
    normalizeHandle,
    requestFriend,
    sentRequests,
    standingWith,
    takeLinkedHandleOnce,
    type PersonLookup,
  } from '../../app/friends.svelte.ts';
  import {toast} from '../../lib/feedback.svelte.ts';
  import Icon from '../Icon.svelte';
  import {grow, popIn, rise, shake} from '../motion.ts';

  // a username link opened Friends: its username is looked up at once
  let typed = $state(takeLinkedHandleOnce());
  let found = $state<{handle: string; lookup: PersonLookup} | null>(null);
  let busy = $state(false);
  let cancelling = $state('');
  let field = $state<HTMLElement>();
  const handle = $derived(normalizeHandle(typed));
  // the answer for what is typed now (an older one is hidden while the new one loads)
  const result = $derived(found?.handle === handle ? found.lookup : null);
  // typed a username and its answer hasn't come
  const looking = $derived(!handleProblem(handle) && !result);
  // a request just sent shows on the card until the field clears, then joins the list
  const waiting = $derived(sentRequests().filter((p) => !(result?.ok && result.person.uid === p.uid)));

  async function look(now: string) {
    const lookup = await findPerson(now);
    if (normalizeHandle(typed) === now) found = {handle: now, lookup};
  }
  // looked up a moment after typing stops; Return looks at once
  $effect(() => {
    const now = handle;
    if (handleProblem(now)) return;
    const timer = setTimeout(() => look(now), 450);
    return () => clearTimeout(timer);
  });
  function input(event: Event & {currentTarget: HTMLInputElement}) {
    const clean = normalizeHandle(event.currentTarget.value);
    if (clean !== event.currentTarget.value) event.currentTarget.value = clean;
    typed = clean;
  }
  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!handle) return;
    if (handleProblem(handle)) {
      shake(field);
      return toast('Usernames have at least 3 characters');
    }
    if (!result) await look(handle);
    if (found?.handle === handle && !found.lookup.ok) shake(field);
  }
  async function add() {
    if (!result?.ok || busy) return;
    const {person} = result;
    busy = true;
    // they asked you already: this accepts
    const done = await requestFriend(person);
    busy = false;
    if (!done) return;
    if (done === 'friends') toast(`${person.name} added`);
    // the card says so for a moment, then the field clears for the next one
    setTimeout(() => {
      if (found?.handle === handle) typed = '';
    }, 1400);
  }
  async function cancel(uid: string) {
    cancelling = uid;
    await cancelRequest(uid);
    cancelling = '';
  }
  const initial = (name: string) => (name.trim()[0] || '?').toUpperCase();
</script>

<form class="findForm" onsubmit={submit}>
  <label class="handleField" bind:this={field}>
    <span class="at" aria-hidden="true">@</span>
    <input
      id="findFriend"
      value={typed}
      oninput={input}
      aria-label="Friend’s username"
      placeholder="friend’s username"
      autocomplete="off"
      autocapitalize="none"
      spellcheck="false"
      enterkeyhint="search"
      maxlength="20"
    />
    <span class="fieldMark" aria-hidden="true">
      {#if looking}<i class="spinner"></i>{:else}<Icon name="search" size={18} />{/if}
    </span>
  </label>
</form>

<div class="findResult" aria-live="polite">
  {#if result && !result.ok}
    <p class="note findMiss" id="findMiss" transition:grow={{duration: 220}}>{result.message}</p>
  {:else if result?.ok}
    {@const person = result.person}
    {@const status = standingWith(person.uid)}
    <div class="personCard" id="personCard" data-person={person.uid} transition:rise>
      <span class="avatar" aria-hidden="true">{initial(person.name)}</span>
      <span class="name">{person.name}<small>@{person.handle}</small></span>
      {#if status === 'new' || status === 'asked'}
        <button class="addPerson" id="sendRequest" disabled={busy} onclick={add}>
          <Icon name={status === 'asked' ? 'check' : 'plus'} size={17} />{status === 'asked' ? 'Accept' : 'Add'}
        </button>
      {:else}
        <span class="personState" in:popIn>
          <Icon name="check" size={16} />{status === 'friend' ? 'Friends' : 'Requested'}
        </span>
      {/if}
    </div>
  {/if}
</div>

{#if waiting.length}
  <div transition:grow>
    <h3 class="cueHead">Waiting for an answer</h3>
    <ul class="peopleList" id="sentList">
      {#each waiting as p (p.uid)}
        <li class="row personRow" data-sent={p.uid} transition:grow>
          <span class="avatar quiet" aria-hidden="true">{initial(p.name)}</span>
          <span class="name">{p.name}<small>@{p.handle}</small></span>
          <button class="text" data-cancel={p.uid} disabled={cancelling === p.uid} onclick={() => cancel(p.uid)}>
            Cancel
          </button>
        </li>
      {/each}
    </ul>
  </div>
{/if}
