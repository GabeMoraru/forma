<!-- The rest after a logged set, above Log set: ring, countdown and Skip, or what comes next when there is no rest -->
<script lang="ts">
  import {fade, slide} from 'svelte/transition';
  import {skipRest} from '../../app/session.ts';
  import type {RestState} from '../../app/ui.svelte.ts';
  import {timeLabel} from '../../lib/dates.ts';
  import {loadAndReps} from '../../lib/format.ts';
  import {animate, arrive, GLIDE_MS, REDUCED_FADE_MS, reducedMotion, scrollIntoSight} from '../../lib/motion.ts';
  import {personalBest} from '../../model/bests.ts';
  import {slotIndexOfLogKey} from '../../model/keys.ts';
  import {POINTS} from '../../model/points.svelte.ts';
  import {store} from '../../model/store.svelte.ts';
  import Icon from '../Icon.svelte';
  import {BEST_SPARK_MS, pulse} from '../motion.ts';
  import RestRing from './RestRing.svelte';
  import RollingDigits from './RollingDigits.svelte';

  let {rest, secondsLeft}: {rest: RestState; secondsLeft: number} = $props();

  // the set this rest follows beat every earlier day here: said for the whole rest, with its numbers
  const best = $derived.by(() => {
    const s = store.sess[rest.session_id];
    return s ? personalBest(s, slotIndexOfLogKey(rest.logged.slot), rest.logged.k) : null;
  });
  // just logged: the line waits for the set's spark to land (the bar has its room from the start, so nothing shifts)
  // svelte-ignore state_referenced_locally
  const bestLineDelay = Date.now() - rest.logged.ts < 1000 && !reducedMotion.matches ? BEST_SPARK_MS : 0;
  const bestArrives = (line: HTMLElement) => {
    if (bestLineDelay || reducedMotion.matches)
      arrive(
        line,
        [
          {opacity: 0, transform: 'translateY(8px)'},
          {opacity: 1, transform: 'none'},
        ],
        {duration: 300, delay: bestLineDelay, fill: 'backwards'},
      );
  };

  // the share of a set's XP a skipped rest keeps (POINTS), for the Skip button: "½ XP"
  const skippedRestXpShare = POINTS.setRestSkipped / POINTS.set;
  const skippedRestXp =
    skippedRestXpShare === 0.5
      ? {short: '½', words: 'half'}
      : {short: Math.round(skippedRestXpShare * 100) + '%', words: Math.round(skippedRestXpShare * 100) + '%'};

  const REST_BAR_MS = 260;
  // a logged set glides what is below the bar down to make room (Session.svelte `move`); the bar is uncovered from its
  // top at the same pace (glide's time and curve), so Log set never slides over it
  const restIn = (node: HTMLElement) => {
    if (reducedMotion.matches) return fade(node, {duration: REDUCED_FADE_MS});
    animate(node, [{clipPath: 'inset(0 0 100% 0 round 18px)'}, {clipPath: 'inset(0 round 18px)'}], GLIDE_MS);
    return {duration: GLIDE_MS};
  };
  // once each rest has opened, Log set may sit below the fold on a small phone (a superset's bar stays for both halves)
  const loggedAt = $derived(rest.logged.ts);
  $effect(() => {
    void loggedAt;
    const timer = setTimeout(() => scrollIntoSight(document.getElementById('log')), GLIDE_MS);
    return () => clearTimeout(timer);
  });
  // leaving, it folds away so what is below closes the gap
  const restOut = (node: Element) =>
    reducedMotion.matches ? fade(node, {duration: REDUCED_FADE_MS}) : slide(node, {duration: REST_BAR_MS});
</script>

<div id="rest" class={['restBar', rest.finished && 'done', !rest.ends_at && 'go']} in:restIn out:restOut>
  {#if rest.ends_at}
    <RestRing ends_at={rest.ends_at} total_ms={rest.total_ms} />
  {:else}
    <span class="restGo" aria-hidden="true">
      <Icon name={rest.nothing_left_to_log ? 'check' : 'right'} />
    </span>
  {/if}
  <div class="restText">
    <b role="timer" aria-label={rest.ends_at ? 'Rest' : 'Next'} use:pulse={rest.ends_at}>
      {#if rest.ends_at}<RollingDigits value={timeLabel(secondsLeft)} />{:else}{rest.headline}{/if}
    </b>
    {#if best}
      <span class="restBest" role="status" use:bestArrives>
        <Icon name="star" size={14} />Best yet<span class="visuallyHidden">,</span>
        <RollingDigits
          value={loadAndReps(best.entry)}
          from={bestLineDelay ? loadAndReps(best.previous) : ''}
          delay_ms={bestLineDelay + 60}
        />
      </span>
    {/if}
  </div>
  {#if rest.ends_at && !rest.finished}<button
      id="restSkip"
      aria-label="Skip rest: the set earns {skippedRestXp.words} XP"
      onclick={skipRest}
    >
      Skip<small>{skippedRestXp.short} XP</small>
    </button>{/if}
</div>
