/* Orthographic lathe. Project rings along the weight axis and shade the exposed
   half of each cylinder. The end cap artwork lives in the rotating face plane. */
import {animate, reducedMotion, screenOrSheetMoving} from '../../lib/motion.ts';

/** Draws the hero dumbbell on a canvas inside a button: it idles (a slow sway, a gentle bob and a
    passing glint), tap spins it, drag tilts it. Idle motion runs only on screen, for SWAY_MS after it shows or is touched, and
    without reduced motion.
    Returns cleanup. */
const SWAY_MS = 15000,
  GLINT_EVERY_MS = 7000,
  GLINT_MS = 1600;

export function dumbbell(canvas: HTMLCanvasElement): () => void {
  const context = canvas.getContext('2d');
  if (!context) return () => {};
  const ctx = context;
  // the markup's size is the largest bitmap; it draws at the pixels the canvas shows (object-fit: contain), re-fit on resize
  const largest = canvas.width,
    aspect = canvas.width / canvas.height;
  let W = 0,
    H = 0;
  /** sizes the bitmap to the displayed pixels (which clears it); says whether it changed */
  function fit() {
    const shown = Math.min(canvas.clientWidth, canvas.clientHeight * aspect) * devicePixelRatio,
      width = shown > 0 ? Math.min(largest, Math.round(shown)) : largest;
    if (width === W) return false;
    W = canvas.width = width;
    H = canvas.height = Math.round(width / aspect);
    return true;
  }
  /** bob: vertical offset in model units; glint: -1..1 across the bar, or null for none. */
  function draw(turn: number, roll: number, bob = 0, glint: number | null = null) {
    ctx.resetTransform();
    ctx.clearRect(0, 0, W, H);
    ctx.translate(W / 2, H / 2 + (bob * W) / 396);
    ctx.scale(W / 396, W / 396);
    ctx.rotate(roll);
    const c = Math.cos(turn),
      s = Math.sin(turn);
    function gradient(y: number, r: number, colors: string[]) {
      const g = ctx.createLinearGradient(0, y - r, 0, y + r);
      colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
      return g;
    }
    const metal = [
      '#322c53',
      '#a69ecf',
      '#fff',
      '#e7e9ff',
      '#787990',
      '#303144',
      '#171529',
      '#9f9dbd',
      '#484466',
      '#181427',
    ];
    const rubber = ['#211c43', '#49416a', '#343052', '#282643', '#1c1931', '#121123', '#0c0b19', '#17132d', '#0b0914'];
    const violet = [
      '#352575',
      '#9f89ff',
      '#beaaff',
      '#855afa',
      '#693dda',
      '#592ec6',
      '#5228b4',
      '#391d92',
      '#311e77',
      '#1b0f4d',
      '#5733ab',
    ];
    function face(x: number, r: number, paint: string | CanvasGradient) {
      ctx.beginPath();
      ctx.ellipse(x * c, 0, r * s, r, 0, 0, 2 * Math.PI);
      ctx.fillStyle = paint;
      ctx.fill();
    }
    function tube(
      x: number,
      end: number,
      r: number,
      colors: string[],
      cap?: string | CanvasGradient | null,
      knurl = false,
    ) {
      const a = x * c,
        b = end * c;
      face(end, r, gradient(0, r, colors));
      ctx.fillStyle = gradient(0, r, colors);
      ctx.fillRect(a, -r, b - a, 2 * r);
      if (knurl) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(a, -r, b - a, r * 2);
        ctx.clip();
        for (let i = a - 2 * r; i < b + 2 * r; i += 3) {
          ctx.beginPath();
          ctx.moveTo(i - r, -r);
          ctx.lineTo(i + r, r);
          ctx.moveTo(i - r, r);
          ctx.lineTo(i + r, -r);
          ctx.lineWidth = 0.65;
          ctx.strokeStyle = '#17122e70';
          ctx.stroke();
        }
        ctx.restore();
      }
      face(x, r, cap || gradient(0, r, ['#75699e', '#292440', '#100e23']));
    }
    function plate(x: number, r: number) {
      tube(x + 2, x + 28, r - 2, rubber);
      tube(x + 4, x + 25, r, violet);
      tube(x + 2, x + 5, r - 1, rubber, '#17132e');
      tube(x, x + 3, r - 3, rubber, gradient(-12, r, ['#524782', '#352e59', '#211c3d', '#100d27']));
      face(x, r - 7, gradient(0, r, ['#120e26', '#8172ba']));
      face(x, r - 8, gradient(0, r, ['#65569e', '#302557', '#191532']));
      face(x, r - 11, gradient(-12, r, ['#332272', '#5b38bc', '#281265']));
      face(x, r - 13, gradient(-10, r, ['#9480ef', '#714bd7', '#4627a0', '#342079']));
    }
    ctx.save();
    ctx.translate(11 * c, 0);
    tube(134, 146, 24, metal);
    plate(110, 68);
    plate(78, 73);
    plate(47, 69);
    tube(37, 48, 26, metal);
    tube(32, 40, 21, rubber);
    ctx.restore();
    tube(-58, 45, 15, metal);
    tube(-36, 34, 15.8, metal, null, true);
    ctx.translate(-11 * c, 0);
    tube(-46, -34, 21, rubber);
    tube(-49, -37, 26, metal);
    plate(-75, 73);
    plate(-107, 78);
    plate(-139, 73);
    face(-139, 35, gradient(0, 35, ['#211352', '#ae94ff']));
    face(-139, 33, gradient(-3, 33, ['#241450', '#412281']));
    tube(-145, -139, 24, metal, gradient(0, 25, ['#efefff', '#8c8cae', '#474459', '#cecbe5']));
    face(-145, 17, '#131125');
    face(-145, 14, gradient(0, 15, metal));
    ctx.save();
    ctx.translate(-145 * c, 0);
    ctx.scale(s, 1);
    ctx.rotate(-roll * 0.6);
    ctx.beginPath();
    for (let i = 0; i <= 6; i++) ctx.lineTo(9 * Math.sin((i * Math.PI) / 3), 9 * Math.cos((i * Math.PI) / 3));
    ctx.fillStyle = '#17132d';
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(-139 * c, 0);
    ctx.scale(s, 1);
    ctx.rotate(-roll * 0.65);
    ctx.fillStyle = '#d8ceff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 13px Arial';
    for (let i = 0; i < 2; i++) {
      [...'FORMA'].forEach((l, j) => {
        ctx.save();
        ctx.rotate((j - 2) * 0.226);
        ctx.fillText(l, 0, -42);
        ctx.restore();
      });
      ctx.rotate(Math.PI);
    }
    for (const x of [-48, 48]) {
      ctx.beginPath();
      ctx.arc(x, 0, 2.6, 0, 7);
      ctx.fill();
    }
    ctx.restore();
    if (glint === null) return;
    // A soft highlight sweeping along the bar, painted only over the metal and plates already drawn.
    ctx.globalCompositeOperation = 'source-atop';
    const x = glint * 190 * c,
      sheen = ctx.createLinearGradient(x - 34, -30, x + 34, 30);
    sheen.addColorStop(0, '#fff0');
    sheen.addColorStop(0.5, '#ffffff42');
    sheen.addColorStop(1, '#fff0');
    ctx.fillStyle = sheen;
    ctx.fillRect(-230, -110, 460, 220);
    ctx.globalCompositeOperation = 'source-over';
  }
  const btn = canvas.parentElement as HTMLElement;
  let frame = 0,
    last = 0,
    visible = true,
    // tap spin start time, drag offset (px) and the release that springs back
    spinAt = -1,
    offset = 0,
    x: number | null = null,
    release: {from: number; at: number} | null = null,
    // the idle sway rests a while after the screen shows or the last touch, sparing the battery
    swayUntil = performance.now() + SWAY_MS;
  const tilt = (px: number) => Math.max(-1, Math.min(px / 100, 1));
  function render(t: number) {
    const idle = !reducedMotion.matches;
    let turn = 0.62,
      roll = -0.62,
      bob = 0,
      glint: number | null = null;
    if (idle) {
      turn += 0.06 * Math.sin(t / 1400);
      roll += 0.03 * Math.sin(t / 2100);
      bob = 2.2 * Math.sin(t / 1700);
      // a glint passes along the bar for 1.6 s every 7 s
      const sweep = (t % GLINT_EVERY_MS) / GLINT_MS;
      if (sweep < 1) glint = -1.3 + 2.6 * (sweep * sweep * (3 - 2 * sweep));
      btn.style.setProperty('--bob', (bob / 2.2).toFixed(3));
    }
    if (spinAt >= 0) {
      const u = Math.min(1, (t - spinAt) / 850),
        a = Math.sin(u * Math.PI) * (1 - u);
      turn += 0.61 * a;
      roll -= 0.44 * a;
      if (u === 1) spinAt = -1;
    }
    let a = 0;
    if (x !== null) a = tilt(offset);
    else if (release) {
      const u = Math.min(1, (t - release.at) / 390);
      a = release.from * (1 - u) ** 3;
      if (u === 1) release = null;
    }
    draw(turn + a * 0.52, roll + a * 0.67, bob, glint);
  }
  // Idle motion runs at 30 fps until swayUntil (and never stops mid-glint); a spin or drag runs at the display rate.
  function tick(t: number) {
    frame = 0;
    if (!canvas.isConnected || !visible) return;
    const busy = spinAt >= 0 || x !== null || release !== null;
    if (busy || t - last >= 33) {
      last = t;
      // idle sway holds while the screen changes or a sheet slides
      if (busy || !screenOrSheetMoving()) render(t);
    }
    const swaying = !reducedMotion.matches && (t < swayUntil || t % GLINT_EVERY_MS < GLINT_MS);
    if (busy || swaying) frame = requestAnimationFrame(tick);
  }
  function wake() {
    swayUntil = performance.now() + SWAY_MS;
    if (!frame && visible) frame = requestAnimationFrame(tick);
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  });
  observer.observe(canvas);
  const sizing = new ResizeObserver(() => fit() && render(performance.now()));
  sizing.observe(canvas);
  fit();
  render(performance.now());
  if (canvas.closest('.enter'))
    animate(
      canvas,
      [
        {transform: 'translate3d(15%, -16%,0) rotate(19deg)', opacity: 0.25},
        {transform: 'none', opacity: 1},
      ],
      630,
    );
  btn.onclick = (e) => {
    if ((!e.detail || Math.abs(offset) < 5) && !reducedMotion.matches) {
      spinAt = performance.now();
    }
    wake();
    offset = 0;
  };
  btn.onpointerdown = (e) => {
    spinAt = -1;
    release = null;
    offset = 0;
    x = e.clientX;
    btn.setPointerCapture(e.pointerId);
  };
  btn.onpointermove = (e) => {
    if (x == null || reducedMotion.matches) return;
    offset = e.clientX - x;
    wake();
  };
  btn.onpointerup = btn.onpointercancel = () => {
    x = null;
    if (offset && !reducedMotion.matches) {
      release = {from: tilt(offset), at: performance.now()};
      wake();
    }
  };
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    sizing.disconnect();
  };
}
