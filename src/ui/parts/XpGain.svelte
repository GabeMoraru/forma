<!-- What a finished workout earned, played once the sheet's stats are in: each line pops in and adds to the total, the
     level bar fills. The first new badge is struck as a medal above (StrikeRow.svelte); the others are chips. -->
<script lang="ts">
  import type {Action} from 'svelte/action';
  import {animate, EASE, reducedMotion} from '../../lib/motion.ts';
  import {levelOf, levelStart, type Badge, type SessionPoints} from '../../model/points.svelte.ts';
  import Icon from '../Icon.svelte';
  import XpBar, {crossingAt, LEVEL_UP_MS} from './XpBar.svelte';

  let {
    earned,
    xpBefore,
    streak,
    newBadges,
    oneMoreFor,
    start,
    medalFollows,
    onfilled,
  }: {
    earned: SessionPoints;
    xpBefore: number;
    streak: number;
    newBadges: Badge[];
    oneMoreFor: string;
    /** ms after the sheet opens that the first line lands */
    start: number;
    /** a medal is struck next: nothing else gleams then */
    medalFollows: boolean;
    /** the bar has filled (or crossed into a new level): time for the medal */
    onfilled: () => void;
  } = $props();

  const STEP = 140;
  const levelBefore = $derived(levelOf(xpBefore));
  const xpAfter = $derived(xpBefore + earned.total);
  const levelAfter = $derived(levelOf(xpAfter));
  const leveled = $derived(levelAfter > levelBefore);
  const share = (xp: number, level: number) => (xp - levelStart(level)) / (levelStart(level + 1) - levelStart(level));
  const tallyEnd = $derived(start + earned.lines.length * STEP + 150);
  const crossedAt = $derived(tallyEnd + LEVEL_UP_MS * crossingAt(share(xpBefore, levelBefore)));
  const settledAt = $derived(tallyEnd + (leveled ? LEVEL_UP_MS : 700));
  const weekReached = $derived(earned.lines.some((line) => line.label.startsWith('Week')));
  // the first is the medal; one an XP line already names (a block done) is not said twice
  const otherBadges = $derived(
    newBadges.slice(1).filter(({name}) => !earned.lines.some((line) => line.label === name)),
  );
  const HOT = /^(Week|Block|Streak)/;

  // the old level shows until the bar crosses into the new one
  let crossed = $state(reducedMotion.matches);
  const shownLevel = $derived(crossed ? levelAfter : levelBefore);
  $effect(() => {
    const crossing = setTimeout(() => (crossed = true), crossedAt),
      filled = setTimeout(onfilled, newBadges.length ? settledAt : crossedAt);
    return () => {
      clearTimeout(crossing);
      clearTimeout(filled);
    };
  });

  // the total steps up as each line lands
  const tally: Action<HTMLElement, number[]> = (element, amounts) => {
    if (reducedMotion.matches) return;
    let sum = 0;
    element.textContent = '0';
    const timers = amounts.map((xp, i) =>
      setTimeout(
        () => {
          sum += xp;
          element.textContent = sum.toLocaleString();
          animate(element.parentElement, [{transform: 'scale(1.12)'}, {transform: 'none'}], {
            duration: 260,
            easing: EASE.spring,
          });
        },
        start + i * STEP + 120,
      ),
    );
    return {destroy: () => timers.forEach(clearTimeout)};
  };
</script>

<div class={['xpGain', medalFollows && 'medalFollows']} style="--i:4">
  <p class="xpHead">
    <b>+<span use:tally={earned.lines.map((line) => line.xp)}>{earned.total}</span> XP</b>
    <span class={['lvlChip', leveled && crossed && 'levelUp']}>
      {leveled && crossed ? 'Level up · ' + shownLevel : 'Level ' + shownLevel}
    </span>
  </p>
  <XpBar
    from={share(xpBefore, levelBefore)}
    to={share(xpAfter, levelAfter)}
    levelUp={leveled}
    delay={tallyEnd}
    shines={!medalFollows}
  />
  <ul class="xpChips">
    {#each earned.lines as line, i (line.label)}
      <li class={[HOT.test(line.label) && 'hot']} style="--at:{start + i * STEP}ms">
        {#if line.label.startsWith('Week')}<Icon name="flame" size={14} />{/if}<b>+{line.xp}</b>
        {line.label}
      </li>
    {/each}
    {#if weekReached && streak && !newBadges.some(({family}) => family === 'streak')}
      <li class="reward streakUp" style="--at:{settledAt}ms"><Icon name="flame" size={14} /> {streak}-week streak</li>
    {/if}
    {#each otherBadges as badge, i (badge.id)}
      <li class="reward badgeNew" style="--at:{settledAt + (i + 1) * 180}ms">
        <Icon name="star" size={14} />
        {badge.name}
      </li>
    {/each}
    {#if oneMoreFor}<li class="reward oneMore" style="--at:{settledAt + 180}ms">1 more for {oneMoreFor}</li>{/if}
  </ul>
</div>
