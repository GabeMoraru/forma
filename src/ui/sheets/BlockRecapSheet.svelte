<!-- A finished block, told in up to four screens: its medal and weeks, the body it trained, what got stronger, then what
     comes next and a picture to share. A tap moves on. -->
<script lang="ts">
  import '../../styles/rewards.css';
  import '../../styles/recap.css';
  import '../../styles/progress.css';
  import type {Attachment} from 'svelte/attachments';
  import {fade, fly} from 'svelte/transition';
  import {closeSheet} from '../../app/sheet.svelte.ts';
  import {nice, shortDate} from '../../lib/dates.ts';
  import {countWord} from '../../lib/format.ts';
  import {arrive, reducedMotion} from '../../lib/motion.ts';
  import {muscleHeat} from '../../model/muscles.ts';
  import {MUSC} from '../../model/catalog.ts';
  import {plan} from '../../model/schedule.svelte.ts';
  import {sparkPts} from '../../model/progression.svelte.ts';
  import {blockJustFinished, type BlockRecap} from '../../model/recap.ts';
  import {warmBodyMap} from '../demo/bodyMap.ts';
  import {canSharePictures, drawShareImage} from '../art/shareImage.ts';
  import Icon from '../Icon.svelte';
  import {grow} from '../motion.ts';
  import {muscleNames} from '../names.ts';
  import Medal from '../parts/Medal.svelte';
  import {blockLook} from '../parts/medals.ts';
  import RewardStage from '../parts/RewardStage.svelte';
  import Switch from '../parts/Switch.svelte';
  import ShortName from '../ShortName.svelte';

  let {recap}: {recap: BlockRecap} = $props();
  const {block, muscles, weeks} = $derived(recap);
  const heat = $derived(muscleHeat(muscles));
  const counted = $derived(weeks.filter((w) => w.result !== 'rest'));
  const onTarget = $derived(counted.filter((w) => w.result === 'hit').length);
  const rising = $derived(recap.gains.filter(({percent}) => percent > 0).slice(0, 3));
  // a block whose lifts mostly held says so, by its best one; never a loss
  const strong = $derived(rising.length ? rising : recap.gains.slice(0, 1));
  const focus = $derived(
    block.f1?.length
      ? block.f1
      : [...muscles.keys()].sort((a, b) => muscles.get(b)!.sets - muscles.get(a)!.sets).slice(0, 3),
  );
  const isLatest = $derived(blockJustFinished()?.id === block.id);
  const nextDate = plan(1)[0]?.date;
  const shares = canSharePictures();
  const smallScreen = matchMedia('(max-height: 740px)').matches;

  const steps = $derived([
    'done',
    'body',
    ...(strong.length ? ['strength'] : []),
    ...(isLatest || shares ? ['next'] : []),
  ]);
  let at = $state(0);
  const step = $derived(steps[at]);
  let backwards = false;
  function go(by: number) {
    backwards = by < 0;
    if (at + by >= steps.length) closeSheet();
    else at = Math.max(0, at + by);
  }
  const enter: Attachment<HTMLElement> = (screen) => {
    arrive(screen, [
      {opacity: 0, transform: `translateX(${backwards ? -24 : 24}px)`},
      {opacity: 1, transform: 'none'},
    ]);
    // a tap anywhere moves on; turning the figure or the medal is a drag
    let from = {x: 0, y: 0};
    const down = (e: PointerEvent) => (from = {x: e.clientX, y: e.clientY}),
      tap = (e: MouseEvent) => {
        if ((e.target as Element).closest('button') || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 8) return;
        if (at < steps.length - 1) go(1);
      };
    screen.addEventListener('pointerdown', down);
    screen.addEventListener('click', tap);
  };

  // the screen left behind slides out the other way as the next one comes in
  const leave = (node: Element) =>
    reducedMotion.matches ? fade(node, {duration: 0}) : fly(node, {x: backwards ? 24 : -24, duration: 150});
  warmBodyMap().catch(() => {});

  let showWeights = $state(false);
  let picture = $state<File | null>(null);
  let shareProblem = $state('');
  // drawn before the tap: iOS opens the share sheet only right after one
  const preview: Attachment<HTMLCanvasElement> = (canvas) => {
    const weights = showWeights;
    let current = true;
    picture = null;
    const image = document.createElement('canvas');
    drawShareImage(image, recap, weights)
      .then(() => new Promise<Blob | null>((resolve) => image.toBlob(resolve, 'image/png')))
      .then((blob) => {
        if (!current || !blob) return;
        canvas.width = image.width;
        canvas.height = image.height;
        canvas.getContext('2d')!.drawImage(image, 0, 0);
        arrive(canvas, [{opacity: 0.4}, {opacity: 1}], 260);
        picture = new File([blob], `forma-${block.name.toLowerCase().replace(' ', '-')}.png`, {type: 'image/png'});
      })
      .catch((error: unknown) => {
        console.error('Could not draw the share picture', error);
        shareProblem = 'Couldn’t make the picture.';
      });
    return () => (current = false);
  };
  async function share() {
    if (!picture) return;
    shareProblem = '';
    try {
      await navigator.share({files: [picture]});
    } catch (error) {
      // closed without sharing
      if ((error as Error).name !== 'AbortError') shareProblem = 'Couldn’t open sharing. Try again.';
    }
  }
</script>

<ol class="recapSteps" aria-label="Screen {at + 1} of {steps.length}">
  {#each steps as name, i (name)}<li class={[i <= at && 'on']}></li>{/each}
</ol>
<div class="recapScreens">
  {#key step}
    <section class="recapScreen" data-step={step} aria-live="polite" {@attach enter} out:leave>
      {#if step === 'done'}
        <div class="recapMedal">
          <Medal look={blockLook(block.name)} mode="strike" delay={200} size={smallScreen ? 128 : 208} />
        </div>
        <h3 class="recapTitle">{block.name}, done.</h3>
        <p class="note">{shortDate(recap.from)} – {shortDate(recap.to)}</p>
        <ol class="weekStrip" aria-hidden="true" style:--weeks={weeks.length}>
          {#each weeks as w, i (w.monday)}<li data-result={w.result} style="--i:{i}"></li>{/each}
        </ol>
        <p class="recapCount"><b>{onTarget}</b> of {counted.length} weeks on target</p>
      {:else if step === 'body'}
        <RewardStage
          {heat}
          stats={[
            {label: countWord(recap.workouts, 'Workout'), value: recap.workouts},
            {label: countWord(recap.sets, 'Set'), value: recap.sets},
            ...(recap.hours ? [{label: countWord(recap.hours, 'Hour'), value: recap.hours}] : []),
            ...(recap.bests ? [{label: countWord(recap.bests, 'Best'), value: recap.bests, won: true}] : []),
          ]}
        />
        <h3 class="cueHead">{block.f1?.length ? 'Your focus' : 'Trained most'}</h3>
        <ul class="recapFocus">
          {#each focus as muscle, i (muscle)}
            <li style="--i:{i}"><b>{muscles.get(muscle)?.sets ?? 0}</b>{MUSC[muscle]}</li>
          {/each}
        </ul>
      {:else if step === 'strength'}
        <h3 class="recapTitle">{rising.length ? 'Up the most' : 'Held steady'}</h3>
        <ul class="recapGains">
          {#each strong as { exercise, percent, history }, i (exercise)}
            <li style="--i:{i}">
              <span class="name"><ShortName ex={exercise} /><small>{history.length} days</small></span>
              <svg viewBox="0 0 120 44" aria-hidden="true">
                <polyline pathLength="1" points={sparkPts(history, 120, 44)} />
              </svg>
              <b>{percent ? '+' + percent + '%' : 'Same'}</b>
            </li>
          {/each}
        </ul>
        <p class="note">Estimated strength, first day to last.</p>
      {:else}
        <h3 class="recapTitle">
          {isLatest ? 'Rest up.' : 'Share it'}
        </h3>
        {#if isLatest && recap.next}
          <p class="recapNext">
            {recap.next.name} starts {nextDate ? nice(nextDate) : 'next'}{recap.next.f1
              ? ': ' + muscleNames(recap.next.f1).toLowerCase()
              : ''}.
          </p>
        {/if}
        {#if shares}
          <canvas class="sharePreview" width="1080" height="1920" aria-label="The picture to share" {@attach preview}
          ></canvas>
          <Switch
            id="shareWeights"
            on={showWeights}
            label="Show weights"
            disabled={!picture}
            onchange={() => (showWeights = !showWeights)}
          />
          {#if shareProblem}<p class="note problem" role="alert" transition:grow>{shareProblem}</p>{/if}
        {/if}
      {/if}
    </section>
  {/key}
</div>
<div class="sheetFoot recapFoot">
  <button class="round" id="recapBack" aria-label="Previous" disabled={!at} onclick={() => go(-1)}>
    <Icon name="left" />
  </button>
  {#if step === 'next' && shares}
    <button class="text" id="recapClose" onclick={closeSheet}>Done</button>
    <button class="primary" id="shareBlock" disabled={!picture} onclick={share}><Icon name="share" />Share</button>
  {:else}
    <button class="primary" id="recapNext" onclick={() => go(1)}>{at === steps.length - 1 ? 'Done' : 'Next'}</button>
  {/if}
</div>
