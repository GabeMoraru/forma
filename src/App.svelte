<script lang="ts">
  import {goTo} from './app/navigation.ts';
  import {untrack} from 'svelte';
  import {sheet} from './app/sheet.svelte.ts';
  import {ui, type View} from './app/ui.svelte.ts';
  import {animate, arrive, viewTransitionRunning} from './lib/motion.ts';
  import {
    checkCheers,
    checkRequests,
    keepPublished,
    linkedHandleWaiting,
    sharedProfile,
    sharing,
  } from './app/friends.svelte.ts';
  import {planSettings, settleWeeks, stampPlanned, weekSummary} from './model/points.svelte.ts';
  import {toast} from './lib/feedback.svelte.ts';
  import {saveCfg, saveSess, store} from './model/store.svelte.ts';
  import {account} from './services/cloud.svelte.ts';
  import Icon from './ui/Icon.svelte';
  import Brand from './ui/parts/Brand.svelte';
  import LevelButton from './ui/parts/LevelButton.svelte';
  import SheetHost from './ui/SheetHost.svelte';
  import Tabs from './ui/Tabs.svelte';
  import Toast from './ui/Toast.svelte';
  import Library from './ui/screens/Library.svelte';
  import Schedule from './ui/screens/Schedule.svelte';
  import Session from './ui/screens/Session.svelte';
  import Setup from './ui/screens/Setup.svelte';
  import SignIn from './ui/screens/SignIn.svelte';
  import Today from './ui/screens/Today.svelte';
  import Welcome from './ui/screens/Welcome.svelte';
  import {openFriends, openGuide} from './ui/sheets/index.ts';

  // each week's target freezes once the account's data is in from the server (a cached copy may be stale);
  // a week that just ended says how it went
  // (not during first-run setup: the usual week isn't chosen yet); a change of plan settings re-judges this week
  let planSeen = '';
  $effect(() => {
    if (!ui.serverData || !store.cfg.gyms || store.cfg.onboarding) return;
    const plan = planSettings(),
      replanned = !!planSeen && plan !== planSeen;
    planSeen = plan;
    untrack(() => stampPlanned()).forEach((id) => saveSess(id));
    const ended = settleWeeks(replanned);
    if (!ended) return;
    saveCfg();
    const last = ended.at(-1);
    if (last) untrack(() => toast(weekSummary(last)));
  });

  // while sharing, friends see the latest progress
  $effect(() => {
    if (!ui.booting && store.cfg.gyms && sharing()) keepPublished(sharedProfile());
  });
  // a Home Screen app stays open for days: look for new cheers and requests again when it comes back to the front
  let cheersCheckedAt = 0;
  $effect(() => {
    const look = () => {
      if (document.visibilityState !== 'visible' || Date.now() - cheersCheckedAt < 120_000) return;
      cheersCheckedAt = Date.now();
      checkCheers();
      checkRequests();
    };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  });
  // once signed in and set up: new cheers and friend requests, and a username link this visit opened with
  let greeted = false;
  $effect(() => {
    if (greeted || ui.booting || !store.cfg.gyms || !account.signedIn) return;
    greeted = true;
    untrack(() => {
      // after a moment, so a toast about the week that just ended isn't replaced at once
      setTimeout(() => {
        checkCheers();
        checkRequests();
      }, 3500);
      if (linkedHandleWaiting()) openFriends();
    });
  });

  let main: HTMLElement;
  let tabBar = $state<HTMLElement>();
  const screen = $derived(account.signedOut ? 'signin' : !store.cfg.gyms ? 'welcome' : ui.view);
  const headerHidden = $derived(screen === 'sess' || screen === 'signin' || screen === 'welcome');
  const tabsHidden = $derived(!!store.cfg.onboarding);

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
      300,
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
        320,
      );
  });

  // the bottom tab bar docks in when leaving a session or finishing onboarding
  let barShown: boolean | undefined;
  $effect(() => {
    const shown = !headerHidden && !tabsHidden;
    if (shown && barShown === false && tabBar && getComputedStyle(tabBar).position === 'fixed')
      animate(tabBar, [{transform: 'translateY(100%)'}, {transform: 'none'}], 340);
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
<Toast />
<SheetHost />
