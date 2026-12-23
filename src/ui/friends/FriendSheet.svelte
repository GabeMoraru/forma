<!-- One friend: their level, streak and week, recent workouts to cheer, and Remove. -->
<script lang="ts">
  import '../../styles/rewards.css';
  import '../../styles/progress.css';
  import '../../styles/friends.css';
  import {cheer, cheered, friends, removeFriend, sharedThisWeek, streakOf} from '../../app/friends.svelte.ts';
  import {weekdayAndDayOfMonth} from '../../lib/dates.ts';
  import {animate, EASE} from '../../lib/motion.ts';
  import {badges, levelStart} from '../../model/points.svelte.ts';
  import Icon from '../Icon.svelte';
  import {grow, reveal} from '../motion.ts';
  import XpBar from '../parts/XpBar.svelte';
  import {openFriends} from '../sheets/index.ts';

  let {uid}: {uid: string} = $props();
  const friend = $derived(friends.list.find((f) => f.uid === uid));
  const p = $derived(friend?.profile ?? null);
  const badgeNames = $derived(new Map(badges().map((b) => [b.id, b.name])));
  let sending = $state('');
  // the heart bursts on the workout just cheered
  let burst = $state('');
  let confirmRemove = $state(false);
  // why a cheer didn't go through (under that workout), or Remove (under the button)
  let cheerProblem = $state<{session: string; message: string} | null>(null);
  let removeProblem = $state('');

  async function send(session: string, label: string, button: HTMLElement) {
    sending = session;
    cheerProblem = null;
    const message = await cheer(uid, session, label);
    sending = '';
    if (message) {
      cheerProblem = {session, message};
      return;
    }
    burst = session;
    setTimeout(() => burst === session && (burst = ''), 900);
    animate(button, [{transform: 'scale(1)'}, {transform: 'scale(1.35)'}, {transform: 'none'}], {
      duration: 480,
      easing: EASE.spring,
    });
  }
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
    <div style="--i:1">
      <dt>This week</dt>
      <dd>{sharedThisWeek(p) ? p.week.done : 0}<small>/{sharedThisWeek(p) ? p.week.target : '–'}</small></dd>
    </div>
    <div style="--i:2">
      <dt>Best</dt>
      <dd>{p.best}<small>wk</small></dd>
    </div>
  </dl>
  {#if !p.recent.length}
    <p class="note">No workouts yet.</p>
  {:else}
    <h3 class="cueHead">Recent workouts</h3>
    <ul class="recentList" use:reveal>
      {#each p.recent as w (w.id)}
        {@const done = cheered(uid, w.id)}
        <li class="row">
          <span class="name">
            {w.label}
            <small>{weekdayAndDayOfMonth(w.date)} · {w.sets} sets{w.minutes ? ` · ${w.minutes} min` : ''}</small>
          </span>
          <button
            class={['round', 'cheerBtn', done && 'on']}
            data-cheer={w.id}
            aria-label={done ? 'Cheered' : 'Cheer ' + w.label}
            aria-pressed={done}
            disabled={done || sending === w.id}
            onclick={(e) => send(w.id, w.label, e.currentTarget)}
          >
            {#if burst === w.id}
              <i class="burst" aria-hidden="true" style="--at:0ms">
                {#each {length: 10}, k (k)}<i style="--a:{k * 36}deg"></i>{/each}
              </i>
            {/if}
            <Icon name="heart" size={20} />
          </button>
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
