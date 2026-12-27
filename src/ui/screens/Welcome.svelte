<!-- Before there is a plan: the boot logo while the account's data comes, else what Forma is and the way in. In Safari
     that is the Home Screen first (that app keeps its own data, so signing in here would be done twice). -->
<script lang="ts">
  import {authState, onWeb, webAuth} from '../../app/auth.ts';
  import {beginSetup} from '../../app/navigation.ts';
  import {sheet} from '../../app/sheet.svelte.ts';
  import {syncProblemMessage} from '../../app/sync.svelte.ts';
  import {ui} from '../../app/ui.svelte.ts';
  import {arrive, reducedMotion} from '../../lib/motion.ts';
  import {saveCfg} from '../../model/store.svelte.ts';
  import Contours from '../Contours.svelte';
  import RepPreview from '../demo/RepPreview.svelte';
  import {studioGPU} from '../demo/gpu.ts';
  import Icon from '../Icon.svelte';
  import {grow, pulse} from '../motion.ts';
  import {shortName} from '../names.ts';
  import Brand from '../parts/Brand.svelte';
  import {demoSheet} from '../sheets/exercise.ts';
  import {openGuideSection} from '../sheets/guide.ts';
  import {canAddToHomeScreen, openHomeScreenGuide} from '../sheets/homeScreen.ts';

  // a new user lands on Today soon: set up its thumbnails' WebGL surface (shader compile) now, while nothing moves
  $effect(() => {
    const warm = setTimeout(() => studioGPU(2), 2000);
    return () => clearTimeout(warm);
  });

  const DEMOS = ['hack', 'latM', 'dbcurl'];
  /** each exercise gets a few reps, then the next one takes the stage */
  const ON_STAGE_MS = 8000;
  let slide = $state(0),
    paused = $state(false);
  let sample = $state<HTMLElement>(),
    sampleName = $state<HTMLElement>();
  const key = $derived(DEMOS[slide]);
  $effect(() => {
    void slide;
    if (paused || reducedMotion.matches) return;
    const turn = setInterval(() => {
      if (!sheet.open && document.visibilityState === 'visible') show(1);
    }, ON_STAGE_MS);
    return () => clearInterval(turn);
  });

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
          {opacity: 0, transform: `translateX(${direction * 60}px) scale(.94)`},
          {opacity: 1, transform: 'none'},
        ],
        460,
      );
    });
  }
  // swipe the athlete to change exercise; a swipe is not a tap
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

  const homeScreenFirst = canAddToHomeScreen();
  let signInProblem = $state('');
  let signingIn = $state(false);
  async function signIn() {
    signingIn = true;
    signInProblem = authState.redirectSignInProblem = '';
    signInProblem = await webAuth.google();
    signingIn = false;
  }
  // a redirect sign-in reports a failure only on the launch after it
  const problem = $derived(signInProblem || authState.redirectSignInProblem);
</script>

{#if !authState.signedOut && (ui.booting || onWeb())}
  <div class="boot" role="status">
    <span class="visuallyHidden">Loading your plan</span>
    <div class="welcomeMark" aria-hidden="true"><Brand /></div>
    <!-- the logo waits for the account's data: with no connection it says why -->
    {#if syncProblemMessage()}<p class="bootNote" id="bootNote" transition:grow>{syncProblemMessage()}</p>{/if}
  </div>
{:else}
  <section class="showcase" aria-label="Exercise preview">
    <button
      id="sample"
      bind:this={sample}
      data-paused={paused || undefined}
      aria-label="See how: {shortName(key)}"
      onpointerdown={down}
      onpointerup={up}
      onkeydown={() => (swiped = false)}
      onclick={() => {
        if (!swiped) demoSheet(key);
      }}
    >
      {#key key}<RepPreview {key} live plain sway width={720} height={720} />{/key}
      <Contours /><span bind:this={sampleName}><Icon name="play" size={12} /> {shortName(key)}</span>
    </button>
    <button
      id="freeze"
      aria-label={paused ? 'Play preview' : 'Pause preview'}
      use:pulse={paused}
      onclick={() => (paused = !paused)}
    >
      <Icon name={paused ? 'play' : 'pause'} size={18} />
    </button>
    <div class="welcomeMark"><Brand /></div>
  </section>
  <div class="welcomeBody">
    <div class="intro">
      <h1>Plan your <em>next lift.</em></h1>
      <p>Workouts planned around your gym and your week, with every exercise shown in 3D.</p>
    </div>
    <div class="welcomeActions">
      {#if homeScreenFirst}
        <button class="primary" id="addToHomeScreen" onclick={openHomeScreenGuide}>Add to Home Screen</button>
      {/if}
      {#if onWeb()}
        <button class={homeScreenFirst ? 'text' : 'primary'} id="google" disabled={signingIn} onclick={signIn}>
          Continue with Google{homeScreenFirst ? ' in Safari' : ''}
        </button>
      {:else}
        <button
          class={homeScreenFirst ? 'text' : 'primary'}
          id="go"
          onclick={() => {
            beginSetup();
            void saveCfg();
          }}
        >
          {homeScreenFirst ? 'Continue in Safari' : 'Set up my gym'}
        </button>
      {/if}
      {#if problem}<p class="note problem" id="authMsg" role="alert" transition:grow>{problem}</p>{/if}
      <button class="text quiet" id="howItWorks" onclick={() => openGuideSection('basics')}>How Forma works</button>
    </div>
  </div>
{/if}
