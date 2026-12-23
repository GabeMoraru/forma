<!-- Last week on one screen: what it trained, how it counted, one highlight, and what comes next. -->
<script lang="ts">
  import '../../styles/rewards.css';
  import '../../styles/recap.css';
  import {nextWorkout} from '../../app/session.ts';
  import {closeSheet} from '../../app/sheet.svelte.ts';
  import {countWord} from '../../lib/format.ts';
  import {reducedMotion} from '../../lib/motion.ts';
  import {muscleHeat} from '../../model/muscles.ts';
  import {weekSummary} from '../../model/points.svelte.ts';
  import type {WeekRecap} from '../../model/recap.ts';
  import Icon from '../Icon.svelte';
  import {pulse} from '../motion.ts';
  import BestRows from '../parts/BestRows.svelte';
  import RewardStage from '../parts/RewardStage.svelte';

  let {recap}: {recap: WeekRecap} = $props();
  const {week, streakBefore, workouts, sets, bests, everySet, muscles} = $derived(recap);
  const hit = $derived(week.result === 'hit');
  const next = nextWorkout();
  const stats = $derived([
    {label: countWord(workouts, 'Workout'), value: workouts, won: hit},
    {label: countWord(sets, 'Set'), value: sets},
    ...(bests.length ? [{label: countWord(bests.length, 'Best'), value: bests.length, won: true}] : []),
  ]);
  // the streak ticks up once the week's marks have filled
  const PIP_MS = 160,
    PIPS_AT = 900;
  let counted = $state(reducedMotion.matches);
  $effect(() => {
    if (counted) return;
    const timer = setTimeout(() => (counted = true), PIPS_AT + week.done * PIP_MS + 160);
    return () => clearTimeout(timer);
  });
  const streak = $derived(counted ? week.streak : streakBefore);
  // a short week is said by what was done
  const verdict = $derived(hit ? 'On target' : week.result === 'missed' ? '' : weekSummary(week));
  const highlight = $derived(
    everySet ? 'Every set of every workout.' : hit ? `All ${week.done} workouts done.` : 'Every workout counts.',
  );
</script>

<RewardStage heat={muscleHeat(muscles)} {stats} />
{#if verdict}
  <div class="recapWeek">
    <span class="weekPips" aria-hidden="true">
      {#each {length: Math.max(week.target, week.done)}, k (k)}<i
          class={[k < week.done && 'on']}
          style="--at:{PIPS_AT + k * PIP_MS}ms"
        ></i>{/each}
    </span>
    <span>{verdict}</span>
    {#if hit && week.streak}
      <b class="recapStreak"><Icon name="flame" size={18} /><span use:pulse={streak}>{streak}</span> wk</b>
    {/if}
  </div>
{/if}
{#if bests.length}<BestRows bests={bests.slice(0, 3)} delay={1500} />{:else}<p class="recapHighlight">
    {highlight}
  </p>{/if}
{#if next}
  <p class="nextUp" style="--i:5"><span>Next</span><b>{next.name} · {next.day}</b><Icon name="week" size={18} /></p>
{/if}
<div class="sheetFoot"><button class="primary" id="recapDone" onclick={closeSheet}>Let’s go</button></div>
