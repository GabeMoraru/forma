<script lang="ts">
  import {goTo} from './app/navigation.ts';
  import {untrack} from 'svelte';
  import {sheet} from './app/sheet.svelte.ts';
  import {ui, type View} from './app/ui.svelte.ts';
  import {animate, arrive, viewTransitionRunning} from './lib/motion.ts';
  import {authState} from './app/auth.ts';
  import {watchFriends} from './app/friends.svelte.ts';
  import {keepWeeksSettled} from './app/weeks.svelte.ts';
  import {saveStatus, store} from './model/store.svelte.ts';
  import {grow} from './ui/motion.ts';
  import {syncWidgetWithNextWorkout} from './app/widget.ts';
  import Icon from './ui/Icon.svelte';
  import Brand from './ui/parts/Brand.svelte';
  import LevelButton from './ui/parts/LevelButton.svelte';
  import SheetHost from './ui/SheetHost.svelte';
  import Tabs from './ui/Tabs.svelte';
  import Library from './ui/screens/Library.svelte';
  import Schedule from './ui/screens/Schedule.svelte';
  import Session from './ui/screens/Session.svelte';
  import Setup from './ui/screens/Setup.svelte';
  import SignIn from './ui/screens/SignIn.svelte';
  import Today from './ui/screens/Today.svelte';
  import Welcome from './ui/screens/Welcome.svelte';
  import {offerHomeScreen, openFriends, openGuide} from './ui/sheets/index.ts';

  keepWeeksSettled();
  watchFriends(() => openFriends());
  // the widget doc follows the next workout (app/widget.ts), once the account's data is in
  $effect(() => {
    if (ui.serverData && store.cfg.gyms && !store.cfg.onboarding) syncWidgetWithNextWorkout();
  });

  let main: HTMLElement;
  let tabBar = $state<HTMLElement>();
  const screen = $derived(authState.signedOut ? 'signin' : !store.cfg.gyms ? 'welcome' : ui.view);
  const headerHidden = $derived(screen === 'sess' || screen === 'signin' || screen === 'welcome');
  const tabsHidden = $derived(!!store.cfg.onboarding);

  // a new user in Safari sees how to add Forma to the Home Screen before anything else: that app keeps its own data
  let homeScreenOffered = false;
  $effect(() => {
    if (homeScreenOffered || (screen !== 'signin' && screen !== 'welcome')) return;
    homeScreenOffered = true;
    untrack(offerHomeScreen);
  });

  // entrance animations (charts, meters, the dumbbell) play when a screen opens, not on every redraw;
  // a screen that opens under a sheet (finishing a workout) holds them until the sheet closes
  let entering = $state(true);
  let enterTimer: ReturnType<typeof setTimeout>;
  let entranceHeld = false;
  function playEntrance() {
    entering = true;
    clearTimeout(enterTimer);
    enterTimer = setTimeout(() => (entering = false), 1200);
  }
  $effect.pre(() => {
    void screen;
    entranceHeld = untrack(() => sheet.open);
    if (entranceHeld) {
      clearTimeout(enterTimer);
      entering = false;
    } else playEntrance();
  });
  $effect(() => {
    if (sheet.open || !entranceHeld) return;
    entranceHeld = false;
    playEntrance();
    arrive(
      main,
      [
        {opacity: 0.6, transform: 'translateY(14px)'},
        {opacity: 1, transform: 'none'},
      ],
      420,
    );
  });
  const screenClass = $derived(
    screen === 'signin' ? 'welcome signin' : screen === 'welcome' ? 'welcome' : screen === 'sess' ? 'session' : screen,
  );

  // a new screen slides in from the side of its tab; deeper screens (gym setup, a workout) push in from the right
  const DEPTH: View[] = ['today', 'week', 'hist', 'setup', 'sess'];
  let previous: View = ui.view;
  $effect(() => {
    const view = ui.view,
      was = previous;
    previous = view;
    if (view === was) return;
    main.focus({preventScroll: true});
    // a View Transition (navigation.ts) or a covering sheet already handles this change
    if (viewTransitionRunning() || untrack(() => sheet.open)) return;
    const direction = Math.sign(DEPTH.indexOf(view) - DEPTH.indexOf(was));
    arrive(
      main,
      [
        {opacity: 0.4, transform: `translateX(${direction * 24}px)`},
        {opacity: 1, transform: 'none'},
      ],
      360,
    );
  });

  // the header arrives with what it gains: leaving the welcome (it appears) or onboarding (the level ring and tabs);
  // a View Transition (a workout opening or closing) already moves the whole screen
  let header: HTMLElement;
  let headerLook: string | undefined;
  $effect(() => {
    const look = headerHidden ? 'hidden' : tabsHidden ? 'setup' : 'full',
      was = headerLook;
    headerLook = look;
    if (!was || look === was || look === 'hidden' || viewTransitionRunning()) return;
    // not the header itself: a transform there would pin the fixed tab bar inside it (it docks in on its own)
    for (const part of header.querySelectorAll(':scope > :not(#tabs)'))
      arrive(
        part,
        [
          {opacity: 0, transform: 'translateY(-10px)'},
          {opacity: 1, transform: 'none'},
        ],
        380,
      );
  });

  // the bottom tab bar docks in when leaving a session or finishing onboarding
  let barShown: boolean | undefined;
  $effect(() => {
    const shown = !headerHidden && !tabsHidden;
    if (shown && barShown === false && tabBar && getComputedStyle(tabBar).position === 'fixed')
      animate(tabBar, [{transform: 'translateY(100%)'}, {transform: 'none'}], 420);
    barShown = shown;
  });
</script>

<a href="#v" class="skip">Skip to workout</a>
<header id="header" hidden={headerHidden} bind:this={header}>
  <button class="brand" data-view="today" aria-label="Forma home" onclick={() => goTo('today')}><Brand /></button>
  <Tabs hidden={tabsHidden} bind:element={tabBar} />
  <div class="headActions">
    {#if !tabsHidden}<LevelButton />{/if}
    <button id="guideBtn" class="round" aria-label="Guide" onclick={() => openGuide()}><Icon name="guide" /></button>
  </div>
</header>
<!-- a save that reached neither this device nor the account: on every screen until a save works again -->
{#if saveStatus.dataAtRisk}
  <p id="saveWarning" role="alert" transition:grow>
    <Icon name="alert" size={18} /><span>{saveStatus.dataAtRisk}</span>
  </p>
{/if}
<main id="v" tabindex="-1" class={[screenClass, entering && 'enter']} bind:this={main}>
  {#if screen === 'signin'}
    <SignIn />
  {:else if screen === 'welcome'}
    <Welcome />
  {:else if screen === 'sess'}
    <Session />
  {:else if screen === 'week'}
    <Schedule />
  {:else if screen === 'hist'}
    <Library />
  {:else if screen === 'setup'}
    <Setup />
  {:else}
    <Today />
  {/if}
</main>
<SheetHost />
