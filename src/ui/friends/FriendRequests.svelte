<!-- Friend requests waiting for you: Accept moves them to the board, ✕ declines (they aren't told). -->
<script lang="ts">
  import {acceptRequest, declineRequest, requests} from '../../app/friends.svelte.ts';
  import type {FriendRequest} from '../../app/friends.svelte.ts';
  import Icon from '../Icon.svelte';
  import {avatarInitial} from './avatar.ts';
  import {grow, pulse, reveal} from '../motion.ts';

  let busy = $state('');
  // why an answer didn't go through, under that request
  let problem = $state<{uid: string; message: string} | null>(null);
  async function answer(request: FriendRequest, accept: boolean) {
    busy = request.uid;
    problem = null;
    const message = accept ? await acceptRequest(request) : await declineRequest(request);
    if (message) problem = {uid: request.uid, message};
    busy = '';
  }
</script>

{#if requests.incoming.length}
  <section class="requests" id="requests" transition:grow>
    <h3 class="cueHead">
      Friend requests<b class="countChip" use:pulse={requests.incoming.length}>{requests.incoming.length}</b>
    </h3>
    <ul class="peopleList" use:reveal>
      {#each requests.incoming as r (r.uid)}
        <li class="row personRow" data-request={r.uid} transition:grow>
          <span class="avatar" aria-hidden="true">{avatarInitial(r.handle)}</span>
          <span class="name">{r.handle}</span>
          <button
            class="round declineBtn"
            data-decline={r.uid}
            aria-label="Decline {r.handle}"
            disabled={busy === r.uid}
            onclick={() => answer(r, false)}
          >
            <Icon name="close" size={18} />
          </button>
          <button
            class="round acceptBtn"
            data-accept={r.uid}
            aria-label="Accept {r.handle}"
            disabled={busy === r.uid}
            onclick={() => answer(r, true)}
          >
            <Icon name="check" size={20} />
          </button>
        </li>
        {#if problem?.uid === r.uid}
          <li class="note problem" id="requestProblem" role="alert" transition:grow={{duration: 220}}>
            {problem.message}
          </li>
        {/if}
      {/each}
    </ul>
  </section>
{/if}
