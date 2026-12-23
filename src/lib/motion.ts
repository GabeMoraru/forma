/* Motion primitives shared by components, actions and the 3D demos. Everything respects reduced motion.
   Curves and durations are the CSS tokens in base.css :root (--ease-*, --dur-*), the one place they are defined. */
import {tick} from 'svelte';

export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const tokens = new Map<string, string>();
function cssToken(name: string): string {
  let value = tokens.get(name);
  if (!value) {
    value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    if (!value) throw new Error('Missing CSS motion token ' + name + ' (base.css :root)');
    tokens.set(name, value);
  }
  return value;
}
const milliseconds = (name: string) => {
  const value = cssToken(name);
  return parseFloat(value) * (value.endsWith('ms') ? 1 : 1000);
};

/** Easing curves (read lazily: the stylesheet loads after this module). */
export const EASE = {
  /** settles in: most entrances and slides */
  get out() {
    return cssToken('--ease-out');
  },
  /** speeds away: exits */
  get in() {
    return cssToken('--ease-in');
  },
  /** a little overshoot (≈1.08) for pops and snaps */
  get spring() {
    return cssToken('--ease-spring');
  },
  /** bottom sheets sliding up from the edge */
  get sheet() {
    return cssToken('--ease-sheet');
  },
};
/** Durations in milliseconds. */
export const DUR = {
  get fast() {
    return milliseconds('--dur-fast');
  },
  get base() {
    return milliseconds('--dur-base');
  },
  get slow() {
    return milliseconds('--dur-slow');
  },
};
/** the opacity-only fade that stands in for movement with reduced motion */
export const REDUCED_FADE_MS = 150;

/** Plays a WAAPI animation unless the user prefers reduced motion. */
export function animate(
  element: Element | null | undefined,
  frames: Keyframe[],
  options: number | KeyframeAnimationOptions = 340,
): Animation | undefined {
  if (reducedMotion.matches || !element) return undefined;
  const timing = typeof options === 'number' ? {duration: options, easing: EASE.out} : {easing: EASE.out, ...options};
  return element.animate(frames, timing);
}

/** Moves an element in; with reduced motion it only fades in, briefly (screens, sheets). */
export function arrive(
  element: Element | null | undefined,
  frames: Keyframe[],
  options: number | KeyframeAnimationOptions = 340,
): Animation | undefined {
  if (!element) return undefined;
  if (reducedMotion.matches)
    return element.animate([{opacity: 0.4}, {opacity: 1}], {duration: REDUCED_FADE_MS, easing: 'linear'});
  return animate(element, frames, options);
}

/**
 * Runs `change` (synchronous DOM or class changes) and slides each of `elements` from where it was to where it
 * lands, instead of jumping there (FLIP); one inside another slides by what is left. Without movement under reduced
 * motion.
 */
export function glide(
  elements: Iterable<Element>,
  change: () => void,
  options: number | KeyframeAnimationOptions = 360,
) {
  const before = new Map([...elements].map((element) => [element, element.getBoundingClientRect()]));
  change();
  const moved = new Map<Element, {dx: number; dy: number}>();
  for (const [element, from] of before) {
    if (!element.isConnected) continue;
    const to = element.getBoundingClientRect();
    moved.set(element, {dx: from.left - to.left, dy: from.top - to.top});
  }
  for (const [element, {dx, dy}] of moved) {
    let around = element.parentElement;
    while (around && !moved.has(around)) around = around.parentElement;
    const carried = around && moved.get(around),
      x = dx - (carried?.dx ?? 0),
      y = dy - (carried?.dy ?? 0);
    if (Math.abs(x) >= 1 || Math.abs(y) >= 1)
      animate(element, [{transform: `translate(${x}px,${y}px)`}, {transform: 'none'}], options);
  }
}

let running: ViewTransition | undefined;
/**
 * Runs `update` (a screen change) as a View Transition where the browser has them: the screen slides by
 * `direction` and shared elements morph (CSS in shell.css under html[data-nav]). Elsewhere it just runs `update`.
 */
export function viewTransition(direction: 'push' | 'pop', update: () => void): ViewTransition | undefined {
  if (reducedMotion.matches || !document.startViewTransition) {
    update();
    return undefined;
  }
  const root = document.documentElement;
  root.dataset.nav = direction;
  const transition = document.startViewTransition(async () => {
    update();
    await tick();
  });
  running = transition;
  // a skipped transition (a newer one, a covering sheet) rejects `ready`; the update still runs
  transition.ready.catch(() => {});
  transition.finished.finally(() => {
    if (running === transition) delete root.dataset.nav;
  });
  return transition;
}
/** true while a View Transition changes the screen (WAAPI screen slides stand down) */
export const viewTransitionRunning = () => 'nav' in document.documentElement.dataset;

const moving = (element: Element | null) => !!element?.getAnimations().some((a) => a.playState === 'running');
/**
 * true while the screen changes or a sheet slides (#v, #panel): canvases drawn on the main thread (exercise demos,
 * the hero) hold still meanwhile, so the motion gets every frame on a phone.
 */
export const screenOrSheetMoving = () =>
  viewTransitionRunning() || moving(document.getElementById('panel')) || moving(document.getElementById('v'));
