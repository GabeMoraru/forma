import {EX, type ExerciseId} from '../../model/catalog.ts';
import {animate, EASE, glide, reducedMotion, screenOrSheetMoving} from '../../lib/motion.ts';
import {iconSvg} from '../icons.ts';
import {studioGPU} from './gpu.ts';
import {formStudio, type AthleteModel, type Limb, type Vec3} from './studio.ts';
/* Form viewer. World units are cm. +x is lateral, +y up, +z forward.
   Both the model and the guides sample the same continuous rep. */
/** Camera angles in degrees: [azimuth, elevation]. */
type Angle = [number, number];
/** Landmarks a demo can trace or pivot on. */
type Joint = 'S' | 'E' | 'G' | 'K' | 'A' | 'toe' | 'W' | 'B' | 'C' | 'J' | 'N';
/** An exercise preset: movement, main camera, pivot and traced joints, the end-of-rep cue and the setup. */
export interface DemoSpec {
  move: string;
  view: Angle;
  axis: Joint;
  path: Joint;
  stop: string;
  t?: number;
  seat?: number;
  back?: number;
  chest?: number;
  bench?: number;
  alt?: Angle;
  cable?: string;
  grip?: string;
  gripView?: Angle;
}
/** The tube() arguments of one piece of equipment: ends, radius, colour, depth radius, axis, boxed. */
type Gear = [a: Vec3, b: Vec3, r: number, color: number, h?: number, axis?: Vec3, box?: boolean];
interface PoseLimb extends Limb {
  toe: Vec3;
}
/** The whole scene at one point of the rep, in world space. */
interface Pose extends AthleteModel, PoseLimb {
  limbs: PoseLimb[];
  gear: Gear[];
  anchors: Vec3[];
  bench?: Vec3[];
}
/** Draws one frame: rep position 0-1, the alternate arm for an alternating curl, and optionally a precomputed pose. */
type Draw = (u: number, swap?: boolean, m?: Pose) => void;
const mix2 = (a: Angle, b: Angle, u: number): Angle => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
const {
  X,
  Y,
  Z,
  O,
  rad,
  sin,
  cos,
  mul,
  plus,
  sub,
  dot,
  len,
  unit,
  cross,
  at,
  mix,
  arc,
  up,
  front,
  perp,
  bend,
  trim,
  pad,
  frame,
  steel,
  rubber,
  wire,
  seam,
  renderer,
  athlete,
} = formStudio;
// Exercise presets. Cameras are [azimuth, elevation]. Guides follow anatomical
// landmarks, not a second animation. Angles describe this program's targets.
const specs: Record<string, DemoSpec> = {};
/** space-separated exercise ids, each checked: a typo is a compile error */
type ExerciseIdList<Keys extends string> = Keys extends `${infer First} ${infer Rest}`
  ? First extends ExerciseId
    ? `${First} ${ExerciseIdList<Rest>}`
    : never
  : Keys extends ExerciseId
    ? Keys
    : never;
function group<Keys extends string>(
  keys: Keys & ExerciseIdList<Keys>,
  move: string,
  view: Angle,
  axis: Joint,
  path: Joint,
  stop: string,
  options: Partial<DemoSpec> = {},
) {
  for (const key of keys.split(' ')) specs[key] = {move, view, axis, path, stop, ...options};
}
group('incline', 'press', [66, 12], 'S', 'G', 'Up + in', {t: -25, seat: 1, back: 1, bench: 65, alt: [0, 25]});
group('convpress', 'press', [48, 15], 'S', 'G', 'Meet', {seat: 1, back: 1});
group('cableChest', 'press', [42, 17], 'S', 'G', 'Meet', {cable: 'Chest'});
group('inclineBB smithInc inclineDB', 'press', [68, 12], 'S', 'G', 'Upper chest', {
  t: -55,
  seat: 1,
  back: 1,
  bench: 35,
  alt: [0, 55],
});
group('bbBench dbBench', 'press', [57, 21], 'S', 'G', 'Mid chest', {
  t: -90,
  seat: 1,
  back: 1,
  bench: 0,
  alt: [0, 90],
});
group('shoulderPress', 'over', [8, 5], 'S', 'G', 'Soft elbows', {seat: 1, back: 1, t: -8});
group('pecfly uniPecFly', 'fly', [6, 57], 'S', 'G', 'Midline', {seat: 1, back: 1, grip: 'up', gripView: [62, 14]});
group('cableFly', 'fly', [36, 8], 'S', 'G', 'Chest', {cable: 'Knee height', grip: 'neu'});
group('revFly', 'fly', [150, 32], 'S', 'G', 'Shoulder line', {seat: 1, chest: 1, grip: 'down', gripView: [150, 45]});
group('cableRear', 'fly', [174, 48], 'S', 'G', '75°', {cable: 'Shoulder', grip: 'up'});
group('rowH', 'row', [89, 10], 'S', 'E', '90°', {t: 50, chest: 1, alt: [180, 50]});
group('rowW', 'row', [92, 10], 'S', 'E', '90°', {seat: 1, chest: 1, alt: [180, 0]});
group('row90', 'row', [91, 72], 'S', 'E', '90°', {seat: 1, chest: 1, alt: [180, 0]});
group('row90C', 'row', [95, 44], 'S', 'E', '90°', {t: 45, chest: 1, bench: 45, cable: 'Low', alt: [180, 45]});
group('cableRow uniRow', 'row', [99, 11], 'S', 'E', 'Back line', {seat: 1, cable: 'Belly'});
group('kelsoH kelsoW', 'shrug', [115, 30], 'S', 'G', 'Retract', {chest: 1});
Object.assign(specs.kelsoH, {t: 50});
specs.kelsoW.seat = 1;
group('kelsoC', 'shrug', [115, 24], 'S', 'G', 'Retract', {seat: 1, cable: 'Belly'});
group('smithShrug', 'shrug', [26, 8], 'S', 'G', 'Straight up');
group('pulldown pulldownN uniPull', 'pull', [162, 7], 'S', 'E', 'Ribs', {t: -10, seat: 1, cable: 'High'});
specs.pulldownN.grip = specs.uniPull.grip = 'neu';
specs.pulldown.stop = 'Eye level';
specs.pulldown.path = 'G';
group('latC', 'raise', [0, 0], 'S', 'E', '90°', {cable: 'Knee height', alt: [42, 8], grip: 'fwd'});
group('latM', 'raise', [0, 18], 'S', 'E', '90°', {seat: 1, back: 1, grip: 'fwd'});
group('latDB', 'raise', [180, 0], 'S', 'E', '90°', {t: 20, chest: 1, bench: 70, alt: [70, 12], grip: 'fwd'});
group('frontraise', 'front', [65, 20], 'S', 'G', 'Just above level', {
  seat: 1,
  back: 1,
  t: -40,
  bench: 50,
  grip: 'neu',
});
group('pushdown pushEZ pushEZs', 'extend', [74, 8], 'E', 'G', 'Straight', {cable: 'High'});
Object.assign(specs.pushEZs, {t: 25, chest: 1, bench: 65});
specs.pushdown.grip = 'neu';
group('ohext', 'extend', [118, 8], 'E', 'G', 'Overhead', {
  t: 12,
  cable: 'Chest',
  grip: 'neu',
  alt: [20, 10],
  gripView: [180, 12],
});
group('crossExt', 'extend', [14, 26], 'E', 'G', 'Straight', {cable: 'High', grip: 'up'});
group('preacher preacherU elbowDB', 'curl', [66, 9], 'E', 'G', '90°', {seat: 1, t: 14, grip: 'sup'});
group('dbcurl', 'curl', [48, 8], 'E', 'G', '90°', {grip: 'sup'});
group('hammerDB', 'curl', [48, 8], 'E', 'G', '90°', {grip: 'neu'});
/** curls done one arm at a time, left then right: the demo swaps arms every rep */
const alternatesArms = (key: string) => key === 'dbcurl' || key === 'hammerDB';
group('inclineCurl', 'curl', [76, 10], 'E', 'G', '90°', {t: -35, bench: 55, seat: 1, back: 1, grip: 'sup'});
group('revcurl cableCurl', 'curl', [62, 12], 'E', 'G', '90°', {cable: 'Low'});
specs.cableCurl.grip = 'sup';
specs.elbowDB.stop = 'Full curl';
group('wrist', 'wrist', [49, 27], 'W', 'G', 'Curl', {seat: 1, t: 32, alt: [105, 12], grip: 'sup'});
group('legext legextU curlS', 'knee', [72, 9], 'K', 'A', 'Straight', {seat: 1, back: 1, t: -10});
Object.assign(specs.curlS, {t: 15, stop: '90°'});
group('curlL', 'knee', [109, 9], 'K', 'A', '90°', {t: 90, alt: [148, 21]});
group('toepress toepressB', 'calf', [95, 5], 'A', 'toe', 'Neutral', {t: -45, seat: 1, back: 1, alt: [129, 11]});
group('legpress plateLP legpressM', 'sled', [84, 6], 'K', 'A', 'Soft knees', {
  t: -45,
  seat: 1,
  back: 1,
  alt: [126, 32],
});
specs.legpress.t = specs.legpressM.t = -15;
group('hack smithSquat', 'squat', [74, 7], 'K', 'J', 'Stand tall');
group('hipThrustM smithHipThrust dbHipThrust', 'thrust', [62, 12], 'J', 'J', 'Hips level', {alt: [112, 16]});
// The machine's plates hide the knee from the front.
Object.assign(specs.hipThrustM, {view: [112, 16], alt: [62, 12]});
group('adduct', 'adduct', [8, 47], 'J', 'K', 'Knees in', {seat: 1, back: 1});
group('crunchM', 'crunch', [75, 6], 'B', 'S', 'Round', {seat: 1});
group('crunchC', 'crunch', [83, 6], 'B', 'S', 'Round', {cable: 'Head height', grip: 'neu'});
group('neck', 'neck', [87, 6], 'C', 'N', 'Tuck', {seat: 1, t: -90, back: 1, alt: [132, 26]});
// Build the entire scene in world space before choosing a camera.
function pose(key: string, u: number, swap = false): Pose {
  const d = specs[key],
    {move, seat, back, chest} = d,
    is = (...keys: string[]) => keys.includes(key),
    has = (x: string) => move === x,
    smith = is('smithSquat', 'smithShrug', 'smithInc', 'smithHipThrust'),
    db = EX[key].eq === 'db',
    flat = d.bench === 0,
    prone = is('curlL'),
    kneel = is('crunchC'),
    hack = is('hack'),
    sled = has('sled') || has('calf'),
    tilt = is('legpress', 'legpressM') ? 0 : 45,
    thrust = has('thrust'),
    t = thrust
      ? -42 - 48 * u
      : has('squat')
        ? hack
          ? -30
          : 27 - 24 * u
        : has('crunch')
          ? (kneel ? 20 : 0) + 12 * u
          : d.t || 0,
    base = up(t),
    U = up(t + (has('crunch') ? u * 48 : 0)),
    F = cross(X, U),
    H: Vec3 = has('squat')
      ? hack
        ? [0, 28 + 43 * u, -8 - (43 * u - 5) * Math.tan(30 * rad)]
        : [0, 28.5 + 57.4 * u, -52 * sin(t) + 8 * cos(t)]
      : thrust
        ? // The torso turns about the bench edge, just below the shoulder blades.
          at(at([0, -12, -34], U, -34), F, 12)
        : O,
    B = at(H, base, 19),
    C = at(B, U, 33),
    D = up(has('neck') ? -106 + 44 * u : thrust ? t + 25 : t + (has('crunch') ? u * 65 : 0)),
    face = cross(X, D),
    N = at(at(C, D, 18), face, 1.5),
    gear: Gear[] = [],
    anchors: Vec3[] = [],
    limbs: PoseLimb[] = [],
    pivots: [number, Vec3][] = [];
  let muscle: string = EX[key].g;
  if (is('pulldown', 'pulldownN', 'uniPull', 'uniRow')) muscle = 'lats';
  if (muscle === 'chest')
    muscle = is('incline', 'smithInc', 'inclineBB', 'inclineDB', 'cableFly') ? 'chestU' : 'chestM';
  if (is('frontraise')) muscle = 'chestU';
  const bar = (a: Vec3, b: Vec3, r = 2, c = frame) => gear.push([a, b, r, c]),
    block = (a: Vec3, b: Vec3, w: number, h: number, c = pad, axis = X) => gear.push([a, b, w, c, h, axis, true]),
    across = (p: Vec3, r: number, w: number, c?: number) => bar(at(p, X, -w), at(p, X, w), r, c),
    disc = (p: Vec3, dir: Vec3, r: number, w: number, c?: number) => bar(at(p, dir, -w), at(p, dir, w), r, c),
    pulley = (p: Vec3, end: Vec3) => {
      anchors.push(p);
      bar(p, end, 0.64, wire);
      const dir = unit(sub(p, end));
      disc(at(end, dir, 6), dir, 1.5, 2.1, steel);
      disc(at(end, dir, 8.4), dir, 1.85, 0.8, rubber);
      disc(p, X, 5, 2.6, rubber);
      disc(p, X, 3.7, 3, wire);
      disc(p, X, 1.8, 3.4, frame);
      // Sliding carriage with a lock pin and grooved sheave.
      const rail = at(p, Z, -5.6);
      block(at(rail, Y, -24), at(rail, Y, 24), 1.8, 2.2, frame);
      block(at(rail, Y, -6), at(rail, Y, 6), 2.65, 2.8, rubber);
      across(at(rail, Y, 3), 1.3, 3.8, trim);
      disc(p, X, 1.4, 3.75, steel);
    };
  let bench: Vec3[] | undefined,
    // what rests on the hip crease in a hip thrust: bar, dumbbell or pad
    load: Vec3 = O;
  if (seat && !flat && !has('neck')) {
    block([0, -14, -10], [0, -14, has('knee') ? 37 : 22], 17, 4);
    block([0, -17, 4], [0, -53, 4], 4, 4, frame);
    block([0, -18, 4], [0, -29, 4], 4.5, 4.5, rubber);
    across([0, -25, 4], 1.9, 5, trim);
    block([0, -53, -21], [0, -53, 25], 4, 2, frame);
    for (const z of [-21, 25]) across([0, -53, z], 2.8, 19, rubber);
  }
  if (back || chest || prone) {
    const start = at(H, F, chest ? 15 : prone ? 15 : -14),
      a = at(start, U, chest ? 13 : prone ? -41 : flat || has('neck') ? -24 : -6),
      b = at(start, U, chest ? 47 : prone ? 54 : has('neck') ? 54 : is('ohext') ? 45 : 73);
    block(a, b, chest ? 11 : 14, 4);
    block(at(a, F, chest || prone ? 6 : -6), at(b, F, chest || prone ? 6 : -6), 4, 2, frame);
    const mount = mix(a, b, 0.44);
    block(mount, at(mount, Y, -52), 3, 3, frame);
    bench = [a, b];
    across(mount, 3.8, 5, rubber);
    across(mount, 2.45, 5.4, steel);
    for (const s of [-1, 1]) {
      const edge = mul(X, s * (chest ? 10.5 : 13.5));
      bar(plus(a, edge), plus(b, edge), 0.85, frame);
    }
  }
  for (const s of [1, -1]) {
    const R = mul(X, s),
      off = alternatesArms(key) ? s === (swap ? 1 : -1) : s < 0 && (EX[key].uni || is('uniPecFly', 'elbowDB')),
      shoulder = at(C, R, 19),
      J = at(H, R, 10);
    let S = shoulder,
      K = at(J, seat ? Z : mul(Y, -1), 44),
      A = at(K, Y, -43),
      T = Z;
    if (has('squat')) {
      A = [s * (is('smithSquat') ? 15 : 13), 0, hack ? 20 : 16];
      K = bend(J, A, 44, 43, is('smithSquat') ? arc(Z, R, 14) : Z);
      T = hack ? front(-30) : is('smithSquat') ? arc(Z, R, 14) : Z;
    } else if (thrust) {
      A = [s * 15, -43, 44];
      K = bend(J, A, 44, 43, Y);
      T = arc(Z, R, 12);
      // Touches both the belly and the thighs, however far the hips fold.
      const thigh = unit(cross(sub(K, J), X));
      load = at(H, plus(F, thigh), (db ? 19 : 16) / (1 + dot(F, thigh)));
    } else if (sled) {
      const drive = up(90 - tilt);
      // Feet sit low on the platform: the deepest knee bend with the lower back still on the pad.
      A = off ? at(J, drive, 48) : has('calf') ? at(J, drive, 87) : at(at(J, drive, 32 + 53.5 * u), up(-tilt), -14);
      K = bend(J, A, 44, 43, Y);
      T = up(-tilt + (has('calf') && !off ? -24 * (1 - u) : 0));
    } else if (has('knee')) {
      if (prone) K = at(J, Z, -44);
      if (off && !prone && !is('curlS')) {
        // The resting leg sits bent on the seat, clear of the pad.
        K = at(J, unit([s * 0.45, 0.42, 0.79]), 44);
        A = at(K, unit([s * 0.05, -0.6, -0.8]), 43);
        T = Z;
      } else {
        const angle = prone ? -90 + 90 * u : is('curlS') ? 94 + 86 * u : off ? 180 : 193 - 101 * u;
        A = at(K, up(angle), 43);
        T = up(angle - 90);
      }
    } else if (has('adduct')) {
      const dir = arc(Z, R, 48 * (1 - u));
      K = at(J, dir, 44);
      A = at(K, Y, -43);
      T = dir;
    } else if (kneel) {
      K = at(J, up(193), 44);
      A = at(K, Z, -43);
      T = mul(Y, -1);
    } else if (is('uniRow', 'cableRow', 'kelsoC')) {
      K = at(J, up(78), 44);
      A = at(K, up(110), 43);
      T = Y;
    } else if (is('cableChest', 'cableFly') || (chest && !seat)) {
      K = at(J, up(171 + s * 9), 44);
      A = at(K, up(190 + s * 14), 43);
    }
    let E!: Vec3, G!: Vec3, W: Vec3 | undefined;
    const reach = (target: Vec3, pole: Vec3) => {
        const v = sub(target, S);
        G = at(S, unit(v), Math.min(64.99, len(v)));
        E = bend(S, G, 32, 33, pole);
      },
      swing = (a: Vec3, b: Vec3) => {
        E = at(S, a, 32);
        G = at(E, b, 33);
      };
    if (has('squat')) {
      reach(hack ? at(at(S, F, 13), R, 7) : at(at(C, F, -8), R, 43), at(F, mul(U, -1), 2));
    } else if (thrust) {
      if (is('hipThrustM')) reach([s * 30, -28, -18], [s, 0, -0.6]);
      else reach(at(load, R, db ? 16 : 32), R);
    } else if (off && !sled && !has('knee')) {
      if (alternatesArms(key)) swing(arc(up(174), R, 8), up(170));
      else swing(arc(mul(Y, -1), R, 9), up(seat ? 110 : 171));
    } else if (has('press')) {
      const machine = d.bench == null || is('incline'),
        inc = is('incline'),
        fixed = is('smithInc', 'inclineBB', 'bbBench'),
        push = machine ? arc(F, U, inc ? 22 : 0) : Y,
        start = machine
          ? at(at(at(S, R, inc ? 21 : 28), U, inc ? -24 : -13), push, inc ? 32 : 24)
          : at(at(S, R, 22), Z, flat ? 18 : 9),
        bottom = machine ? start : at(start, Y, db ? 9 : 14),
        end = machine
          ? at(at(S, push, 63), R, inc ? -5 : -14)
          : at(at(at(S, Y, 66), R, fixed ? 22 : -5), Z, is('smithInc', 'inclineBB') ? 9 : 1),
        pole = machine ? at(R, U, inc ? -1.12 : -0.5) : at(R, Z, flat ? 0.85 : 0.4);
      // Fixed-width bars stay parallel to the floor through the entire press.
      if (fixed) end[1] = S[1] + Math.sqrt(64.8 ** 2 - 22 ** 2 - (end[2] - S[2]) ** 2);
      const target = mix(bottom, end, u);
      if (is('incline', 'convpress')) {
        // Plate and selectorized press levers pivot above and behind the shoulders,
        // so each handle sweeps an arc around that pivot.
        const pv = at(at(at(S, U, inc ? 44 : 40), F, -16), R, inc ? 10 : 16),
          a = sub(bottom, pv),
          b = sub(end, pv),
          g = at(pv, unit(mix(a, b, u)), len(a) + (len(b) - len(a)) * u);
        reach(g, pole);
        pivots.push([s, pv]);
      } else reach(target, pole);
      if (d.cable) pulley([s * 72, 44, -42], G);
    } else if (has('over')) {
      reach(mix([s * 44, 63, 6], [s * 23, 115, 4], u), [s, -1.2, 0.6]);
    } else if (has('fly')) {
      const reverse = is('revFly', 'cableRear'),
        x = reverse ? 1 - u : u,
        side = is('cableRear') ? arc(R, mul(Y, -1), 15) : R,
        along = is('cableFly') ? up(162 - 70 * u) : Z,
        angle = is('cableFly') ? 53 + 46 * u : reverse ? 8 + 91 * x : 99 * x,
        elbow = reverse ? 16 : 90 * (1 - u);
      const ua = arc(side, along, angle - 8);
      swing(ua, is('cableFly') ? arc(ua, perp(ua, Z), elbow) : arc(side, along, angle - 8 + elbow));
      if (d.cable) pulley(is('cableRear') ? [-s * 95, 40, 92] : [s * 84, -44, -23], G);
    } else if (has('row') || has('shrug')) {
      const shrug = has('shrug'),
        wide = is('row90', 'row90C'),
        side = arc(mul(U, -1), R, wide ? 90 : is('uniRow') ? 14 : 45);
      if (smith) {
        S = at(S, Y, u * 7);
        swing(up(169), up(169));
      } else {
        S = at(S, F, (shrug ? 8 : 4) * (1 - u));
        // End exactly in the plane of the back, forearm normal to that plane.
        // Keep the grip width fixed throughout the pull.
        if (shrug) {
          const dir = unit(at(F, side, 0.38));
          swing(dir, dir);
        } else reach(at(at(S, side, 32), F, 56.4 - 23.4 * u), side);
        if (d.cable && !is('cableRow', 'kelsoC')) pulley(is('row90C') ? [s * 51, -74, 119] : [0, 27, 112], G);
      }
    } else if (has('pull')) {
      const wide = is('pulldown'),
        one = is('uniPull'),
        x = wide ? 43 : one ? 24 : 8;
      reach([s * x, wide ? 106 - 35 * u : 110 - 63 * u, 14], wide ? [s, -0.85, 0.3] : [s * 0.26, -1, 0.2]);
    } else if (has('raise')) {
      const angle = (is('latC') ? 4 : 10) * (1 - u) + 90 * u,
        plane = arc(R, Z, 25),
        dir = arc(mul(Y, -1), plane, angle);
      swing(dir, is('latM') ? Z : arc(dir, Z, is('latC') ? 17 : 9));
      if (is('latC')) pulley([-65, -44, 32], G);
      if (is('latM')) {
        const roller = at(E, arc(R, Y, angle), 7);
        disc(roller, Z, 5, 9, pad);
        bar(at(S, Z, -11), at(roller, Z, -9), 2, frame);
      }
    } else if (has('front')) {
      // Abducted enough that the dumbbells pass outside the thighs, narrowing at the top.
      const abduction = 18 - 8 * u;
      swing(arc(up(176 - 94 * u), R, abduction), arc(up(168 - 87 * u), R, abduction - 10));
    } else if (has('extend')) {
      const turn = (a: Vec3, b: Vec3, t: number) => {
        const n = unit(a),
          q = perp(n, b),
          w = Math.acos(Math.max(-1, Math.min(1, dot(n, unit(b))))) / rad;
        return arc(n, q, w * t);
      };
      if (is('crossExt')) {
        const ua = arc(mul(Y, -1), arc(R, Z, 20), 45),
          fa0 = unit(sub(at(at(C, R, -18), F, 30), at(S, ua, 32)));
        swing(ua, turn(fa0, ua, u));
        pulley([-64, 112, 22], G);
      } else if (is('ohext')) {
        // Elbows flare out in a Y; the forearms fold behind the head.
        const ua = unit(at(at(U, R, 0.5), F, 0.12)),
          fa0 = unit(at(at(mul(U, -0.55), F, -1), R, -0.3));
        swing(ua, turn(fa0, ua, u));
      } else {
        // A bar's ends would pass through the thighs at lockout, so bar variants stop just in front.
        if (is('pushEZ', 'pushEZs')) swing(up(173), up(61 + 102 * u));
        else swing(up(178), up(61 + 117 * u));
        if (is('pushdown')) pulley([s * 19, 104, 51], G);
      }
    } else if (has('curl')) {
      const support = is('preacher', 'preacherU', 'elbowDB'),
        a = support ? 136 : is('inclineCurl') ? 182 : 174,
        end = is('elbowDB') ? a - 132 : a - 90;
      // Free dumbbells pass just outside the thighs (on the incline, the hips too, so the wrists turn out).
      const abduction = is('inclineCurl') ? 10 : alternatesArms(key) ? 8 : 0,
        wristOut = is('inclineCurl') ? 20 * Math.min(1, 1.6 * u) : 0;
      swing(arc(up(a), R, abduction), arc(up(a - 4 + (end - a + 4) * u), R, wristOut));
      if (support) block(at(at(S, up(a), 3), front(a), 7), at(at(E, up(a), 6), front(a), 7), 11, 3);
    } else if (has('wrist')) {
      E = at(S, up(176), 32);
      W = at(E, Z, 26);
      G = at(W, up(130 - 90 * u), 8);
      // The forearm rests along the thigh with the wrist beyond the knee.
      K = at(at(J, R, 9), Z, 43);
      A = at(K, Y, -43);
    } else if (has('crunch') || has('neck')) {
      reach(at(at(at(N, D, has('neck') ? 4 : 0), face, has('neck') ? 13 : 4), R, has('neck') ? 10 : 12), at(F, R, 0.6));
    } else if (prone) swing(up(160), up(105));
    else if (is('adduct') || sled || has('knee')) reach([s * 24, -6, 6], mul(Z, -1));
    else swing(up(174), up(112));
    if (!W) W = mix(E, G, 26 / 33);
    const hd = unit(sub(G, W)),
      gp = d.grip || 'pro',
      want = is('dbcurl')
        ? arc(Z, R, off ? 0 : Math.min(90, u * 180))
        : gp === 'sup'
          ? R
          : gp === 'up'
            ? Y
            : gp === 'fwd'
              ? Z
              : gp === 'down'
                ? mul(cross(hd, Y), s)
                : gp === 'neu'
                  ? cross(hd, X)
                  : mul(R, -1),
      rest = at(want, hd, -dot(hd, want)),
      th = len(rest) > 0.2 ? unit(rest) : perp(hd, cross(hd, X));
    const toe = at(at(A, T, 14), cross(X, T), 8);
    limbs.push({s, S, E, W, G, J, K, A, T, toe, off, th});
  }
  const {G, K, A, T, toe} = limbs[0],
    mid = (p: 'G' | 'A') => mix(limbs[0][p], limbs[1][p], 0.5),
    handle = mid('G');
  if (is('cableRow', 'kelsoC')) {
    across(handle, 1.6, G[0] + 4, steel);
    pulley([0, 27, 112], handle);
  }
  if (has('pull')) {
    const p = is('uniPull') ? G : handle;
    pulley([p[0], 137, 14], p);
    if (!is('uniPull')) across(handle, 1.6, G[0] + 6, steel);
    across([0, 13, 31], 5, 25, pad);
  }
  if (is('pushEZ', 'pushEZs', 'cableCurl', 'revcurl')) {
    const high = has('extend');
    pulley([0, high ? 106 : -78, high ? 58 : has('wrist') ? 68 : 33], handle);
    for (const s of [-1, 1]) {
      const p = at(handle, X, s * 10),
        q = at(at(handle, X, s * 25), Y, 3);
      bar(handle, p, 1.35, steel);
      bar(p, q, 1.35, steel);
    }
  }
  if (is('crunchC', 'ohext')) {
    const q: Vec3 = is('ohext') ? [0, 22, -36] : [0, 82, 46],
      p = at(handle, unit(sub(q, handle)), is('ohext') ? 22 : 15);
    for (const l of limbs) bar(l.G, p, 1.8, trim);
    pulley(q, p);
  }
  if (has('neck')) disc(at(at(N, face, 13), D, 4), face, 13, 1.9, frame);
  if (is('crunchM')) across(at(at(C, F, 17), U, -7), 6, 24, pad);
  if (smith || is('inclineBB', 'bbBench')) {
    const p = has('squat') ? at(C, F, -8) : thrust ? load : handle;
    across(p, 1.6, 81, steel);
    for (const s of [-1, 1]) {
      const q = at(p, X, s * 60);
      disc(q, X, 16, 3, rubber);
      disc(q, X, 15, 3.24, frame);
      disc(q, X, 13, 3.5, rubber);
      disc(q, X, 6, 3.6, trim);
      disc(q, X, 4, 4, steel);
      disc(q, X, 2.5, 4.3, seam);
      if (smith) block([s * 74, thrust ? -52 : -91, p[2]], [s * 74, 148, p[2]], 1.7, 1.7);
    }
  }
  if (thrust) {
    const machine = is('hipThrustM'),
      w = machine ? 17 : 50;
    block([-w, -16, -47], [w, -16, -47], 14, 4, pad, Z);
    for (const s of [-1, 1]) {
      block([s * (w - 10), -20, -47], [s * (w - 10), -50, -47], 3, 3, frame);
      block([s * (w - 10), -50, -62], [s * (w - 10), -50, machine ? 27 : -32], 3, 2, frame);
      if (!machine) continue;
      const end = at(load, X, s * 32),
        pivot: Vec3 = [s * 32, 4, 64];
      bar([s * 30, -50, -18], [s * 30, -24, -18], 1.6, steel);
      bar([s * 30, -50, -18], [s * (w - 10), -50, -18], 1.6, steel);
      block(pivot, [s * 32, -52, 64], 3, 3, frame);
      bar(end, pivot, 2.4, frame);
      disc(pivot, X, 4, 3.4, trim);
      disc(at(mix(end, pivot, 0.8), X, s * 6), X, 13, 3, rubber);
    }
    if (machine) block([-32, -54, 49], [32, -54, 49], 1.8, 21, pad, Y);
    if (!db) across(load, machine ? 5.5 : 4.5, machine ? 24 : 21, pad);
    if (machine) across(load, 1.8, 32, steel);
  }
  if (hack) {
    const p = at(H, F, -15);
    block(at(p, U, -14), at(p, U, 64), 17, 5);
    block(at(p, U, -46), at(p, U, 112), 6, 3, frame);
    across(at(C, U, 10), 6, 28, pad);
  }
  if (has('squat')) block(at(at(mid('A'), T, -14), cross(X, T), 11), at(at(mid('A'), T, 31), cross(X, T), 11), 30, 3);
  if (sled) {
    const dir = up(90 - tilt),
      a = up(-tilt),
      p = at(toe, dir, 3);
    p[0] = 0;
    block(at(p, a, has('calf') ? -3 : -28), at(p, a, 21), 29, 3);
    block(p, at(p, dir, 40), 6, 4, frame);
    if (!is('legpress', 'legpressM')) across(at(p, dir, 14), 11, 20, frame);
  }
  if (has('knee')) {
    const a = unit(sub(A, K)),
      p = at(at(A, a, -7), cross(a, X), is('curlS', 'curlL') ? -9 : 9);
    across(at(p, X, -10), 5, 22, pad);
    bar(at(K, X, 15), at(p, X, 15), 2.6);
    across(at(K, X, 15), 4, 2, trim);
    if (is('curlS')) across([0, 11, 32], 4, 24, pad);
  }
  if (is('rowH', 'kelsoH')) {
    across(handle, 1.5, G[0] + 4, steel);
    const p = at(handle, F, 16);
    bar([0, -85, -97], p, 2.8);
    disc(p, U, 17, 4, frame);
  }
  for (const {s, G, E, K, J, off, th} of limbs) {
    const R = mul(X, s);
    if (
      !off &&
      ['cableChest', 'cableFly', 'cableRear', 'uniRow', 'uniPull', 'latC', 'pushdown', 'crossExt', 'row90C'].includes(
        key,
      )
    ) {
      const cable = gear.find((item) => item[1] === G && item[3] === wire)!,
        anchor = cable[0];
      const eye = at(G, unit(sub(anchor, G)), 9);
      disc(G, th, 1.7, 6.6, rubber);
      for (const sign of [-1, 1]) {
        const cap = at(G, th, sign * 6.6);
        disc(cap, th, 2, 0.45, trim);
        bar(cap, eye, 0.6, steel);
      }
      cable[1] = eye;
    }
    if (db && (!off || alternatesArms(key)) && !(thrust && s < 0)) {
      const axis = thrust ? X : th,
        grip = thrust ? load : G;
      disc(grip, axis, 1.5, 12, steel);
      for (const i of [-1, 1]) {
        const p = at(grip, axis, 9 * i);
        disc(p, axis, 8.4, 3.2, rubber);
        disc(p, axis, 8.5, 0.45, trim);
        const cap = at(p, axis, 3.24 * i);
        disc(cap, axis, 7, 0.22, frame);
        disc(cap, axis, 6.3, 0.35, seam);
        disc(cap, axis, 5, 0.46, trim);
        disc(cap, axis, 4.35, 0.53, rubber);
        disc(cap, axis, 2, 0.8, steel);
        disc(cap, axis, 0.92, 0.93, seam);
      }
    }
    if (off) continue;
    if (is('adduct')) {
      const p = at(K, unit(cross(Y, sub(K, J))), -6 * s);
      block(at(p, Y, -15), at(p, Y, 9), 2.5, 9);
    }
    if (
      is(
        'incline',
        'convpress',
        'shoulderPress',
        'rowW',
        'row90',
        'kelsoW',
        'preacher',
        'preacherU',
        'revFly',
        'pecfly',
        'uniPecFly',
      )
    ) {
      const flatH = is('revFly'),
        fly = has('fly'),
        row = has('row') || has('shrug'),
        pre = has('curl'),
        p = flatH ? at(G, th, -12) : at(G, R, fly ? 0 : 11);
      // Pec decks carry a vertical and a horizontal handle: the pec fly grips the vertical one,
      // the reverse fly the horizontal one (palms down).
      if (flatH) {
        // Each machine arm is an upright post; the horizontal handle sticks out from it
        // into the hand, and the post's lower sleeve is the vertical handle.
        bar(at(p, Y, -17), p, 2.15, steel);
        disc(at(p, Y, -9), Y, 2.5, 7, trim);
        bar(p, at(G, th, 4), 1.5, steel);
        disc(at(G, th, -1), th, 2.6, 6, trim);
        disc(at(G, th, 5), th, 3, 0.8, trim);
      } else disc(G, fly ? Y : X, fly ? 2.6 : 1.9, fly ? 17 : 11, fly ? trim : steel);
      if (fly && !flatH) {
        const q = at(G, Y, 15),
          t = sub(C, G);
        t[1] = 0;
        bar(q, at(q, unit(t), 13), 1.7, steel);
        disc(at(q, unit(t), 13), unit(t), 2.3, 1, trim);
      }
      const pv = pivots.find((v) => v[0] === s)?.[1],
        end: Vec3 = fly
          ? at(p, Y, 30)
          : pre
            ? at(E, R, 11)
            : row
              ? [s * 55, -27, 76]
              : is('shoulderPress')
                ? [s * 54, 48, -55]
                : pv || [s * 54, 6, 74];
      bar(p, end, 2.15, steel);
      if (!fly && !pre)
        bar(end, at(end, unit(sub(p, end)), Math.min(len(sub(p, end)) * 0.8, row ? 48 : 52)), 3.5, frame);
      disc(end, X, 4.7, 3, seam);
      disc(end, X, 3.6, 3.25, trim);
      disc(end, X, 1.9, 3.55, steel);
      if (!fly && !pre) {
        disc(G, X, 2.18, 6.4, rubber);
        for (const side of [-1, 1]) disc(at(G, X, side * 6.4), X, 2.28, 0.58, trim);
      }
      if (pv) bar(pv, [pv[0], -87, pv[2]], 3, frame);
      if (fly) bar(end, [s * 19, end[1], 0], 2.4);
    }
  }
  return {
    H,
    B,
    C,
    U,
    F,
    N,
    D,
    face,
    limbs,
    muscle,
    delt: EX[key].delt,
    gear,
    anchors,
    bench,
    ...limbs[swap ? 1 : 0],
    // camera() sets both before each frame
    effort: 0,
    reference: [],
  };
}
const gripNames: Record<string, string> = {
  sup: 'Underhand',
  neu: 'Neutral',
  up: 'Thumb up',
  down: 'Palm down',
  fwd: 'Thumb fwd',
};
const amber = '#ffd08c',
  mint = '#81ffe0',
  violet = '#c4b2ff';
// Project a single set of samples for all angles. Keep depth buffers alive across drags.
function camera(canvas: HTMLCanvasElement, key: string, hand = false) {
  const d = specs[key],
    {move, axis, path, stop} = d,
    lower = ['knee', 'adduct', 'squat', 'sled', 'calf', 'thrust'].includes(move),
    w = canvas.width,
    h = canvas.height,
    px = w / 400,
    ctx = canvas.getContext('2d')!,
    g = renderer(ctx, w, h, hand),
    steps = w < 320 ? 8 : 32,
    samples = Array.from({length: steps + 1}, (_, i) => pose(key, i / steps)),
    swapped = alternatesArms(key) && samples.map((_, i) => pose(key, i / (samples.length - 1), true).G),
    start = samples[0],
    end = samples.at(-1)!,
    // The floor: the lowest gear or sole over the whole rep, so the contact shadow never moves vertically.
    floor = Math.min(
      ...samples.flatMap((m) => m.limbs.map((l) => l.A[1] - 9)),
      ...start.gear.flatMap(([a, b, r]) => [a[1] - r, b[1] - r]),
    );
  let inset: [HTMLCanvasElement, Draw] | undefined;
  // fixedZoom keeps the scale steady while the camera moves (the Welcome sway); the returned draw reports its zoom.
  return function projectView(
    [yaw, pitch]: Angle,
    alt = false,
    guides = false,
    detail = true,
    fixedZoom?: number,
  ): Draw & {zoom: number} {
    const right = arc(X, Z, -yaw),
      toward = arc(arc(Z, X, yaw), Y, pitch),
      vertical = cross(toward, right),
      project = (p: ArrayLike<number>): Vec3 => [dot(p, right), -dot(p, vertical), dot(p, toward)];
    const points: Vec3[] = [];
    let ctr: Vec3 | null = null;
    for (const m of samples) {
      const focus: Joint[] = hand
        ? ['W', 'G']
        : move === 'calf'
          ? ['K', 'A', 'toe']
          : move === 'wrist'
            ? ['E', 'W', 'G']
            : move === 'neck'
              ? ['B', 'N', 'G', 'E']
              : lower
                ? [
                    'J',
                    'K',
                    'A',
                    'toe',
                    ...(['squat', 'sled', 'thrust'].includes(move) ? (['N'] as const) : (['B'] as const)),
                  ]
                : ['N', 'S', 'E', 'G', 'B'];
      if (!hand) for (const k of focus) points.push(project(m[k]));
      if (hand) {
        points.push(
          ...[sub(m.W, m.G), mul(sub(m.E, m.G), 0.25), mul(m.th, 8), mul(m.th, -8), [0, 6, 0], [0, -6, 0]].map((v) =>
            project(v),
          ),
        );
        continue;
      }
      if ((!lower && move !== 'wrist' && move !== 'neck') || move === 'adduct') {
        const l = m.limbs[1];
        points.push(project(move === 'adduct' ? l.K : l.S));
        if (!l.off && move !== 'adduct') points.push(project(l.G), project(l.E));
      }
      if ((w >= 320 || guides) && d.bench != null) points.push(...m.bench!.map(project));
      if (w >= 320 || guides) points.push(...m.anchors.map(project));
    }
    const span = (j: number) => {
        const a = points.map((p) => p[j]);
        return [Math.min(...a), Math.max(...a)];
      },
      [x0, x1] = span(0),
      [y0, y1] = span(1),
      margin = hand ? 3 : w < 320 && !guides ? 13 : move === 'calf' || move === 'wrist' ? 10 : 17,
      zoom = fixedZoom ?? Math.min((w - 20 * px) / (x1 - x0 + margin * 2), (h - 10 * px) / (y1 - y0 + margin * 2)),
      project3 = (p: ArrayLike<number>, dir = false): Vec3 => {
        const [x, y, z] = project(p);
        return dir
          ? [x * zoom, y * zoom, z * zoom]
          : [
              w / 2 + (x - (ctr ? ctr[0] : (x0 + x1) / 2)) * zoom,
              h / 2 + (y - (ctr ? ctr[1] : (y0 + y1) / 2)) * zoom,
              5000 + z * zoom,
            ];
      },
      screen = (p: ArrayLike<number>) => project3(p).map((v) => v / px) as Vec3;
    const tracks = [samples.map((m) => screen(m[alt && d.alt && move === 'press' ? 'E' : path]))];
    if (swapped) tracks.push(swapped.map(screen));
    function line(points: number[][], c: string, width = 1.6, dash: number[] = []) {
      ctx.beginPath();
      ctx.setLineDash(dash);
      for (const [x, y] of points) ctx.lineTo(x, y);
      ctx.strokeStyle = c;
      ctx.lineWidth = width;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    function ring([x, y]: number[], r: number, c: string, fill = '#171825') {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = c;
      ctx.stroke();
    }
    function label(p: number[], text: string, color: string, side: number, dy = 0) {
      ctx.font = '600 14px -apple-system, BlinkMacSystemFont, Arial, sans-serif';
      const width = ctx.measureText(text).width + 16;
      let x = p[0] + side * (width / 2 + 21);
      if (x < width / 2 + 5 || x > 395 - width / 2) x = p[0] - side * (width / 2 + 21);
      x = Math.max(width / 2 + 6, Math.min(394 - width / 2, x));
      let y = Math.max(15, Math.min(h / px - 16, p[1] + dy));
      if (grip && (insetRight ? x + width / 2 > 291 : x - width / 2 < 109))
        y = insetTop ? Math.max(y, 121) : Math.min(y, h / px - 121);
      line([p, [x, y]], color, 1.25);
      ctx.fillStyle = '#141622f5';
      ctx.beginPath();
      ctx.roundRect(x - width / 2, y - 12, width, 24, 7);
      ctx.fill();
      ctx.strokeStyle = color + '61';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y + 0.8);
    }
    function overlay(m: Pose, swap: boolean, u: number) {
      const pathPts = tracks[swap ? 1 : 0],
        a = pathPts[0],
        b = pathPts.at(-1)!;
      ctx.save();
      ctx.scale(px, px);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (d.bench != null && detail && Math.abs(sin(yaw)) > 0.57) {
        const [p, q] = m.bench!.map(screen),
          dir = q[0] > p[0] ? 1 : -1,
          angle = Math.atan2(q[1] - p[1], q[0] - p[0]);
        const base = dir > 0 ? 0 : angle > 0 ? Math.PI : -Math.PI;
        line([q, p, [p[0] + dir * 48, p[1]]], '#d1d6edcc', 1.25, [4, 4]);
        line(
          Array.from({length: 20}, (_, i) => {
            const t = base + ((angle - base) * i) / 19;
            return [p[0] + 23 * Math.cos(t), p[1] + 23 * Math.sin(t)];
          }),
          '#e0e5ff',
        );
        label([p[0] + dir * 33, p[1]], d.bench + '°', '#e0e5ff', dir, 0);
      }
      if (m.anchors.length) {
        const p = screen(m.anchors[0]);
        ring(p, 5, amber);
        label(p, d.cable!, amber, p[0] < 200 ? 1 : -1, p[1] < 40 ? 12 : -10);
      }
      const flare = alt && d.alt && (move === 'press' || move === 'row');
      if (flare) {
        // This view looks squarely at the torso, so the angle from the ribs
        // is independent of bench tilt. Trace the elbow instead of the grip.
        const ref = move === 'row' ? end : start,
          dir = move === 'row' ? -1 : 1;
        const angle = Math.atan2(Math.abs(ref.E[0] - ref.S[0]), dot(sub(ref.S, ref.E), ref.U)) / rad;
        const j = screen(ref.S),
          k = screen(ref.E),
          r = Math.min(32, len(sub(k, j).slice(0, 2)) * 0.66);
        line([[j[0], j[1] + 55], j, k], mint, 1.45, [4, 3]);
        line(
          Array.from({length: 19}, (_, i) => [
            j[0] + dir * r * sin((angle * i) / 18),
            j[1] + r * cos((angle * i) / 18),
          ]),
          mint,
        );
        label(k, Math.round(angle / 5) * 5 + '°', mint, dir, 24);
      }
      if (move === 'raise' || (move === 'row' && !flare)) {
        const j = screen(end.S);
        line([j, b], mint, 1.5, [4, 4]);
        if (move === 'raise') line([j, screen(at(end.S, Y, -32))], mint, 1.3, [4, 4]);
        if (move === 'row' && detail) {
          const f = screen(end.W),
            v = unit(sub(j, b).slice(0, 2)),
            r = unit(sub(f, b).slice(0, 2)),
            p = b.slice(0, 2);
          line([at(p, v, 11), at(at(p, v, 11), r, 11), at(p, r, 11)], mint, 1.7);
        }
      }
      // Fixed trajectory, range markers and a solid trace of the current range.
      line(pathPts, '#100e23ad', 6);
      line(pathPts, '#e2d9ffda', 2, [2, 5]);
      for (let k = 4; k < pathPts.length - 1; k += 4) ring(pathPts[k], 1.25, '#e2d9ff', '#e2d9ff');
      const current = screen(m[flare && move === 'press' ? 'E' : path]);
      line([...pathPts.slice(0, 1 + Math.floor(u * (pathPts.length - 1))), current], '#ac8aff', 3.4);
      const i = Math.floor(pathPts.length * 0.64),
        tip = pathPts[i],
        v = unit(sub(tip, pathPts[i - Math.ceil(i / 8)]).slice(0, 2)),
        r = [-v[1], v[0]];
      line([at(at(tip, v, -6), r, 4), tip, at(at(tip, v, -6), r, -4)], violet, 2.5);
      ring(a, 3.2, violet);
      ring(b, 4, violet, violet);
      ring(current, 8.5, '#ded2ff55', '#b6a4ff45');
      ring(current, 4.1, '#fff', '#9465ff');
      const bottom = move === 'press' && d.bench != null && key !== 'incline',
        point = bottom ? a : b;
      if (!flare)
        label(
          point,
          stop,
          violet,
          point[0] < 200 ? -1 : 1,
          move === 'front' && detail ? -68 : move === 'raise' && detail ? -47 : point[1] < 150 ? -17 : 17,
        );
      const pivot = screen(m[axis]);
      ring(pivot, 10, '#81ffe066', '#18243adb');
      ring(pivot, 6, mint);
      ring(pivot, 1.6, mint, mint);
      ctx.restore();
    }
    // Ground the figure: a soft contact shadow on the floor under the body, then fade the
    // bottom edge so a cropped body or machine never ends in a hard line.
    const fade = ctx.createLinearGradient(0, h * 0.88, 0, h);
    fade.addColorStop(0, '#0000');
    fade.addColorStop(1, '#000');
    function ground(m: Pose) {
      const feet = m.limbs.map((l) => l.A),
        center: Vec3 = [(m.H[0] + feet[0][0] + feet[1][0]) / 3, floor, (m.H[2] + feet[0][2] + feet[1][2]) / 3],
        [x, y] = project3(center),
        across = project3(X, true),
        deep = project3(Z, true);
      ctx.save();
      ctx.globalCompositeOperation = 'destination-over';
      // A floor seen edge-on still keeps a thin shadow.
      const lift = Math.sign(deep[1] || 1) * Math.max(Math.abs(deep[1]) * 40, zoom * 5);
      ctx.setTransform(across[0] * 50, across[1] * 50, deep[0] * 40, lift, x, y);
      const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      shadow.addColorStop(0, '#05040ca6');
      shadow.addColorStop(0.45, '#05040c52');
      shadow.addColorStop(1, '#05040c00');
      ctx.fillStyle = shadow;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = fade;
      ctx.fillRect(0, h * 0.88, w, h * 0.12);
      ctx.restore();
    }
    // A close-up of the working hand shows the grip: thumb direction and back of the hand.
    const grip = guides && detail && !hand && !lower && !['neck', 'crunch'].includes(move) && key !== 'latM';
    const gripName = key === 'dbcurl' ? 'Rotate up' : gripNames[d.grip ?? ''] || 'Overhand';
    // Pick a stable corner for the entire rep, including both alternating arms.
    let insetRight = false,
      insetTop = false;
    if (grip) {
      const avoid = [...tracks.flat(), ...start.anchors.map(screen)];
      for (const m of samples) {
        avoid.push(screen(m.N), screen(m.C));
        for (const l of m.limbs) if (!l.off || swapped) avoid.push(screen(l.E), screen(l.G), screen(l.S));
      }
      let best = Infinity;
      for (const top of [false, true])
        for (const right of [false, true]) {
          let cost = top ? 1 : 0;
          for (const [x, y] of avoid) {
            const dx = right ? 400 - x : x,
              dy = top ? y : h / px - y;
            cost += Math.max(0, 132 - Math.max(dx, dy));
          }
          if (cost < best) {
            best = cost;
            insetRight = right;
            insetTop = top;
          }
        }
    }
    if (grip && !inset) {
      const c = document.createElement('canvas');
      c.width = c.height = Math.round(w * 0.234);
      inset = [c, camera(c, key, true)(d.gripView || [0, 12])];
    }
    const drawFrame = (u: number, swap = false, m: Pose = pose(key, u, swap)) => {
      if (hand) ctr = project(m.G);
      m.effort = u;
      m.reference = samples[steps / 2].limbs;
      g.clear(project3, zoom, u);
      athlete(m, g, hand);
      for (const item of m.gear) if (!hand || !item[6]) g.tube(...item);
      g.finish();
      if (!hand) ground(m);
      if (grip) {
        const [c, draw] = inset!,
          sz = c.width,
          x = insetRight ? w - sz - 10 * px : 10 * px,
          y = insetTop ? 10 * px : h - sz - 10 * px;
        draw(u, swap, m);
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x, y, sz, sz, 12 * px);
        ctx.fillStyle = '#1b1c2b';
        ctx.fill();
        ctx.clip();
        ctx.drawImage(c, x, y);
        ctx.fillStyle = '#101423e8';
        ctx.fillRect(x, y + sz - 21 * px, sz, 21 * px);
        ctx.fillStyle = '#f4f1ff';
        ctx.font = '600 ' + 13 * px + 'px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(gripName, x + sz / 2, y + sz - 6 * px);
        ctx.restore();
        ctx.beginPath();
        ctx.roundRect(x, y, sz, sz, 12 * px);
        ctx.strokeStyle = '#c4b2ff55';
        ctx.lineWidth = 1.5 * px;
        ctx.stroke();
      }
      if (guides) overlay(m, swap, u);
    };
    return Object.assign(drawFrame, {zoom});
  };
}
const names: Record<Joint, string> = {
  S: 'Shoulder',
  E: 'Elbow',
  G: 'Hand',
  K: 'Knee',
  A: 'Ankle',
  toe: 'Forefoot',
  W: 'Wrist',
  B: 'Spine',
  C: 'Neck',
  J: 'Hip',
  N: 'Head',
};
export function cadence(key: string) {
  const [e, p, c, q] = [...EX[key].tempo].map(Number),
    lift = c || 0.9,
    hold = q || 0.52,
    lower = e || 1;
  // Quintic easing brings velocity and acceleration to zero at each stop.
  const period = lift + hold + lower + (p || 0.55);
  function phase(time: number) {
    const x = time < lift ? time / lift : Math.max(0, Math.min(1, 1 - (time - lift - hold) / lower));
    return x * x * x * (10 + x * (-15 + 6 * x));
  }
  return {period, phase, lift, hold, lower, tempo: [e, p, c, q]};
}
type Phase = 'lift' | 'hold' | 'lower' | 'pause';
/** The rep's phases in loop order: [phase, seconds in the demo loop, label]. Short holds and pauses go unlabelled. */
function phasesOf(key: string): [Phase, number, string][] {
  const {period, lift, hold, lower, tempo} = cadence(key),
    [e, p, c, q] = tempo;
  return [
    ['lift', lift, c ? `Lift ${c}s` : 'Lift'],
    ['hold', hold, q ? `Squeeze ${q}s` : ''],
    ['lower', lower, `Lower ${e}s`],
    ['pause', period - lift - hold - lower, p ? `Stretch ${p}s` : ''],
  ];
}
const second = (d: DemoSpec): Angle => d.alt || (d.view[0] < 45 || d.view[0] > 145 ? [72, 10] : [19, 18]);

/** What a demo's labels say: the second camera preset, the target muscles and the traced joints. */
export function demoLabels(key: string) {
  const d = specs[key],
    flare = d.alt && ['row', 'press'].includes(d.move);
  const [yaw, pitch] = second(d);
  const view = flare
    ? 'Elbow angle'
    : pitch > 45
      ? 'Top view'
      : yaw > 140
        ? 'Back view'
        : yaw < 30
          ? 'Front view'
          : 'Side view';
  const {delt, g, m, n} = EX[key];
  const other = key === 'frontraise' ? 'Front delts' : delt === 'rear' && g === 'back' ? 'Upper back' : '';
  const target = key === 'frontraise' ? 'Upper chest' : other ? 'Rear delts' : m;
  return {
    view,
    target,
    other,
    axis: names[d.axis] + ' axis',
    path: names[d.path] + ' path',
    phases: phasesOf(key),
    canvas: `${n}. ${d.stop}.${d.cable ? ' ' + d.cable + ' pulley.' : ''} Drag or use arrow keys to rotate. Home resets.`,
  };
}

/** Runs the demo inside a DemoPlayer section: rep loop, orbit, camera presets, guides. Returns its cleanup. */
export function mountDemo(el: HTMLElement): () => void {
  const key = el.dataset.demo!,
    d = specs[key],
    canvas = el.querySelector('canvas')!;
  // Match the physical display up to a 1.35 megapixel frame budget.
  function pixelWidth(cssWidth: number, physical?: number) {
    // Some embedded views report CSS pixels for both boxes.
    const target = cssWidth * devicePixelRatio;
    const pixels = studioGPU() ? (Math.abs(physical! - target) <= 1 ? physical! : target) : cssWidth * 2;
    return Math.round(Math.min(1260, Math.max(560, cssWidth * 1.5, pixels)));
  }
  function resize(width: number) {
    canvas.width = width;
    canvas.height = Math.round(width * 0.85);
    return camera(canvas, key);
  }
  let scene = resize(pixelWidth(canvas.clientWidth)),
    slowFrames = 0,
    limited = false;
  const main = el.querySelector('.dmMain')!,
    view = el.querySelector('.dmView')!,
    guides = el.querySelector('.dmGuides')!,
    {period, phase} = cadence(key),
    phases = phasesOf(key);
  const playback = el.querySelector<HTMLButtonElement>('.playback')!,
    fills = [...el.querySelectorAll<HTMLElement>('.repCycle i')],
    tempo = el.querySelector<HTMLElement>('.repTempo'),
    shownFill: number[] = [];
  // The rep bar is a timeline: each phase's segment fills in turn and its label lights up.
  function showTempo() {
    let start = 0,
      current: Phase | '' = '';
    for (const [i, [id, seconds]] of phases.entries()) {
      const fill = Math.max(0, Math.min(1, (time - start) / seconds));
      if (fill > 0 && fill < 1) current = id;
      start += seconds;
      if (fills[i] && shownFill[i] !== fill) fills[i].style.transform = `scaleX(${(shownFill[i] = fill)})`;
    }
    if (tempo && (tempo.dataset.phase ?? '') !== current) {
      if (current) tempo.dataset.phase = current;
      else delete tempo.dataset.phase;
    }
  }
  let playing = !reducedMotion.matches;
  function setPlayback(on: boolean) {
    playing = on;
    playback.innerHTML = iconSvg(on ? 'pause' : 'play', 14) + (on ? 'Pause' : 'Play');
    playback.setAttribute('aria-label', on ? 'Pause demonstration' : 'Play demonstration');
  }
  setPlayback(playing);
  playback.onclick = () => {
    setPlayback(!playing);
    wake();
  };
  let time = 0,
    swap = false,
    show = true,
    frame = 0,
    running = false,
    last = performance.now(),
    draw: Draw | undefined,
    prev: number | null | undefined,
    visible = true,
    disposed = false,
    // Average draw cost (ms): cheap frames run at the display rate, costly ones at 30 fps.
    frameCost = 0,
    interval = 0;
  let angle: Angle = d.view,
    preset = 0,
    drag: {id: number; x: number; y: number; angle: Angle; scale: number; moved: boolean; at: number} | null = null,
    flight: {from: Angle; to: Angle; at: number} | null = null,
    // Orbit velocity in degrees per ms, coasting after a flick.
    velocity: Angle = [0, 0],
    coast: Angle | null = null,
    lastTap = 0,
    hinted = false,
    dirty = true;
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  });
  observer.observe(canvas);
  const sizing = new ResizeObserver(([entry]) => {
    if (limited || !entry.contentRect.width) return;
    const width = pixelWidth(entry.contentRect.width, entry.devicePixelContentBoxSize?.[0]?.inlineSize);
    if (canvas.width !== width) {
      scene = resize(width);
      // at once: a resized canvas is blank until drawn
      dirty = true;
      paint();
    }
  });
  try {
    sizing.observe(canvas, {box: 'device-pixel-content-box'});
  } catch {
    sizing.observe(canvas);
  }
  // the key's path entry renamed (the side camera shows the elbow's path): it ticks in, the others slide over
  const pathLabel = el.querySelector<HTMLElement>('.dmPath')!;
  function setPathLabel(text: string) {
    if (pathLabel.textContent === text) return;
    glide(el.querySelectorAll('.dmKey span:not(.dmPath)'), () => (pathLabel.textContent = text));
    animate(
      pathLabel,
      [
        {opacity: 0.4, transform: 'scale(.94)'},
        {opacity: 1, transform: 'none'},
      ],
      {duration: 300, easing: EASE.spring},
    );
  }
  function paint() {
    const x = phase(time);
    showTempo();
    if (limited && studioGPU()) {
      // WebGL is back (iOS restores a lost context): full resolution again.
      limited = false;
      slowFrames = 0;
      scene = resize(pixelWidth(canvas.clientWidth));
      dirty = true;
    }
    if (dirty) {
      const alt = preset === 1 && !flight;
      draw = scene(angle, alt, show, !flight && !coast && preset !== -1);
      setPathLabel(names[alt && d.alt && d.move === 'press' ? 'E' : d.path] + ' path');
      dirty = false;
      prev = null;
    }
    if (x !== prev) {
      const begin = performance.now();
      draw!(x, swap);
      prev = x;
      const cost = performance.now() - begin;
      frameCost = frameCost * 0.9 + cost * 0.1;
      interval = frameCost > 11 ? 30 : frameCost < 7 ? 0 : interval;
      // A few sustained slow draws justify reducing pixel cost for this demo.
      // Preserve the mesh, cue coordinates and rep clock at every resolution.
      if (canvas.width > 540 && !studioGPU()) {
        slowFrames = Math.max(0, slowFrames + (cost > 38 ? 1 : -1));
        if (slowFrames >= 4) {
          limited = true;
          scene = resize(540);
          dirty = true;
          paint();
        }
      }
    }
  }
  // The loop sleeps when nothing moves (paused, hidden or settled) and wakes on any change.
  function wake() {
    if (running || disposed) return;
    running = true;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }
  function redraw() {
    dirty = true;
    wake();
  }
  function tick(now: number) {
    if (!el.isConnected) {
      dispose();
      return;
    }
    if (!visible || !(playing || flight || coast || dirty)) {
      running = false;
      return;
    }
    // the rep holds still while its sheet slides or the screen changes (it was drawn once, so it never shows blank)
    if (typeof prev === 'number' && !dirty && !flight && !coast && screenOrSheetMoving()) last = now;
    else if (now - last >= interval || dirty || flight || coast) {
      const elapsed = Math.max(0, Math.min(200, now - last));
      if (flight) {
        const {from, to, at} = flight,
          t = Math.min(1, Math.max(0, (now - at) / 440));
        angle = mix2(from, to, 1 - (1 - t) ** 4);
        dirty = true;
        if (t === 1) flight = null;
      }
      if (coast) {
        const step = Math.min(48, elapsed),
          decay = 0.9 ** (step / 16);
        rotate(angle[0] + coast[0] * step, angle[1] + coast[1] * step);
        coast = [coast[0] * decay, angle[1] <= -89 || angle[1] >= 90 ? 0 : coast[1] * decay];
        if (Math.hypot(...coast) < 0.004) coast = null;
      }
      if (playing) time += elapsed / 1000;
      if (time >= period) {
        time -= period;
        if (alternatesArms(key)) {
          swap = !swap;
          prev = null;
        }
      }
      last = now;
      paint();
    }
    frame = requestAnimationFrame(tick);
  }
  function select(id: number) {
    preset = id;
    redraw();
    main.setAttribute('aria-pressed', String(id === 0));
    view.setAttribute('aria-pressed', String(id === 1));
  }
  function snap(id: number) {
    const [yaw, pitch] = id ? second(d) : d.view;
    // The shortest orbit may cross the zero-degree meridian.
    const to: Angle = [yaw + 360 * Math.round((angle[0] - yaw) / 360), pitch];
    select(id);
    flight = null;
    coast = null;
    if (reducedMotion.matches) angle = to;
    else flight = {from: angle, to, at: performance.now()};
  }
  function rotate(yaw: number, pitch: number) {
    flight = null;
    angle = [yaw, Math.max(-89, Math.min(90, pitch))];
    if (preset !== -1) select(-1);
    redraw();
  }
  // Once someone has rotated the model, the "Drag to rotate" hint steps back.
  function quietHint() {
    if (hinted) return;
    hinted = true;
    for (const part of el.querySelectorAll<HTMLElement>('.dmOrbit > svg, .dmOrbit > span')) {
      part.style.opacity = '0.4';
      animate(part, [{opacity: 1}, {opacity: 0.4}], 420);
    }
  }
  canvas.onpointerdown = (ev) => {
    if (!ev.isPrimary || ev.button !== 0) return;
    canvas.setPointerCapture(ev.pointerId);
    coast = null;
    velocity = [0, 0];
    drag = {
      id: ev.pointerId,
      x: ev.clientX,
      y: ev.clientY,
      angle,
      scale: 260 / canvas.clientWidth,
      moved: false,
      at: ev.timeStamp,
    };
  };
  canvas.onpointermove = (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const x = ev.clientX - drag.x,
      y = ev.clientY - drag.y;
    // A finger jitters a few pixels on a tap; it only becomes a drag past that.
    if (!drag.moved && Math.hypot(x, y) < 3) return;
    const target: Angle = [drag.angle[0] - x * drag.scale, drag.angle[1] + y * drag.scale],
      dt = ev.timeStamp - drag.at;
    if (dt > 0) {
      const now: Angle = [(target[0] - angle[0]) / dt, (target[1] - angle[1]) / dt];
      velocity = [velocity[0] * 0.3 + now[0] * 0.7, velocity[1] * 0.3 + now[1] * 0.7];
    }
    drag.at = ev.timeStamp;
    drag.moved = true;
    rotate(...target);
    quietHint();
  };
  canvas.onpointerup = (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const {moved, at} = drag;
    drag = null;
    if (moved) {
      // A flick coasts; a drag that stopped before release stays put.
      if (!reducedMotion.matches && ev.timeStamp - at < 70 && Math.hypot(...velocity) > 0.02) {
        coast = velocity;
        wake();
      }
      lastTap = 0;
    } else if (ev.timeStamp - lastTap < 320) {
      // Double tap: back to the main camera.
      lastTap = 0;
      snap(0);
    } else lastTap = ev.timeStamp;
  };
  canvas.onpointercancel = canvas.onlostpointercapture = () => {
    drag = null;
  };
  const keySteps: Record<string, Angle> = {
    ArrowUp: [0, 10],
    ArrowDown: [0, -10],
    ArrowLeft: [-15, 0],
    ArrowRight: [15, 0],
  };
  canvas.onkeydown = (ev) => {
    const step = keySteps[ev.key];
    if (step) rotate(angle[0] + step[0], angle[1] + step[1]);
    else if (ev.key === 'Home') snap(0);
    else return;
    ev.preventDefault();
  };
  main.addEventListener('click', () => snap(0));
  view.addEventListener('click', () => snap(1));
  // the guides' entries in the key shrink away (or pop back in, CSS), and the entries that stay (the target
  // muscles) slide over to make room or close the gap; what follows the demo (its cues) moves with the key's height
  let hidingGuides: Animation[] = [];
  const toggleGuideKey = () => {
    const below: Element[] = [];
    for (let next = el.nextElementSibling; next; next = next.nextElementSibling) below.push(next);
    glide([...el.querySelectorAll('.dmKey .dmTarget'), ...below], () => el.classList.toggle('clean', !show));
  };
  guides.addEventListener('click', () => {
    guides.setAttribute('aria-pressed', String((show = !show)));
    redraw();
    hidingGuides.forEach((a) => a.cancel());
    hidingGuides = show
      ? []
      : [...el.querySelectorAll('.dmKey span:not(.dmTarget)')].flatMap(
          (entry) =>
            animate(entry, [{opacity: 1}, {opacity: 0, transform: 'scale(.8)'}], {
              duration: 160,
              easing: EASE.in,
              fill: 'forwards',
            }) ?? [],
        );
    if (!hidingGuides.length) return toggleGuideKey();
    Promise.all(hidingGuides.map((a) => a.finished)).then(
      () => {
        hidingGuides.forEach((a) => a.cancel());
        hidingGuides = [];
        toggleGuideKey();
      },
      () => {},
    );
  });
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    observer.disconnect();
    sizing.disconnect();
  }
  paint();
  wake();
  return dispose;
}

/* Thumbnails render once they scroll into view (mobile first: no hover). One shared loop
   animates the live previews and the few list thumbnails nearest the middle of the screen;
   the rest hold a mid-rep frame. Off-screen thumbnails stop. */
interface PreviewState {
  key: string;
  seen: boolean;
  started: boolean;
  live: boolean;
  /** holds a frame: drawn here or copied from the exercise's previous thumbnail */
  filled: boolean;
  rep: ReturnType<typeof cadence>;
  draw?: Draw;
  /** seconds into the rep loop */
  elapsed: number;
  last: number;
  shown?: number;
  /** the Welcome preview's slow camera sway: a camera with one zoom for the whole arc */
  sway?: {view: ReturnType<typeof camera>; zoom: number; seconds: number; amount: number; yaw: number};
}
const SWAY_DEGREES = 14,
  SWAY_SECONDS = 9;
const previewState = new WeakMap<HTMLCanvasElement, PreviewState>();
// the last thumbnail drawn per exercise, copied into a redrawn row's new canvas so it never shows blank;
// least recently used first, capped so scrolling a long list does not keep every detached canvas
export const lastThumb = new Map<string, HTMLCanvasElement>(),
  LAST_THUMBS_KEPT = 12;
function keepLastThumb(key: string, canvas: HTMLCanvasElement) {
  lastThumb.delete(key);
  lastThumb.set(key, canvas);
  for (const [oldestKey, oldestCanvas] of lastThumb) {
    if (lastThumb.size <= LAST_THUMBS_KEPT) break;
    lastThumb.delete(oldestKey);
    // a canvas no longer on the page is held only here: free its bitmap
    if (!oldestCanvas.isConnected) oldestCanvas.width = 0;
  }
}
// a small thumbnail's rep, kept frame by frame: drawn once, then only copied (drawing it anew every frame kept a phone
// busy all through a rest). By exercise and size, least recently shown first, capped for memory: about 5 MB a rep.
export const repFrames = new Map<string, Map<number, HTMLCanvasElement>>(),
  REPS_KEPT = 5;
const FRAMES_PER_LIFT = 24,
  MAX_KEPT_FRAME_WIDTH = 320;
function showFrame(canvas: HTMLCanvasElement, key: string, draw: Draw, step: number, otherArm: boolean) {
  const rep = `${key} ${canvas.width}x${canvas.height}`,
    frames = repFrames.get(rep) ?? new Map<number, HTMLCanvasElement>(),
    at = otherArm ? -1 - step : step,
    kept = frames.get(at);
  repFrames.delete(rep);
  repFrames.set(rep, frames);
  if (kept) {
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(kept, 0, 0);
    return;
  }
  draw(step / FRAMES_PER_LIFT, otherArm);
  const frame = document.createElement('canvas');
  frame.width = canvas.width;
  frame.height = canvas.height;
  frame.getContext('2d')!.drawImage(canvas, 0, 0);
  frames.set(at, frame);
  for (const [oldest, oldFrames] of repFrames) {
    if (repFrames.size <= REPS_KEPT) break;
    repFrames.delete(oldest);
    for (const old of oldFrames.values()) old.width = 0;
  }
}
let previewObserver: IntersectionObserver | undefined;
const drawn = new Set<HTMLCanvasElement>(),
  moving = new Set<HTMLCanvasElement>(),
  MOVING_THUMBS = 3;
// previews rest a while after the last touch or scroll, like the hero dumbbell, sparing the battery: list thumbnails
// soon, a live one (the workout's own, on screen for an hour) after a set's worth of reps
const THUMBS_MOVE_MS = 15_000,
  LIVE_PREVIEW_MOVES_MS = 60_000;
let previewsWokenAt = 0;
function wakePreviews() {
  previewsWokenAt = performance.now();
  runPreviews();
}
for (const type of ['pointerdown', 'scroll']) addEventListener(type, wakePreviews, {capture: true, passive: true});
let previewFrame = 0,
  previewWait = 0,
  rankedAt = 0;
// Size the bitmap to the element's physical pixels, capped so a large live preview stays cheap.
function fitPreview(canvas: HTMLCanvasElement) {
  const cssWidth = canvas.clientWidth,
    cssHeight = canvas.clientHeight;
  if (!cssWidth || !cssHeight) return;
  const density = Math.min(devicePixelRatio || 1, 3),
    // only a preview past the CPU cap asks for the large GPU surface (it draws there anyway): thumbnails never create it
    cap = cssWidth * density > 640 && studioGPU() ? 1080 : 640,
    scale = Math.min(density, cap / cssWidth),
    width = Math.round(cssWidth * scale),
    height = Math.round(cssHeight * scale);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
}
// The list thumbnails nearest the middle of the screen keep moving.
function rankPreviews() {
  moving.clear();
  const middle = innerHeight / 2,
    ranked = [...drawn]
      .filter((canvas) => !previewState.get(canvas)?.live)
      .map((canvas) => {
        const box = canvas.getBoundingClientRect();
        return [Math.abs(box.top + box.height / 2 - middle), canvas] as const;
      })
      .sort((a, b) => a[0] - b[0]);
  for (const [, canvas] of ranked.slice(0, MOVING_THUMBS)) moving.add(canvas);
}
function previewTick(now: number) {
  previewFrame = 0;
  if (reducedMotion.matches) return;
  if (now - rankedAt > 400) {
    rankedAt = now;
    rankPreviews();
  }
  const panel = document.getElementById('panel') as HTMLDialogElement | null,
    // a screen change or a sliding sheet gets every frame; the loops pick up where they stopped
    settling = screenOrSheetMoving();
  let runnable = settling;
  for (const canvas of drawn) {
    const state = previewState.get(canvas);
    if (!state?.draw || !canvas.isConnected || !state.seen) {
      drawn.delete(canvas);
      continue;
    }
    const held =
      settling ||
      canvas.closest('button')?.hasAttribute('data-paused') ||
      (panel && panel.open !== panel.contains(canvas)) ||
      now - previewsWokenAt > (state.live ? LIVE_PREVIEW_MOVES_MS : THUMBS_MOVE_MS) ||
      !(state.live || moving.has(canvas));
    // live previews at 30 fps, list thumbnails at 15 fps
    const step = state.live ? 30 : 62;
    if (held) state.last = now;
    else {
      runnable = true;
      if (now - state.last >= step) {
        const dt = Math.min(150, now - state.last) / 1000;
        state.elapsed += dt;
        state.last = now;
        const {period, phase, lift, hold} = state.rep,
          t = state.elapsed,
          keepsFrames = !state.sway && canvas.width <= MAX_KEPT_FRAME_WIDTH,
          step = Math.round(phase(t % period) * FRAMES_PER_LIFT),
          x = keepsFrames ? step / FRAMES_PER_LIFT : phase(t % period),
          otherArm = alternatesArms(state.key) && Math.floor(t / period) % 2 === 1;
        let turned = false;
        if (state.sway) {
          const sway = state.sway,
            // the camera drifts back toward the main angle while the rep holds at the top
            holding = t % period > lift && t % period < lift + hold;
          sway.seconds += dt;
          sway.amount += ((holding ? 0.4 : 1) - sway.amount) * Math.min(1, dt * 2.5);
          const yaw = SWAY_DEGREES * sway.amount * Math.sin((2 * Math.PI * sway.seconds) / SWAY_SECONDS);
          if (Math.abs(yaw - sway.yaw) > 0.04) {
            const [base, pitch] = specs[state.key].view;
            state.draw = sway.view([base + yaw, pitch], false, false, true, sway.zoom);
            sway.yaw = yaw;
            turned = true;
          }
        }
        if (x !== state.shown || turned) {
          if (keepsFrames) showFrame(canvas, state.key, state.draw, step, otherArm);
          else state.draw(x, otherArm);
          state.shown = x;
        }
      }
    }
  }
  if (!drawn.size) return;
  // while nothing can move (a sheet covers them, paused, scrolled out of the top ranks) look again a few times a
  // second instead of every frame
  if (runnable) previewFrame = requestAnimationFrame(previewTick);
  else
    previewWait = window.setTimeout(() => {
      previewWait = 0;
      runPreviews();
    }, 400);
}
function runPreviews() {
  if (previewFrame || !drawn.size || reducedMotion.matches) return;
  // a thumbnail that can move now does not wait out the slow look-again
  clearTimeout(previewWait);
  previewWait = 0;
  previewFrame = requestAnimationFrame(previewTick);
}
// Thumbnails' first frames: one per animation frame, none while a screen or sheet moves (iOS has no
// requestIdleCallback, so a list scrolled or opened into view would otherwise draw them all in one long task).
const firstDraws: (() => boolean)[] = [];
let firstDrawFrame = 0;
function drawNextFirst() {
  firstDrawFrame = 0;
  // a thumbnail scrolled away or gone meanwhile is skipped (it queues again when it comes back)
  if (!screenOrSheetMoving()) while (firstDraws.length && !firstDraws.shift()!());
  if (firstDraws.length) firstDrawFrame = requestAnimationFrame(drawNextFirst);
}
function startPreview(canvas: HTMLCanvasElement, state: PreviewState) {
  state.started = true;
  function renderPreview(): boolean {
    if (!canvas.isConnected || previewState.get(canvas) !== state) return false;
    if (!state.seen) {
      state.started = false;
      return false;
    }
    const view = camera(canvas, state.key),
      [yaw, pitch] = specs[state.key].view;
    state.draw = view([yaw, pitch]);
    if (canvas.hasAttribute('data-sway') && !reducedMotion.matches)
      // one zoom that fits the whole arc, so the framing never pumps as the camera turns
      state.sway = {
        view,
        zoom: Math.min(...[-1, 0, 1].map((side) => view([yaw + side * SWAY_DEGREES, pitch]).zoom)),
        seconds: 0,
        amount: 1,
        yaw: NaN,
      };
    state.draw(0.7);
    // a thumbnail that appears from nothing fades in instead of popping
    if (!state.filled && !state.live)
      animate(
        canvas,
        [
          {opacity: 0, transform: 'scale(.96)'},
          {opacity: 1, transform: 'none'},
        ],
        260,
      );
    // start the loop where the still frame is (0.7 of the lift), so the first frames do not jump
    state.elapsed = 0.61 * state.rep.lift;
    state.last = performance.now();
    state.shown = 0.7;
    drawn.add(canvas);
    rankedAt = 0;
    wakePreviews();
    return true;
  }
  if (state.live) renderPreview();
  else {
    firstDraws.push(renderPreview);
    firstDrawFrame ||= requestAnimationFrame(drawNextFirst);
  }
}
function watchPreview(canvas: HTMLCanvasElement, key: string) {
  fitPreview(canvas);
  const old = lastThumb.get(key),
    filled = !!old && old !== canvas && old.width === canvas.width && old.height === canvas.height;
  if (filled) canvas.getContext('2d')!.drawImage(old, 0, 0);
  keepLastThumb(key, canvas);
  const state: PreviewState = {
    key,
    seen: false,
    started: false,
    live: canvas.hasAttribute('data-live'),
    filled,
    rep: cadence(key),
    elapsed: 0,
    last: 0,
  };
  previewState.set(canvas, state);
  previewObserver ??= new IntersectionObserver(
    (entries) => {
      for (const {target, isIntersecting} of entries) {
        const canvas = target as HTMLCanvasElement,
          state = previewState.get(canvas);
        if (!state) continue;
        state.seen = isIntersecting;
        if (!isIntersecting) continue;
        if (state.draw) {
          drawn.add(canvas);
          rankedAt = 0;
          runPreviews();
        } else if (!state.started) startPreview(canvas, state);
      }
      // a row draws before it scrolls into view, so no blank tile flashes past
    },
    {rootMargin: '240px 0px'},
  );
  // re-observing delivers a fresh entry, so a swapped key starts drawing at once
  previewObserver.unobserve(canvas);
  previewObserver.observe(canvas);
}
function stopPreview(canvas: HTMLCanvasElement) {
  drawn.delete(canvas);
  moving.delete(canvas);
  previewState.delete(canvas);
}
/** Svelte action: draws and loops an exercise thumbnail on a canvas while it is on screen. */
export function repPreview(canvas: HTMLCanvasElement, key: string) {
  watchPreview(canvas, key);
  return {
    update(next: string) {
      const before = previewState.get(canvas),
        was = before?.key;
      if (was === next) return;
      // this canvas is about to draw another exercise: it no longer holds the old one's last frame
      if (was && lastThumb.get(was) === canvas) lastThumb.delete(was);
      stopPreview(canvas);
      watchPreview(canvas, next);
      // already on screen: drawn with the name beside it, not when the observer next reports
      const now = previewState.get(canvas);
      if (!before?.seen || !now || now.started) return;
      now.seen = true;
      startPreview(canvas, now);
    },
    destroy() {
      previewObserver?.unobserve(canvas);
      stopPreview(canvas);
    },
  };
}

/** every exercise demo preset, by exercise key */
export {specs as DEMO};
