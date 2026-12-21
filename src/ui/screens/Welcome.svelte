<script lang="ts">
  import {goTo} from '../../app/navigation.ts';
  import {WAITING_FOR_CONNECTION_MESSAGE} from '../../app/messages.ts';
  import {ui} from '../../app/ui.svelte.ts';
  import {arrive} from '../../lib/motion.ts';
  import {grow, pulse} from '../motion.ts';
  import {syncProblemMessage} from '../../app/sync.svelte.ts';
  import {newUserConfig, saveCfg, store} from '../../model/store.svelte.ts';
  import {onWeb} from '../../app/auth.ts';
  import Contours from '../Contours.svelte';
  import RepPreview from '../demo/RepPreview.svelte';
  import {studioGPU} from '../demo/gpu.ts';
  import Icon from '../Icon.svelte';
  import Brand from '../parts/Brand.svelte';
  import {demoSheet, openGuideSection} from '../sheets/index.ts';

  // a new user lands on Today next: set up its thumbnails' WebGL surface (shader compile) now, while nothing moves
  $effect(() => {
    const warm = setTimeout(() => studioGPU(2), 2000);
    return () => clearTimeout(warm);
  });

  const DEMOS = [
    ['latM', 'Lateral raise'],
    ['hack', 'Hack squat'],
    ['dbcurl', 'Dumbbell curl'],
  ] as const;
  let slide = $state(0),
    paused = $state(false);
  let sample = $state<HTMLElement>(),
    sampleName = $state<HTMLElement>();
  const [key, label] = $derived(DEMOS[slide]);

  function show(direction: number) {
    slide = (slide + direction + DEMOS.length) % DEMOS.length;
    queueMicrotask(() => {
      arrive(
        sampleName,
        [
          {opacity: 0.4, transform: `translateX(${direction * 12}px)`},
          {opacity: 1, transform: 'none'},
        ],
        285,
      );
      arrive(
        sample?.firstElementChild,
        [
          {opacity: 0.2, transform: `translateX(${direction * 45}px) scale(.93)`},
          {opacity: 1, transform: 'none'},
        ],
        460,
      );
    });
  }
  // swipe the sample to change it; a swipe is not a tap
  let touch: [number, number] | null = null,
    swiped = false;
  function down(e: PointerEvent) {
    swiped = false;
    touch = e.pointerType === 'touch' ? [e.clientX, e.clientY] : null;
  }
  function up(e: PointerEvent) {
    if (!touch) return;
    const dx = e.clientX - touch[0],
      dy = e.clientY - touch[1];
    if (Math.abs(dx) > Math.max(40, Math.abs(dy) * 1.5)) {
      swiped = true;
      show(dx < 0 ? 1 : -1);
    }
    touch = null;
  }
  // Set up was tapped before the account's setup came: it says so under the button until the account is in
  let setUpTappedEarly = $state(false);
  function setUp() {
    // signed in, the account's setup not in yet: starting over would overwrite it
    if (onWeb() && !ui.serverData) {
      setUpTappedEarly = true;
      return;
    }
    store.cfg = newUserConfig();
    saveCfg();
    goTo('setup');
  }
</script>

{#if ui.booting}
  <div class="boot" role="status">
    <span class="visuallyHidden">Loading your plan</span>
    <div class="welcomeMark" aria-hidden="true"><Brand /></div>
    <!-- the logo waits for the account's data: with no connection it says why -->
    {#if syncProblemMessage()}<p class="bootNote" id="bootNote" transition:grow>{syncProblemMessage()}</p>{/if}
  </div>
{:else}
  <div class="welcomeBody">
    <div class="welcomeMark"><Brand /></div>
    <div class="intro">
      <h1>Plan your <em>next lift.</em></h1>
      <p>
        Build an upper/lower split around your equipment and training days. Track each set, earn XP and keep your
        streak.
      </p>
    </div>
    <section class="showcase" aria-label="Exercise previews">
      <button
        id="sample"
        bind:this={sample}
        data-paused={paused || undefined}
        aria-label="View {label} form"
        onpointerdown={down}
        onpointerup={up}
        onkeydown={() => (swiped = false)}
        onclick={() => {
          if (!swiped) demoSheet(key);
        }}
      >
        {#key key}<RepPreview {key} live plain sway width={720} height={540} />{/key}
        <Contours /><span><Icon name="play" size={12} /> View form</span>
      </button>
      <button
        id="freeze"
        aria-label={paused ? 'Play preview' : 'Pause preview'}
        use:pulse={paused}
        onclick={() => (paused = !paused)}
      >
        <Icon name={paused ? 'play' : 'pause'} size={18} />
      </button>
      <div class="sampleTools">
        <button id="samplePrev" aria-label="Previous preview" onclick={() => show(-1)}><Icon name="left" /></button>
        <div aria-live="polite" id="sampleName" bind:this={sampleName}>
          {label}<small>
            {#each DEMOS as _, i (i)}<i class={i === slide ? 'selected' : ''}></i>{/each}
          </small>
        </div>
        <button id="sampleNext" aria-label="Next preview" onclick={() => show(1)}><Icon name="right" /></button>
      </div>
    </section>
    <button class="primary" id="go" onclick={setUp}>Set up my gym <Icon name="arrow" size={22} /></button>
    {#if setUpTappedEarly && !ui.serverData}
      <p class="note refusal goRefusal" id="goRefusal" role="status" transition:grow>
        {WAITING_FOR_CONNECTION_MESSAGE}
      </p>
    {/if}
    <button class="text" id="howItWorks" onclick={() => openGuideSection('basics')}>How Forma works</button>
  </div>
{/if}
