<!-- What a finished workout earned, played once the sheet's stats are in: each line pops in and adds to the total, the
     level bar fills, then the one big thing it earned (a badge, else a level) is struck as a medal; other badges are
     chips. -->
<script lang="ts">
  import type {Action} from 'svelte/action';
  import {animate, EASE, reducedMotion} from '../../lib/motion.ts';
  import {levelOf, levelStart, type Badge, type SessionPoints} from '../../model/points.svelte.ts';
  import Icon from '../Icon.svelte';
  import {badgeLook, levelLook} from './medals.ts';
  import StrikeRow from './StrikeRow.svelte';
  import XpBar from './XpBar.svelte';

  let {
    earned,
    xpBefore,
    streak,
    newBadges,
    oneMoreFor,
    start = 1000,
    onspotlight,
  }: {
    earned: SessionPoints;
    xpBefore: number;
    streak: number;
    newBadges: Badge[];
    oneMoreFor: string;
    /** ms after the sheet opens that the first line lands */
    start?: number;
    onspotlight: (on: boolean) => void;
  } = $props();

  const STEP = 140,
    LEVEL_UP_MS = 1300;
  const levelBefore = $derived(levelOf(xpBefore));
  const xpAfter = $derived(xpBefore + earned.total);
  const levelAfter = $derived(levelOf(xpAfter));
  const leveled = $derived(levelAfter > levelBefore);
  const share = (xp: number, level: number) => (xp - levelStart(level)) / (levelStart(level + 1) - levelStart(level));
  const tallyEnd = $derived(start + earned.lines.length * STEP + 150);
  // the bar reaches the end of the old level just past halfway through its level-up fill
  const crossedAt = $derived(tallyEnd + LEVEL_UP_MS * 0.55);
  const settledAt = $derived(tallyEnd + (leveled ? LEVEL_UP_MS : 700));
  const weekReached = $derived(earned.lines.some((line) => line.label.startsWith('Week')));
  const HOT = /^(Week|Block|Streak)/;
  const medal = $derived(newBadges.at(0));

  // the old level shows until the bar crosses into the new one
  let crossed = $state(reducedMotion.matches);
  const shownLevel = $derived(crossed ? levelAfter : levelBefore);
  $effect(() => {
    if (!leveled || crossed) return;
    const timer = setTimeout(() => {
      crossed = true;
    }, crossedAt);
    return () => clearTimeout(timer);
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

<div class="xpGain" style="--i:4">
  <p class="xpHead">
    <b>+<span use:tally={earned.lines.map((line) => line.xp)}>{earned.total}</span> XP</b>
    <span class={['lvlChip', leveled && 'levelUp']} style="--at:{crossedAt}ms">
      {leveled && crossed ? 'Level up · ' + shownLevel : 'Level ' + shownLevel}
    </span>
  </p>
  <XpBar from={share(xpBefore, levelBefore)} to={share(xpAfter, levelAfter)} levelUp={leveled} delay={tallyEnd} />
  <ul class="xpChips">
    {#each earned.lines as line, i (line.label)}
      <li class={[HOT.test(line.label) && 'hot']} style="--at:{start + i * STEP}ms">
        {#if line.label.startsWith('Week')}<Icon name="flame" size={14} />{/if}<b>+{line.xp}</b>
        {line.label}
      </li>
    {/each}
    {#if weekReached && streak}
      <li class="reward streakUp" style="--at:{settledAt}ms"><Icon name="flame" size={14} /> {streak}-week streak</li>
    {/if}
    {#each newBadges.slice(1) as badge, i (badge.id)}
      <li class="reward badgeNew" style="--at:{settledAt + (i + 1) * 180}ms">
        <Icon name="star" size={14} />
        {badge.name}
      </li>
    {/each}
    {#if oneMoreFor}<li class="reward oneMore" style="--at:{settledAt + 180}ms">1 more for {oneMoreFor}</li>{/if}
  </ul>
  {#if medal}
    <StrikeRow
      look={badgeLook(medal)}
      name={medal.name}
      before="A new badge"
      kind="New badge"
      delay={settledAt}
      {onspotlight}
    />
  {:else if leveled}
    <StrikeRow
      look={levelLook(levelAfter)}
      name="Level {levelAfter}"
      before="Next level"
      kind="Level up"
      delay={crossedAt}
      {onspotlight}
    />
  {/if}
</div>
