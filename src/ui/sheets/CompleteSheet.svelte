<!-- A finished workout, as one sequence: the muscles it trained ignite while its numbers count up, its bests roll over
     the old ones, XP fills the level, then at most one medal is struck. Done works from the first frame. -->
<script lang="ts">
  import '../../styles/rewards.css';
  import type {FinishedWorkout} from '../../app/session.ts';
  import {closeSheet} from '../../app/sheet.svelte.ts';
  import {countWord} from '../../lib/format.ts';
  import {levelOf} from '../../model/points.svelte.ts';
  import Icon from '../Icon.svelte';
  import BestRows from '../parts/BestRows.svelte';
  import {badgeLook, levelLook} from '../parts/medals.ts';
  import RewardStage from '../parts/RewardStage.svelte';
  import StrikeRow from '../parts/StrikeRow.svelte';
  import XpGain from '../parts/XpGain.svelte';
  import {openBlockRecap} from './index.ts';

  let {
    sets,
    muscleHeat,
    improved,
    bests,
    volume,
    minutes,
    next,
    earned,
    xpBefore,
    streak,
    newBadges,
    oneMoreFor,
    finishedBlock,
  }: Omit<FinishedWorkout, 'name'> = $props();
  const stats = $derived([
    {label: countWord(sets, 'Set'), value: sets, won: true},
    ...(volume ? [{label: 'Volume, lb', value: volume}] : []),
    ...(minutes ? [{label: 'Minutes', value: minutes}] : []),
    // sets stronger than last time; with bests to name, the rows below say it better
    ...(improved && !bests.length ? [{label: 'Improved', value: improved, won: true}] : []),
    ...(bests.length ? [{label: countWord(bests.length, 'Best'), value: bests.length, won: true}] : []),
  ]);
  const BESTS_AT = 900;
  // one medal at most: the best new badge, else a new level
  const leveledTo = $derived.by(() => {
    const level = levelOf(xpBefore + (earned?.total ?? 0));
    return level > levelOf(xpBefore) ? level : 0;
  });
  const medal = $derived(
    newBadges.length
      ? {look: badgeLook(newBadges[0]), name: newBadges[0].name, before: 'A new badge', kind: 'New badge'}
      : leveledTo
        ? {look: levelLook(leveledTo), name: 'Level ' + leveledTo, before: 'Next level', kind: 'Level up'}
        : null,
  );
  let medalReady = $state(false);
  // the XP has to be seen above Done
  const smallScreen = matchMedia('(max-height: 740px)').matches;
  const shownBests = $derived(bests.length && (smallScreen ? (medal ? 0 : 1) : medal ? 2 : 3));
  let medalHasStage = $state(false);
</script>

<RewardStage heat={muscleHeat} {stats} dimmed={medalHasStage} />
{#if medal}<StrikeRow {...medal} ready={medalReady} onspotlight={(on) => (medalHasStage = on)} />{/if}
{#if shownBests}<BestRows {bests} delay={BESTS_AT} most={shownBests} />{/if}
{#if earned}<XpGain
    {earned}
    {xpBefore}
    {streak}
    {newBadges}
    {oneMoreFor}
    start={shownBests ? BESTS_AT + 350 : BESTS_AT}
    medalFollows={!!medal}
    onfilled={() => (medalReady = true)}
  />{/if}
{#if finishedBlock}
  {@const {id, name} = finishedBlock}
  <button class="nextUp" id="seeBlock" style="--i:5" onclick={() => openBlockRecap(id)}>
    <b>See your {name.toLowerCase()}</b><Icon name="right" size={18} />
  </button>
{:else if next}
  <p class="nextUp" style="--i:5"><span>Next</span><b>{next.name} · {next.day}</b><Icon name="week" size={18} /></p>
{/if}

<div class="sheetFoot"><button class="primary" id="done" onclick={closeSheet}>Done</button></div>
