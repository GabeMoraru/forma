<script lang="ts">
  import {animate} from '../../lib/motion.ts';
  import {EX} from '../../model/catalog.ts';
  import {stationKey} from '../../model/keys.ts';
  import {pagesOf} from '../../model/select.svelte.ts';
  import {gymName} from '../../model/store.svelte.ts';
  import type {Session, SlotView} from '../../model/types.ts';
  import Icon from '../Icon.svelte';
  import SlotDetail from '../parts/SlotDetail.svelte';
  import SsFlow from '../parts/SsFlow.svelte';
  import SsPicker from '../parts/SsPicker.svelte';
  import {openMachineSetup} from './exercise.ts';
  import {openSlotSheet} from './workout.ts';
  import {setsLabel} from '../setName.ts';

  let {session, index, note}: {session: Session; index: number; note: string} = $props();
  const page = $derived(pagesOf(session).find((q) => q.some((x) => x.i === index)) as SlotView[]);
  const pair = $derived(page.length > 1);
  // A and B switch in place
  let picked = $derived(
    Math.max(
      0,
      page.findIndex((x) => x.i === index),
    ),
  );
  let detail = $state<HTMLElement>();
  function pick(n: number) {
    if (n === picked) return;
    picked = n;
    animate(
      detail,
      [
        {opacity: 0, transform: `translateX(${n ? 22 : -22}px)`},
        {opacity: 1, transform: 'none'},
      ],
      300,
    );
  }
  const current = $derived(page[picked]?.i ?? index);
  // Back runs after this sheet is gone (its props are then undefined): read everything now
  function setup() {
    const [shownSession, shownIndex, shownPick] = [session, current, pair ? picked : 0];
    openMachineSetup(stationKey(page[picked].ex, session.gym), () =>
      openSlotSheet(shownSession, shownIndex, shownPick, 'back'),
    );
  }
</script>

{#if pair}
  <p class="note ssGym"><Icon name="pin" size={15} />{gymName(session.gym)}</p>
  <SsFlow {page} />
  <SsPicker {page} selected={picked} onpick={pick}>
    {#snippet meta(x)}{setsLabel(x.sl)} · {x.sl.range.join('–')} reps{/snippet}
  </SsPicker>
  <div id="ssDetail" bind:this={detail}>
    {#key current}<SlotDetail {session} index={current} onsetup={setup} />{/key}
  </div>
{:else}
  <p class="note">
    {page[0].sl.optional ? 'Optional · ' : ''}{EX[page[0].ex].m} · {gymName(session.gym)} · {note} rest
  </p>
  <SlotDetail {session} {index} onsetup={setup} />
{/if}
