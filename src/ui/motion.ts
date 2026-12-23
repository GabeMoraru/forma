/* Interaction motion as Svelte actions. The animating ones are a no-op with reduced motion. */
import {animate, EASE, REDUCED_FADE_MS, reducedMotion} from '../lib/motion.ts';
import type {Action} from 'svelte/action';
import {backOut, cubicOut} from 'svelte/easing';
import {fade, fly, scale, slide, type TransitionConfig} from 'svelte/transition';

const PRESSED = '[aria-pressed=true],[aria-current=true]';

/** A choice group (Lift/No lift, set tabs, RIR, A/B): when the pick changes, its fill slides over from the old one. */
export const pill: Action<HTMLElement> = (group) => {
  let current = group.querySelector<HTMLElement>(':scope>' + PRESSED);
  // ends the slide in progress at once (its finish event would come a frame late)
  let stopRunning: (() => void) | undefined;
  const observer = new MutationObserver(() => {
    const next = group.querySelector<HTMLElement>(':scope>' + PRESSED);
    const previous = current;
    current = next;
    if (!next || next === previous || reducedMotion.matches) return;
    // a first pick (nothing picked before): its fill pops in where it is
    if (!previous?.isConnected) {
      animate(
        next,
        [
          {transform: 'scale(.9)', opacity: 0.6},
          {transform: 'none', opacity: 1},
        ],
        {
          duration: 320,
          easing: EASE.spring,
        },
      );
      return;
    }
    // an interrupted slide starts from where its fill is now, not from the old pick's box
    const ghostNow = group.querySelector<HTMLElement>(':scope>.pill');
    const from = (ghostNow ?? previous).getBoundingClientRect();
    stopRunning?.();
    group.classList.add('pillMoving');
    // its fill at once, not fading in from the old look: the ghost wears it from its first frame, and hands it back
    // whole at the end
    next.style.transitionProperty = 'transform, color';
    const look = getComputedStyle(next);
    const ghost = document.createElement('i');
    ghost.className = 'pill';
    ghost.setAttribute('aria-hidden', 'true');
    Object.assign(ghost.style, {
      left: next.offsetLeft + 'px',
      top: next.offsetTop + 'px',
      width: next.offsetWidth + 'px',
      height: next.offsetHeight + 'px',
      backgroundColor: look.backgroundColor,
      backgroundImage: look.backgroundImage,
      borderRadius: look.borderRadius,
      boxShadow: look.boxShadow,
      // a dimmed group's (RIR during a rest)
      opacity: look.opacity,
    });
    next.classList.add('pillTarget');
    group.prepend(ghost);
    const to = next.getBoundingClientRect();
    const slide = ghost.animate(
      [
        {
          transform: `translate(${from.left - to.left}px,${from.top - to.top}px) scale(${from.width / to.width},${from.height / to.height})`,
          transformOrigin: '0 0',
        },
        {transform: 'none', transformOrigin: '0 0'},
      ],
      {duration: 380, easing: EASE.out},
    );
    const end = () => {
      if (stopRunning !== end) return;
      stopRunning = undefined;
      slide.cancel();
      ghost.remove();
      next.classList.remove('pillTarget');
      group.classList.remove('pillMoving');
      void getComputedStyle(next).backgroundColor;
      next.style.removeProperty('transition-property');
    };
    stopRunning = end;
    slide.onfinish = end;
  });
  observer.observe(group, {subtree: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-current']});
  return {destroy: () => observer.disconnect()};
};

/** Ticks the element in when `value` changes (a new count, a different gym, a calendar day's new state). */
export const pulse: Action<HTMLElement, unknown> = (element, value) => {
  let last = value;
  return {
    update(next) {
      if (next === last) return;
      last = next;
      animate(
        element,
        [
          {opacity: 0.4, transform: 'scale(.94)'},
          {opacity: 1, transform: 'none'},
        ],
        {
          duration: 340,
          easing: EASE.spring,
        },
      );
    },
  };
};

/** Rows of a list rise in one after another. */
export function revealRows(root: Element | null | undefined) {
  if (!root || reducedMotion.matches) return;
  [...root.children].slice(0, 9).forEach((row, i) =>
    row.animate(
      [
        {opacity: 0.45, transform: 'translateY(12px)'},
        {opacity: 1, transform: 'none'},
      ],
      {duration: 340, delay: i * 30, easing: EASE.out, fill: 'backwards'},
    ),
  );
}
export const reveal: Action<HTMLElement> = (root) => {
  revealRows(root);
};

/** Svelte transition: a block opens to its height and folds away (a section, a list row); a quick fade with reduced motion. */
export const grow = (node: Element, {duration = 300} = {}): TransitionConfig =>
  reducedMotion.matches ? fade(node, {duration: REDUCED_FADE_MS}) : slide(node, {duration, easing: cubicOut});
/** Svelte transition: a card rises into place as it fades in; a quick fade with reduced motion. */
export const rise = (node: Element): TransitionConfig =>
  reducedMotion.matches ? fade(node, {duration: REDUCED_FADE_MS}) : fly(node, {y: 14, duration: 340, easing: cubicOut});
/** Svelte transition: a mark or chip pops in with a little overshoot; a quick fade with reduced motion. */
export const popIn = (node: Element): TransitionConfig =>
  reducedMotion.matches
    ? fade(node, {duration: REDUCED_FADE_MS})
    : scale(node, {start: 0.6, duration: 420, easing: backOut});
/** how long a personal best's spark flies: the rest bar's line (RestBar.svelte) arrives as it lands */
export const BEST_SPARK_MS = 420;
/**
 * A mint spark arcs from `from` (where the tap was) into `target`: across on one curve, up on another, so the path
 * bends like a throw. Two nested transforms, nothing laid out. A personal best's is twice the size and always takes
 * `BEST_SPARK_MS`. Returns the ms until it lands (0: it did not fly).
 */
export function flySpark(from: DOMRect, target: Element | null | undefined, is_personal_best = false): number {
  if (!target || reducedMotion.matches) return 0;
  const to = target.getBoundingClientRect(),
    dx = to.left + to.width / 2 - (from.left + from.width / 2),
    dy = to.top + to.height / 2 - (from.top + from.height / 2),
    duration = is_personal_best ? BEST_SPARK_MS : Math.round(Math.min(620, Math.max(380, Math.hypot(dx, dy) * 0.9)));
  const across = document.createElement('i'),
    up = document.createElement('i');
  across.className = is_personal_best ? 'setSpark best' : 'setSpark';
  across.setAttribute('aria-hidden', 'true');
  across.style.left = from.left + from.width / 2 + 'px';
  across.style.top = from.top + from.height / 2 + 'px';
  across.append(up);
  document.body.append(across);
  across.animate([{transform: 'none'}, {transform: `translateX(${dx}px)`}], {
    duration,
    easing: 'cubic-bezier(.45,0,.8,.7)',
  });
  // translate, not transform: the scale below would shrink a transform's distance too
  const flight = up.animate([{translate: '0 0'}, {translate: `0 ${dy}px`}], {
    duration,
    easing: 'cubic-bezier(.2,.55,.4,1)',
  });
  // it swells as it leaves, and splashes flat into the pill as it lands
  up.animate(
    [
      {scale: '.4', opacity: 0},
      {scale: '1.15', opacity: 1, offset: 0.18},
      {scale: '.6 .5', opacity: 1, offset: 0.9},
      {scale: '2 .25', opacity: 0},
    ],
    duration,
  );
  flight.onfinish = flight.oncancel = () => across.remove();
  return duration;
}

/** One mint ring spreads from the middle of `target` and fades, `delay` ms from now. */
export function ringOut(target: Element | null | undefined, delay: number) {
  if (!target || reducedMotion.matches) return;
  const at = target.getBoundingClientRect(),
    ring = document.createElement('i');
  ring.className = 'bestRing';
  ring.setAttribute('aria-hidden', 'true');
  ring.style.left = at.left + at.width / 2 + 'px';
  ring.style.top = at.top + at.height / 2 + 'px';
  document.body.append(ring);
  const spread = ring.animate([{transform: 'scale(.12)'}, {transform: 'none'}], {
    duration: 360,
    delay,
    easing: EASE.out,
  });
  // drawn only once it spreads, and in full until it is most of its size
  ring.animate([{opacity: 0.9}, {opacity: 0.8, offset: 0.45}, {opacity: 0}], {duration: 360, delay});
  spread.onfinish = spread.oncancel = () => ring.remove();
}

/** A field that refused what was typed shakes. */
export const shake = (element: Element | null | undefined) =>
  animate(element, [{transform: 'translateX(-6px)'}, {transform: 'translateX(6px)'}, {transform: 'none'}], 260);

/** A stepper button: tap = one step; hold = repeats, faster and faster (400 ms down to 90 ms). */
export const holdToRepeat: Action<HTMLButtonElement, () => void> = (button, initialStep) => {
  let stepOnce = initialStep,
    timer: ReturnType<typeof setTimeout> | undefined,
    delay = 400,
    repeated = false;
  const stop = () => clearTimeout(timer);
  const repeat = () => {
    repeated = true;
    stepOnce();
    delay = Math.max(90, delay * 0.72);
    timer = setTimeout(repeat, delay);
  };
  const start = (ev: PointerEvent) => {
    if (ev.button) return;
    stop();
    repeated = false;
    delay = 400;
    timer = setTimeout(repeat, delay);
  };
  // the click after a hold is not one more step
  const click = () => {
    if (!repeated) stepOnce();
    repeated = false;
  };
  const noMenu = (ev: Event) => ev.preventDefault();
  button.addEventListener('pointerdown', start);
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(type, stop);
  button.addEventListener('click', click);
  button.addEventListener('contextmenu', noMenu);
  return {
    update: (next) => (stepOnce = next),
    destroy() {
      stop();
      button.removeEventListener('pointerdown', start);
      for (const type of ['pointerup', 'pointerleave', 'pointercancel']) button.removeEventListener(type, stop);
      button.removeEventListener('click', click);
      button.removeEventListener('contextmenu', noMenu);
    },
  };
};

/** Press feedback for every button, also for keyboard activation and taps too quick to paint :active. */
export function installPressFeedback() {
  document.addEventListener(
    'click',
    (event) => {
      const b = (event.target as Element | null)?.closest?.('button');
      // tabs pop their icon in CSS when they become current
      if (!b || b.disabled || b.closest('#tabs')) return;
      const icon = b.querySelector('svg:not(.contours)');
      if (icon) animate(icon, [{scale: '.82'}, {scale: '1'}], {duration: 260, easing: EASE.spring});
      // a tap already shows :active's press; only keyboard activation (detail 0) needs the pulse
      else if (event.detail === 0) animate(b, [{scale: '.96'}, {scale: '1'}], 210);
    },
    true,
  );
  // iOS Safari only shows :active press styles once a touch listener exists.
  document.addEventListener('touchstart', () => {}, {passive: true});
}
