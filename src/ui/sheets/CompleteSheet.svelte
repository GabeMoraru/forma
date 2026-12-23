<!-- A finished workout, as one sequence: the muscles it trained ignite while its numbers count up, its bests roll over
     the old ones, XP fills the level, then at most one medal is struck. Done works from the first frame. -->
<script lang="ts">
  import type {FinishedWorkout} from '../../app/session.ts';
  import {closeSheet} from '../../app/sheet.svelte.ts';
  import {countWord} from '../../lib/format.ts';
  import Icon from '../Icon.svelte';
  import BestRows from '../parts/BestRows.svelte';
  import RewardStage from '../parts/RewardStage.svelte';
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
  const BESTS_AT = 1100;
  const xpStart = $derived(bests.length ? BESTS_AT + 500 : 1000);
  let medalHasStage = $state(false);
</script>

<RewardStage heat={muscleHeat} {stats} dimmed={medalHasStage} />
{#if bests.length}<BestRows {bests} delay={BESTS_AT} />{/if}
{#if earned}<XpGain
    {earned}
    {xpBefore}
    {streak}
    {newBadges}
    {oneMoreFor}
    start={xpStart}
    onspotlight={(on) => (medalHasStage = on)}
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
