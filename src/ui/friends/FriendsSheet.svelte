<!-- Friends: the share switch, friend requests, this week's board (you and your friends, each by their own target), adding
     friends by username, cheers, and your username. With no friends yet, an invitation stands where the board will. -->
<script lang="ts">
  import '../../styles/friends.css';
  import {onDestroy, onMount} from 'svelte';
  import {flip} from 'svelte/animate';
  import {today} from '../../lib/clock.svelte.ts';
  import {weekdayAndDayOfMonth, dateKey, monday} from '../../lib/dates.ts';
  import {plural} from '../../lib/format.ts';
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
    sendInvitation,
    setSharing,
    sharedProfile,
    sharing,
    takeFinishedTogether,
    weeksWith,
    workoutToCheer,
    type FriendView,
  } from '../../app/friends.svelte.ts';
  import {rankBoard} from '../../app/friendsWeek.ts';
  import {reducedMotion} from '../../lib/motion.ts';
  import Icon from '../Icon.svelte';
  import {grow, popIn, pulse, reveal, rise} from '../motion.ts';
  import Switch from '../parts/Switch.svelte';
  import {openFriend} from '../sheets/index.ts';
  import CheerButton from './CheerButton.svelte';
  import FindFriend from './FindFriend.svelte';
  import {avatarInitial} from './avatar.ts';
  import FinishedTogether from './FinishedTogether.svelte';
  import FriendRequests from './FriendRequests.svelte';
  import UsernameField from './UsernameField.svelte';

  let busy = $state(false);
  let editingHandle = $state(false);
  // why the switch couldn't change, shown under it
  let sharingProblem = $state('');
  // the invitation was copied (no share sheet here): its button shows a check for a moment
  let invitationCopied = $state(false);
  let inviteProblem = $state('');
  // why a cheer from the board didn't go through, under that friend
  let cheerProblem = $state<{uid: string; message: string} | null>(null);
  // friends who finished the week like you did, not told yet
  let finishedWith = $state<FriendView[]>([]);
  const alone = $derived(friends.loaded && !friends.list.length);
  let closed = false;
  onDestroy(() => (closed = true));

  function load() {
    loadFriends().then(() => {
      if (!closed && !finishedWith.length) finishedWith = takeFinishedTogether();
    });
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
  async function invite() {
    const sent = await sendInvitation();
    inviteProblem = typeof sent === 'object' ? sent.problem : '';
    if (sent !== 'copied') return;
    invitationCopied = true;
    setTimeout(() => (invitationCopied = false), 1600);
  }
  // you and your friends, each by their own target; you are "You" until you pick a username
  const board = $derived(
    rankBoard(
      [
        {uid: '', name: myHandle() || 'You', profile: sharedProfile(), profileUnreadable: false, me: true},
        ...friends.list.map((f) => ({...f, me: false})),
      ],
      monday(today()),
    ),
  );
  const flipTiming = () => ({duration: reducedMotion.matches ? 0 : 320});
</script>

{#snippet line(entry: (typeof board)[number])}
  {@const {profile, standing} = entry}
  {@const together = entry.me ? 0 : weeksWith(profile)}
  {@const onTarget = entry.shareDone === 1}
  <span class={['rank', onTarget && 'won']} use:pulse={entry.place}>{entry.place ?? ''}</span>
  <span class="avatar" aria-hidden="true">{avatarInitial(entry.name)}</span>
  <span class="name">
    {entry.name}{#if entry.me && myHandle()}<em> (you)</em>{/if}
    {#if profile && (standing === 'started' || standing === 'notStarted')}
      <small class={['weekDone', onTarget && 'won']} use:pulse={profile.week.done}>
        <span class="weekPips" aria-hidden="true">
          {#each {length: profile.week.target}, k (k)}<i class={[k < profile.week.done && 'on']}></i>{/each}
        </span>
        {onTarget ? 'On target' : `${profile.week.done} of ${profile.week.target}`}
      </small>
    {:else}
      <small>
        {entry.profileUnreadable
          ? 'Couldn’t load'
          : {resting: 'Resting this week', noNews: 'Nothing new this week', notSharing: 'Not sharing right now'}[
              standing as 'resting' | 'noNews' | 'notSharing'
            ]}
      </small>
    {/if}
    {#if together}<small class="together">
        <Icon name="flame" size={13} />{plural(together, 'week')} together
      </small>{/if}
  </span>
{/snippet}

<Switch
  id="shareToggle"
  on={sharing()}
  disabled={busy}
  label="Share my progress"
  detail="Friends see your level, streak, weeks and workouts. Never weights or reps."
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

    {#if finishedWith.length}<FinishedTogether mine={myHandle() || 'You'} others={finishedWith} />{/if}
    {#if friends.list.length}
      <div in:grow>
        <h3 class="cueHead">This week</h3>
        <p class="note boardNote">Everyone by their own target.</p>
        <ol class="board" use:reveal>
          {#each board as entry (entry.uid)}
            {@const workout = entry.me ? undefined : workoutToCheer(entry.profile)}
            <li animate:flip={flipTiming()} in:grow>
              <div class="boardLine">
                {#if entry.me}
                  <div class="row friendRow me" data-friend="me">{@render line(entry)}</div>
                {:else}
                  <button class="row friendRow" data-friend={entry.uid} onclick={() => openFriend(entry.uid)}>
                    {@render line(entry)}
                  </button>
                {/if}
                {#if workout}
                  <CheerButton
                    uid={entry.uid}
                    {workout}
                    whose="{entry.name}’s"
                    onanswer={(message) => (cheerProblem = message ? {uid: entry.uid, message} : null)}
                  />
                {/if}
              </div>
              {#if cheerProblem?.uid === entry.uid}
                <p class="note problem" id="cheerProblem" role="alert" transition:grow={{duration: 220}}>
                  {cheerProblem.message}
                </p>
              {/if}
            </li>
          {/each}
        </ol>
      </div>
    {:else if friends.failed && !friends.loading}
      <p class="note loadFailed" transition:grow>
        Couldn’t load friends.<button class="text" id="retryFriends" onclick={load}>Try again</button>
      </p>
    {:else if !friends.loaded}
      <p class="note" transition:grow>Loading friends…</p>
    {:else if myHandle()}
      <section class="invite" id="invite" transition:grow>
        <div class="invitePair" aria-hidden="true">
          <span class="avatar mine">{avatarInitial(myHandle())}</span>
          <span class="avatar open"><Icon name="plus" size={20} /></span>
        </div>
        <h3>Train with a friend</h3>
        <p>See each other’s week and cheer every workout.</p>
        <button class="primary" id="sendInvite" onclick={invite}>
          {#key invitationCopied}<span class="inviteLabel" in:popIn>
              <Icon name={invitationCopied ? 'check' : 'share'} size={19} />{invitationCopied
                ? 'Invitation copied'
                : 'Invite a friend'}
            </span>{/key}
        </button>
        {#if inviteProblem}
          <p class="note problem" id="inviteProblem" role="alert" transition:grow>{inviteProblem}</p>
        {/if}
      </section>
    {/if}

    <h3 class="cueHead">{myHandle() && alone ? 'Add by username' : 'Add friends'}</h3>
    {#if !myHandle()}
      <div class="handleSetup" id="handleSetup" out:grow={{duration: 260}}>
        <p class="setupLead"><b>Pick a username</b>Friends see it and add you by it.</p>
        <UsernameField id="newHandle" />
      </div>
    {:else}
      <div in:rise>
        <FindFriend />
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
            {#if !alone}
              <button
                class="round"
                id="shareHandle"
                aria-label={invitationCopied ? 'Invitation copied' : 'Invite a friend'}
                onclick={invite}
              >
                {#key invitationCopied}<span class="iconSwap" in:popIn>
                    <Icon name={invitationCopied ? 'check' : 'share'} size={19} />
                  </span>{/key}
              </button>
            {/if}
          </div>
        {/if}
        {#if inviteProblem && !alone}
          <p class="note problem" id="inviteProblem" role="alert" transition:grow>{inviteProblem}</p>
        {/if}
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
