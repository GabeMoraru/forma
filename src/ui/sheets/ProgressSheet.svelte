<!-- Progress: level and XP, the streak, this week against its target, recent weeks and badges. -->
<script lang="ts">
  import {today} from '../../lib/clock.svelte.ts';
  import {add, dow, monday} from '../../lib/dates.ts';
  import {badges, isDeadDay, points, weeks, type WeekResult} from '../../model/points.svelte.ts';
  import {plan} from '../../model/schedule.svelte.ts';
  import {doneList, store} from '../../model/store.svelte.ts';
  import Icon from '../Icon.svelte';
  import {reveal} from '../motion.ts';
  import XpBar from '../parts/XpBar.svelte';
  import {canShare, friends, sharing, unseenCheers, waitingRequests} from '../../app/friends.svelte.ts';
  import {openFriends, openGuideSection, openProgress} from './index.ts';

  const progress = $derived(points());
  const week = $derived(progress.week);
  const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  // each day of this week: trained, planned, skipped (No lift), deload, or nothing
  const days = $derived.by(() => {
    const m = monday(today()),
      trained = new Set(doneList().map((s) => s.date)),
      planned = new Set(plan(8).map((s) => s.date));
    return [0, 1, 2, 3, 4, 5, 6].map((i) => {
      const d = add(m, i);
      const state = trained.has(d)
        ? 'done'
        : planned.has(d) && d >= today()
          ? 'plan'
          : store.cfg.skip[d]
            ? 'skip'
            : isDeadDay(d)
              ? 'dead'
              : 'rest';
      return {d, letter: LETTERS[dow(d)], state, isToday: d === today()};
    });
  });
  const weekText = $derived(
    week.result === 'rest'
      ? 'No target this week. Rest up.'
      : week.result === 'hit'
        ? `Target reached: ${week.done} of ${week.target}`
        : `${week.done} of ${week.target} done`,
  );
  const recent = $derived(weeks().slice(-12));
  const RESULT: Record<WeekResult, string> = {
    hit: 'On target',
    held: 'Short by announced skips',
    missed: 'Missed',
    rest: 'No target',
    open: 'This week',
  };
</script>

<div class="lvlHero">
  <p class="lvlTitle"><span>Level</span><b>{progress.level}</b></p>
  <XpBar to={(progress.xp - progress.from) / (progress.to - progress.from)} />
  <p class="lvlTo">
    {progress.xp.toLocaleString()} XP · {(progress.to - progress.xp).toLocaleString()} to Level {progress.level + 1}
  </p>
</div>
<dl class="finishStats ptStats">
  <div style="--i:0" class={[progress.streak && 'won']}>
    <dt>Streak</dt>
    <dd>{progress.streak}<small>wk</small></dd>
  </div>
  <div style="--i:1">
    <dt>Bonus</dt>
    <dd>×{progress.multiplier.toFixed(1)}</dd>
  </div>
  <div style="--i:2">
    <dt>Best</dt>
    <dd>{progress.best}<small>wk</small></dd>
  </div>
</dl>

{#if canShare()}
  <button class="row friendsLink" id="friendsLink" onclick={() => openFriends('forward', () => openProgress('back'))}>
    <span class="guideNum" aria-hidden="true"><Icon name="friends" size={17} /></span>
    <span class="name">
      Friends<small>
        {waitingRequests()
          ? waitingRequests() + (waitingRequests() === 1 ? ' friend request' : ' friend requests')
          : unseenCheers()
            ? unseenCheers() + (unseenCheers() === 1 ? ' new cheer' : ' new cheers')
            : sharing()
              ? friends.loaded
                ? friends.list.length + (friends.list.length === 1 ? ' friend' : ' friends') + ' · this week’s board'
                : 'This week’s board, friends and cheers'
              : 'Share your progress with friends'}
      </small>
    </span>
    {#if waitingRequests() || unseenCheers()}<i class="newDot" aria-label="News from friends"></i>{/if}
    <Icon name="right" size={17} />
  </button>
{/if}

<h3 class="cueHead">This week</h3>
<ol class="weekDays" aria-label="This week">
  {#each days as day, i (day.d)}
    <li data-state={day.state} data-today={day.isToday || undefined} style="--i:{i}" aria-label="{day.d}: {day.state}">
      <i>
        {#if day.state === 'done'}<Icon name="check" size={15} />{:else if day.state === 'skip'}<Icon
            name="close"
            size={13}
          />{/if}
      </i>{day.letter}
    </li>
  {/each}
</ol>
<p class="note weekNote" data-result={week.result}>{weekText}</p>

{#if recent.length > 1}
  <h3 class="cueHead">Recent weeks</h3>
  <ol class="weekStrip" aria-label="Recent weeks">
    {#each recent as w, i (w.monday)}
      <li
        data-result={w.result}
        style="--i:{i}"
        title={RESULT[w.result]}
        aria-label="{w.monday}: {RESULT[w.result]}"
      ></li>
    {/each}
  </ol>
  <p class="note stripKey">
    <span data-result="hit"></span>On target <span data-result="held"></span>Skips announced
    <span data-result="missed"></span>Missed
  </p>
{/if}

<h3 class="cueHead">Badges</h3>
<ul class="badges" use:reveal>
  {#each badges() as badge (badge.id)}
    <li class={[badge.earned && 'earned']} data-badge={badge.id}>
      <i><Icon name={badge.earned ? 'check' : 'lock'} size={16} /></i>
      <b>{badge.name}</b>
      {#if !badge.earned && badge.hint}<small>{badge.hint}</small>{/if}
    </li>
  {/each}
</ul>
<button
  class="row guideNext"
  id="pointsHow"
  onclick={() => openGuideSection('points', 'forward', () => openProgress('back'))}
>
  <span class="name"><small>Guide</small>How points work</span>
  <Icon name="right" size={17} />
</button>
