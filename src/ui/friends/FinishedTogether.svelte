<!-- You and a friend both finished the week: the two avatars slide together and light the flame, once. -->
<script lang="ts">
  import {weeksWith, type FriendView} from '../../app/friends.svelte.ts';
  import {plural} from '../../lib/format.ts';
  import {ICONS} from '../icons.ts';
  import {grow} from '../motion.ts';
  import {avatarInitial} from './avatar.ts';

  /** the friends who finished it too, most weeks together first: the first one is pictured */
  let {mine, others}: {mine: string; others: FriendView[]} = $props();
  const together = $derived(weeksWith(others[0].profile));
</script>

<section class="finishedTogether" id="finishedTogether" role="status" transition:grow={{duration: 340}}>
  <div class="meeting" aria-hidden="true">
    <svg class="lit" viewBox="0 0 24 24">
      <path d={ICONS.flame} />
      <path class="core" d={ICONS.flame} />
    </svg>
    <i class="spread"></i>
    <span class="avatar mine">{avatarInitial(mine)}</span>
    <span class="avatar theirs">{avatarInitial(others[0].name)}</span>
  </div>
  <p>
    <b>
      {others.length === 1
        ? `You and ${others[0].name} finished the week`
        : `You, ${others[0].name} and ${others.length === 2 ? others[1].name : `${others.length - 1} more`} finished the week`}
    </b>
    {#if others.length === 1 && together > 1}<span>{plural(together, 'week')} together</span>{/if}
  </p>
</section>
