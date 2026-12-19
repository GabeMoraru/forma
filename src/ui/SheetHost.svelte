<script lang="ts">
  import {on} from 'svelte/events';
  import {closeSheet, sheet, type SheetContent} from '../app/sheet.svelte.ts';
  import {animate, DUR, EASE, REDUCED_FADE_MS, reducedMotion} from '../lib/motion.ts';
  import Icon from './Icon.svelte';

  let dialog: HTMLDialogElement;
  let body = $state<HTMLElement>();
  const content = $derived(sheet.content);
  // a closed sheet's content (and any demo in it) goes once the close animation is over
  let shown = $state<SheetContent | null>(null);
  // on phones the sheet is pinned to the bottom edge (app.css) and slides; on wide screens it is a centered card
  const bottomSheet = matchMedia('(max-width: 800px)');
  // the close animation in progress: the dialog stays open (and modal) until it ends
  let exit: Animation | undefined, exitBackdrop: Animation | undefined;

  $effect(() => {
    if (sheet.open && content) {
      shown = content;
      if (exit) reopen();
      else if (!dialog.open) dialog.showModal();
    } else if (!sheet.open && dialog.open && !exit) close();
  });

  /** Animates ::backdrop where WAAPI can target it; elsewhere the backdrop simply goes with the dialog. */
  function animateBackdrop(frames: Keyframe[], timing: KeyframeAnimationOptions) {
    try {
      return dialog.animate(frames, {...timing, pseudoElement: '::backdrop'});
    } catch {
      return undefined;
    }
  }

  // One close path for every engine: the real dialog leaves from wherever it is (mid-open, dragged), then closes.
  let releaseVelocity = 0;
  function close() {
    const look = getComputedStyle(dialog),
      from = {transform: look.transform, opacity: look.opacity},
      backdropOpacity = getComputedStyle(dialog, '::backdrop').opacity,
      velocity = releaseVelocity;
    releaseVelocity = 0;
    for (const running of dialog.getAnimations()) running.cancel();
    dialog.style.transform = '';
    dialog.classList.add('closing');
    let frames: Keyframe[], timing: KeyframeAnimationOptions;
    if (reducedMotion.matches) {
      frames = [{opacity: from.opacity}, {opacity: 0}];
      timing = {duration: REDUCED_FADE_MS, easing: 'linear'};
    } else if (bottomSheet.matches) {
      frames = [{transform: from.transform}, {transform: 'translateY(100%)'}];
      const remaining = dialog.offsetHeight - new DOMMatrix(from.transform).m42;
      // a flick keeps going at about the finger's speed; a plain close speeds away
      timing = velocity
        ? {duration: Math.min(260, Math.max(150, remaining / Math.max(velocity, 1.5))), easing: EASE.out}
        : {duration: 240, easing: EASE.in};
    } else {
      frames = [from, {transform: 'translateY(10px) scale(.97)', opacity: 0}];
      timing = {duration: DUR.fast, easing: EASE.in};
    }
    exit = dialog.animate(frames, {...timing, fill: 'forwards'});
    exitBackdrop = animateBackdrop([{opacity: backdropOpacity}, {opacity: 0}], {
      duration: timing.duration,
      fill: 'forwards',
    });
    exit.onfinish = finishClose;
  }
  // a sheet opened again while it was leaving comes back from where it is
  function reopen() {
    const look = getComputedStyle(dialog),
      backdropOpacity = getComputedStyle(dialog, '::backdrop').opacity;
    const from = {transform: look.transform, opacity: look.opacity};
    exit?.cancel();
    exitBackdrop?.cancel();
    exit = exitBackdrop = undefined;
    dialog.classList.remove('closing');
    if (reducedMotion.matches) {
      const fade = {duration: REDUCED_FADE_MS, easing: 'linear'};
      dialog.animate([{opacity: from.opacity}, {opacity: 1}], fade);
      animateBackdrop([{opacity: backdropOpacity}, {opacity: 1}], fade);
      return;
    }
    dialog.animate([from, {transform: 'none', opacity: 1}], {duration: 320, easing: EASE.sheet});
    animateBackdrop([{opacity: backdropOpacity}, {opacity: 1}], {duration: 200});
  }
  function finishClose() {
    if (sheet.open) return;
    if (dialog.open) dialog.close();
    exit?.cancel();
    exitBackdrop?.cancel();
    exit = exitBackdrop = undefined;
    dialog.classList.remove('closing');
    dialog.style.transform = '';
    dialog.style.removeProperty('--drag');
    wasOpen = false;
    shown = null;
  }

  /** The sheet follows its content's new height instead of jumping. On a phone it is pinned to the bottom edge, so
   * growing it rises into place (a transform: no layout each frame); shrinking, and a sheet still sliding in, follow
   * the height. */
  function followHeight(heightBefore: number, heightAfter: number, duration: number) {
    const rises = heightAfter > heightBefore && bottomSheet.matches && !dialog.getAnimations().length;
    animate(
      dialog,
      rises
        ? [{transform: `translateY(${heightAfter - heightBefore}px)`}, {transform: 'none'}]
        : [{height: heightBefore + 'px'}, {height: heightAfter + 'px'}],
      {duration, easing: EASE.sheet},
    );
  }

  // The second tap of a double tap lands on whatever the first one just brought up, at the same spot (a double tap on
  // Finish session would close the reward sheet at once): it is dropped. Timed on the document timeline, the clock
  // the arrival animations run on.
  const DOUBLE_TAP_MS = 400,
    DOUBLE_TAP_SLOP_PX = 40;
  const timelineNow = () => Number(document.timeline.currentTime ?? 0);
  let lastTap = {x: 0, y: 0, at: -Infinity},
    tapThatBroughtContent: typeof lastTap | null = null;
  $effect(() =>
    on(document, 'click', (e) => (lastTap = {x: e.clientX, y: e.clientY, at: timelineNow()}), {capture: true}),
  );
  const isSecondTapOfDoubleTap = (e: MouseEvent) =>
    !!tapThatBroughtContent &&
    timelineNow() - tapThatBroughtContent.at < DOUBLE_TAP_MS &&
    Math.hypot(e.clientX - tapThatBroughtContent.x, e.clientY - tapThatBroughtContent.y) < DOUBLE_TAP_SLOP_PX;

  // the next content in an open sheet slides in; 'swap' redraws in place and keeps the scroll position
  let lastSerial = 0,
    wasOpen = false;
  $effect.pre(() => {
    const c = shown;
    if (!c || c.serial === lastSerial) return;
    const arriving = wasOpen && dialog.open && !exit,
      top = dialog.scrollTop,
      heightBefore = dialog.offsetHeight;
    lastSerial = c.serial;
    // 'swap' redraws what is already there (a choice made in the sheet): a tap right after it is meant
    tapThatBroughtContent = c.arrival !== 'swap' && timelineNow() - lastTap.at < DOUBLE_TAP_MS ? lastTap : null;
    queueMicrotask(() => {
      wasOpen = dialog.open;
      dialog.scrollTop = c.arrival === 'swap' ? top : 0;
      if (!arriving) return;
      if (c.arrival !== 'swap')
        animate(body, [
          {opacity: 0.5, transform: `translateX(${c.arrival === 'back' ? -18 : 18}px)`},
          {opacity: 1, transform: 'none'},
        ]);
      // the sheet grows or shrinks to its new content instead of jumping
      const heightAfter = dialog.offsetHeight;
      if (Math.abs(heightAfter - heightBefore) > 2) followHeight(heightBefore, heightAfter, 320);
    });
  });

  // content that grows or shrinks in place (a switch showing its options, a field's message): the sheet follows it
  // instead of jumping; opening, closing, dragging and the slides above leave it alone
  $effect(() => {
    if (!body) return;
    let last = 0;
    const observer = new ResizeObserver(() => {
      const was = last;
      last = dialog.offsetHeight;
      if (!was || !dialog.open || exit || drag || Math.abs(last - was) < 3 || dialog.getAnimations().length) return;
      followHeight(was, last, 280);
    });
    observer.observe(body);
    return () => observer.disconnect();
  });

  // Drag down to close: from the header, or from the body when it is scrolled to the top. Touch events (not
  // pointer events) so the body can take over a pull that would otherwise scroll.
  let drag:
    | {startX: number; startY: number; y: number; time: number; velocity: number; offset: number; decided: boolean}
    | undefined;
  let frame = 0;
  function paintDrag() {
    frame = 0;
    // with reduced motion the sheet stays put, but a swipe down still closes it
    if (!drag || reducedMotion.matches) return;
    dialog.style.transform = `translateY(${drag.offset}px)`;
    dialog.style.setProperty('--drag', String(Math.max(0, drag.offset) / dialog.offsetHeight));
  }
  function touchStart(e: TouchEvent) {
    const target = e.target as Element;
    if (e.touches.length !== 1 || exit || !bottomSheet.matches) return;
    // 3D demos and inputs use their own drags; a press on a control is a tap (a drag would eat its click)
    if (target.closest('canvas, button, a, input, textarea, select')) return;
    const touch = e.touches[0];
    drag = {
      startX: touch.clientX,
      startY: touch.clientY,
      y: touch.clientY,
      time: e.timeStamp,
      velocity: 0,
      offset: 0,
      decided: !!target.closest('.sheetHead'),
    };
  }
  function touchMove(e: TouchEvent) {
    if (!drag) return;
    const touch = e.touches[0];
    if (!drag.decided) {
      // the first move decides: a pull down at the top drags the sheet, anything else scrolls
      const dy = touch.clientY - drag.startY;
      if (dy <= 0 || Math.abs(dy) < Math.abs(touch.clientX - drag.startX) || dialog.scrollTop > 0) {
        drag = undefined;
        return;
      }
      drag.decided = true;
    }
    if (!dialog.classList.contains('dragging')) {
      // grab the sheet where it is, even mid-open
      const offsetNow = new DOMMatrix(getComputedStyle(dialog).transform).m42;
      for (const running of dialog.getAnimations()) running.cancel();
      drag.startY -= offsetNow;
      dialog.classList.add('dragging');
    }
    e.preventDefault();
    const raw = touch.clientY - drag.startY,
      instant = (touch.clientY - drag.y) / Math.max(1, e.timeStamp - drag.time);
    drag.velocity = 0.6 * instant + 0.4 * drag.velocity;
    drag.y = touch.clientY;
    drag.time = e.timeStamp;
    // pulled up past its rest it only gives a little
    drag.offset = raw > 0 ? raw : raw * 0.2;
    frame ||= requestAnimationFrame(paintDrag);
  }
  function touchEnd(e: TouchEvent) {
    if (!drag || !dialog.classList.contains('dragging')) {
      drag = undefined;
      return;
    }
    cancelAnimationFrame(frame);
    paintDrag();
    const {offset, time} = drag,
      velocity = e.timeStamp - time > 80 ? 0 : drag.velocity;
    drag = undefined;
    dialog.classList.remove('dragging');
    if (e.type === 'touchend' && offset > 0 && (velocity > 0.5 || offset > dialog.offsetHeight * 0.25)) {
      releaseVelocity = Math.max(velocity, 0.01);
      closeSheet();
      return;
    }
    const backdropOpacity = getComputedStyle(dialog, '::backdrop').opacity;
    dialog.style.transform = '';
    dialog.style.removeProperty('--drag');
    if (reducedMotion.matches) return;
    dialog.animate([{transform: `translateY(${offset}px)`}, {transform: 'none'}], {duration: 420, easing: EASE.spring});
    animateBackdrop([{opacity: backdropOpacity}, {opacity: 1}], {duration: 300});
  }
  $effect(() => on(dialog, 'touchmove', touchMove, {passive: false}));
</script>

<dialog
  id="panel"
  aria-labelledby="sheetTitle"
  bind:this={dialog}
  onclose={() => {
    // reopened before this event arrived: nothing to do
    if (dialog.open) return;
    sheet.open = false;
    finishClose();
  }}
  oncancel={(e) => {
    // Escape slides the sheet away like every other close
    e.preventDefault();
    closeSheet();
  }}
  onclickcapture={(e) => {
    if (!isSecondTapOfDoubleTap(e)) return;
    e.stopPropagation();
    e.preventDefault();
  }}
  onclick={(e) => {
    if (e.target === dialog) closeSheet();
  }}
  ontouchstart={touchStart}
  ontouchend={touchEnd}
  ontouchcancel={touchEnd}
>
  {#if shown}
    {@const Body = shown.body}
    <div class="sheetBody" bind:this={body}>
      <div class="sheetHead">
        <!-- a sheet opened from another one shows Back (to it) in place of Close -->
        {#if shown.onClose}
          <button id="shClose" class="round" aria-label="Back" onclick={shown.onClose}><Icon name="left" /></button>
        {/if}
        <h2 id="sheetTitle">{shown.title}</h2>
        {#if !shown.onClose}
          <button id="shClose" class="round" aria-label="Close" onclick={closeSheet}><Icon name="close" /></button>
        {/if}
      </div>
      {#key shown.arrival === 'swap' ? shown.body : shown.serial}
        <Body {...shown.props} />
      {/key}
    </div>
  {/if}
</dialog>
