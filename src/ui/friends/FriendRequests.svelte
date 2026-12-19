<!-- Friend requests waiting for you: Accept adds them to the board, ✕ declines (they aren't told). -->
<script lang="ts">
  import {acceptRequest, declineRequest, requests} from '../../app/friends.svelte.ts';
  import {toast} from '../../lib/feedback.svelte.ts';
  import type {FriendRequest} from '../../services/social.ts';
  import Icon from '../Icon.svelte';
  import {grow, pulse, reveal} from '../motion.ts';

  let busy = $state('');
  async function answer(request: FriendRequest, accept: boolean) {
    busy = request.uid;
    const done = accept ? await acceptRequest(request) : await declineRequest(request);
    busy = '';
    if (done && accept) toast(`${request.name} added`);
  }
  const initial = (name: string) => (name.trim()[0] || '?').toUpperCase();
</script>

{#if requests.incoming.length}
  <section class="requests" id="requests" transition:grow>
    <h3 class="cueHead">
      Friend requests<b class="countChip" use:pulse={requests.incoming.length}>{requests.incoming.length}</b>
    </h3>
    <ul class="peopleList" use:reveal>
      {#each requests.incoming as r (r.uid)}
        <li class="row personRow" data-request={r.uid} transition:grow>
          <span class="avatar" aria-hidden="true">{initial(r.name)}</span>
          <span class="name">{r.name}<small>@{r.handle}</small></span>
          <button
            class="round declineBtn"
            data-decline={r.uid}
            aria-label="Decline {r.name}"
            disabled={busy === r.uid}
            onclick={() => answer(r, false)}
          >
            <Icon name="close" size={18} />
          </button>
          <button
            class="round acceptBtn"
            data-accept={r.uid}
            aria-label="Accept {r.name}"
            disabled={busy === r.uid}
            onclick={() => answer(r, true)}
          >
            <Icon name="check" size={20} />
          </button>
        </li>
      {/each}
    </ul>
  </section>
{/if}
