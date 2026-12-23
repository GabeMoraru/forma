<script lang="ts">
  import '../../styles/add-to-home-screen.css';
  import {onMount} from 'svelte';
  import {closeSheet} from '../../app/sheet.svelte.ts';
  import Icon from '../Icon.svelte';
  import Brand from '../parts/Brand.svelte';
  import {pulse} from '../motion.ts';

  // A looping, miniature Safari that shows where each tap of "Add to Home Screen" is (iOS 26 Safari).
  // Scene k shows the screen before tap k; once the miniature has settled, the touch dot travels to the element marked
  // data-target={k}, and only once it is there presses it (the dot's ring and the target's highlight, `pressedStep`).
  const SCENES = [
    {say: 'Tap the menu in the address bar', ms: 2200},
    {say: 'Tap Share', ms: 1900},
    {say: 'Tap View More', ms: 1900},
    {say: 'Tap Add to Home Screen', ms: 2000},
    {say: 'Tap Add', ms: 1900},
    {say: 'Open Forma from your Home Screen and sign in', ms: 2800},
  ];
  const TAPS = SCENES.length - 1;
  // a scene's entrance (add-to-home-screen.css: .a2hsShare 0.42s) is over by then; the dot aims once it has finished
  const SETTLE_MS = 450;
  // the press: after the dot's travel (.a2hsTouch, 0.48 s); it waits for the dot if the aim ran late
  const PRESS_AT_MS = 1100;
  const ICON = '/icons/icon-180.png';
  const PATH = {
    menu: 'M4 7h16M4 12h16M4 17h16',
    reload: 'M19 12a7 7 0 1 1-2-4.9M19 4v4h-4',
    back: 'm15 6-6 6 6 6',
    tabs: 'M9 9h10v10H9ZM5 15V5h10',
    share: 'M12 3v11M8 7l4-4 4 4M7 10H5v11h14V10h-2',
    copy: 'M9 9h10v12H9ZM5 15V3h10',
    bookmark: 'M7 3h10v18l-5-4-5 4Z',
    glasses: 'M3 14a3 3 0 1 0 6 0 3 3 0 1 0-6 0m12 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0M9 14h6',
    more: 'm6 9 6 6 6-6',
    star: 'm12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z',
    page: 'M6 3h9l4 4v14H6Z',
    add: 'M4 4h16v16H4ZM12 8v8m-4-4h8',
    siri: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0',
    zoom: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M15 15l5 5',
  };

  let step = $state(0);
  let screen: HTMLElement;
  // the touch dot: where it is and whether it shows. Unseen, it rests low in the middle (`resting`): before the first
  // tap and once the app is open, so it always fades in there and glides to its target, never in from a corner
  let touch = $state({x: 0, y: 0, shown: false});
  let touchElement: HTMLElement;
  /** the scene whose tap is being pressed (its target lights up), -1 between presses */
  let pressedStep = $state(-1);
  /** the current scene's aim, done once the dot has been sent on its way (a slow page can finish it late) */
  let aimed: Promise<void> = Promise.resolve();
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

  /** the center of `element` in `root`'s own (unscaled) coordinates, where it shows now */
  function centerWithin(element: HTMLElement, root: HTMLElement) {
    const a = element.getBoundingClientRect(),
      b = root.getBoundingClientRect(),
      scale = b.width / root.offsetWidth; // the phone shrinks on short screens (add-to-home-screen.css .a2hsPhone)
    return {x: (a.left + a.width / 2 - b.left) / scale, y: (a.top + a.height / 2 - b.top) / scale};
  }

  // the clip's clock: the current scene's events are timers; pausing keeps how far into the scene it was
  let playing = $state(true);
  /** the current scene's events (by index) that have run */
  // bookkeeping, never rendered
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const firedEvents = new Set<number>();
  let sceneElapsed = 0,
    resumedAt = 0,
    timers: ReturnType<typeof setTimeout>[] = [];
  const resting = () => ({x: screen.offsetWidth / 2, y: screen.offsetHeight * 0.6, shown: false});
  /** moves the dot to the scene's target once everything in the miniature has landed: measured mid-slide (a slow
      phone, a busy page), the dot would press where the target was, not where it ends up. The dot's own motion is
      not waited on: it is what moves next. */
  async function aim(scene: number) {
    // a timer can fire after the guide closed: bind:this has already cleared `screen`
    if (!screen) return;
    const sliding = screen
      .getAnimations({subtree: true})
      .filter(
        (animation) =>
          animation.effect?.getComputedTiming().iterations !== Infinity &&
          !touchElement.contains((animation.effect as KeyframeEffect | null)?.target ?? null),
      );
    await Promise.allSettled(sliding.map((animation) => animation.finished));
    if (step !== scene || !screen?.isConnected) return;
    const target = screen.querySelector<HTMLElement>(`[data-target="${scene}"]`);
    touch = target ? {...centerWithin(target, screen), shown: true} : resting();
  }
  /** presses the scene's target once the dot has arrived on it */
  async function press(scene: number) {
    // after the aim, however late it ran, and once its move has started (a frame later), when the dot has landed
    await aimed;
    await nextFrame();
    await nextFrame();
    if (!touchElement) return; // closed meanwhile
    await Promise.allSettled(touchElement.getAnimations().map((animation) => animation.finished));
    if (step === scene && touch.shown) pressedStep = scene;
  }
  function schedule() {
    resumedAt = performance.now();
    const scene = step;
    // the dot moves once the scene has slid in and settled, presses once it has landed, then the next scene shows
    const events: [number, () => void][] = [
      [SETTLE_MS, () => (aimed = aim(scene))],
      ...(scene < TAPS ? [[PRESS_AT_MS, () => void press(scene)] as [number, () => void]] : []),
      [SCENES[scene].ms, () => show((scene + 1) % SCENES.length)],
    ];
    // after a pause, every event that hasn't run yet runs, the overdue ones at once: going by the clock alone, a pause
    // just after an event's time but before its timer ran (a busy page) would skip it for good
    timers = events
      .map((event, index) => [event, index] as const)
      .filter(([, index]) => !firedEvents.has(index))
      .map(([[at, run], index]) =>
        setTimeout(
          () => {
            firedEvents.add(index);
            run();
          },
          Math.max(0, at - sceneElapsed),
        ),
      );
  }
  function stop() {
    timers.forEach(clearTimeout);
    timers = [];
  }
  function show(scene: number) {
    stop();
    firedEvents.clear();
    pressedStep = -1;
    step = scene;
    sceneElapsed = 0;
    schedule();
  }
  function togglePlay() {
    if (playing) {
      stop();
      sceneElapsed += performance.now() - resumedAt;
    } else schedule();
    playing = !playing;
  }
  onMount(() => {
    touch = resting(); // before the first frame, so it starts there instead of travelling there
    schedule();
    return stop;
  });
</script>

{#snippet glyph(d: string)}
  <svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path {d} /></svg>
{/snippet}

<ol class="visuallyHidden">
  {#each SCENES.slice(0, TAPS) as scene (scene.say)}<li>{scene.say}</li>{/each}
</ol>
<section class={['a2hsClip', !playing && 'paused']} aria-label="How to add Forma to your Home Screen">
  <div class="a2hsStage">
    <div class="a2hsPhone" aria-hidden="true">
      <div class="a2hsScreen" data-step={step} bind:this={screen}>
        <div class="a2hsPage">
          <div class="a2hsBrand"><Brand /></div>
          <b class="a2hsTitle">Schedule</b>
          <div class="a2hsCal">
            {#each {length: 28}, i (i)}<i></i>{/each}
          </div>
          <div class="a2hsBar">
            <span class="a2hsRound">{@render glyph(PATH.back)}</span>
            <span class="a2hsUrl">
              <span class={['a2hsMenuBtn', pressedStep === 0 && 'hit']} data-target="0">
                {@render glyph(PATH.menu)}
              </span>
              liftforma.com{@render glyph(PATH.reload)}
            </span>
            <span class="a2hsRound">{@render glyph(PATH.tabs)}</span>
          </div>
        </div>
        <div class="a2hsDim"></div>

        <div class="a2hsMenu">
          <span>{@render glyph(PATH.siri)}Ask Siri</span>
          <span class={[pressedStep === 1 && 'hit']} data-target="1">{@render glyph(PATH.share)}Share</span>
          <span>{@render glyph(PATH.bookmark)}Add to Bookmarks</span>
          <span>{@render glyph(PATH.page)}Find on Page</span>
          <span>{@render glyph(PATH.zoom)}Page Zoom</span>
        </div>

        <div class="a2hsShare">
          <div class="a2hsHead">
            <img src={ICON} alt="" /><span><b>Forma</b>liftforma.com</span>
          </div>
          <div class="a2hsRow">
            {#each ['M', 'D', 'Q', 'A'] as who (who)}<span><i class="a2hsPerson">{who}</i></span>{/each}
          </div>
          <div class="a2hsRow">
            {#each ['#2c8cf6', '#34c759', '#2f7cf6', '#f2c335'] as color (color)}<span>
                <i class="a2hsApp" style:background={color}></i>
              </span>{/each}
          </div>
          <div class="a2hsRow a2hsActions">
            <span><i>{@render glyph(PATH.copy)}</i>Copy</span>
            <span><i>{@render glyph(PATH.bookmark)}</i>Bookmarks</span>
            <span><i>{@render glyph(PATH.glasses)}</i>Reading List</span>
            <span>
              <i class={['a2hsMore', pressedStep === 2 && 'hit']} data-target="2">{@render glyph(PATH.more)}</i>
              {step >= 3 ? 'View Less' : 'View More'}
            </span>
          </div>
          <div class="a2hsList">
            <span>{@render glyph(PATH.bookmark)}Add Bookmark to…</span>
            <span>{@render glyph(PATH.star)}Add to Favorites</span>
            <span>{@render glyph(PATH.page)}Find on Page</span>
            <span class={[pressedStep === 3 && 'hit']} data-target="3">
              {@render glyph(PATH.add)}Add to Home Screen
            </span>
          </div>
        </div>

        <div class="a2hsAdd">
          <div class="a2hsAddHead">
            <span>Cancel</span><b>Add to Home Screen</b><span
              class={['a2hsAddBtn', pressedStep === 4 && 'hit']}
              data-target="4"
            >
              Add
            </span>
          </div>
          <div class="a2hsAddCard">
            <img src={ICON} alt="" /><span><b>Forma</b>liftforma.com</span>
          </div>
          <div class="a2hsAddCard a2hsToggle">Open as Web App<i></i></div>
        </div>

        <div class="a2hsHome">
          <div class="a2hsGrid">
            {#each {length: 11}, i (i)}<i></i>{/each}
            <span class="a2hsNew"><img src={ICON} alt="" />Forma</span>
          </div>
          <div class="a2hsDock">
            {#each {length: 4}, i (i)}<i></i>{/each}
          </div>
        </div>

        <i
          class={['a2hsTouch', touch.shown && 'shown', pressedStep === step && 'pressing']}
          style:translate="{touch.x}px {touch.y}px"
          bind:this={touchElement}
        >
          {#key step}<b></b>{/key}
        </i>
      </div>
    </div>
  </div>
  <div class="repCycle a2hsCycle" aria-hidden="true">
    {#each SCENES as scene, i (scene.say)}<span
        class={[i < step && 'past', i === step && 'now']}
        style:flex-grow={scene.ms}
        style:--ms="{scene.ms}ms"
      >
        <i></i>
      </span>{/each}
  </div>
  <div class="a2hsBottom">
    <button
      class="playback"
      id="a2hsPlay"
      aria-label={playing ? 'Pause demonstration' : 'Play demonstration'}
      onclick={togglePlay}
    >
      <span class="a2hsPlaybackLabel" use:pulse={playing}>
        <Icon name={playing ? 'pause' : 'play'} size={14} />{playing ? 'Pause' : 'Play'}
      </span>
    </button>
    <p class="a2hsSay" use:pulse={step}>{SCENES[step].say}</p>
  </div>
</section>
<button class="primary" id="a2hsDone" onclick={closeSheet}>Got it</button>
