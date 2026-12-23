<!-- The heart that cheers a friend's workout, in one tap. Why it didn't go through is the caller's to show. -->
<script lang="ts">
  import {cheer, cheered, type SharedProfile} from '../../app/friends.svelte.ts';
  import HeartMark from './HeartMark.svelte';

  let {
    uid,
    workout,
    whose = '',
    onanswer,
  }: {
    uid: string;
    workout: SharedProfile['recent'][number];
    /** read out before the workout, where the heart is not beside it ("bea’s") */
    whose?: string;
    /** the message under the workout: '' when it went through */
    onanswer: (message: string) => void;
  } = $props();
  const done = $derived(cheered(uid, workout.id));
  let sending = $state(false);
  let justSent = $state(false);

  async function send() {
    sending = true;
    onanswer('');
    const message = await cheer(uid, workout.id, workout.label);
    sending = false;
    justSent = !message;
    onanswer(message);
  }
</script>

<button
  class={['round', 'cheerBtn', done && 'on']}
  data-cheer={workout.id}
  aria-label="{done ? 'Cheered' : 'Cheer'} {whose ? whose + ' ' : ''}{workout.label}"
  aria-pressed={done}
  disabled={done || sending}
  onclick={send}
>
  <HeartMark full={done} rising={justSent} />
</button>
