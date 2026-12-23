<!-- One friend: their level, streak, week and weeks with you, recent workouts to cheer, and Remove. -->
<script lang="ts">
  import '../../styles/rewards.css';
  import '../../styles/progress.css';
  import '../../styles/friends.css';
  import {friends, removeFriend, sharedThisWeek, streakOf, weeksWith} from '../../app/friends.svelte.ts';
  import {weekdayAndDayOfMonth} from '../../lib/dates.ts';
  import {badges, levelStart} from '../../model/points.svelte.ts';
  import Icon from '../Icon.svelte';
  import {grow, reveal} from '../motion.ts';
  import XpBar from '../parts/XpBar.svelte';
  import {openFriends} from '../sheets/index.ts';
  import CheerButton from './CheerButton.svelte';

  let {uid}: {uid: string} = $props();
  const friend = $derived(friends.list.find((f) => f.uid === uid));
  const p = $derived(friend?.profile ?? null);
  const together = $derived(weeksWith(p));
  const thisWeek = $derived(sharedThisWeek(p) ? p?.week : undefined);
  const badgeNames = $derived(new Map(badges().map((b) => [b.id, b.name])));
  let confirmRemove = $state(false);
  // why a cheer didn't go through (under that workout), or Remove (under the button)
  let cheerProblem = $state<{session: string; message: string} | null>(null);
  let removeProblem = $state('');

  async function remove() {
    if (!confirmRemove) {
      confirmRemove = true;
      return;
    }
    removeProblem = await removeFriend(uid);
    // back on Friends, their row has folded away
    if (!removeProblem) openFriends('back');
  }
</script>

{#if p}
  <div class="lvlHero">
    <p class="lvlTitle"><span>Level</span><b>{p.level}</b></p>
    <XpBar to={(p.xp - levelStart(p.level)) / (levelStart(p.level + 1) - levelStart(p.level))} />
    <p class="lvlTo">{p.xp.toLocaleString()} XP</p>
  </div>
  <dl class="finishStats ptStats">
    <div style="--i:0" class={[streakOf(p) && 'won']}>
      <dt>Streak</dt>
      <dd>{streakOf(p)}<small>wk</small></dd>
    </div>
    <div style="--i:1" class={[thisWeek?.target && thisWeek.done >= thisWeek.target && 'won']}>
      <dt>This week</dt>
      <dd>
        {#if !thisWeek}–{:else if thisWeek.target}{thisWeek.done}<small>/{thisWeek.target}</small>{:else}Rest{/if}
      </dd>
    </div>
    <div style="--i:2">
      <dt>{together ? 'Together' : 'Best'}</dt>
      <dd>{together || p.best}<small>wk</small></dd>
    </div>
  </dl>
  {#if !p.recent.length}
    <p class="note">No workouts yet.</p>
  {:else}
    <h3 class="cueHead">Recent workouts</h3>
    <ul class="recentList" use:reveal>
      {#each p.recent as w (w.id)}
        <li class="row">
          <span class="name">
            {w.label}
            <small>{weekdayAndDayOfMonth(w.date)} · {w.sets} sets{w.minutes ? ` · ${w.minutes} min` : ''}</small>
          </span>
          <CheerButton
            {uid}
            workout={w}
            onanswer={(message) => (cheerProblem = message ? {session: w.id, message} : null)}
          />
        </li>
        {#if cheerProblem?.session === w.id}
          <li class="note problem" id="cheerProblem" role="alert" transition:grow={{duration: 220}}>
            {cheerProblem.message}
          </li>
        {/if}
      {/each}
    </ul>
  {/if}
  {#if p.badges.length}
    <h3 class="cueHead">Badges</h3>
    <p class="badgeChips">
      {#each p.badges as id (id)}<span><Icon name="star" size={13} />{badgeNames.get(id) ?? id}</span>{/each}
    </p>
  {/if}
{:else}
  <p class="note">
    {friend?.profileUnreadable
      ? 'Couldn’t load their progress.'
      : `${friend?.name || 'Your friend'} isn’t sharing right now.`}
  </p>
{/if}
<button class={['text', 'removeFriend', confirmRemove && 'armed']} id="removeFriend" onclick={remove}>
  {confirmRemove ? 'Tap again to remove' : 'Remove friend'}
</button>
{#if removeProblem}
  <p class="note problem removeProblem" id="removeProblem" role="alert" transition:grow={{duration: 220}}>
    {removeProblem}
  </p>
{/if}
