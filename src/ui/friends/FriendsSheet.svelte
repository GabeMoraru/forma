<!-- Friends: the share switch, friend requests, this week's board (you and your friends by XP this week), adding friends
     by username, cheers, and your name and username. -->
<script lang="ts">
  import {onMount} from 'svelte';
  import {flip} from 'svelte/animate';
  import {saveCfg, store} from '../../model/store.svelte.ts';
  import {weekdayAndDayOfMonth, dateKey} from '../../lib/dates.ts';
  import {
    checkCheers,
    checkRequests,
    cheers,
    friends,
    loadFriends,
    markCheersSeen,
    myHandle,
    setShareName,
    setSharing,
    shareHandle,
    shareName,
    sharedProfile,
    sharing,
    streakOf,
    weekXpOf,
  } from '../../app/friends.svelte.ts';
  import {reducedMotion} from '../../lib/motion.ts';
  import Icon from '../Icon.svelte';
  import {grow, pulse, reveal, rise} from '../motion.ts';
  import Switch from '../parts/Switch.svelte';
  import {openFriend} from '../sheets/index.ts';
  import FindFriend from './FindFriend.svelte';
  import FriendRequests from './FriendRequests.svelte';
  import UsernameField from './UsernameField.svelte';

  let busy = $state(false);
  let editingHandle = $state(false);

  function load() {
    loadFriends();
    checkRequests();
    checkCheers().then(markCheersSeen);
  }
  onMount(() => {
    // opening Friends answers the "Train with friends" card on Today
    if (!store.cfg.share) {
      store.cfg.share = {name: shareName()};
      saveCfg();
    }
    if (sharing()) load();
  });
  async function toggle() {
    busy = true;
    const on = !sharing();
    if ((await setSharing(on)) && on) load();
    busy = false;
  }
  // you and your friends, by XP this week
  const board = $derived(
    [{uid: '', name: shareName(), profile: sharedProfile(), me: true}, ...friends.list.map((f) => ({...f, me: false}))]
      .map((entry) => ({...entry, xp: entry.me ? (entry.profile?.weekXp ?? 0) : weekXpOf(entry.profile)}))
      .sort((a, b) => b.xp - a.xp || +b.me - +a.me),
  );
  const initial = (name: string) => (name.trim()[0] || '?').toUpperCase();
  const flipTiming = () => ({duration: reducedMotion.matches ? 0 : 320});
</script>

{#snippet line(entry: (typeof board)[number], i: number)}
  <span class="rank" use:pulse={i}>{i + 1}</span>
  <span class="avatar" aria-hidden="true">{initial(entry.name)}</span>
  <span class="name">
    {entry.name}{#if entry.me}<em>&nbsp;(you)</em>{/if}
    <small>
      {entry.profile
        ? `Level ${entry.profile.level}` + (streakOf(entry.profile) ? ` · ${streakOf(entry.profile)}-week streak` : '')
        : entry.me
          ? ''
          : 'Not sharing right now'}
    </small>
  </span>
  <b class="weekXp" use:pulse={entry.xp}>{entry.xp.toLocaleString()}<small>XP</small></b>
{/snippet}

<Switch
  id="shareToggle"
  on={sharing()}
  disabled={busy}
  label="Share my progress"
  detail="Level, streak and workouts. Never weights or reps."
  onchange={toggle}
/>
{#if sharing()}
  <div class="friendsBody" transition:grow={{duration: 340}}>
    <FriendRequests />

    <h3 class="cueHead">This week</h3>
    <ol class="board" use:reveal>
      {#each board as entry, i (entry.uid)}
        <li animate:flip={flipTiming()} in:grow>
          {#if entry.me}
            <div class="row friendRow me" data-friend="me">{@render line(entry, i)}</div>
          {:else}
            <button class="row friendRow" data-friend={entry.uid} onclick={() => openFriend(entry.uid)}>
              {@render line(entry, i)}
            </button>
          {/if}
        </li>
      {/each}
    </ol>
    {#if !friends.list.length}
      {#if friends.failed && !friends.loading}
        <p class="note loadFailed">
          Couldn’t load friends.<button class="text" id="retryFriends" onclick={() => loadFriends()}>Try again</button>
        </p>
      {:else}
        <p class="note">{friends.loading ? 'Loading friends…' : 'No friends yet. Add one by username.'}</p>
      {/if}
    {/if}

    <h3 class="cueHead">Add friends</h3>
    {#if !myHandle()}
      <div class="handleSetup" id="handleSetup" out:grow={{duration: 260}}>
        <p class="setupLead"><b>Pick a username</b>Friends add you by it, and you add them by theirs.</p>
        <UsernameField id="newHandle" />
      </div>
    {:else}
      <div in:rise>
        {#if editingHandle}
          <div class="handleEdit" transition:grow={{duration: 260}}>
            <span class="handleLabel">
              Your username<button class="text" id="keepHandle" onclick={() => (editingHandle = false)}>Cancel</button>
            </span>
            <UsernameField id="editHandle" onsaved={() => (editingHandle = false)} />
          </div>
        {:else}
          <div class="myHandle" transition:grow={{duration: 260}}>
            <span class="name">Your username<b id="myHandle" use:pulse={myHandle()}>@{myHandle()}</b></span>
            <button class="text" id="changeHandle" onclick={() => (editingHandle = true)}>Change</button>
            <button class="round" id="shareHandle" aria-label="Share your username" onclick={shareHandle}>
              <Icon name="share" size={19} />
            </button>
          </div>
        {/if}
        <FindFriend />
      </div>
    {/if}

    {#if cheers.list.length}
      <h3 class="cueHead">Cheers</h3>
      <ul class="cheerList" use:reveal>
        {#each cheers.list.slice(0, 6) as c (c.from + c.session)}
          <li>
            <Icon name="heart" size={16} /><span><b>{c.name}</b> cheered your {c.label}</span><small>
              {weekdayAndDayOfMonth(dateKey(new Date(c.at)))}
            </small>
          </li>
        {/each}
      </ul>
    {/if}

    <h3 class="cueHead">You</h3>
    <label class="shareName">
      Name friends see
      <input
        id="shareName"
        maxlength="24"
        autocomplete="off"
        value={shareName()}
        onchange={(e) => setShareName(e.currentTarget.value)}
      />
    </label>
  </div>
{/if}
