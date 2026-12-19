<!-- What a finished workout earned, played as a reward once the sheet's stats are in: each line pops in and adds to the
     total, the level bar fills (a level-up fills it, bursts and starts the next level), then the streak and new badges. -->
<script lang="ts">
  import type {Action} from 'svelte/action';
  import {animate, EASE, reducedMotion} from '../../lib/motion.ts';
  import {levelOf, levelStart, type SessionPoints} from '../../model/points.svelte.ts';
  import Icon from '../Icon.svelte';
  import XpBar from './XpBar.svelte';

  let {
    earned,
    xpBefore,
    streak,
    newBadges,
  }: {earned: SessionPoints; xpBefore: number; streak: number; newBadges: string[]} = $props();

  // ms after the sheet opens: the stats above finish arriving at about 1 s
  const START = 1000,
    STEP = 160,
    LEVEL_UP_MS = 1300;
  const levelBefore = $derived(levelOf(xpBefore));
  const xpAfter = $derived(xpBefore + earned.total);
  const levelAfter = $derived(levelOf(xpAfter));
  const leveled = $derived(levelAfter > levelBefore);
  const share = (xp: number, level: number) => (xp - levelStart(level)) / (levelStart(level + 1) - levelStart(level));
  const tallyEnd = $derived(START + earned.lines.length * STEP + 150);
  // the bar reaches the end of the old level just past halfway through its level-up fill
  const burstAt = $derived(tallyEnd + LEVEL_UP_MS * 0.56);
  const settledAt = $derived(tallyEnd + (leveled ? LEVEL_UP_MS : 800));
  const weekReached = $derived(earned.lines.some((line) => line.label.startsWith('Week')));
  const HOT = /^(Week|Block|Streak)/;

  // the old level shows until the bar crosses into the new one
  let crossed = $state(reducedMotion.matches);
  const shownLevel = $derived(crossed ? levelAfter : levelBefore);
  $effect(() => {
    if (!leveled || crossed) return;
    const timer = setTimeout(() => {
      crossed = true;
    }, burstAt);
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
        START + i * STEP + 120,
      ),
    );
    return {destroy: () => timers.forEach(clearTimeout)};
  };
</script>

<div class="xpGain" style="--i:4">
  {#if leveled}
    <!-- the level-up headline lands over the card as the bar crosses into the new level, then clears -->
    <p class="levelBanner" style="--at:{burstAt}ms" aria-hidden="true">
      <i class="burst big">
        {#each {length: 18}, k (k)}<i style="--a:{k * 20}deg"></i>{/each}
      </i>
      <span>Level up</span><b>{levelAfter}</b>
    </p>
  {/if}
  <p class="xpHead">
    <b>+<span use:tally={earned.lines.map((line) => line.xp)}>{earned.total}</span> XP</b>
    <span class={['lvlChip', leveled && 'levelUp']} style="--at:{burstAt}ms">
      {#if leveled}
        <i class="burst" aria-hidden="true">
          {#each {length: 12}, k (k)}<i style="--a:{k * 30}deg"></i>{/each}
        </i>
      {/if}
      {leveled && crossed ? 'Level up · ' + shownLevel : 'Level ' + shownLevel}
    </span>
  </p>
  <XpBar
    from={leveled ? share(xpBefore, levelBefore) : share(xpBefore, levelAfter)}
    to={share(xpAfter, levelAfter)}
    levelUp={leveled}
    delay={tallyEnd}
  />
  <ul class="xpChips">
    {#each earned.lines as line, i (line.label)}
      <li class={[HOT.test(line.label) && 'hot']} style="--at:{START + i * STEP}ms">
        {#if line.label.startsWith('Week')}<Icon name="flame" size={14} />{/if}<b>+{line.xp}</b>
        {line.label}
      </li>
    {/each}
    {#if weekReached && streak}
      <li class="reward streakUp" style="--at:{settledAt}ms"><Icon name="flame" size={14} /> {streak}-week streak</li>
    {/if}
    {#each newBadges as badge, i (badge)}
      <li class="reward badgeNew" style="--at:{settledAt + (i + 1) * 220}ms"><Icon name="star" size={14} /> {badge}</li>
    {/each}
  </ul>
</div>
