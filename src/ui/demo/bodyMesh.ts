/* The body map's figure: the demos' athlete standing still, as one mesh. Its parts are resampled finer than the
   demos', and each muscle knows how high it stands above the skin round it, so it can melt into the body instead of
   ending in a hard edge. Built once, in slices short enough never to hold up a tap. */
import {screenOrSheetMoving} from '../../lib/motion.ts';
import {formStudio, type AthleteModel, type Limb, type ProfileRing, type Vec3} from './studio.ts';
const {X, Y, Z, O, arc, at, cross, dot, len, mix, mul, unit, perp, sub, cloth, athlete} = formStudio;

/** the figure's muscle zones; a zone's place here is its number in the mesh and the shader */
export const ZONES = [
  'chestM',
  'chestU',
  'lats',
  'back',
  'traps',
  'delt-front',
  'delt-side',
  'delt-rear',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'neck',
  'quads',
  'hams',
  'adductors',
  'glutes',
  'calves',
] as const;
export type Zone = (typeof ZONES)[number];

/** The athlete standing, arms a little out, palms forward: the stance a muscle chart uses. */
export function standingAthlete(zoneColors: Record<string, number>): AthleteModel {
  const B = at(O, Y, 19),
    C = at(B, Y, 33),
    N = at(at(C, Y, 18), Z, 1.5);
  const limbs = [1, -1].map((s): Limb => {
    const R = mul(X, s),
      down = mul(Y, -1),
      upper = arc(arc(down, R, 17), Z, 2),
      fore = arc(arc(down, R, 13), Z, 13);
    const S = at(C, R, 19),
      E = at(S, upper, 32),
      G = at(E, fore, 33),
      W = mix(E, G, 26 / 33);
    const J = at(O, R, 10),
      K = at(J, unit<Vec3>([s * 0.07, -1, 0.035]), 44),
      A = at(K, unit<Vec3>([s * 0.05, -1, -0.05]), 43);
    return {s, S, E, W, G, th: perp(unit(fore), unit<Vec3>([s * 0.8, 0, 0.6])), J, K, A, T: arc(Z, R, 16)};
  });
  return {
    s: 1,
    H: O,
    B,
    C,
    U: Y,
    F: Z,
    N,
    D: Y,
    face: Z,
    limbs,
    reference: limbs,
    muscle: '',
    effort: 0,
    zoneColors,
  };
}

/** floats per vertex: position 3, normal 3, color, zone, rise, along, round, sheen */
export const STRIDE = 12;
export interface BodyMesh {
  vertices: Float32Array;
  indices: Uint16Array;
  /** height of the soles, cm */
  floor: number;
  /** muscle surface points a tap can land on: x, y, z, normal x, y, z, zone (7 each) */
  touchPoints: Float32Array;
}

interface Part {
  a: Vec3;
  /** along the part, and its two axes across it */
  n: Vec3;
  r: Vec3;
  f: Vec3;
  length: number;
  rings: [number, number, number][];
  color: number;
  /** -1: not a muscle */
  zone: number;
  box: boolean;
  /** half extents across, sampled evenly from end to end, for distances to this part */
  widths: number[];
  depths: number[];
  center: Vec3;
  radius: number;
}
type Solid = Parameters<Parameters<typeof athlete>[1]['mesh']>;

const SAMPLES = 24,
  GLUTES = ZONES.indexOf('glutes');
export const SHORTS_COLOR = 0x29334d;
const isSkin = (color: number) => color === 0x7f86a6 || color === 0x737a99;

/** Radii at t, on a curve through the profile's rings that never overshoots them (monotone cubic). */
function curveThrough(profile: ProfileRing[], column: 1 | 2) {
  const t = profile.map((ring) => ring[0]),
    v = profile.map((ring) => ring[column] ?? ring[1]),
    slope = t.slice(1).map((next, i) => (v[i + 1] - v[i]) / (next - t[i]));
  const tangent = t.map((_, i) => {
    const before = slope[i - 1] ?? slope[i],
      after = slope[i] ?? before;
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  return (at: number) => {
    let i = 0;
    while (i < t.length - 2 && at > t[i + 1]) i++;
    const h = t[i + 1] - t[i],
      u = Math.max(0, Math.min(1, (at - t[i]) / h)),
      w = 1 - u;
    return (
      v[i] * w * w * (1 + 2 * u) + v[i + 1] * u * u * (1 + 2 * w) + h * u * w * (tangent[i] * w - tangent[i + 1] * u)
    );
  };
}

function recordParts() {
  const parts: Part[] = [],
    solids: Solid[] = [];
  function loft(a: Vec3, b: Vec3, profile: ProfileRing[], color: number, axis = X, box = false, smooth = 4) {
    const d = sub(b, a),
      length = len(d);
    if (length < 0.001) return;
    const n = unit(d),
      r = perp(n, Math.abs(dot(n, axis)) > 0.999 ? (Math.abs(n[1]) < 0.9 ? Y : Z) : axis),
      across = curveThrough(profile, 1),
      deep = curveThrough(profile, 2);
    const stops = profile.flatMap(([t], i) =>
      i + 1 === profile.length
        ? [t]
        : Array.from({length: smooth}, (_, k) => t + ((profile[i + 1][0] - t) * k) / smooth),
    );
    const even = Array.from({length: SAMPLES + 1}, (_, i) => i / SAMPLES),
      widths = even.map(across),
      zone = color < ZONES.length + 1 ? color - 1 : -1;
    parts.push({
      a,
      n,
      r,
      f: cross(r, n),
      length,
      rings: stops.map((t) => [t, across(t), deep(t)]),
      color: zone < 0 ? color : zone === GLUTES ? SHORTS_COLOR : 0x7f86a6,
      zone,
      box,
      widths,
      depths: even.map(deep),
      center: mix(a, b, 0.5),
      radius: length / 2 + Math.max(...profile.map((ring) => Math.max(ring[1], ring[2] ?? 0))),
    });
  }
  const oval = (a: Vec3, b: Vec3, x: number, color: number, y = x, axis = X) => {
    const steps = Math.max(x, y) > 3.5 ? 18 : 8;
    loft(
      a,
      b,
      Array.from({length: steps + 1}, (_, i): ProfileRing => {
        const angle = (i * Math.PI) / steps,
          r = Math.max(0.001, Math.sin(angle));
        return [(1 - Math.cos(angle)) / 2, r * x, r * y];
      }),
      color,
      axis,
      false,
      1,
    );
  };
  const tube = (a: Vec3, b: Vec3, x: number, color: number, y = x, axis = X, box = false) => {
    const e = Math.min(0.2, (Math.min(x, y) * 0.26) / (len(sub(a, b)) || 1));
    loft(
      a,
      b,
      [
        [0, 0.001, 0.001],
        [0.01 * e, x * 0.88, y * 0.88],
        [e, x, y],
        [1 - e, x, y],
        [1 - 0.01 * e, x * 0.88, y * 0.88],
        [1, 0.001, 0.001],
      ],
      color,
      axis,
      box,
      1,
    );
  };
  // zone numbers stand in for colors, so a muscle's part says which zone it is
  const zoneNumbers = Object.fromEntries(ZONES.map((zone, i) => [zone, i + 1]));
  athlete(standingAthlete(zoneNumbers), {
    loft: (a, b, profile, color, axis, box) => loft(a, b, profile, color, axis, box),
    oval,
    tube,
    mesh: (...solid) => void solids.push(solid),
  });
  return {parts, solids};
}

/** How far (x, y, z) lies outside a part, measured across it; Infinity past its ends. Writes the part's normal there
    into `normal`. Plain numbers, not vectors: this runs for every muscle vertex and each of its neighbours. */
function gapOutside({a, n, r, f, length, widths, depths}: Part, x: number, y: number, z: number, normal: Vec3): number {
  const dx = x - a[0],
    dy = y - a[1],
    dz = z - a[2],
    t = ((dx * n[0] + dy * n[1] + dz * n[2]) / length) * SAMPLES;
  if (t <= 0 || t >= SAMPLES) return Infinity;
  const i = Math.floor(t),
    u = t - i,
    rx = widths[i] + (widths[i + 1] - widths[i]) * u,
    ry = depths[i] + (depths[i + 1] - depths[i]) * u,
    across = dx * r[0] + dy * r[1] + dz * r[2],
    deep = dx * f[0] + dy * f[1] + dz * f[2],
    q = Math.sqrt((across / rx) ** 2 + (deep / ry) ** 2) || 0.001,
    nx = across / rx ** 2,
    ny = deep / ry ** 2,
    scale = 1 / (Math.sqrt(nx * nx + ny * ny) || 1);
  for (let k = 0; k < 3; k++) normal[k] = (r[k] * nx + f[k] * ny) * scale;
  return ((q - 1) * Math.sqrt(across * across + deep * deep)) / q;
}

/** how far up a muscle's side its own shape and color take over from the body round it, cm */
const MELT = 1.15,
  FULL_RISE = 2.4,
  RISE = 8,
  // 16-bit indices reach no further
  MOST_VERTICES = 65536;

function* buildSteps(): Generator<void, BodyMesh> {
  const {parts, solids} = recordParts();
  yield;
  // reused for every vertex
  const point: Vec3 = [0, 0, 0],
    around: Vec3 = [0, 0, 0],
    body: Vec3 = [0, 0, 0];
  let normal: Vec3 = [0, 0, 0];
  // sized once, a little over what the figure takes: growing or copying them would be one long task
  const vertices = new Float32Array(MOST_VERTICES * STRIDE),
    indices = new Uint16Array(MOST_VERTICES * 6),
    touch: number[] = [];
  let floor = 0,
    written = 0,
    joined = 0;
  function vertex(...floats: number[]) {
    for (const float of floats) vertices[written++] = float;
  }
  const ringStart = () => written / STRIDE;
  function band(previous: number, next: number, count: number) {
    for (let k = 0; k < count; k++)
      for (const corner of [previous + k, next + k, next + k + 1, previous + k, next + k + 1, previous + k + 1])
        indices[joined++] = corner;
  }
  for (const [rings, base, up, front] of solids) {
    let previous = -1;
    for (const [row, nodes] of rings.entries()) {
      const start = ringStart();
      for (let k = 0; k <= nodes.length; k++) {
        const {p, normal} = nodes[k % nodes.length],
          place = (v: Vec3) => at(at(mul(X, v[0]), up, v[1]), front, v[2]),
          color = rings[Math.max(1, row)][k % nodes.length].color;
        vertex(...at(place(p), base, 1), ...place(normal), color, -1, 0, 0, 0, 1);
      }
      if (row) band(previous, start, nodes.length);
      previous = start;
    }
    yield;
  }
  for (const part of parts) {
    const {a, n, r, f, length, rings, zone, box, color} = part;
    const widest = Math.max(...part.widths, ...part.depths),
      sides = widest > 3.5 ? 32 : widest > 1.5 ? 20 : 12;
    // the body a muscle rises from: skin and the other muscles, or the shorts for the glutes
    const neighbours =
      zone < 0
        ? []
        : parts.filter(
            (other) =>
              other.zone !== zone &&
              !other.box &&
              (other.zone < 0
                ? zone === GLUTES
                  ? other.color === SHORTS_COLOR
                  : isSkin(other.color)
                : other.zone !== GLUTES) &&
              len(sub(other.center, part.center)) < other.radius + part.radius,
          );
    const firstVertex = ringStart();
    let previous = -1,
      highest = 0;
    for (const [i, [t, rx, ry]] of rings.entries()) {
      const lo = rings[Math.max(i - 1, 0)],
        hi = rings[Math.min(i + 1, rings.length - 1)],
        ds = length * (hi[0] - lo[0]),
        start = ringStart();
      for (let k = 0; k <= sides; k++) {
        const angle = (2 * Math.PI * k) / sides,
          u = Math.cos(angle),
          v = Math.sin(angle),
          x = box ? Math.sign(u) * Math.abs(u) ** 0.32 : u,
          y = box ? Math.sign(v) * Math.abs(v) ** 0.32 : v,
          nx = (box ? x ** 5 : x) / rx,
          ny = (box ? y ** 5 : y) / ry,
          nz = -((hi[1] - lo[1]) * x * nx + (hi[2] - lo[2]) * y * ny) / ds;
        const across = rx * x,
          deep = ry * y,
          along = length * t,
          size = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
        for (let k = 0; k < 3; k++) {
          point[k] = a[k] + n[k] * along + r[k] * across + f[k] * deep;
          normal[k] = (n[k] * nz + r[k] * nx + f[k] * ny) * size;
        }
        let rise = 0;
        if (zone >= 0) {
          let nearest = Infinity,
            nearestIsMuscle = false;
          for (const other of neighbours) {
            const gap = gapOutside(other, point[0], point[1], point[2], around);
            if (gap >= nearest) continue;
            nearest = gap;
            nearestIsMuscle = other.zone >= 0;
            [body[0], body[1], body[2]] = around;
          }
          rise = Math.min(9, nearest);
          highest = Math.max(highest, rise);
          const melt = Math.max(0, 1 - Math.max(0, rise) / MELT);
          if (melt && nearest < Infinity)
            normal = unit(mix(normal, body, melt * melt * (3 - 2 * melt) * (nearestIsMuscle ? 0.5 : 1)));
          if (rise > 0.15) touch.push(...point, ...normal, zone);
        }
        floor = Math.min(floor, point[1]);
        vertex(
          point[0],
          point[1],
          point[2],
          normal[0],
          normal[1],
          normal[2],
          color,
          zone,
          rise,
          t,
          angle,
          color === cloth || color === SHORTS_COLOR ? 0.35 : 0,
        );
      }
      if (i) band(previous, start, sides);
      previous = start;
    }
    // a flat muscle (biceps, lower traps) still lights to its full heat at its highest point
    if (highest > 0 && highest < FULL_RISE)
      for (let v = firstVertex; v < ringStart(); v++) vertices[v * STRIDE + RISE] *= FULL_RISE / highest;
    yield;
  }
  return {
    vertices: vertices.subarray(0, written),
    indices: indices.subarray(0, joined),
    floor,
    touchPoints: new Float32Array(touch),
  };
}

const SLICE_MS = 5;
let mesh: Promise<BodyMesh> | undefined;
async function build() {
  const steps = buildSteps();
  for (;;) {
    while (screenOrSheetMoving()) await new Promise((resolve) => setTimeout(resolve, 50));
    const until = performance.now() + SLICE_MS;
    do {
      const step = steps.next();
      if (step.done) return step.value;
    } while (performance.now() < until);
    await new Promise((resolve) => setTimeout(resolve));
  }
}
/** The figure's mesh, built on the first call. */
export const bodyMesh = () => (mesh ??= build());
