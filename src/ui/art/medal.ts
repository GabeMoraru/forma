/* Struck-metal medals. A small ray marcher draws the solid (a coin, a hexagon, a rounded square) in a dark room with one
   soft light and a violet strip, on the shared surface; the relief is a height map drawn with canvas strokes, so there
   are no image files. The room stays put while the medal turns, so light sweeps over the metal by itself.
   Without WebGL each medal is an SVG of the same shape and metal. */
import {animate, EASE, reducedMotion, REDUCED_FADE_MS, screenOrSheetMoving} from '../../lib/motion.ts';
import {artSurface, holdArtSurface, perSurface, stillFrame, type ArtSurface} from './surface.ts';

export type MedalShape = 'round' | 'hexagon' | 'square';
export type MedalMetal = 'iron' | 'steel' | 'bright';
export interface MedalLook {
  shape: MedalShape;
  metal: MedalMetal;
  /** 1-3 characters in relief */
  mark: string;
  /** false: a blank, not struck yet */
  earned: boolean;
}
interface MedalPose {
  yaw: number;
  pitch: number;
  /** 0 blank, 1 fully struck */
  relief: number;
  /** the strike's flash, 0-1 */
  flash: number;
  scale: number;
}

const vertexShader = 'attribute vec2 corner;varying vec2 at;void main(){at=corner;gl_Position=vec4(corner,0.,1.);}';
const fragmentShader = `precision highp float;
varying vec2 at;
uniform sampler2D face;
uniform mat3 turn;
uniform vec3 tint;
uniform float shape,rough,relief,flash,scale;
float outline(vec2 p){
  if(shape<.5) return length(p)-.9;
  if(shape<1.5){p=abs(p.yx);return max(dot(p,vec2(.8660254,.5)),p.y)-.82;}
  vec2 q=abs(p)-.56;return length(max(q,0.))+min(max(q.x,q.y),0.)-.24;
}
float solid(vec3 p){
  float a=atan(p.y,p.x);
  vec2 w=vec2(outline(p.xy)+.004*(.5+.5*cos(a*110.)),abs(p.z)-.1)+.035;
  return min(max(w.x,w.y),0.)+length(max(w,0.))-.035;
}
// the dark room: a big soft light above left, a violet strip on the right, a faint floor
vec3 room(vec3 r,float blur){
  float key=smoothstep(.62-blur,.9+blur*.3,dot(r,normalize(vec3(-.5,.62,.62))));
  float strip=(1.-smoothstep(0.,.1+blur*.5,abs(dot(r,normalize(vec3(.82,-.1,-.55)))-.72)))*step(0.,r.x);
  float top=smoothstep(.1,.9,r.y),low=smoothstep(.2,1.,-r.y);
  return vec3(1.,.98,.95)*key*2.1+vec3(.56,.42,1.)*strip*1.5+vec3(.3,.31,.42)*top+vec3(.13,.1,.24)*low+vec3(.085,.085,.125);
}
// red: the struck face; green: a blank's, only its rim
float height(vec2 p){vec2 h=texture2D(face,p*.5+.5).rg;return mix(h.g,h.r,relief);}
void main(){
  vec3 o=turn*vec3(at*1.12/scale,3.),d=turn*vec3(0.,0.,-1.);
  float t=1.8,h=1.;
  for(int i=0;i<44;i++){h=solid(o+d*t);t+=h*.92;if(h<.0012||t>4.6)break;}
  if(h>.012){gl_FragColor=vec4(0.);return;}
  vec3 p=o+d*t;vec2 e=vec2(.0015,0.);
  vec3 n=normalize(vec3(solid(p+e.xyy)-solid(p-e.xyy),solid(p+e.yxy)-solid(p-e.yxy),solid(p+e.yyx)-solid(p-e.yyx)));
  float open=1.,raised=0.;
  if(abs(n.z)>.9){
    vec2 q=p.xy;q.x*=sign(p.z);
    float s=.0045,c=height(q);
    vec2 g=vec2(height(q+vec2(s,0.))-height(q-vec2(s,0.)),height(q+vec2(0.,s))-height(q-vec2(0.,s)))/(2.*s);
    g.x*=sign(p.z);
    n=normalize(vec3(-g*.062+p.xy*.17,n.z));
    // the field is brushed round the centre, the raised parts polished
    float grain=fract(sin(floor(length(q)*120.)*12.9898)*43758.5453)-.5;
    n=normalize(n+vec3(normalize(q+1e-4)*grain*.036*(1.-c)*(.4+rough),0.));
    raised=smoothstep(.55,.95,texture2D(face,q*.5+.5).b)*relief;
    open=.62+.38*smoothstep(0.,.5,c);
  }
  vec3 r=reflect(d,n)*turn,toward=n*turn;
  float edge=pow(1.-clamp(toward.z,0.,.999),4.);
  vec3 c=tint*room(r,.12+.5*rough)*open+tint*.16*max(0.,dot(toward,normalize(vec3(-.4,.6,.7))))*open+vec3(.56,.46,1.)*edge*.3;
  // the raised mark never sinks into the dark room
  c+=tint*(.62-.55*rough)*vec3(1.,.97,1.08)*raised;
  c+=vec3(.86,.8,1.)*flash*(.35+.65*abs(n.z));
  c=c/(1.+c*.32);
  gl_FragColor=vec4(pow(c,vec3(.86)),1.);
}`;
/** red, green, blue and roughness; a blank is rough iron */
const BLANK = [0.17, 0.165, 0.23, 0.9];
const METAL: Record<MedalMetal, number[]> = {
  iron: [0.34, 0.33, 0.41, 0.62],
  steel: [0.72, 0.73, 0.85, 0.3],
  bright: [1.3, 1.26, 1.38, 0.06],
};
const SHAPE_NUMBER: Record<MedalShape, number> = {round: 0, hexagon: 1, square: 2};

/** The relief's height maps (red: struck, green: blank, blue: the mark alone): rim, contour lines and mark, as strokes that narrow as they
    rise. */
function drawFace(shape: MedalShape, mark: string, size: number) {
  const canvas = document.createElement('canvas'),
    // kept in memory, not on the GPU: reading it back from there would stall
    ctx = canvas.getContext('2d', {willReadFrequently: true})!;
  canvas.width = canvas.height = size;
  ctx.fillRect(0, 0, size, size);
  ctx.translate(size / 2, size / 2);
  ctx.scale(size / 512, size / 512);
  ctx.lineJoin = 'round';
  ctx.textAlign = 'center';
  const outline = (r: number) => {
    ctx.beginPath();
    if (shape === 'round') ctx.arc(0, 0, r * 230, 0, 7);
    else if (shape === 'square') ctx.roundRect(-r * 205, -r * 205, r * 410, r * 410, r * 62);
    else
      for (let i = 0; i < 6; i++) {
        const angle = ((i + 0.5) * Math.PI) / 3;
        ctx.lineTo(Math.cos(angle) * r * 242, Math.sin(angle) * r * 242);
      }
    ctx.closePath();
  };
  // contour lines, as on Today's card
  for (const r of [0.36, 0.48, 0.6, 0.72]) {
    outline(r);
    ctx.strokeStyle = '#300000';
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  ctx.font = `800 ${mark.length > 2 ? 136 : 200}px Unbounded, Arial, sans-serif`;
  const {actualBoundingBoxAscent: above, actualBoundingBoxDescent: below} = ctx.measureText(mark),
    baseline = (above - below) / 2;
  for (let k = 0; k <= 8; k += 1.6) {
    const level = Math.round(60 + (195 * k) / 8);
    ctx.strokeStyle = `rgb(${level},${level},0)`;
    outline(0.885);
    ctx.lineWidth = 26 - k * 2;
    ctx.stroke();
    ctx.strokeStyle = ctx.fillStyle = `rgb(${level},0,${level})`;
    ctx.lineWidth = 18 - k * 2.2;
    ctx.strokeText(mark, 0, baseline);
    ctx.fillText(mark, 0, baseline);
  }
  return canvas;
}

/** a grid's small medals need less relief */
const faceSize = (pixels: number) => (pixels > 300 ? 384 : 256);
const press = perSurface(async ({gl, link, begin}: ArtSurface) => {
  const [program] = await Promise.all([
    link(vertexShader, fragmentShader, ['corner']),
    // the mark is drawn in the display font: without it the medal would keep a fallback's digits
    document.fonts.load('800 200px Unbounded', '0').catch(() => {}),
  ]);
  if (!program) return null;
  const corners = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const uniform = (name: string) => gl.getUniformLocation(program, name),
    at = {
      turn: uniform('turn'),
      tint: uniform('tint'),
      shape: uniform('shape'),
      rough: uniform('rough'),
      relief: uniform('relief'),
      flash: uniform('flash'),
      scale: uniform('scale'),
    };
  const faces = new Map<string, WebGLTexture>();
  function faceOf({shape, mark}: MedalLook, size: number) {
    const key = shape + mark + size;
    let texture = faces.get(key);
    gl.bindTexture(gl.TEXTURE_2D, texture ?? null);
    if (texture) return;
    faces.set(key, (texture = gl.createTexture()));
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawFace(shape, mark, size));
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    // always drawn larger than it is, so no mipmaps
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
  }
  return {
    /** draws the relief ahead of the first frame, which would otherwise drop */
    prepare: (look: MedalLook, pixels: number) => faceOf(look, faceSize(pixels)),
    draw(look: MedalLook, pose: MedalPose, pixels: number, scale: number) {
      begin(Math.round(pixels * scale), Math.round(pixels * scale));
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, corners);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      faceOf(look, faceSize(pixels));
      const a = (pose.yaw * Math.PI) / 180,
        b = (pose.pitch * Math.PI) / 180,
        [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)],
        // a blank warms into its metal as it is struck
        [red, green, blue, rough] = METAL[look.metal].map((v, i) => BLANK[i] + (v - BLANK[i]) * pose.relief);
      gl.uniformMatrix3fv(at.turn, false, [ca, 0, sa, sa * sb, cb, -ca * sb, -sa * cb, sb, ca * cb]);
      gl.uniform3f(at.tint, red, green, blue);
      gl.uniform1f(at.rough, rough);
      gl.uniform1f(at.shape, SHAPE_NUMBER[look.shape]);
      gl.uniform1f(at.relief, pose.relief);
      gl.uniform1f(at.flash, pose.flash);
      gl.uniform1f(at.scale, pose.scale);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
});

/* ---------- without WebGL ---------- */
const HEXAGON = '50,5.3 88.7,27.65 88.7,72.35 50,94.7 11.3,72.35 11.3,27.65';
/** light, middle, dark and edge of each metal */
const SVG_METAL: Record<MedalMetal | 'blank', [string, string, string, string]> = {
  blank: ['#3d3c4d', '#2b2a38', '#201f2a', '#4a485d'],
  iron: ['#8d8ca3', '#55546a', '#34323f', '#a3a1ba'],
  steel: ['#d9d8ea', '#8c8aa4', '#4e4b62', '#e8e6f6'],
  bright: ['#ffffff', '#bdb9d8', '#6b6588', '#ffffff'],
};
function svgOutline(shape: MedalShape, scale: number, attributes: string): string {
  const placed = `transform="translate(50 50) scale(${scale}) translate(-50 -50)" vector-effect="non-scaling-stroke" ${attributes}`;
  return shape === 'round'
    ? `<circle cx="50" cy="50" r="44" ${placed}/>`
    : shape === 'square'
      ? `<rect x="11" y="11" width="78" height="78" rx="19" ${placed}/>`
      : `<polygon points="${HEXAGON}" stroke-linejoin="round" ${placed}/>`;
}
let gradients = 0;
/** the same medal as an SVG: shown until the real one is drawn, and in its place without WebGL */
export function medalSvg({shape, metal, mark, earned}: MedalLook): string {
  const [light, middle, dark, edge] = SVG_METAL[earned ? metal : 'blank'],
    id = 'medal' + gradients++;
  const ring = (scale: number, attributes: string) => svgOutline(shape, scale, attributes);
  const contours = [0.72, 0.6, 0.48, 0.36]
    .map((scale) => ring(scale, `fill="none" stroke="${light}" stroke-opacity=".22" stroke-width="1"`))
    .join('');
  const text = mark.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`),
    letters = `x="50" y="50" dy=".35em" text-anchor="middle" font-family="Unbounded, sans-serif" font-weight="800" font-size="${mark.length > 2 ? 25 : 34}"`;
  return `<svg viewBox="-5 -5 110 110" aria-hidden="true"><defs><linearGradient id="${id}" x1=".1" y1="0" x2=".8" y2="1"><stop stop-color="${light}"/><stop offset=".45" stop-color="${middle}"/><stop offset="1" stop-color="${dark}"/></linearGradient></defs>${ring(1, `fill="url(#${id})" stroke="${edge}" stroke-width="1.5"`)}${earned ? ring(0.86, `fill="${dark}" fill-opacity=".55" stroke="${edge}" stroke-opacity=".5" stroke-width="1"`) + contours + `<text ${letters} fill="${dark}" transform="translate(.8 1.4)">${text}</text><text ${letters} fill="${light}">${text}</text>` : ring(0.86, `fill="none" stroke="${edge}" stroke-opacity=".45" stroke-width="1"`)}</svg>`;
}

/* ---------- a medal on the page ---------- */
export interface MedalOptions {
  look: MedalLook;
  /** 'still': a picture; 'turn': the finger turns it; 'strike': struck before your eyes, then the finger turns it */
  mode: 'still' | 'turn' | 'strike';
  /** strike: ms to wait first */
  delay?: number;
  /** strike: the die has just hit (at once when nothing may move) */
  onStrike?: () => void;
}
const REST: MedalPose = {yaw: -16, pitch: 9, relief: 1, flash: 0, scale: 1};
const TURN_IN_MS = 400,
  HIT_AT_MS = 450,
  HIT_MS = 70,
  STRUCK_MS = 1700,
  MOST_PIXELS = 640,
  // drawn larger than shown, for clean edges: twice for a still, less for one that moves
  STILL_SCALE = 2,
  MOVING_SCALE = 1.4;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
/** The medal `ms` into being struck: the resting blank swings half round, the die hits, it recoils and rocks to rest. */
export function strikePose(ms: number): MedalPose {
  if (ms >= STRUCK_MS) return REST;
  const arrived = 1 - (1 - clamp(ms / TURN_IN_MS)) ** 3,
    since = ms - HIT_AT_MS;
  if (since < 0) {
    // drawn back a breath before the die comes down
    const raised = clamp((ms - 300) / (HIT_AT_MS - 300));
    // both faces are alike, so half a turn starts just as it lay
    return {
      yaw: (REST.yaw - 180) * (1 - arrived),
      pitch: REST.pitch * (1 - arrived),
      relief: 0,
      flash: 0,
      scale: 1 - 0.04 * arrived + 0.06 * raised,
    };
  }
  const pressed = clamp(since / HIT_MS),
    // the last stretch eases onto the pose it rests in, whatever is left of the rocking
    settle = clamp(since / (STRUCK_MS - HIT_AT_MS)),
    settled = settle * settle * (3 - 2 * settle),
    ring = Math.exp(-since / 330);
  return {
    yaw: REST.yaw * settled - 44 * Math.sin(since / 105) * ring * (1 - settled),
    pitch: REST.pitch * settled + 18 * Math.sin(since / 80) * ring * (1 - settled),
    relief: pressed,
    flash: pressed < 1 ? pressed : Math.exp(-(since - HIT_MS) / 120),
    scale: 1 - 0.17 * Math.sin(Math.PI * clamp(since / 170)) * (1 - settled) + 0.05 * Math.sin(since / 60) * ring,
  };
}

// a grid's medals are drawn one per frame, and none while the screen or a sheet moves
let lastTurn: Promise<unknown> = Promise.resolve();
const turnToDraw = () => (lastTurn = lastTurn.then(stillFrame));
// small drawn medals, by look and size: a grid drawn again (a sheet reopened) copies them
const drawnMedals = new Map<string, HTMLCanvasElement>(),
  DRAWN_KEPT = 32;

/** Fills `host` (a square box) with a medal and runs it. Nothing runs while it is still. Returns its cleanup. */
export function mountMedal(host: HTMLElement, {look, mode, delay = 0, onStrike}: MedalOptions): () => void {
  let disposed = false,
    frame = 0,
    release = () => {},
    drawNow: (() => void) | undefined;
  // a strike starts from the blank: the finished medal would give it away
  showSvg(mode === 'strike' ? {...look, earned: false} : look);
  function showSvg(shown = look) {
    host.innerHTML = medalSvg(shown);
    host.dataset.drawn = 'svg';
  }
  const canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d')!;
  canvas.setAttribute('aria-hidden', 'true');
  const pixels = Math.min(MOST_PIXELS, Math.round((host.clientWidth || 72) * Math.min(devicePixelRatio, 3)));
  canvas.width = canvas.height = pixels;
  const show = () => {
    if (canvas.isConnected) return;
    host.replaceChildren(canvas);
    host.dataset.drawn = 'canvas';
  };

  const key = [look.shape, look.metal, look.mark, look.earned && mode !== 'strike', pixels].join();
  const known = mode === 'turn' ? undefined : drawnMedals.get(key);
  if (known) {
    ctx.drawImage(known, 0, 0);
    show();
    if (mode === 'still') return () => {};
  }

  // the press of the context now in use: a restored context has a new one
  let print: ((pose: MedalPose, scale?: number) => void) | undefined;
  async function connect() {
    const surface = artSurface(),
      pressing = surface && (await press(surface));
    if (!surface || !pressing) return;
    if (mode !== 'still') pressing.prepare(look, pixels);
    print = (pose, scale = STILL_SCALE) => {
      // a lost context keeps the last picture until it is back
      if (surface.gl.isContextLost()) return;
      pressing.draw(look, look.earned ? pose : {...pose, relief: 0}, pixels, scale);
      ctx.clearRect(0, 0, pixels, pixels);
      surface.copyTo(ctx);
    };
  }
  async function start() {
    await stillFrame();
    if (disposed) return;
    await connect();
    if (disposed) return;
    if (!print) {
      // the SVG stays; struck, it still lands with a stamp
      if (mode === 'strike') stampSvg();
      return;
    }
    if (mode === 'still') {
      await turnToDraw();
      if (disposed) return;
      print(REST);
      show();
      drawnMedals.set(key, canvas);
      for (const oldest of drawnMedals.keys()) {
        if (drawnMedals.size <= DRAWN_KEPT) break;
        drawnMedals.delete(oldest);
      }
      return;
    }
    run((pose, scale) => print?.(pose, scale));
  }
  function stampSvg() {
    const timer = setTimeout(() => {
      showSvg();
      if (reducedMotion.matches) host.animate([{opacity: 0}, {opacity: 1}], REDUCED_FADE_MS);
      else
        animate(
          host,
          [
            {opacity: 0, transform: 'scale(1.5)'},
            {opacity: 1, transform: 'scale(.94)', offset: 0.6},
            {opacity: 1, transform: 'none'},
          ],
          {duration: 360, easing: EASE.out},
        );
      onStrike?.();
    }, delay);
    release = () => clearTimeout(timer);
  }
  /** a ring in the medal's own shape leaves it as the die hits */
  function shockwave() {
    const wave = document.createElement('i');
    wave.className = 'medalWave';
    wave.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true">${svgOutline(look.shape, 1, 'fill="none" stroke="currentColor" stroke-width="2"')}</svg>`;
    host.append(wave);
    const spread = animate(
      wave,
      [
        {opacity: 0.9, transform: 'scale(.9)'},
        {opacity: 0, transform: 'scale(1.5)'},
      ],
      {duration: 520, easing: EASE.out},
    );
    if (spread) spread.onfinish = spread.oncancel = () => wave.remove();
    else wave.remove();
  }
  /** the large medal: struck if asked, then turned by the finger, springing back to rest */
  function run(draw: (pose: MedalPose, scale?: number) => void) {
    let pose = REST,
      strikeMs = mode === 'strike' && !reducedMotion.matches ? -delay : Infinity,
      hit = false,
      last = 0,
      drag: {id: number; x: number; y: number; from: MedalPose} | undefined;
    // degrees per ms
    const speed = {yaw: 0, pitch: 0};
    // both faces are struck: rest is the nearest half turn
    let rest = REST.yaw;
    function tick(now: number) {
      frame = 0;
      const elapsed = Math.min(40, now - last);
      last = now;
      if (disposed) return;
      if (!screenOrSheetMoving()) {
        if (strikeMs < STRUCK_MS) {
          strikeMs += elapsed;
          pose = strikePose(Math.max(0, strikeMs));
          if (strikeMs >= HIT_AT_MS && !hit) {
            hit = true;
            shockwave();
            onStrike?.();
          }
        } else if (!drag) spring(elapsed);
        // (a strike waiting its turn shows the blank)
        if (strikeMs >= 0 || !canvas.isConnected) {
          // the last frame is drawn as fine as a still
          draw(pose, strikeMs < STRUCK_MS || drag || moving() ? MOVING_SCALE : STILL_SCALE);
          show();
        }
      }
      if (strikeMs < STRUCK_MS || (!drag && moving())) wake();
    }
    const moving = () =>
      Math.abs(pose.yaw - rest) + Math.abs(pose.pitch - REST.pitch) > 0.05 ||
      Math.abs(speed.yaw) + Math.abs(speed.pitch) > 0.002;
    function spring(elapsed: number) {
      // in short steps, so a slow frame can't make it overshoot
      for (let left = elapsed; left > 0; left -= 4) {
        const step = Math.min(4, left);
        speed.yaw += (-0.00006 * (pose.yaw - rest) - 0.0062 * speed.yaw) * step;
        speed.pitch += (-0.00009 * (pose.pitch - REST.pitch) - 0.009 * speed.pitch) * step;
        pose = {...pose, yaw: pose.yaw + speed.yaw * step, pitch: pose.pitch + speed.pitch * step};
      }
      if (!moving()) pose = {...REST, yaw: rest};
    }
    function wake() {
      if (frame || disposed) return;
      frame = requestAnimationFrame(tick);
    }
    drawNow = () => draw(pose);
    if (strikeMs === Infinity) {
      draw(pose);
      show();
      if (mode === 'strike') {
        host.animate([{opacity: 0}, {opacity: 1}], REDUCED_FADE_MS);
        onStrike?.();
      }
    } else {
      wake();
    }
    if (!look.earned) return;
    let at = 0;
    canvas.style.touchAction = 'pan-y';
    canvas.onpointerdown = (event) => {
      if (!event.isPrimary || event.button || strikeMs < STRUCK_MS) return;
      canvas.setPointerCapture(event.pointerId);
      drag = {id: event.pointerId, x: event.clientX, y: event.clientY, from: pose};
      speed.yaw = speed.pitch = 0;
      at = event.timeStamp;
    };
    canvas.onpointermove = (event) => {
      if (event.pointerId !== drag?.id) return;
      const perPixel = 180 / host.clientWidth,
        yaw = drag.from.yaw + (event.clientX - drag.x) * perPixel,
        pitch = Math.max(-50, Math.min(50, drag.from.pitch + (event.clientY - drag.y) * perPixel * 0.6)),
        elapsed = event.timeStamp - at;
      if (elapsed > 0) speed.yaw = speed.yaw * 0.3 + ((yaw - pose.yaw) / elapsed) * 0.7;
      at = event.timeStamp;
      pose = {...pose, yaw, pitch};
      wake();
    };
    canvas.onpointerup = canvas.onpointercancel = (event) => {
      if (event.pointerId !== drag?.id) return;
      drag = undefined;
      if (event.timeStamp - at > 70 || reducedMotion.matches) speed.yaw = 0;
      speed.yaw = Math.max(-2.4, Math.min(2.4, speed.yaw));
      // where the flick would carry it, to the nearest face
      rest = REST.yaw + 180 * Math.round((pose.yaw + speed.yaw * 160 - REST.yaw) / 180);
      if (reducedMotion.matches) {
        pose = {...REST, yaw: rest};
        draw(pose);
        canvas.animate([{opacity: 0.3}, {opacity: 1}], REDUCED_FADE_MS);
        return;
      }
      wake();
    };
  }
  const letGo = holdArtSurface(() => connect().then(() => drawNow?.()));
  start();
  return () => {
    disposed = true;
    cancelAnimationFrame(frame);
    release();
    letGo();
  };
}
