<!-- Progress: level and streak, this week on the body, the next badge, recent weeks, medals and past blocks. Before the
     first workout only what is there to start with: the level, the week ahead and the first badge. -->
<script lang="ts">
  import {untrack} from 'svelte';
  import '../../styles/guide.css';
  import '../../styles/rewards.css';
  import '../../styles/progress.css';
  import {today} from '../../lib/clock.svelte.ts';
  import {add, monday, shortDate} from '../../lib/dates.ts';
  import {plural} from '../../lib/format.ts';
  import {MUSC} from '../../model/catalog.ts';
  import {muscleSets, weekMuscleSets} from '../../model/muscles.ts';
  import {
    badgesByFamily,
    nextBadge,
    points,
    STREAK_SAVER_WEEKS,
    weeks,
    type WeekResult,
  } from '../../model/points.svelte.ts';
  import {blockWorkouts, finishedBlocks} from '../../model/recap.ts';
  import {doneList, liveSession} from '../../model/store.svelte.ts';
  import type {MuscleGroup} from '../../model/types.ts';
  import Icon from '../Icon.svelte';
  import {pulse} from '../motion.ts';
  import ShortName from '../ShortName.svelte';
  import BodyMap from '../parts/BodyMap.svelte';
  import Medal from '../parts/Medal.svelte';
  import MedalCase from '../parts/MedalCase.svelte';
  import {badgeLook} from '../parts/medals.ts';
  import XpBar from '../parts/XpBar.svelte';
  import {canShare, friends, sharing, unseenCheers, waitingRequests} from '../../app/friends.svelte.ts';
  import {openFriends} from './friends.ts';
  import {openGuideSection} from './guide.ts';
  import {openBlockRecap, openProgress} from './progress.ts';

  const progress = $derived(points());
  const week = $derived(progress.week);
  const started = $derived(!!progress.workouts);

  // the body map: this week, or the last one while this one holds nothing (an off week)
  const thisMonday = $derived(monday(today()));
  const thisWeek = $derived(weekMuscleSets(thisMonday));
  const mapMonday = $derived(thisWeek.size ? thisMonday : add(thisMonday, -7));
  // the week the map shows, counted beside it
  const mapWeek = $derived(weeks().find((w) => w.monday === mapMonday) ?? week);
  const ofMuscle = $derived(thisWeek.size ? thisWeek : weekMuscleSets(mapMonday));
  const exercisesOf = $derived.by(() => {
    const live = liveSession(),
      sessions = [...doneList(), ...(live ? [live] : [])];
    return muscleSets(sessions.filter((s) => monday(s.date) === mapMonday));
  });
  const heat = $derived(
    Object.fromEntries([...ofMuscle].map(([muscle, {done, planned}]) => [muscle, planned ? done / planned : 0])),
  );
  const values = $derived(
    Object.fromEntries([...ofMuscle].map(([muscle, {done, planned}]) => [muscle, `${done}/${planned}`])),
  );

  // it opens on the muscle with the most sets so far
  let picked = $state<MuscleGroup | null>(
    untrack(
      () =>
        [...ofMuscle].reduce<[MuscleGroup | null, number]>(
          (most, [muscle, {done}]) => (done > most[1] ? [muscle, done] : most),
          [null, 0],
        )[0],
    ),
  );

  const next = $derived(nextBadge());
  const families = $derived(
    badgesByFamily().filter(({id, tiers}) => id !== 'company' || canShare() || tiers[0].earned),
  );
  const anyBadge = $derived(families.some(({tiers}) => tiers[0].earned));

  const recent = $derived(weeks().slice(-12));
  const RESULT: Record<WeekResult, string> = {
    hit: 'On target',
    held: 'Short by skips or time off',
    saved: 'Kept by a streak saver',
    missed: 'Missed',
    rest: 'Off week',
    open: 'This week',
  };
  // the key names only what the strip shows
  const KEY = [
    ['hit', 'On target'],
    ['held', 'Streak kept'],
    ['missed', 'Missed'],
  ] as const;
  const key = $derived(
    KEY.filter(([result]) => recent.some((w) => w.result === result || (result === 'held' && w.result === 'saved'))),
  );
  const pastBlocks = $derived(finishedBlocks());
  const back = () => openProgress('back');
</script>

{#snippet muscleDetails(muscle: MuscleGroup)}
  {@const sets = ofMuscle.get(muscle)}
  <div class="bodyDetails" aria-live="polite" use:pulse={muscle}>
    <b>{MUSC[muscle]}</b>
    {#if sets}
      <p><strong>{sets.done}</strong>/{sets.planned} sets</p>
      <ul>
        {#each exercisesOf.get(muscle)?.exercises ?? [] as [exercise, count] (exercise)}
          <li><ShortName ex={exercise} /> ×{count}</li>
        {/each}
      </ul>
    {:else}<p>Not planned</p>{/if}
  </div>
{/snippet}

<div class="lvlHero">
  <p class="lvlTitle">
    <span>Level</span><b>{progress.level}</b>
    {#if progress.streak}
      <span class="lvlStreak" id="streak">
        <Icon name="flame" size={20} /><b>{progress.streak}</b><span>-week streak</span>
      </span>
    {/if}
  </p>
  <XpBar to={(progress.xp - progress.from) / (progress.to - progress.from)} />
  <p class="lvlTo">
    <span>{(progress.to - progress.xp).toLocaleString()} XP to Level {progress.level + 1}</span>
    {#if week.multiplier > 1}<span id="streakBonus">Streak bonus ×{week.multiplier.toFixed(1)}</span>{/if}
  </p>
  {#if progress.saver}<p class="note" id="streakSaver">1 streak saver ready for a short week.</p>
  {:else if progress.best > progress.streak && progress.best >= STREAK_SAVER_WEEKS}
    <p class="note">Best streak: {progress.best} weeks</p>
  {/if}
</div>

<div class="weekHead">
  <h3 class="cueHead">{mapMonday === thisMonday ? 'This week' : 'Last week'}</h3>
  {#if mapWeek.excused}
    <span class="weekPips" aria-hidden="true">
      {#each {length: mapWeek.target}, k (k)}<i class={[k < mapWeek.done && 'on']}></i>{/each}
    </span>
    <span class="weekNote" data-result={mapWeek.result}>
      {mapWeek.done} of {mapWeek.target} workouts{mapWeek.result === 'held' && progress.streak ? ' · streak kept' : ''}
    </span>
  {:else}<span class="weekNote">Off week</span>{/if}
</div>
<BodyMap bind:picked {heat} {values} details={muscleDetails} />

{#if next}
  <div class="nextBadge" id="nextBadge">
    <Medal look={badgeLook(next.badge)} size={56} />
    <span class="name">
      <small>Next badge</small>{next.badge.name}
      <span class="badgeProgress">
        <XpBar to={next.count / next.badge.need} label="To {next.badge.name}" />
        <small>{next.count} of {next.badge.need}</small>
      </span>
    </span>
  </div>
{/if}

{#if canShare()}
  <button class="row friendsLink" id="friendsLink" onclick={() => openFriends('forward', back)}>
    <span class="guideNum" aria-hidden="true"><Icon name="friends" size={17} /></span>
    <span class="name">
      Friends<small>
        {waitingRequests()
          ? plural(waitingRequests(), 'friend request')
          : unseenCheers()
            ? plural(unseenCheers(), 'new cheer')
            : sharing()
              ? friends.loaded
                ? plural(friends.list.length, 'friend') + ' · this week’s board'
                : 'This week’s board, friends and cheers'
              : 'Share your progress with friends'}
      </small>
    </span>
    {#if waitingRequests() || unseenCheers()}<i class="newDot" aria-label="News from friends"></i>{/if}
    <Icon name="right" size={17} />
  </button>
{/if}

{#if recent.length > 1}
  <h3 class="cueHead">Recent weeks</h3>
  <ol class="weekStrip" aria-label="Recent weeks">
    {#each recent as w, i (w.monday)}
      <li data-result={w.result} style="--i:{i}" aria-label="Week of {shortDate(w.monday)}: {RESULT[w.result]}"></li>
    {/each}
  </ol>
  <p class="note stripKey" aria-hidden="true">
    {#each key as [result, text] (result)}<span data-result={result}></span>{text}{/each}
  </p>
{/if}

{#if started && anyBadge}
  <h3 class="cueHead" id="badgesHead">Badges</h3>
  <MedalCase {families} />
{/if}

{#if pastBlocks.length}
  <h3 class="cueHead">Past blocks</h3>
  {#each pastBlocks as block (block.id)}
    <button class="row pastBlock" data-block={block.id} onclick={() => openBlockRecap(block.id, back)}>
      <span class="name">{block.name}<small>{plural(blockWorkouts(block), 'workout')}</small></span><Icon
        name="right"
        size={17}
      />
    </button>
  {/each}
{/if}
<button class="row guideNext" id="pointsHow" onclick={() => openGuideSection('points', 'forward', back)}>
  <span class="name"><small>Guide</small>How points work</span>
  <Icon name="right" size={17} />
</button>
