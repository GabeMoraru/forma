<script lang="ts">
  /* The workout's header: back, its name or the rest's countdown, Finish; and the track, a pill per screen. */
  import {fade} from 'svelte/transition';
  import {goTo} from '../../app/navigation.ts';
  import type {RestState} from '../../app/ui.svelte.ts';
  import {timeLabel} from '../../lib/dates.ts';
  import {workoutName} from '../../model/plan.svelte.ts';
  import {loggedSets} from '../../model/store.svelte.ts';
  import type {Session, SlotView} from '../../model/types.ts';
  import Icon from '../Icon.svelte';
  import {popIn, pulse} from '../motion.ts';
  import RestRing from '../parts/RestRing.svelte';
  import RollingDigits from '../parts/RollingDigits.svelte';

  let {
    session: s,
    pages,
    pageIndex,
    rest,
    secondsLeft,
    mainDone,
    finishing,
    move,
    onfinish,
  }: {
    session: Session;
    pages: SlotView[][];
    pageIndex: number;
    rest: RestState | null;
    secondsLeft: number;
    /** every set the workout asks for is in; optional exercises may still wait */
    mainDone: boolean;
    /** the finished sheet's code is loading */
    finishing: boolean;
    move: (page: number) => void;
    onfinish: () => void;
  } = $props();
  const restHere = $derived(!!rest && rest.page === pageIndex);
  const pageLogged = (q: SlotView[]) => q.reduce((t, x) => t + loggedSets(s, x.i), 0);
</script>

<header class="sbar">
  <button class="round" id="back" aria-label="Back to Today" onclick={() => goTo('today')}>
    <Icon name="left" />
  </button>
  <!-- away from the screen the rest leads into, its countdown rides in the header; a tap goes back -->
  <span class="sbarMid">
    {#if rest?.ends_at && !restHere}
      <!-- a rest that ran out stays a moment as "Rest done", until it folds away (app/session.ts) -->
      <button
        id="restChip"
        class={[rest.finished && 'done']}
        transition:fade={{duration: 150}}
        onclick={() => move(rest.page)}
      >
        {#if rest.finished}<span class="restDoneMark" in:popIn><Icon name="check" size={16} /></span><b>
            Rest done
          </b>{:else}<RestRing ends_at={rest.ends_at} total_ms={rest.total_ms} /><b>
            <RollingDigits value={timeLabel(secondsLeft)} />
          </b>{/if}<span class="visuallyHidden"> rest: back to the next set </span>
      </button>
    {:else}
      <span id="dayName" transition:fade={{duration: 150}}>{workoutName(s)}</span>
    {/if}
  </span><button
    class={['text', mainDone && 'ready']}
    id="finish"
    use:pulse={mainDone}
    disabled={finishing}
    onclick={onfinish}
  >
    {finishing ? 'Finishing…' : 'Finish'}
  </button>
</header>
<div class="track">
  {#each pages as q, n (n)}
    {@const a = pageLogged(q)}
    {@const z = q.reduce((t, x) => t + x.sl.sets, 0)}
    <!-- a screen's pill: mint once its sets are all in; the open one glows -->
    <i data-page={n} class={[n === pageIndex && 'on', a >= z && 'ok', q[0].sl.optional && 'optional']}>
      <span></span>
    </i>
  {/each}
</div>
