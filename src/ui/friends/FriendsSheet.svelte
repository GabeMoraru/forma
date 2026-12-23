<!-- Friends: the share switch, friend requests, this week's board (you and your friends by XP this week), adding friends
     by username, cheers, and your username. -->
<script lang="ts">
  import '../../styles/friends.css';
  import {onMount} from 'svelte';
  import {flip} from 'svelte/animate';
  import {weekdayAndDayOfMonth, dateKey} from '../../lib/dates.ts';
  import {
    checkCheers,
    checkRequests,
    cheerName,
    cheers,
    friends,
    dismissShareOffer,
    loadFriends,
    markCheersSeen,
    myHandle,
    setSharing,
    shareHandle,
    sharedProfile,
    sharing,
    streakOf,
    weekXpOf,
  } from '../../app/friends.svelte.ts';
  import {reducedMotion} from '../../lib/motion.ts';
  import Icon from '../Icon.svelte';
  import {grow, popIn, pulse, reveal, rise} from '../motion.ts';
  import Switch from '../parts/Switch.svelte';
  import {openFriend} from '../sheets/index.ts';
  import FindFriend from './FindFriend.svelte';
  import {avatarInitial} from './avatar.ts';
  import FriendRequests from './FriendRequests.svelte';
  import UsernameField from './UsernameField.svelte';

  let busy = $state(false);
  let editingHandle = $state(false);
  // why the switch couldn't change, shown under it
  let sharingProblem = $state('');
  // the username was copied (no share sheet here): the share button shows a check for a moment
  let handleCopied = $state(false);

  function load() {
    loadFriends();
    // cheers are marked seen as soon as they are in, not after the requests' slower reads
    checkCheers().then(markCheersSeen);
    checkRequests();
  }
  onMount(() => {
    // opening Friends answers the "Train with friends" card on Today
    dismissShareOffer();
    if (sharing()) load();
  });
  async function toggle() {
    busy = true;
    const on = !sharing();
    sharingProblem = await setSharing(on);
    if (!sharingProblem && on) load();
    busy = false;
  }
  async function shareMyHandle() {
    if (!(await shareHandle())) return;
    handleCopied = true;
    setTimeout(() => (handleCopied = false), 1600);
  }
  // you and your friends, by XP this week; you are "You" until you pick a username
  const board = $derived(
    [
      {uid: '', name: myHandle() || 'You', profile: sharedProfile(), profileUnreadable: false, me: true},
      ...friends.list.map((f) => ({...f, me: false})),
    ]
      .map((entry) => ({...entry, xp: entry.me ? (entry.profile?.weekXp ?? 0) : weekXpOf(entry.profile)}))
      .sort((a, b) => b.xp - a.xp || +b.me - +a.me),
  );
  const flipTiming = () => ({duration: reducedMotion.matches ? 0 : 320});
</script>

{#snippet line(entry: (typeof board)[number], i: number)}
  <span class="rank" use:pulse={i}>{i + 1}</span>
  <span class="avatar" aria-hidden="true">{avatarInitial(entry.name)}</span>
  <span class="name">
    {entry.name}{#if entry.me && myHandle()}<em> (you)</em>{/if}
    <small>
      {entry.profile
        ? `Level ${entry.profile.level}` + (streakOf(entry.profile) ? ` · ${streakOf(entry.profile)}-week streak` : '')
        : entry.me
          ? ''
          : entry.profileUnreadable
            ? 'Couldn’t load'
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
{#if sharingProblem || (sharing() && friends.publishFailed)}
  <p class="note problem" id="sharingProblem" role="alert" transition:grow>
    {sharingProblem || 'Couldn’t update what friends see'}
  </p>
{/if}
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
        <p class="setupLead"><b>Pick a username</b>Friends see it and add you by it.</p>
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
            <button
              class="round"
              id="shareHandle"
              aria-label={handleCopied ? 'Copied' : 'Share your username'}
              onclick={shareMyHandle}
            >
              {#key handleCopied}<span class="iconSwap" in:popIn>
                  <Icon name={handleCopied ? 'check' : 'share'} size={19} />
                </span>{/key}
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
            <Icon name="heart" size={16} /><span><b>{cheerName(c)}</b> cheered your {c.label}</span><small>
              {weekdayAndDayOfMonth(dateKey(new Date(c.at)))}
            </small>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
{/if}
