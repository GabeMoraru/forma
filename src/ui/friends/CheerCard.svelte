<!-- Today: friends cheered your workouts. Cheer back in one tap, open Friends, or close; it shows once.
     `otherwise`: what takes the place when there are none. -->
<script lang="ts">
  import type {Snippet} from 'svelte';
  import {
    cheerName,
    cheersForToday,
    cheersToReturn,
    markCheersSeen,
    returnCheers,
    type Cheer,
  } from '../../app/friends.svelte.ts';
  import {plural} from '../../lib/format.ts';
  import Icon from '../Icon.svelte';
  import {grow, popIn} from '../motion.ts';
  import {openFriends} from '../sheets/friends.ts';
  import HeartMark from './HeartMark.svelte';

  let {otherwise}: {otherwise: Snippet} = $props();
  /** how long the card says "Cheered" before it folds away */
  const ANSWERED_MS = 1800;
  // once answered the cheers count as seen: the card keeps them while it says so
  let answered = $state<Cheer[]>([]);
  const received = $derived(answered.length ? answered : cheersForToday());
  const names = $derived([...new Set(received.map(cheerName))]);
  const who = $derived(
    names.length > 3
      ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`
      : names.join(', ').replace(/, ([^,]*)$/, ' and $1'),
  );
  const workouts = $derived([...new Set(received.map((c) => c.session))]);
  const what = $derived(workouts.length === 1 ? `your ${received[0].label}` : plural(workouts.length, 'workout'));
  const toReturn = $derived(cheersToReturn(received));
  let sending = $state(false);
  let problem = $state('');

  async function cheerBack() {
    const cheers = received;
    sending = true;
    problem = await returnCheers(toReturn);
    sending = false;
    if (problem) return;
    answered = cheers;
    markCheersSeen();
    setTimeout(() => (answered = []), ANSWERED_MS);
  }
</script>

{#if received.length}
  <section class="cheerCard" id="cheerCard" aria-label="Cheers" transition:grow>
    <div class="cheerNews">
      <button class="cheerWho" id="cheerWho" onclick={() => openFriends()}>
        <HeartMark full rising size={22} />
        <span role="status"><b>{who}</b> cheered {what}</span>
      </button>
      <button class="round" id="cheerClose" aria-label="Close" onclick={markCheersSeen}>
        <Icon name="close" size={17} />
      </button>
    </div>
    {#if answered.length || toReturn.length}
      <button
        class={['cheerBack', answered.length && 'sent']}
        id="cheerBack"
        disabled={sending || !!answered.length}
        onclick={cheerBack}
      >
        <HeartMark full={!!answered.length} rising={!!answered.length} size={18} />
        {#key answered.length}<span in:popIn>{answered.length ? 'Cheered' : 'Cheer back'}</span>{/key}
      </button>
    {/if}
    {#if problem}<p class="note problem" id="cheerBackProblem" role="alert" transition:grow>{problem}</p>{/if}
  </section>
{:else}{@render otherwise()}{/if}
