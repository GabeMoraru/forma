// Run with Playwright. No static interactions: every tap that changes what is on screen starts an animation.
// It crawls the app instead of listing buttons. From a few saved states (first run, gym setup, the onboarding
// schedule, Today, Today after a skip, a workout, its rest, a finished workout, signed in with Friends) it opens each
// screen, taps every visible control there (one click event from page JS, so a button's own :active press and focus
// styles never count) and follows each tap that opens another screen or sheet without saving anything, up to
// MAX_DEPTH deep.
// A tap changed the screen when what is drawn differs once it settles (boxes, text, colors, transforms of every
// visible element, on the page: what scrolling alone brings into view is no change; clocks and endless loops left
// out). It animated when a WAAPI animation, CSS animation or transition, or View Transition started on something
// visible (a button's press pulse aside), and every element it changed is in, around or pushed along (after one
// that animates its size) by something that animated: a message popping in while the list behind it jumps fails.
// No-preference motion only: with reduced motion most of this motion is meant to be absent (CLAUDE.md), see motion.js.
// TAPS_VERBOSE=1 prints every tap.
import assert from 'node:assert/strict';
import {availableParallelism} from 'node:os';
import open, {launch} from './support/app.js';
import fakeFirebase from './support/firebase.js';
import GYMS from './support/gyms.js';
import {logKey, sessionId} from '../src/model/keys.ts';

// pages at once: TAPS_PAGES (CI's taps jobs), else by core: a page mostly waits, so alone on a small machine one and a
// half a core, but half a core on a bigger one, where other test files run beside this one (npm test: scripts/parallel.js)
const CORES = availableParallelism();
const WORKERS = process.env.TAPS_PAGES
  ? Number(process.env.TAPS_PAGES)
  : Math.max(2, Math.min(8, Math.floor(CORES * (CORES < 8 ? 1.5 : 0.5))));
if (!(Number.isInteger(WORKERS) && WORKERS > 0)) throw new Error('TAPS_PAGES must be a positive whole number');
// TAPS_SHARD=2/3 crawls the second of three shares of the starting scenes, by part (CI's taps jobs split the crawl)
const [SHARD, SHARDS] = (process.env.TAPS_SHARD ?? '1/1').split('/').map(Number);
if (!(Number.isInteger(SHARD) && Number.isInteger(SHARDS) && SHARD >= 1 && SHARD <= SHARDS))
  throw new Error('TAPS_SHARD must be <shard>/<shards>, e.g. 2/3');
// taps past a scene's own path that open more screens or sheets to crawl
const MAX_DEPTH = 2;
// how long a tap may take to start doing something (a slow runner, an awaited sheet) before it counts as doing nothing,
// and the least time from a tap to its snapshot (a late-reacting sheet on CI is still caught)
const REACTION_MS = 300,
  SNAPSHOT_FLOOR_MS = 250;
// controls that look alike (same tag, id, data-* names, classes, pressed state): tap the first two and the last
const PER_KIND = 3;
// Taps that may change the screen without animating, each with its reason. Keep this tiny.
// [scene pattern, control pattern, reason]
const EXEMPT = [];

// signed in (the Firebase stand-in), set up and today's workout done: Today shows it and invites to share, Progress, Friends
const TODAY = new Date().toLocaleDateString('sv'),
  FINISHED = {
    id: sessionId(TODAY, 'UA'),
    date: TODAY,
    tpl: 'UA',
    gym: 'home',
    blk: 'a1',
    micro: 1,
    log: {[logKey('UA', 0)]: [100, 95].map((load) => ({load, reps: 6, rir: 1, ts: Date.now()}))},
    done: true,
    started: Date.now() - 3600000,
    finished: Date.now(),
  };
const SIGNED_IN = {
  uid: 'u1',
  docs: {
    'data/users/u1/cfg': {
      j: JSON.stringify({
        days: [0, 1, 2, 3, 4, 5, 6].map((d) => ({g: 'home', s: [1, 2, 4, 5].includes(d) ? 'pref' : 'rest'})),
        gyms: GYMS,
        on: {},
        skip: {},
        keep: {},
        steps: {},
        gym: {},
        setup: {},
        eqv: 2,
      }),
    },
    ['data/users/u1/' + FINISHED.id]: {j: JSON.stringify(FINISHED)},
  },
};

/** In the page, before the app: restores a saved state, records animations and settles. Exposed as window.__taps. */
function pageTools({signedIn, perKind, reactionMs, snapshotFloorMs}) {
  const pending = sessionStorage.getItem('__tapsRestore');
  if (pending) {
    const {local, session} = JSON.parse(pending);
    localStorage.clear();
    sessionStorage.clear();
    for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v);
    for (const [k, v] of Object.entries(session)) sessionStorage.setItem(k, v);
  }
  // fakeFirebase's source is prepended to this script (see workerPage)
  if (sessionStorage.getItem('__tapsSignedIn')) window.__fakeFirebase(signedIn);

  const tools = (window.__taps = {});
  // clocks, demos' captions and other things that change by themselves (found per scene, see markVolatile)
  const volatile = new WeakSet(),
    looping = new WeakSet();
  const inVolatile = (el) => {
    for (let n = el; n; n = n.parentElement) if (volatile.has(n)) return true;
    return false;
  };
  const drawn = (el) => {
    if (!el?.isConnected || !el.checkVisibility?.({visibilityProperty: true})) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };

  // ---- every animation that starts while a tap is recorded
  let recording = false;
  let log = [];
  const note = (kind, target, detail) => {
    // where it sits, for an element that leaves when its animation ends (what follows it moves up)
    if (recording)
      log.push({
        kind,
        target,
        detail,
        drawn: kind === 'view-transition' || drawn(target),
        parent: target.parentElement,
        next: target.nextElementSibling,
      });
  };
  const nativeAnimate = Element.prototype.animate;
  Element.prototype.animate = function (frames, options) {
    const animation = nativeAnimate.call(this, frames, options);
    note('waapi', this, {
      frames: Array.isArray(frames) ? frames : [],
      duration: Number(animation.effect.getTiming().duration) || 0,
      pseudo: typeof options === 'object' ? options.pseudoElement : undefined,
    });
    return animation;
  };
  const nativeViewTransition = Document.prototype.startViewTransition;
  if (nativeViewTransition)
    Document.prototype.startViewTransition = function (...args) {
      note('view-transition', document.documentElement, {});
      return nativeViewTransition.apply(this, args);
    };
  document.addEventListener('animationstart', (e) => note('css-animation', e.target, {name: e.animationName}), true);
  document.addEventListener('transitionrun', (e) => note('css-transition', e.target, {property: e.propertyName}), true);

  // ---- quiet: no animation running (endless ones aside) and no DOM change for a moment
  let lastMutation = performance.now();
  let watchVolatile = null;
  new MutationObserver((records) => {
    for (const r of records) {
      const target = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      // a playing demo's phase (tempoTick): only that attribute ticks, the labels' text and boxes still count
      if (r.attributeName === 'data-phase' && target?.matches('.repTempo')) continue;
      // the screen itself drops its entrance class once (App.svelte), and is never volatile
      if (watchVolatile && target && target.tagName !== 'MAIN') {
        const times = watchVolatile.get(target) || [];
        if (!times.length || performance.now() - times.at(-1) > 200) times.push(performance.now());
        watchVolatile.set(target, times);
      }
      // inline styles change with drags and per-frame art (the dumbbell's bob); animations count as busy instead
      if (r.attributeName === 'style') continue;
      if (target && !inVolatile(target) && target.tagName !== 'CANVAS') {
        lastMutation = performance.now();
        return;
      }
    }
  }).observe(document, {subtree: true, childList: true, attributes: true, characterData: true});
  // a loop, or the rest bar's countdown: part of the scene, not a tap's motion settling
  const ambient = (a) => a.effect?.getComputedTiming().endTime > 3000;
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  const busy = () =>
    'nav' in document.documentElement.dataset ||
    document
      .getAnimations()
      .some((a) => a.playState === 'running' && !ambient(a) && !(a.effect.target && inVolatile(a.effect.target)));
  tools.settle = async (minMs = 40, quietMs = 100, maxMs = 4000) => {
    const start = performance.now();
    await sleep(minMs);
    while (busy() || performance.now() - lastMutation < quietMs) {
      if (performance.now() - start > maxMs) return false;
      await sleep(25);
    }
    return true;
  };

  // ---- what is drawn: one signature per visible element, independent of scrolling
  const props = [
    'color',
    'backgroundColor',
    'backgroundImage',
    'opacity',
    'transform',
    'borderTopColor',
    'borderBottomColor',
    'borderTopWidth',
    'boxShadow',
    'fill',
    'stroke',
    'filter',
    'fontWeight',
    'clipPath',
  ];
  const tempoColors = ['color', 'borderTopColor', 'borderBottomColor'];
  const ownText = (el) => {
    let text = '';
    for (const n of el.childNodes) if (n.nodeType === 3) text += n.data;
    return text.trim().replace(/\s+/g, ' ');
  };
  // half pixels are common (a 14 px icon's path is 10.5 tall) and measure a hair off after a scroll: they always round down
  const wholePx = (x) => Math.round(x - 0.01);
  /**
   * Map signature → {count, shown, el, look}: `shown` of them on screen now. Positions are in their scroller
   * (scrolling moves nothing); on the page, what is pinned (fixed, sticky, or inside one) is where it shows.
   */
  tools.snapshot = () => {
    // what a long loop moves, from the first time it is seen: a few slow glows can end between two snapshots
    for (const a of document.getAnimations())
      if (a.playState === 'running' && ambient(a) && a.effect.target) looping.add(a.effect.target);
    const all = document.querySelectorAll('*');
    // whether or not it overflows now: a sheet that a tap makes overflow keeps the same coordinates
    const scrollers = new Set([document.documentElement]);
    const scrollerOf = new Map(),
      pinned = new Set(),
      skipped = new Set();
    const signatures = new Map();
    for (const el of all) {
      const parent = el.parentElement;
      if (volatile.has(el) || looping.has(el) || (parent && skipped.has(parent)) || el.tagName === 'CANVAS') {
        skipped.add(el);
        continue;
      }
      if (parent) scrollerOf.set(el, scrollers.has(parent) ? parent : scrollerOf.get(parent));
      if (['HEAD', 'SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE'].includes(el.tagName)) continue;
      const look = getComputedStyle(el);
      if (/auto|scroll/.test(look.overflowY + look.overflowX)) scrollers.add(el);
      if (pinned.has(parent) || /fixed|sticky/.test(look.position)) pinned.add(el);
      if (!el.checkVisibility({visibilityProperty: true, opacityProperty: true})) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 && r.height <= 0) continue;
      const shown = r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
      // inside a scroller (a sheet): where it is in that; on the page: on the page, unless pinned
      const inner = scrollerOf.get(el),
        scroller =
          inner && inner !== document.documentElement ? inner : pinned.has(el) ? null : document.documentElement,
        origin =
          scroller && scroller !== document.documentElement ? scroller.getBoundingClientRect() : {left: 0, top: 0};
      const parts = [
        el.tagName,
        wholePx(r.left - origin.left + (scroller?.scrollLeft ?? 0)),
        wholePx(r.top - origin.top + (scroller?.scrollTop ?? 0)),
        wholePx(r.width),
        wholePx(r.height),
        ownText(el),
        // a demo's tempo label lights with its phase (tempoTick): its color ticks, and the borders' currentColor with it
        ...props.map((name) => (tempoColors.includes(name) && el.matches('.repTempo [data-seg]') ? '' : look[name])),
        el.getAttribute('d') || el.getAttribute('points') || el.getAttribute('href') || '',
        el.tagName === 'INPUT' ? el.value + (el.checked ? '✓' : '') : '',
      ];
      if (el.matches('button, label, input, [role=button], [role=switch]'))
        for (const pseudo of ['::before', '::after']) {
          const p = getComputedStyle(el, pseudo);
          parts.push(p.content, p.backgroundColor, p.transform, p.opacity);
        }
      const signature = parts.join('|');
      // the same look anywhere: what moved and changed nothing else
      const seen = signatures.get(signature) || {count: 0, shown: 0, el, look: [parts[0], ...parts.slice(3)].join('|')};
      seen.count++;
      if (shown) {
        if (!seen.shown) seen.el = el;
        seen.shown++;
      }
      signatures.set(signature, seen);
    }
    return signatures;
  };
  tools.describeElement = (el) => {
    const label = el.getAttribute('aria-label'),
      text = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    let d = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '');
    for (const a of el.attributes) if (a.name.startsWith('data-')) d += `[${a.name}=${a.value}]`;
    if (!el.id && el.classList.length) d += '.' + [...el.classList].slice(0, 2).join('.');
    if (label) d += `[aria-label="${label}"]`;
    if (text) d += ` "${text}"`;
    return d;
  };
  /**
   * what differs between two snapshots: up to a few elements that came and went. `shownOnly`: only what is on
   * screen on its side and nowhere on the other (not what scrolling alone brought into view).
   */
  tools.difference = (before, after, shownOnly = false) => {
    const changes = [],
      elements = [];
    let count = 0;
    for (const [from, to, sign] of [
      [after, before, '+'],
      [before, after, '−'],
    ]) {
      // `moved`: its look is on the other side, elsewhere
      const looks = new Set([...to.values()].map((x) => x.look));
      for (const [signature, {count: total, shown, el, look}] of from)
        if ((shownOnly ? shown : total) > (to.get(signature)?.count || 0)) {
          count++;
          elements.push({el, moved: looks.has(look)});
          if (changes.length < 6) changes.push(sign + ' ' + tools.describeElement(el));
        }
    }
    return {count, changes, elements};
  };
  const same = (a, b) => tools.difference(a, b).count === 0;

  /**
   * Marks what changes by itself, again and again: a countdown, the dumbbell's bob, a demo's caption (once is not
   * enough: a screen drops its entrance class once). Watches `ms`, and on past it until whatever has changed only once
   * has had `tickMs` to change again (anything ticking every 1.2 s or faster), up to `maxMs`. Returns their paths to
   * mark them again.
   */
  tools.findVolatile = async (ms = 1100, tickMs = 1200, maxMs = 2400) => {
    // per-frame art a busy runner may not draw often enough to be seen changing: the dumbbell's bob (an inline
    // --bob) and a demo's rep progress (inline scaleX); and the Add to Home Screen demo's caption, whose longest scene
    // (2.8 s) outlasts tickMs; a countdown's colon, which only moves when the digits beside it do
    for (const el of document.querySelectorAll('.model, .repCycle i, .a2hsSay, .rollingDigits')) volatile.add(el);
    watchVolatile = new Map();
    const start = performance.now();
    await sleep(ms);
    for (;;) {
      const now = performance.now(),
        lastOnce = Math.max(...[...watchVolatile.values()].filter((times) => times.length === 1).map(([t]) => t));
      if (!(lastOnce + tickMs > now) || now - start >= maxMs) break;
      await sleep(Math.min(lastOnce + tickMs - now, start + maxMs - now));
    }
    for (const [el, times] of watchVolatile)
      if (times.length > 1 && el.isConnected && el !== document.body && el !== document.documentElement)
        volatile.add(el);
    watchVolatile = null;
    volatilePaths = [];
    for (const el of document.querySelectorAll('body *')) if (volatile.has(el)) volatilePaths.push(pathOf(el));
    return volatilePaths;
  };
  const pathOf = (el) => {
    if (el.id) return '#' + CSS.escape(el.id);
    if (!el.parentElement || el.parentElement === document.documentElement) return el.tagName.toLowerCase();
    return pathOf(el.parentElement) + '>:nth-child(' + ([...el.parentElement.children].indexOf(el) + 1) + ')';
  };
  // kept to mark them again after a tap that draws the scene anew (another gym's chip reopens its sheet)
  let volatilePaths = [];
  tools.markVolatile = (paths) => {
    volatilePaths = paths;
    for (const path of paths) for (const el of document.querySelectorAll(path)) volatile.add(el);
  };

  // ---- the scene: its controls, and a key for a screen or sheet already crawled
  const CONTROLS =
    'button, [role=button], [role=switch], a[href], summary, label, input[type=checkbox], input[type=radio]';
  tools.controls = () => {
    const scope = document.querySelector('dialog[open]') || document,
      controls = [],
      exempt = [];
    for (const el of scope.querySelectorAll(CONTROLS)) {
      if (el.matches('label') && !['checkbox', 'radio'].includes(el.control?.type)) continue;
      // a checkbox's label is tapped instead of the box
      if (el.matches('input') && el.labels?.length) continue;
      if (el.disabled || el.closest('[inert], fieldset:disabled') || el.getAttribute('aria-disabled') === 'true')
        continue;
      if (!el.checkVisibility({visibilityProperty: true, opacityProperty: true})) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      if (el.matches('a[href]')) {
        const to = new URL(el.href, location.href);
        if (to.origin + to.pathname !== location.origin + location.pathname) {
          exempt.push(tools.describeElement(el) + ': leaves the app');
          continue;
        }
      }
      controls.push(el);
    }
    const kinds = new Map();
    const described = controls.map((el) => {
      const desc = tools.describeElement(el);
      const kind = [
        el.tagName,
        el.id,
        el.getAttribute('role'),
        [...el.attributes]
          .filter((a) => a.name.startsWith('data-'))
          .map((a) => a.name)
          .join(','),
        [...el.classList].sort().join('.'),
        el.getAttribute('aria-pressed'),
        el.getAttribute('aria-checked'),
        el.getAttribute('aria-current'),
      ].join('|');
      const group = kinds.get(kind) || [];
      group.push(desc);
      kinds.set(kind, group);
      return {desc, kind};
    });
    // the same description twice: which one
    const seen = new Map();
    const all = described.map((c) => {
      const occurrence = seen.get(c.desc) || 0;
      seen.set(c.desc, occurrence + 1);
      return {...c, occurrence};
    });
    const picked = all.filter((c) => {
      const group = all.filter((x) => x.kind === c.kind);
      const at = group.indexOf(c);
      return group.length <= perKind || at < perKind - 1 || at === group.length - 1;
    });
    // where a control was tapped: its sheet (by title) or screen, and its kind
    const place = tools.sheetTitle() ?? screenName();
    return {controls: picked.map((c) => ({...c, placeAndKind: place + '|' + c.kind})), exempt, key: tools.key(all)};
  };
  // main's class names the screen (App.svelte); `enter` comes and goes with its entrance
  const screenName = () =>
    document
      .querySelector('main')
      .className.replace(/\benter\b/, '')
      .trim();
  /** a screen or sheet with the same kinds of controls is the same scene (a sheet: wherever it opened from) */
  tools.key = (all = tools.controls().controls) => {
    const sheet = document.querySelector('dialog[open]');
    // tag, id, data-* names: not classes or pressed states, which change with the data shown
    const kinds = [...new Set(all.map((c) => c.kind.split('|').slice(0, 4).join('|')))].sort().join(' ');
    return sheet ? 'sheet ' + kinds : 'screen ' + screenName() + ' ' + kinds;
  };
  tools.find = (desc, occurrence) => {
    const scope = document.querySelector('dialog[open]') || document;
    return [...scope.querySelectorAll(CONTROLS)].filter((el) => tools.describeElement(el) === desc)[occurrence];
  };
  tools.storage = () =>
    JSON.stringify([
      Object.entries(localStorage).sort(),
      Object.entries(sessionStorage)
        .filter(([k]) => !k.startsWith('__taps'))
        .sort(),
    ]);
  tools.sheetTitle = () =>
    document.querySelector('dialog[open]') ? document.getElementById('sheetTitle')?.textContent : null;

  /** a tap from page JS: a click with detail 1 (a tap; 0 is a keyboard press). No pointer events: they cannot be captured. */
  const click = (el) => {
    const r = el.getBoundingClientRect(),
      at = {
        bubbles: true,
        cancelable: true,
        composed: true,
        clientX: r.left + r.width / 2,
        clientY: r.top + r.height / 2,
      };
    el.dispatchEvent(new MouseEvent('click', {...at, detail: 1, view: window}));
  };
  tools.click = (selector) => {
    const el = document.querySelector(selector);
    if (!el) throw new Error('nothing matches ' + selector);
    click(el);
  };
  tools.clickControl = (desc, occurrence) => {
    const el = tools.find(desc, occurrence);
    if (!el) return false;
    click(el);
    return true;
  };

  // the press pulse every button gets (installPressFeedback in ui/motion.ts): its icon pops from .82 (from .96 a
  // button without one, on a keyboard press): feedback for the tap, not motion for what it changed
  const pressPulse = (a, tapped) =>
    a.kind === 'waapi' &&
    tapped.contains(a.target) &&
    a.detail.frames.length === 2 &&
    ['.82', '.96'].includes(String(a.detail.frames[0].scale)) &&
    String(a.detail.frames[1].scale) === '1';
  const outline = (a) => a.kind === 'css-transition' && /^outline/.test(a.detail.property);
  // a playing demo lighting its next phase's label: the demo's motion, not the tap's
  const tempoTick = (a) =>
    a.kind === 'css-transition' && a.detail.property === 'color' && a.target.matches?.('.repTempo [data-seg]');
  /**
   * Taps one control of the scene and reports what changed on screen, what animated and what no animation
   * touched (`still`), whether it saved and whether it opened another sheet or screen. Or that it is gone or covered.
   */
  tools.tap = async (desc, occurrence) => {
    const el = tools.find(desc, occurrence);
    if (!el) return {missing: true};
    el.scrollIntoView({block: 'center', behavior: 'instant'});
    document.activeElement?.blur?.();
    await tools.settle();
    const r = el.getBoundingClientRect(),
      hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!hit || !(el.contains(hit) || (el.control && el.control === hit)))
      return {covered: hit ? tools.describeElement(hit) : 'off screen'};
    const before = tools.snapshot(),
      storageBefore = tools.storage(),
      titleBefore = tools.sheetTitle(),
      viewBefore = screenName();
    log = [];
    recording = true;
    const clickedAt = performance.now();
    click(el);
    // a slow runner (CI) can take a few hundred ms to react (an awaited sheet): until the tap has done something
    // besides its press pulse, wait up to reactionMs before calling it quiet; keep recording until the snapshot, so
    // motion that starts late still counts
    await sleep(120);
    while (
      performance.now() - clickedAt < reactionMs &&
      lastMutation < clickedAt &&
      log.every((a) => pressPulse(a, el) || outline(a) || tempoTick(a))
    )
      await sleep(25);
    await tools.settle(0, 100);
    // a field the tap focused (exempt) shows no focus ring in the comparison
    document.activeElement?.blur?.();
    await tools.settle(Math.max(0, clickedAt + snapshotFloorMs - performance.now()), 60);
    recording = false;
    tools.markVolatile(volatilePaths);
    const after = tools.snapshot();
    const {elements, ...changed} = tools.difference(before, after, true);
    const accepted = log
      .filter((a) => (a.drawn || drawn(a.target)) && !inVolatile(a.target))
      .filter((a) => !(a.kind === 'waapi' && a.detail.duration <= 0))
      .filter((a) => !pressPulse(a, el) && !outline(a) && !tempoTick(a));
    // changed elements on screen that no animation touches (not the animated element, inside it or around it, nor
    // what an element animating its size pushes along: what follows it)
    const whole = accepted.some((a) => a.kind === 'view-transition');
    const sizing = /^(height|width|max-height|min-height|margin|padding|block-size|inline-size|grid-template)/;
    const pushers = accepted.filter((a) =>
      a.kind === 'waapi'
        ? a.detail.frames.some((f) =>
            Object.keys(f).some((k) => sizing.test(k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()))),
          )
        : a.kind === 'css-transition' && sizing.test(a.detail.property),
    );
    const FOLLOWS = Node.DOCUMENT_POSITION_FOLLOWING,
      INSIDE = Node.DOCUMENT_POSITION_CONTAINED_BY;
    const pushedBy = (a, x) => {
      if (a.target.isConnected) return a.target.compareDocumentPosition(x) & FOLLOWS;
      if (a.next?.isConnected) return a.next === x || a.next.contains(x) || a.next.compareDocumentPosition(x) & FOLLOWS;
      return a.parent?.isConnected && (a.parent.compareDocumentPosition(x) & (FOLLOWS | INSIDE)) === FOLLOWS;
    };
    const still = elements.filter(
      ({el: x, moved}) =>
        x.isConnected &&
        !whole &&
        // around it: also where an element that has left was
        !accepted.some((a) => a.target.contains(x) || x.contains(a.target) || x.contains(a.parent)) &&
        !(moved && pushers.some((a) => pushedBy(a, x))),
    );
    const animations = accepted.map(
      (a) =>
        a.kind +
        ' ' +
        (a.kind === 'view-transition' ? '' : tools.describeElement(a.target).slice(0, 60)) +
        (a.detail.property ? ' ' + a.detail.property : a.detail.name ? ' ' + a.detail.name : ''),
    );
    return {
      changed,
      still: {count: still.length, changes: still.slice(0, 6).map(({el}) => tools.describeElement(el))},
      animations: [...new Set(animations)],
      saved: tools.storage() !== storageBefore,
      sheetTitle: tools.sheetTitle(),
      opened: (tools.sheetTitle() !== null && tools.sheetTitle() !== titleBefore) || screenName() !== viewBefore,
    };
  };
  /** the scene as drawn, whole (not only what is on screen) */
  let reference;
  tools.keepReference = () => (reference = tools.snapshot());
  tools.atReference = () => same(reference, tools.snapshot());
}

(async () => {
  const started = Date.now();
  const browser = await launch();
  const failures = [],
    exempted = [],
    notes = [],
    pageErrors = [];
  let tapped = 0,
    scenesCrawled = 0,
    shareOfScenes;
  try {
    const firebaseSource = fakeFirebase.toString();
    const workerPage = async () => {
      const context = await browser.newContext({viewport: {width: 390, height: 844}, hasTouch: true});
      const p = await context.newPage();
      p.errors = [];
      p.on('pageerror', (e) => p.errors.push(e.message));
      await p.addInitScript({
        content: `window.__fakeFirebase = ${firebaseSource};\n(${pageTools})(${JSON.stringify({signedIn: SIGNED_IN, perKind: PER_KIND, reactionMs: REACTION_MS, snapshotFloorMs: SNAPSHOT_FLOOR_MS})});`,
      });
      await open(p, {settleMs: 0});
      return p;
    };
    const settle = (p) => p.evaluate(() => window.__taps.settle());
    const step = async (p, s) => {
      if (s.eval) await p.evaluate(s.eval);
      else if (s.fill) await p.fill(s.fill[0], s.fill[1]);
      else if (s.click) await p.evaluate((selector) => window.__taps.click(selector), s.click);
      else if (s.control) {
        const found = await p.evaluate(({desc, occurrence}) => window.__taps.clickControl(desc, occurrence), s.control);
        if (!found) throw new Error('step lost: ' + s.control.desc);
      }
      await p.evaluate(() => document.activeElement?.blur?.());
      await settle(p);
    };
    const saved = (p) =>
      p.evaluate(() => ({
        local: {...localStorage},
        session: Object.fromEntries(Object.entries(sessionStorage).filter(([k]) => k !== '__tapsRestore')),
      }));
    /** reloads the page into a saved state */
    const restore = async (p, state) => {
      await p.evaluate((state) => sessionStorage.setItem('__tapsRestore', JSON.stringify(state)), state);
      await p.reload();
      await p.waitForFunction(() => window.T && !window.T.ui.booting && window.__taps);
      await settle(p);
    };

    // ---- the saved states every scene starts from
    const builder = await workerPage();
    const tap = (selector) => step(builder, {click: selector});
    const states = {fresh: {local: {}, session: {}}};
    await restore(builder, states.fresh);
    await tap('#go');
    states.setup = await saved(builder);
    await tap('#setupDone');
    states.onboardingSchedule = await saved(builder);
    // today is a Lift day, so Today has a workout to start whatever day the test runs
    const day = await builder.evaluate(() => window.T.dow(window.T.today()));
    if ((await builder.locator(`[data-wd="${day}"][data-mode=pref]`).getAttribute('aria-pressed')) !== 'true')
      await tap(`[data-wd="${day}"][data-mode=pref]`);
    await tap('#viewPlan');
    // a second gym: Today's gym choice has one to pick
    await step(builder, {eval: 'T.goTo("setup")'});
    await tap('#addGym');
    await tap('#gymForm .primary');
    await step(builder, {eval: 'T.goTo("today")'});
    states.planned = await saved(builder);
    // one round of workouts before it: last time, a picked RIR and History are on screen too
    await builder.evaluate(() => {
      const T = window.T;
      for (const [n, tpl] of T.ORDER.entries()) {
        const daysAgo = 14 - 2 * n;
        const date = T.add(T.today(), -daysAgo),
          s = T.createSession({tpl, date, gym: T.gyms()[0].id}, date);
        for (const {sl, i} of T.slotsOf(s))
          s.log[T.logKey(tpl, i)] = Array.from({length: sl.sets}, () => ({load: 50, reps: 6, rir: 1, ts: 1}));
        T.store.sess[s.id] = Object.assign(s, {done: true, started: 1, finished: 2});
        T.saveSess(s.id);
      }
    });
    await tap('#start');
    states.workout = await saved(builder);
    await restore(builder, {local: {}, session: {__tapsSignedIn: '1'}});
    await builder.waitForSelector('#shareOffer');
    states.signedIn = await saved(builder);
    await step(builder, {eval: 'T.openFriends()'});
    await tap('#shareToggle');
    await builder.waitForSelector('#shareToggle[aria-checked=true]');
    states.sharing = await saved(builder);
    await builder.context().close();

    const logSet = [{fill: ['#L', '20']}, {fill: ['#R', '5']}, {click: '[data-rir]'}, {click: '#log'}];
    // a scene's part: scenes that reach the same screens and sheets share one, so a shard crawls each of those once
    // (a sheet is crawled from whichever scene reaches it first: shards apart, both would)
    const scenes = [
      {name: 'Welcome', part: 'setup', state: 'fresh', path: []},
      {name: 'Gyms (onboarding)', part: 'setup', state: 'setup', path: [{eval: 'T.goTo("setup")'}]},
      {name: 'Schedule (onboarding)', part: 'setup', state: 'onboardingSchedule', path: [{eval: 'T.goTo("week")'}]},
      {name: 'Today', part: 'today', state: 'planned', path: []},
      // a skip says where the workout went, under Start, with Undo
      {name: 'Today skipped', part: 'today', state: 'planned', path: [{click: '#changeDay'}, {click: '#skipDay'}]},
      // tabs and gyms past onboarding, so their sheets' own sheets are in reach too
      {name: 'Schedule', part: 'setup', state: 'planned', path: [{eval: 'T.goTo("week")'}]},
      {name: 'Exercises', part: 'today', state: 'planned', path: [{eval: 'T.goTo("hist")'}]},
      {name: 'Gyms', part: 'setup', state: 'planned', path: [{eval: 'T.goTo("setup")'}]},
      {name: 'Workout', part: 'workout', state: 'workout', path: [{click: '#start'}]},
      {name: 'Workout resting', part: 'workout', state: 'workout', path: [{click: '#start'}, ...logSet]},
      {name: 'Workout superset', part: 'workout', state: 'workout', path: [{click: '#start'}, {click: '#next'}]},
      {
        name: 'Workout finished',
        part: 'today',
        state: 'workout',
        path: [{click: '#start'}, ...logSet, {click: '#finish'}, {click: '#confirmFinish'}],
      },
      {name: 'Today signed in', part: 'today', state: 'signedIn', path: []},
      {name: 'Friends sharing', part: 'today', state: 'sharing', path: [{eval: 'T.openFriends()'}]},
    ];
    const parts = [...new Set(scenes.map((scene) => scene.part))];
    if (SHARDS > parts.length) throw new Error(`TAPS_SHARD: at most ${parts.length} shards (${parts})`);
    const ours = (scene) => parts.indexOf(scene.part) % SHARDS === SHARD - 1;
    const queue = scenes.filter(ours).map((scene) => ({...scene, depth: 0}));
    // other shards' starting scenes: only their keys, so a tap here that reaches one (a tab) does not crawl it again
    const othersStarts = scenes.filter((scene) => !ours(scene));
    shareOfScenes = queue.length / scenes.length;
    const crawled = new Set();
    // placeAndKind of every control taken: a screen or sheet reached again with a little more on it (Today behind a
    // workout, Progress signed in) taps only what is new there; the starting scenes tap everything
    const taken = new Set();
    const take = (controls) => controls.forEach(({placeAndKind}) => taken.add(placeAndKind));
    let active = 0;

    const storage = (p) => p.evaluate(() => window.__taps.storage());
    /**
     * Opens the scene: reloads its saved state and replays its path. `soft` (nothing saved since, and a path that
     * saves nothing): closes the sheet, puts back the unsaved UI state and screen, replays the path; false if that
     * did not bring the scene back.
     */
    const enter = async (p, scene, soft = false) => {
      if (soft) {
        await p.evaluate(() => window.T.closeSheet());
        await settle(p);
        await p.evaluate((saved) => {
          const T = window.T;
          for (const [k, v] of Object.entries(saved)) if (!['booting', 'serverData', 'view'].includes(k)) T.ui[k] = v;
          T.goTo(saved.view);
        }, scene.ui);
        await settle(p);
      } else {
        await restore(p, states[scene.state]);
        scene.ui ??= await p.evaluate(() => JSON.parse(JSON.stringify(window.T.ui)));
      }
      const before = await storage(p);
      for (const s of scene.path) await step(p, s);
      scene.savesOnEntry ??= (await storage(p)) !== before;
      if (scene.volatile) await p.evaluate((paths) => window.__taps.markVolatile(paths), scene.volatile);
      if (soft) return p.evaluate(() => window.__taps.atReference());
      await p.evaluate(() => window.__taps.keepReference());
      return true;
    };
    const crawl = async (p, scene) => {
      await enter(p, scene);
      const {controls: found, exempt, key} = await p.evaluate(() => window.__taps.controls());
      // a sheet or screen already crawled from somewhere else
      if (crawled.has(key)) return;
      crawled.add(key);
      const controls = scene.depth ? found.filter(({placeAndKind}) => !taken.has(placeAndKind)) : found;
      if (!controls.length) return;
      take(controls);
      scenesCrawled++;
      scene.volatile = await p.evaluate(() => window.__taps.findVolatile());
      [scene.sheet, scene.view] = await p.evaluate(() => [!!document.querySelector('dialog[open]'), window.T.ui.view]);
      exempt.forEach((e) => exempted.push(scene.name + ': ' + e));
      await p.evaluate(() => window.__taps.keepReference());
      let dirty = false;
      for (const control of controls) {
        const tapStarted = Date.now();
        let result;
        try {
          if (dirty === 'soft' && !scene.savesOnEntry && (await enter(p, scene, true))) dirty = false;
          if (dirty) await enter(p, scene);
          dirty = false;
          result = await p.evaluate(({desc, occurrence}) => window.__taps.tap(desc, occurrence), control);
        } catch (e) {
          notes.push(`${scene.name}: ${control.desc}: ${e.message.split('\n')[0]}`);
          dirty = true;
          continue;
        }
        if (result.missing || result.covered) {
          // the skip link sits off screen until a keyboard focuses it
          if (result.covered === 'off screen') exempted.push(`${control.desc}: off screen (keyboard only)`);
          else
            notes.push(
              `${scene.name}: ${control.desc} ${result.missing ? 'is gone' : 'is covered by ' + result.covered}`,
            );
          dirty = true;
          continue;
        }
        tapped++;
        const where = scene.name + ' › ' + control.desc;
        const exemption = EXEMPT.find(([s, c]) => s.test(scene.name) && c.test(control.desc));
        if (result.changed.count && (!result.animations.length || result.still.count)) {
          const shown = result.animations.length ? result.still : result.changed;
          if (exemption) exempted.push(where + ': ' + exemption[2]);
          else
            failures.push(
              where +
                `\n      ${result.animations.length ? 'not animated' : 'changed'} (${shown.count}): ` +
                shown.changes.join('\n          '),
            );
        }
        if (process.env.TAPS_VERBOSE)
          console.log(
            where,
            Date.now() - tapStarted + 'ms',
            JSON.stringify({
              changed: result.changed.count,
              still: result.still,
              animations: result.animations.slice(0, 4),
            }),
          );
        // a new sheet or screen, nothing saved: crawl it too
        if (result.opened && !result.saved && scene.depth < MAX_DEPTH) {
          const childKey = await p.evaluate(() => window.__taps.key());
          if (!crawled.has(childKey) && !queue.some((q) => q.key === childKey))
            queue.push({
              name: scene.name + ' › ' + (result.sheetTitle ? 'sheet ' + result.sheetTitle : control.desc),
              state: scene.state,
              path: [...scene.path, {control}],
              depth: scene.depth + 1,
              key: childKey,
            });
        }
        // back to the scene, cheapest first: as it is, Back (a sheet opened from this one) or closing the sheet, its
        // screen again; else open it again (enter)
        try {
          dirty = result.saved ? 'hard' : 'soft';
          for (const back of [
            null,
            ({sheetScene}) =>
              sheetScene ? document.querySelector('#shClose[aria-label=Back]')?.click() : window.T.closeSheet(),
            ({sheetScene, view}) => !sheetScene && window.T.goTo(view),
          ]) {
            if (result.saved) break;
            if (back) {
              await p.evaluate(back, {sheetScene: scene.sheet, view: scene.view});
              await settle(p);
            }
            if (await p.evaluate(() => window.__taps.atReference())) {
              dirty = false;
              break;
            }
          }
        } catch {
          dirty = 'hard';
        }
      }
    };
    const pages = await Promise.all(Array.from({length: WORKERS}, workerPage));
    await Promise.all(
      pages.map(async (p) => {
        for (let scene; (scene = othersStarts.shift());)
          try {
            await enter(p, {...scene});
            const {controls, key} = await p.evaluate(() => window.__taps.controls());
            crawled.add(key);
            take(controls);
          } catch (e) {
            notes.push(scene.name + ': ' + e.message.split('\n')[0]);
          }
      }),
    );
    await Promise.all(
      pages.map(async (p) => {
        for (;;) {
          const scene = queue.shift();
          if (!scene) {
            if (!active) break;
            await new Promise((done) => setTimeout(done, 100));
            continue;
          }
          active++;
          try {
            await crawl(p, scene);
          } catch (e) {
            notes.push(scene.name + ': ' + e.message.split('\n')[0]);
          } finally {
            active--;
          }
        }
        pageErrors.push(...p.errors);
        await p.context().close();
      }),
    );
  } finally {
    await browser.close();
  }
  const seconds = Math.round((Date.now() - started) / 1000);
  if (notes.length) console.log('Not tapped:\n  ' + notes.join('\n  '));
  if (exempted.length) console.log('Exempt:\n  ' + [...new Set(exempted)].join('\n  '));
  assert.deepEqual([...new Set(pageErrors)], []);
  // a whole crawl: 12 scenes and 100 taps at least; a shard its share of them
  assert(
    scenesCrawled >= Math.ceil(12 * shareOfScenes) && tapped >= Math.ceil(100 * shareOfScenes),
    `crawled only ${scenesCrawled} scenes, ${tapped} taps`,
  );
  assert.deepEqual(
    failures,
    [],
    `${failures.length} taps change the screen without animating:\n  ${failures.join('\n  ')}`,
  );
  console.log(`Passed taps: ${tapped} taps in ${scenesCrawled} scenes animate (${seconds} s)`);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
