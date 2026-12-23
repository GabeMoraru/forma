<!-- Progress: level and XP, the streak, this week against its target, recent weeks and badges. -->
<script lang="ts">
  import '../../styles/guide.css';
  import '../../styles/progress.css';
  import {today} from '../../lib/clock.svelte.ts';
  import {add, dow, monday, WEEKDAY_LETTERS} from '../../lib/dates.ts';
  import {badges, points, weeks, type WeekResult} from '../../model/points.svelte.ts';
  import {dayStatus, type DayStatusKind} from '../../model/schedule.svelte.ts';
  import Icon from '../Icon.svelte';
  import {reveal} from '../motion.ts';
  import XpBar from '../parts/XpBar.svelte';
  import {canShare, friends, sharing, unseenCheers, waitingRequests} from '../../app/friends.svelte.ts';
  import {openFriends, openGuideSection, openProgress} from './index.ts';

  const progress = $derived(points());
  const week = $derived(progress.week);
  // each day of this week: trained, planned, skipped (No lift), deload, or nothing (model/schedule.svelte.ts `dayStatus`)
  const STATE: Record<DayStatusKind, string> = {
    done: 'done',
    workout: 'plan',
    missed: 'rest',
    break: 'dead',
    skipped: 'skip',
    deload: 'dead',
    liftDay: 'rest',
    rest: 'rest',
  };
  const days = $derived.by(() => {
    const m = monday(today());
    return [0, 1, 2, 3, 4, 5, 6].map((i) => {
      const d = add(m, i),
        {kind} = dayStatus(d),
        // a workout still open from an earlier day is not a plan for that day
        state = kind === 'workout' && d < today() ? 'rest' : STATE[kind];
      return {d, letter: WEEKDAY_LETTERS[dow(d)], state, isToday: d === today()};
    });
  });
  const weekText = $derived(
    !week.excused
      ? 'No target this week. Rest up.'
      : week.result === 'hit'
        ? `Target reached: ${week.done} of ${week.target}`
        : `${week.done} of ${week.target} done.` +
          (progress.streak && week.excused < week.target
            ? week.result === 'held'
              ? ' Streak kept.'
              : ` Your streak needs ${week.excused}.`
            : ''),
  );
  const recent = $derived(weeks().slice(-12));
  const RESULT: Record<WeekResult, string> = {
    hit: 'On target',
    held: 'Short by skips or time off',
    saved: 'Kept by a streak saver',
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
    <dd>×{week.multiplier.toFixed(1)}</dd>
  </div>
  <div style="--i:2">
    <dt>Best</dt>
    <dd>{progress.best}<small>wk</small></dd>
  </div>
</dl>
{#if progress.saver}<p class="note" id="streakSaver">1 streak saver ready: it covers one short week.</p>{/if}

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
    <span data-result="hit"></span>On target <span data-result="held"></span>Skips, time off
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
