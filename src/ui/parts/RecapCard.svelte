<!-- Today's one line looking back: a block just finished (through its off week), else last week, else how a week
     without a recap ended. `otherwise`: what takes the place when there is none. -->
<script lang="ts">
  import type {Snippet} from 'svelte';
  import {closeBlockCard, markWeekRecapSeen, waitingBlock, waitingWeekRecap} from '../../app/recaps.ts';
  import {ui} from '../../app/ui.svelte.ts';
  import {plural} from '../../lib/format.ts';
  import {blockBests, blockWorkouts} from '../../model/recap.ts';
  import Icon from '../Icon.svelte';
  import type {IconName} from '../icons.ts';
  import {grow} from '../motion.ts';
  import {openBlockRecap, openWeekRecap} from '../sheets/progress.ts';

  let {otherwise}: {otherwise: Snippet} = $props();
  const block = $derived(waitingBlock());
  const week = $derived(block ? null : waitingWeekRecap());
  const blockLine = $derived.by(() => {
    if (!block) return '';
    const bests = blockBests(block);
    return [plural(blockWorkouts(block), 'workout'), bests && plural(bests, 'best')].filter(Boolean).join(' · ');
  });
  const weekLine = $derived(
    week &&
      ([week.bests.length && plural(week.bests.length, 'best'), week.week.streak && week.week.streak + '-week streak']
        .filter(Boolean)
        .join(' · ') ||
        plural(week.sets, 'set')),
  );
</script>

{#snippet card(id: string, icon: IconName, title: string, line: string, open: () => void, close: () => void)}
  <div class="shareOffer" {id} transition:grow>
    <button class="row" onclick={open}>
      <span class="guideNum" aria-hidden="true"><Icon name={icon} size={17} /></span>
      <span class="name">{title}<small>{line}</small></span>
    </button>
    <button class="round" aria-label="Close" onclick={close}><Icon name="close" size={17} /></button>
  </div>
{/snippet}

{#if block}
  {@render card('blockCard', 'layer', block.name + ' done', blockLine, () => openBlockRecap(block.id), closeBlockCard)}
{:else if week}
  {@const {done, target, result} = week.week}
  {@render card(
    'weekCard',
    'star',
    'Last week: ' + (result === 'hit' ? done + ' of ' + target : plural(week.workouts, 'workout')),
    weekLine || '',
    openWeekRecap,
    markWeekRecapSeen,
  )}
{:else if ui.endedWeekSummary}
  <p class="note weekResult" id="weekResult" role="status" transition:grow>{ui.endedWeekSummary}</p>
{:else}{@render otherwise()}{/if}
