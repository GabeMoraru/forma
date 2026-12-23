/* The body map: the demos' athlete on a dark stage, each muscle lit by its own heat. The mesh sits still on the GPU and
   the camera, heat, ignition and pick are uniforms, so a frame costs next to nothing and none is drawn at rest.
   Without WebGL the demos' own 2D renderer draws the same figure. */
import type {MuscleGroup} from '../../model/types.ts';
import {animate, reducedMotion, REDUCED_FADE_MS, screenOrSheetMoving} from '../../lib/motion.ts';
import {artSurface, holdArtSurface, perSurface, stillFrame, type ArtSurface} from '../art/surface.ts';
import {bodyMesh, SHORTS_COLOR, standingAthlete, STRIDE, ZONES, type Zone} from './bodyMesh.ts';
import {formStudio, type Vec3} from './studio.ts';
const {X, Y, Z, arc, cross, dot, renderer, athlete} = formStudio;

export type MuscleHeat = Partial<Record<MuscleGroup, number>>;
/** Camera angle in degrees: yaw (0 = the figure's front, 180 = its back) and pitch. */
export type MapAngle = [yaw: number, pitch: number];

const ZONES_OF: Partial<Record<MuscleGroup, Zone[]>> = {
  chest: ['chestM', 'chestU'],
  back: ['lats', 'back'],
  delts: ['delt-front', 'delt-side', 'delt-rear'],
};
const zonesOf = (muscle: MuscleGroup): number[] =>
  (ZONES_OF[muscle] ?? [muscle as Zone]).map((zone) => ZONES.indexOf(zone));
const MUSCLE_OF_ZONE = ZONES.map((zone) =>
  zone.startsWith('chest') ? 'chest' : zone === 'lats' ? 'back' : zone.startsWith('delt') ? 'delts' : zone,
) as MuscleGroup[];
/** the yaw that shows each muscle best; its mirror image (-yaw) is as good */
const BEST_YAW: Record<MuscleGroup, number> = {
  chest: 18,
  back: 158,
  traps: 162,
  delts: 52,
  triceps: 142,
  biceps: 30,
  forearms: 34,
  quads: 20,
  hams: 160,
  calves: 146,
  adductors: 6,
  glutes: 154,
  abs: 14,
  neck: 24,
};
const REST_PITCH = 6;

/* ---------- camera ---------- */
const PIVOT_Y = -13,
  CAMERA_DISTANCE = 560;
function cameraOf([yaw, pitch]: MapAngle, width: number, height: number) {
  const right = arc(X, Z, -yaw),
    toward = arc(arc(Z, X, yaw), Y, pitch),
    vertical = cross(toward, right),
    zoom = Math.min(height / 200, width / 122);
  return {
    zoom,
    /** column-major: the figure's axes seen by the camera */
    turn: [0, 1, 2].flatMap((axis) => [right[axis], vertical[axis], toward[axis]]),
    /** canvas x, y and depth toward the viewer (cm) */
    project(p: ArrayLike<number>): Vec3 {
      const point: Vec3 = [p[0], p[1] - PIVOT_Y, p[2]],
        depth = dot(point, toward),
        scale = zoom / (1 - depth / CAMERA_DISTANCE);
      return [width / 2 + dot(point, right) * scale, height / 2 - dot(point, vertical) * scale, depth];
    },
    direction: (d: ArrayLike<number>): Vec3 => [dot(d, right), dot(d, vertical), dot(d, toward)],
  };
}
type Camera = ReturnType<typeof cameraOf>;

/* ---------- WebGL ---------- */
const vertexShader = `
attribute vec3 position, normal;
attribute vec4 paint;
attribute vec2 fibre;
uniform mat3 turn;
uniform vec2 scale;
uniform float mirrorFloor;
uniform vec3 zones[${ZONES.length}];
varying vec3 vNormal, vColor, vZone;
varying vec2 vRise, vFibre;
varying float vDepth, vHeight;
void main(){
  vec3 at=position, n=normal;
  if(mirrorFloor<0.){at.y=2.*mirrorFloor-at.y;n.y=-n.y;}
  vHeight=at.y;
  at=turn*(at-vec3(0.,${PIVOT_Y.toFixed(1)},0.));
  vNormal=turn*n;
  float c=paint.x;
  vColor=vec3(floor(c/65536.),mod(floor(c/256.),256.),mod(c,256.))/255.;
  vZone=paint.y<0.?vec3(0.):zones[int(paint.y+.5)];
  vRise=vec2(paint.y<0.?0.:paint.z,paint.w);
  vFibre=fibre;
  vDepth=at.z;
  float w=1.-at.z/${CAMERA_DISTANCE.toFixed(1)};
  gl_Position=vec4(at.xy*scale,-at.z/160.*w,w);
}`;
const shared = `
precision highp float;
varying vec3 vNormal, vColor, vZone;
varying vec2 vRise, vFibre;
varying float vDepth, vHeight;
// the ignition runs along the muscle's fibres
float burning(){float edge=vZone.y*1.35-vRise.y;return smoothstep(0.,.35,edge);}
float raised(){return smoothstep(.02,1.05,vRise.x);}
`;
// depth in 24 bits, and in alpha how hot the surface is: the main pass reads both round each pixel
const depthShader = `${shared}
void main(){
  vec3 e=fract((vDepth+128.)/256.*vec3(1.,255.,65025.));
  e-=e.yzz*vec3(1./255.,1./255.,0.);
  gl_FragColor=vec4(e,min(1.,vZone.x*burning()*raised()));
}`;
const litShader = `#extension GL_OES_standard_derivatives : enable
${shared}
uniform sampler2D depthMap;
uniform vec2 texel;
uniform float reach, mirrorFloor, lineWidth;
float shade; float spill;
void look(vec2 offset,float near,float far,float weight){
  vec4 c=texture2D(depthMap,(gl_FragCoord.xy+offset*reach)*texel);
  float ahead=dot(c.rgb,vec3(1.,1./255.,1./65025.))*256.-128.-vDepth;
  if(ahead>near&&ahead<far) shade+=weight*min(1.,min((ahead-near)*.8,(far-ahead)*.14));
  if(abs(ahead)<9.) spill+=c.a*weight;
}
vec3 ember(float h){
  vec3 low=vec3(.3,.15,.19),mid=vec3(.62,.19,.16),high=vec3(1.,.36,.2);
  return h<.5?mix(low,mid,h*2.):mix(mid,high,h*2.-1.);
}
void main(){
  vec3 n=normalize(vNormal);
  float up=raised(),lit=burning(),heat=vZone.x*lit;
  float hot=up*smoothstep(0.,.12,heat);
  // fibres: fine ridges along the muscle, fading out toward its ends and edge
  float strand=vFibre.x*26.+sin(vRise.y*9.)*1.2;
  float ridges=up*smoothstep(1.,2.6,vRise.x)*smoothstep(.04,.25,vRise.y)*(1.-smoothstep(.75,.96,vRise.y));
  n=normalize(n+vec3(n.y,-n.x,0.)*cos(strand)*.075*ridges);
  float sheen=vFibre.y;
  shade=0.;spill=0.;
  if(mirrorFloor>=0.){
    look(vec2(.75,0.),1.1,14.,.07);look(vec2(-.75,0.),1.1,14.,.07);
    look(vec2(0.,.75),1.1,14.,.07);look(vec2(0.,-.75),1.1,14.,.07);
    look(vec2(1.7,1.7),1.9,17.,.075);look(vec2(-1.7,1.7),1.9,17.,.075);
    look(vec2(1.7,-1.7),1.9,17.,.075);look(vec2(-1.7,-1.7),1.9,17.,.075);
    look(vec2(4.2,0.),3.,22.,.075);look(vec2(-4.2,0.),3.,22.,.075);
    look(vec2(0.,4.2),3.,22.,.075);look(vec2(0.,-4.2),3.,22.,.075);
  }
  float open=1.-min(.8,shade*1.25);
  vec3 body=mix(vColor*vec3(.6,.6,.68),vec3(.2,.2,.285),step(.45,vColor.r)*(1.-step(.01,sheen)));
  vec3 paint=mix(body,ember(heat),hot);
  // one high soft key from the left, a low cool fill, and two lights behind: violet right, cold white left
  vec3 key=normalize(vec3(-.45,.62,.64));
  float wrap=clamp((dot(n,key)+.35)/1.35,0.,1.);wrap*=wrap;
  float stage=.62+.38*smoothstep(-95.,60.,vHeight);
  vec3 light=vec3(1.,.97,.94)*wrap*(.35+.65*wrap)*2.6*stage;
  light+=mix(vec3(.1,.08,.17),vec3(.26,.28,.38),.5+.5*n.y)*.95;
  light+=vec3(.2,.23,.36)*max(0.,dot(n,normalize(vec3(.8,-.05,.5))))*.55;
  light+=vec3(.42,.28,.9)*max(0.,-n.y*.8+.2)*exp(-(vHeight+95.)/26.)*.7;
  vec3 c=paint*light*open;
  float edge=1.-clamp(n.z,0.,.999);
  float rim=pow(edge,2.2);
  c+=vec3(.62,.47,1.)*rim*smoothstep(-.1,.75,n.x)*(.95-.35*sheen)*stage;
  c+=vec3(.72,.8,1.)*rim*smoothstep(-.1,.75,-n.x)*.5*stage;
  vec3 h=normalize(key+vec3(0.,0.,1.));
  // never 0: pow(0., y) is NaN on some GPUs
  float s=max(.001,dot(n,h));
  c+=vec3(1.,.96,.94)*(pow(s,60.)*.34+pow(s,12.)*.15)*open*stage*(sheen>.2&&sheen<.5?.25:1.);
  // trained muscle gives off light of its own, most where it faces you, and warms the skin beside it
  c+=ember(heat)*hot*heat*heat*(.05+.4*pow(max(.001,dot(n,normalize(vec3(-.2,.3,.9)))),3.))*open;
  float front=lit*(1.-lit)*4.*up*step(.001,vZone.x);
  c+=vec3(1.,.62,.42)*front*.55;
  c+=vec3(1.,.3,.16)*spill*(1.-hot)*(1.-hot)*.5*(.35+.65*wrap);
  // the picked muscle: a violet line drawn round it, and a breath of violet over it
  float line=1.-smoothstep(.8,1.8,abs(vRise.x-.4)/(fwidth(vRise.x)*lineWidth+.0001));
  c=mix(c,vec3(.8,.72,1.),vZone.z*line*.95);
  c+=vec3(.5,.4,.9)*vZone.z*up*(.05+.35*rim);
  c=c/(1.+max(0.,max(c.r,max(c.g,c.b))-.72)*.55);
  float alpha=1.;
  if(mirrorFloor<0.){alpha=.34*exp((vHeight-mirrorFloor)/15.);}
  gl_FragColor=vec4(c*alpha,alpha);
}`;

/** each vertex attribute's name and length, in the order bodyMesh.ts writes them */
const LAYOUT: [string, number][] = [
  ['position', 3],
  ['normal', 3],
  ['paint', 4],
  ['fibre', 2],
];
const figureOnGpu = perSurface(async ({gl, link, begin}: ArtSurface) => {
  gl.getExtension('OES_standard_derivatives');
  const names = LAYOUT.map(([name]) => name);
  const [mesh, depthProgram, litProgram] = await Promise.all([
    bodyMesh(),
    link(vertexShader, depthShader, names),
    link(vertexShader, litShader, names),
  ]);
  if (!depthProgram || !litProgram) return null;
  const vertices = gl.createBuffer(),
    indices = gl.createBuffer(),
    depthTexture = gl.createTexture(),
    depthTarget = gl.createFramebuffer(),
    depthBuffer = gl.createRenderbuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  const uniforms = (program: WebGLProgram) => ({
    turn: gl.getUniformLocation(program, 'turn'),
    scale: gl.getUniformLocation(program, 'scale'),
    zones: gl.getUniformLocation(program, 'zones'),
    mirrorFloor: gl.getUniformLocation(program, 'mirrorFloor'),
  });
  const depthAt = uniforms(depthProgram),
    litAt = uniforms(litProgram),
    texelAt = gl.getUniformLocation(litProgram, 'texel'),
    reachAt = gl.getUniformLocation(litProgram, 'reach'),
    lineWidthAt = gl.getUniformLocation(litProgram, 'lineWidth');
  let depthWidth = 0,
    depthHeight = 0;
  function roomForDepth(width: number, height: number) {
    gl.bindTexture(gl.TEXTURE_2D, depthTexture);
    if (width === depthWidth && height === depthHeight) return;
    depthWidth = width;
    depthHeight = height;
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthBuffer);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, depthTarget);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, depthTexture, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthBuffer);
  }
  return {
    draw(camera: Camera, zones: Float32Array, width: number, height: number) {
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
      let offset = 0;
      for (const [location, [, size]] of LAYOUT.entries()) {
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, 4 * STRIDE, 4 * offset);
        offset += size;
      }
      const pass = (at: typeof depthAt, mirrorFloor: number) => {
        gl.uniformMatrix3fv(at.turn, false, camera.turn);
        gl.uniform2f(at.scale, (2 * camera.zoom) / width, (2 * camera.zoom) / height);
        gl.uniform3fv(at.zones, zones);
        gl.uniform1f(at.mirrorFloor, mirrorFloor);
        gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
      };
      roomForDepth(width, height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, depthTarget);
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(depthProgram);
      pass(depthAt, 0);
      begin(width, height);
      gl.useProgram(litProgram);
      gl.uniform2f(texelAt, 1 / width, 1 / height);
      gl.uniform1f(reachAt, camera.zoom);
      gl.uniform1f(lineWidthAt, height / 620);
      // the polished floor first: the figure upside down, fading with depth
      pass(litAt, mesh.floor);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      pass(litAt, 0);
    },
  };
});

/* ---------- one picture ---------- */
/** the software renderer's color for a muscle lit to `heat` */
function emberColor(heat: number, unlit = 0x7f86a6) {
  const warmth = heat ** 0.8,
    channel = (shift: number) => {
      const cold = (unlit >> shift) & 255,
        hot = (0xff6749 >> shift) & 255;
      return Math.round(cold + (hot - cold) * warmth) << shift;
    };
  return channel(16) | channel(8) | channel(0);
}
/** The stage under the figure: its contact shadow, over a pool of violet light. */
function drawFloor(ctx: CanvasRenderingContext2D, camera: Camera, floor: number) {
  const [x, y] = camera.project([0, floor, 0]),
    tilt = Math.max(Math.abs(camera.direction(Z)[1]), 0.15);
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  for (const [radius, center, edge] of [
    [30, '#04030acc', '#04030a00'],
    [64, '#7f5cf052', '#7f5cf000'],
  ] as const) {
    ctx.setTransform(radius * camera.zoom, 0, 0, radius * camera.zoom * tilt, x, y);
    const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    pool.addColorStop(0, center);
    pool.addColorStop(1, edge);
    ctx.fillStyle = pool;
    ctx.fillRect(-1, -1, 2, 2);
  }
  ctx.restore();
}
/** heat, ignition (0-1) and pick (0-1) of each zone, as the shader takes them */
type ZoneLight = Float32Array;
const lightOf = (heat: MuscleHeat): ZoneLight => {
  const light = new Float32Array(3 * ZONES.length);
  for (const [zone, muscle] of MUSCLE_OF_ZONE.entries()) {
    light[3 * zone] = Math.max(0, Math.min(1, heat[muscle] ?? 0));
    light[3 * zone + 1] = 1;
  }
  return light;
};
type PaintFigure = (canvas: HTMLCanvasElement, angle: MapAngle, light: ZoneLight) => Camera;
/** Loads what drawing needs; null when WebGL can't, so the caller uses paintInSoftware. */
async function loadPainter(): Promise<PaintFigure | null> {
  await stillFrame();
  const surface = artSurface(),
    figure = surface && (await figureOnGpu(surface));
  if (!surface || !figure) return null;
  const {floor} = await bodyMesh();
  return (canvas, angle, light) => {
    const {width, height} = canvas,
      ctx = canvas.getContext('2d')!,
      camera = cameraOf(angle, width, height);
    // a lost context keeps the last picture; it is drawn again once the context is back
    if (surface.gl.isContextLost()) return camera;
    figure.draw(camera, light, width, height);
    ctx.clearRect(0, 0, width, height);
    surface.copyTo(ctx);
    drawFloor(ctx, camera, floor);
    return camera;
  };
}
const paintInSoftware: PaintFigure = (canvas, angle, light) => {
  const {width, height} = canvas,
    ctx = canvas.getContext('2d')!,
    camera = cameraOf(angle, width, height),
    draw = renderer(ctx, width, height);
  draw.clear(
    (p, direction) => {
      if (direction) {
        const [x, y, z] = camera.direction(p);
        return [x * camera.zoom, -y * camera.zoom, z * camera.zoom];
      }
      const [x, y, z] = camera.project(p);
      return [x, y, 5000 + z * camera.zoom];
    },
    camera.zoom,
    0,
  );
  athlete(
    standingAthlete(
      Object.fromEntries(
        ZONES.map((zone, i) => [zone, emberColor(light[3 * i], zone === 'glutes' ? SHORTS_COLOR : undefined)]),
      ),
    ),
    draw,
  );
  draw.finish();
  drawFloor(ctx, camera, SOFTWARE_FLOOR);
  return camera;
};
const SOFTWARE_FLOOR = -95,
  SOFTWARE_WIDTH = 540,
  MOST_PIXELS = 1_150_000;

/** The yaw that shows most of what is lit: the figure's front or its back. */
export function restingYaw(heat: MuscleHeat): number {
  let front = 0;
  for (const [muscle, yaw] of Object.entries(BEST_YAW))
    front += (heat[muscle as MuscleGroup] ?? 0) * Math.cos((yaw * Math.PI) / 180);
  return front >= 0 ? 24 : 156;
}

/** Draws a still of the map over `canvas` at its own size (a thumbnail, a share picture); the ground stays clear. */
export async function drawBodyMapStill(canvas: HTMLCanvasElement, heat: MuscleHeat, yaw = restingYaw(heat)) {
  const release = holdArtSurface(() => {});
  try {
    ((await loadPainter()) ?? paintInSoftware)(canvas, [yaw, REST_PITCH], lightOf(heat));
  } finally {
    release();
  }
}
/** Loads the figure and its shaders ahead of the first map, so it opens at once. */
export const warmBodyMap = async () => void (await loadPainter());

/* ---------- a map on the page ---------- */
export interface BodyMapOptions {
  heat: MuscleHeat;
  /** 'explore': tap a muscle to pick it; 'reveal': the muscles ignite in the order of `heat`'s keys as the figure turns */
  mode: 'explore' | 'reveal';
  picked: MuscleGroup | null;
  onPick: (muscle: MuscleGroup) => void;
}
export interface BodyMapView {
  update(next: {heat: MuscleHeat; picked: MuscleGroup | null}): void;
  destroy(): void;
}
const FLIGHT_MS = 620,
  OPENING_TURN = 34,
  REVEAL_TURN = 170,
  REVEAL_MS = 2000,
  IGNITE_MS = 620,
  IGNITE_SPREAD_MS = 850,
  HEAT_MS = 420,
  // share of a flick's speed left after 16 ms
  COAST = 0.94,
  // how far outside a muscle a finger still picks it, CSS px
  REACH = 14;
const easeOut = (t: number) => 1 - (1 - t) ** 4,
  // gathers pace, then settles long: a turntable, not a spin
  easeTurn = (t: number) => 1 - (1 - t ** 1.6) ** 3;
const onBackAt = (yaw: number) => yaw > 90,
  onBack = (muscle: MuscleGroup) => onBackAt(BEST_YAW[muscle]);
interface Track {
  at: number;
  duration: number;
  step: (progress: number) => void;
}

/** Runs a body map on a canvas: draws, turns, flies and picks. A frame is drawn only when something changed, and none
    while the screen or a sheet moves. */
export function mountBodyMap(canvas: HTMLCanvasElement, options: BodyMapOptions): BodyMapView {
  let {heat, picked} = options,
    paint: PaintFigure | undefined,
    software = false,
    camera: Camera | undefined,
    touchPoints: Float32Array = new Float32Array(),
    frame = 0,
    last = 0,
    dirty = true,
    visible = true,
    disposed = false,
    coast = 0,
    drag: {id: number; x: number; y: number; from: MapAngle; moved: boolean; at: number} | undefined;
  const light = lightOf(heat),
    rest = restingYaw(heat),
    reveals = options.mode === 'reveal';
  let angle: MapAngle = [rest, REST_PITCH];
  const tracks = new Map<string, Track>();
  // the software renderer is too slow to animate: like reduced motion, it goes straight to the end
  const still = () => reducedMotion.matches || software;

  /** animates one thing (a newer track of the same name takes over); at once when nothing may move */
  function play(name: string, duration: number, step: Track['step'], delay = 0) {
    tracks.delete(name);
    if (still()) step(1);
    else tracks.set(name, {at: performance.now() + delay, duration, step});
    redraw();
  }
  function redraw() {
    dirty = true;
    wake();
  }
  function wake() {
    if (frame || disposed || !paint || !visible) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }
  function tick(now: number) {
    frame = 0;
    if (disposed || !visible) return;
    if (screenOrSheetMoving()) {
      // everything waits, and goes on from where it was
      for (const track of tracks.values()) track.at += now - last;
    } else {
      const elapsed = Math.min(48, Math.max(0, now - last));
      for (const [name, track] of tracks) {
        const progress = (now - track.at) / track.duration;
        if (progress < 0) continue;
        track.step(Math.min(1, progress));
        dirty = true;
        if (progress >= 1 && tracks.get(name) === track) tracks.delete(name);
      }
      if (coast) {
        angle = [angle[0] + coast * elapsed, angle[1]];
        coast *= COAST ** (elapsed / 16);
        if (Math.abs(coast) < 0.006) coast = 0;
        dirty = true;
      }
      if (dirty) draw();
    }
    last = now;
    if (tracks.size || coast || dirty) frame = requestAnimationFrame(tick);
  }
  function draw() {
    if (!paint || !canvas.width) return;
    dirty = false;
    camera = paint(canvas, angle, light);
  }
  function fit(width = canvas.clientWidth, height = canvas.clientHeight) {
    if (!width || !height) return;
    const density = software
        ? Math.min(devicePixelRatio, SOFTWARE_WIDTH / width)
        : Math.min(devicePixelRatio, 3, Math.sqrt(MOST_PIXELS / (width * height))),
      wide = Math.round(width * density),
      high = Math.round(height * density);
    if (canvas.width === wide && canvas.height === high) return;
    canvas.width = wide;
    canvas.height = high;
    // resizing clears the canvas: draw again before it shows
    draw();
  }

  /** turns the short way round to `yaw` */
  function flyTo(yaw: number, duration = FLIGHT_MS) {
    coast = 0;
    const from = angle,
      to = yaw + 360 * Math.round((from[0] - yaw) / 360);
    play('turn', duration, (t) => {
      const u = easeOut(t);
      angle = [from[0] + (to - from[0]) * u, from[1] + (REST_PITCH - from[1]) * u];
    });
  }
  function showPicked(muscle: MuscleGroup | null) {
    const from = light.slice();
    play('pick', HEAT_MS, (t) => {
      for (const [zone, owner] of MUSCLE_OF_ZONE.entries()) {
        const i = 3 * zone + 2;
        light[i] = from[i] + ((owner === muscle ? 1 : 0) - from[i]) * easeOut(t);
      }
    });
  }
  function flyToMuscle(muscle: MuscleGroup) {
    const yaw = BEST_YAW[muscle],
      distance = (to: number) => Math.abs(((((angle[0] - to) % 360) + 540) % 360) - 180);
    flyTo(distance(yaw) <= distance(-yaw) ? yaw : -yaw);
  }
  function muscleAt(x: number, y: number): MuscleGroup | null {
    if (!camera || !canvas.clientWidth) return null;
    const density = canvas.width / canvas.clientWidth;
    let best = -1,
      nearest = Infinity;
    for (let i = 0; i < touchPoints.length; i += 7) {
      const point = touchPoints.subarray(i, i + 3);
      if (camera.direction(touchPoints.subarray(i + 3, i + 6))[2] < 0.1) continue;
      const [px, py, depth] = camera.project(point),
        away = Math.hypot(px - x * density, py - y * density) / density;
      // under the finger the frontmost surface wins; beside it, the nearest
      const score = Math.max(away, 5) * 100 - depth;
      if (away < REACH && score < nearest) {
        nearest = score;
        best = touchPoints[i + 6];
      }
    }
    return best < 0 ? null : MUSCLE_OF_ZONE[best];
  }

  function playOpening() {
    if (reveals) {
      // the side it starts from ignites first, so every muscle catches while it can be seen
      const lit = (Object.keys(heat) as MuscleGroup[]).filter((muscle) => heat[muscle]),
        endsInView = (muscle: MuscleGroup) => onBack(muscle) === onBackAt(rest),
        order = [...lit.filter((muscle) => !endsInView(muscle)), ...lit.filter(endsInView)],
        gap = order.length > 1 ? IGNITE_SPREAD_MS / (order.length - 1) : 0;
      const target = light.slice();
      if (!still()) for (const zone of ZONES.keys()) light[3 * zone + 1] = 0;
      angle = [still() ? rest : rest - REVEAL_TURN, REST_PITCH];
      draw();
      play('turn', REVEAL_MS, (t) => (angle = [rest - REVEAL_TURN * (1 - easeTurn(t)), REST_PITCH]));
      for (const [i, muscle] of order.entries())
        play(
          'ignite ' + muscle,
          IGNITE_MS,
          (t) => {
            for (const zone of zonesOf(muscle)) {
              light[3 * zone + 1] = 1 - (1 - t) ** 1.7;
              // it flares as it catches, then settles to its own heat
              light[3 * zone] = target[3 * zone] * (1 + 0.5 * Math.sin(Math.PI * t) * (1 - t));
            }
          },
          i * gap,
        );
    } else {
      if (!still()) angle = [rest - OPENING_TURN, REST_PITCH];
      draw();
      flyTo(picked ? BEST_YAW[picked] : rest, FLIGHT_MS + 200);
      if (picked) showPicked(picked);
    }
  }

  canvas.onpointerdown = (event) => {
    if (!event.isPrimary || event.button) return;
    canvas.setPointerCapture(event.pointerId);
    coast = 0;
    drag = {id: event.pointerId, x: event.clientX, y: event.clientY, from: angle, moved: false, at: event.timeStamp};
    velocity = 0;
  };
  let velocity = 0;
  canvas.onpointermove = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const x = event.clientX - drag.x,
      y = event.clientY - drag.y;
    // a finger's tap jitters a few pixels
    if (!drag.moved && Math.hypot(x, y) < 4) return;
    if (!drag.moved) {
      tracks.delete('turn');
      drag.from = angle;
    }
    drag.moved = true;
    const degreesPerPixel = 260 / canvas.clientWidth,
      next: MapAngle = [
        drag.from[0] - x * degreesPerPixel,
        Math.max(-10, Math.min(35, drag.from[1] + y * degreesPerPixel * 0.6)),
      ],
      elapsed = event.timeStamp - drag.at;
    if (elapsed > 0) velocity = velocity * 0.3 + ((next[0] - angle[0]) / elapsed) * 0.7;
    drag.at = event.timeStamp;
    angle = next;
    redraw();
  };
  canvas.onpointerup = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const {moved, at} = drag;
    drag = undefined;
    if (!moved) {
      const box = canvas.getBoundingClientRect(),
        muscle = reveals ? null : muscleAt(event.clientX - box.left, event.clientY - box.top);
      if (muscle) options.onPick(muscle);
      return;
    }
    // a flick goes on turning; a drag that stopped first stays where it is
    if (!still() && event.timeStamp - at < 70 && Math.abs(velocity) > 0.03) {
      coast = Math.max(-1.6, Math.min(1.6, velocity));
      wake();
    }
  };
  canvas.onpointercancel = canvas.onlostpointercapture = () => (drag = undefined);

  async function load() {
    const loaded = await loadPainter();
    if (disposed) return;
    software = !loaded;
    paint = loaded ?? paintInSoftware;
  }
  const release = holdArtSurface(() => load().then(redraw));
  // the browser can drop this 2D picture too (iOS, short of memory): nothing shows until it is drawn again
  canvas.addEventListener('contextlost', () => (canvas.style.opacity = '0'));
  canvas.addEventListener('contextrestored', () => {
    canvas.style.opacity = '';
    redraw();
  });
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && dirty) redraw();
    else wake();
  });
  const sized = new ResizeObserver(([entry]) => fit(entry.contentRect.width, entry.contentRect.height));
  canvas.style.opacity = '0';
  load()
    .then(bodyMesh)
    .then((mesh) => {
      if (disposed) return;
      ({touchPoints} = mesh);
      fit();
      playOpening();
      canvas.style.opacity = '';
      canvas.dataset.ready = '';
      if (reducedMotion.matches) canvas.animate([{opacity: 0}, {opacity: 1}], REDUCED_FADE_MS);
      else animate(canvas, [{opacity: 0}, {opacity: 1}], 320);
      sized.observe(canvas);
      seen.observe(canvas);
    });
  return {
    update(next) {
      if (next.heat !== heat) {
        heat = next.heat;
        const from = light.slice(),
          to = lightOf(heat);
        for (const name of [...tracks.keys()]) if (name.startsWith('ignite')) tracks.delete(name);
        play('heat', HEAT_MS, (t) => {
          for (let i = 0; i < light.length; i++) if (i % 3 < 2) light[i] = from[i] + (to[i] - from[i]) * easeOut(t);
        });
      }
      if (next.picked !== picked) {
        picked = next.picked;
        showPicked(picked);
        if (picked) flyToMuscle(picked);
        // no flight: the new view fades in
        if (reducedMotion.matches) canvas.animate([{opacity: 0.3}, {opacity: 1}], REDUCED_FADE_MS);
      }
    },
    destroy() {
      disposed = true;
      cancelAnimationFrame(frame);
      seen.disconnect();
      sized.disconnect();
      release();
    },
  };
}
