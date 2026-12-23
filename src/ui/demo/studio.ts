import {FINISH, HEAT_RANGE, studioGPU, type ShadedPoint, type StudioSurface} from './gpu.ts';
/** A point or direction in studio space (cm): +x lateral, +y up, +z forward. */
export type Vec3 = [number, number, number];
/** Projects a point (or, with direction=true, a direction) to screen x, y and depth. */
export type Projection = (point: Vec3, direction?: boolean) => Vec3;
/** A profile ring: [distance along the segment 0-1, radius across, radius in depth (defaults to across)]. */
export type ProfileRing = [number, number, number?];
interface MeshNode {
  p: Vec3;
  color: number;
  normal: Vec3;
}
type MeshRings = MeshNode[][];
/** One side's arm and leg joints, as form.ts poses them. */
export interface Limb {
  s: number;
  S: Vec3;
  E: Vec3;
  W: Vec3;
  G: Vec3;
  th: Vec3;
  off?: boolean | 1;
  J: Vec3;
  K: Vec3;
  A: Vec3;
  T: Vec3;
}
/** A posed athlete: joints and frames, the target muscle and its effort (0-1). */
export interface AthleteModel {
  s: number;
  H: Vec3;
  B: Vec3;
  C: Vec3;
  U: Vec3;
  F: Vec3;
  N: Vec3;
  D: Vec3;
  face: Vec3;
  limbs: Limb[];
  reference: Limb[];
  muscle: string;
  effort: number;
  delt?: string | null;
  /** body map: how lit each zone is, 0-1 (replaces muscle/delt/effort) */
  lit?: Readonly<Record<string, number>>;
}
/* Offline 3D studio. Coordinates in cm, with +x lateral, +y up and +z forward.
   The exercise presets and movement guides live in form.js. */
export const formStudio = (() => {
  const X: Vec3 = [1, 0, 0],
    Y: Vec3 = [0, 1, 0],
    Z: Vec3 = [0, 0, 1],
    O: Vec3 = [0, 0, 0],
    rad = Math.PI / 180;
  // map keeps the length, so a Vec3 stays a Vec3 (and longer points keep their extra fields)
  const sin = (a: number) => Math.sin(a * rad),
    cos = (a: number) => Math.cos(a * rad),
    mul = <T extends number[]>(a: T, s: number) => a.map((v) => v * s) as T,
    plus = <T extends number[]>(a: T, b: ArrayLike<number>) => a.map((v, i) => v + b[i]) as T,
    sub = <T extends number[]>(a: T, b: ArrayLike<number>) => a.map((v, i) => v - b[i]) as T,
    dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    len = (a: readonly number[]) => Math.hypot(...a),
    unit = <T extends number[]>(a: T) => mul(a, 1 / (len(a) || 1)),
    cross = ([a, b, c]: Vec3, [d, e, f]: Vec3): Vec3 => [b * f - c * e, c * d - a * f, a * e - b * d],
    at = <T extends number[]>(a: T, b: number[], s: number) => plus(a, mul(b, s)),
    mix = (a: Vec3, b: Vec3, u: number) => at(a, sub(b, a), u),
    arc = (a: Vec3, b: Vec3, t: number) => at(mul(a, cos(t)), b, sin(t)),
    up = (t: number) => arc(Y, Z, t),
    front = (t: number) => up(t + 90),
    perp = (d: Vec3, v: Vec3) => unit(at(v, d, -dot(d, v)));
  // Two-link inverse kinematics. The pole fixes the plane of elbow/knee flexion.
  function bend(a: Vec3, b: Vec3, l: number, r: number, pole: Vec3) {
    const d = sub(b, a),
      n = unit(d),
      k = len(d),
      x = (l * l - r * r + k * k) / (2 * k);
    return at(at(a, n, x), perp(n, pole), Math.sqrt(Math.max(0, l * l - x * x)));
  }
  const cloth = 0x2e324b,
    trim = 0x847aad,
    pad = 0x393d58,
    frame = 0x535975,
    steel = 0x9eaac4,
    rubber = 0x25283c,
    wire = 0xfdb863,
    seam = 0x171927,
    // the second target (front or rear delts beside the chest or upper back)
    secondHot = 0xffd08c;
  // Precompute local positions and smooth normals for the durag.
  function sculpt(rows: number, cols: number, section: (t: number, a: number) => {p: Vec3; color: number}): MeshRings {
    const rings: MeshRings = Array.from({length: rows + 1}, (_, j) =>
      Array.from({length: cols}, (_, i) => ({...section(j / rows, (i * 360) / cols), normal: O})),
    );
    for (const [j, ring] of rings.entries())
      for (const [i, node] of ring.entries()) {
        const horizontal = sub(ring[(i + 1) % cols].p, ring[(i + cols - 1) % cols].p);
        const vertical = sub(rings[Math.min(rows, j + 1)][i].p, rings[Math.max(0, j - 1)][i].p);
        node.normal = unit(cross(horizontal, vertical));
      }
    return rings;
  }
  // A tied durag sits above the brows and sweeps down to the nape.
  function capPoint(t: number, a: number, extra = 0): Vec3 {
    const y = 1 + 4 * cos(a),
      h = y + (13.6 - y) * t;
    const r = Math.sqrt(Math.max(0.0001, 1 - (Math.max(0, h - 3) / 10.61) ** 2));
    const fold = 0.14 * sin(t * 175 + sin(a * 3) * 24) * (1 - t) + extra;
    return [(8.75 + fold) * r * sin(a), h, (10.8 + fold) * r * cos(a)];
  }
  const crown = sculpt(28, 64, (t, a) => ({p: capPoint(t, a), color: 0x514878}));
  const bandMesh = sculpt(8, 64, (t, a) => ({p: capPoint(t * 0.19, a, 0.24), color: t < 0.125 ? 0x9686cb : seam}));
  const previewMeshes = new Map<MeshRings, MeshRings>(
    [crown, bandMesh].map((rings) => [
      rings,
      rings.filter((_, i) => !(i % 2)).map((row) => row.filter((_, i) => !(i % 2))),
    ]),
  );
  // A small depth-buffered renderer keeps the artifact offline and works without GPU access.
  // Profiles are rings [distance along segment, radius across, radius in depth].
  function renderer(ctx: CanvasRenderingContext2D, w: number, h: number, closeUp = false) {
    let project!: Projection,
      zoom!: number,
      hotColor!: number,
      effort = 0,
      heatByLitColor: ReadonlyMap<number, number> | undefined;
    let gpu: StudioSurface | null | false = false,
      img!: ImageData,
      data!: Uint8ClampedArray,
      depth!: Float32Array;
    const sides = w < 200 ? 12 : w <= 540 ? 16 : 24,
      cs = Array.from({length: sides}, (_, i) => [cos((i * 360) / sides), sin((i * 360) / sides)]);
    // how far outside a triangle (in barycentric units) a pixel still fills, so shared edges leave no cracks
    const EDGE = 0.00001;
    function tri(a: ShadedPoint, b: ShadedPoint, c: ShadedPoint, color: number) {
      const x = a[0],
        y = a[1],
        bx = b[0] - x,
        by = b[1] - y,
        cx = c[0] - x,
        cy = c[1] - y,
        D = bx * cy - by * cx;
      if (Math.abs(D) < 0.001) return;
      const x0 = Math.max(0, Math.ceil(Math.min(x, b[0], c[0]))),
        x1 = Math.min(w - 1, Math.max(x, b[0], c[0])),
        y0 = Math.max(0, Math.ceil(Math.min(y, b[1], c[1]))),
        y1 = Math.min(h - 1, Math.max(y, b[1], c[1]));
      const ux = cy / D,
        vx = -by / D,
        uy = -cx / D,
        vy = bx / D,
        dz = b[2] - a[2],
        ez = c[2] - a[2],
        dl = b[3] - a[3],
        el = c[3] - a[3],
        R = color >> 16,
        G = (color >> 8) & 255,
        B = color & 255,
        ds = b[4] - a[4],
        es = c[4] - a[4];
      for (let j = y0; j <= y1; j++) {
        // u, v and u + v are linear along the row: scan only the run inside the triangle (a pixel of slack each side
        // for rounding; the per-pixel test below still decides), not its whole bounding box
        const u0 = (x0 - x) * ux + (j - y) * uy,
          v0 = (x0 - x) * vx + (j - y) * vy,
          s0 = u0 + v0,
          sx = ux + vx;
        let from = x0,
          to = x1;
        // u >= -EDGE
        const uEdge = x0 - (EDGE + u0) / ux;
        if (ux > 0) from = Math.max(from, uEdge);
        else if (ux < 0) to = Math.min(to, uEdge);
        else if (u0 < -EDGE) continue;
        // v >= -EDGE
        const vEdge = x0 - (EDGE + v0) / vx;
        if (vx > 0) from = Math.max(from, vEdge);
        else if (vx < 0) to = Math.min(to, vEdge);
        else if (v0 < -EDGE) continue;
        // u + v <= 1 + EDGE
        const sEdge = x0 + (1 + EDGE - s0) / sx;
        if (sx > 0) to = Math.min(to, sEdge);
        else if (sx < 0) from = Math.max(from, sEdge);
        else if (s0 > 1 + EDGE) continue;
        const start = Math.max(x0, Math.ceil(from) - 1),
          end = Math.min(x1, Math.floor(to) + 1);
        let u = u0 + (start - x0) * ux,
          v = v0 + (start - x0) * vx,
          i = j * w + start;
        for (let k = start; k <= end; k++, u += ux, v += vx, i++) {
          if (u < -EDGE || v < -EDGE || u + v > 1 + EDGE) continue;
          const z = a[2] + dz * u + ez * v;
          if (z <= depth[i]) continue;
          depth[i] = z;
          const l = a[3] + dl * u + el * v,
            p = i * 4;
          const spec = a[4] + ds * u + es * v;
          data[p] = R * l + spec;
          data[p + 1] = G * l + spec * 1.04;
          data[p + 2] = B * l + spec * 1.25;
          data[p + 3] = 255;
        }
      }
    }
    // Two reusable rings of shaded points for the CPU rasterizer (swapped per ring), or vertex indices on the GPU.
    let ring = Array.from({length: 64}, () => new Float64Array(5)),
      last = Array.from({length: 64}, () => new Float64Array(5)),
      ringStart = 0,
      lastStart = 0;
    function nextRing() {
      [ring, last] = [last, ring];
      lastStart = ringStart;
    }
    function joinRings(count: number, color: number) {
      if (gpu) return gpu.band(lastStart, ringStart, count);
      for (let i = 0; i < count; i++) {
        const j = i + 1 === count ? 0 : i + 1;
        tri(last[i], ring[i], ring[j], color);
        tri(last[i], ring[j], last[j], color);
      }
    }
    function mesh(rings: MeshRings, base: Vec3, up: Vec3, front: Vec3) {
      if (w <= 540) rings = previewMeshes.get(rings)!;
      const origin = project(base),
        r = project(X, true),
        n = project(up, true),
        f = project(front, true);
      for (const [row, nodes] of rings.entries()) {
        if (gpu) ringStart = -1;
        for (const [i, {p, normal}] of nodes.entries()) {
          const [a, b, c] = p,
            [d, e, g] = normal;
          const x = origin[0] + a * r[0] + b * n[0] + c * f[0],
            y = origin[1] + a * r[1] + b * n[1] + c * f[1],
            z = origin[2] + a * r[2] + b * n[2] + c * f[2],
            nx = (d * r[0] + e * n[0] + g * f[0]) / zoom,
            ny = (d * r[1] + e * n[1] + g * f[1]) / zoom,
            nz = (d * r[2] + e * n[2] + g * f[2]) / zoom;
          if (gpu) {
            // A band takes the colour of its far row, as on the CPU.
            const index = gpu.vertex(x, y, z, nx, ny, nz, rings[Math.max(1, row)][i].color, FINISH.clay);
            if (ringStart < 0) ringStart = index;
            continue;
          }
          const key = Math.max(0, -0.52 * nx - 0.72 * ny + 0.46 * nz);
          const point = ring[i];
          point[0] = x;
          point[1] = y;
          point[2] = z;
          point[3] = 0.36 + 0.71 * key + 0.14 * Math.max(0, nx - 0.35 * ny);
          point[4] = 65 * (1 - Math.min(1, Math.abs(nz))) ** 3 + 23 * key ** 9;
        }
        if (row) {
          if (gpu) gpu.band(lastStart, ringStart, nodes.length);
          else
            for (let i = 0; i < nodes.length; i++) {
              const j = (i + 1) % nodes.length,
                paint = nodes[i].color;
              tri(last[i], ring[i], ring[j], paint);
              tri(last[i], ring[j], last[j], paint);
            }
        }
        nextRing();
      }
    }
    function loft(
      a: Vec3,
      b: Vec3,
      profile: ProfileRing[],
      color: number,
      axis = X,
      box = false,
      bow: Vec3 | null = null,
    ) {
      const d = sub(b, a),
        L = len(d);
      if (L < 0.001) return;
      const n = unit(d),
        r = perp(n, Math.abs(dot(n, axis)) > 0.999 ? (Math.abs(n[1]) < 0.9 ? Y : Z) : axis),
        f = cross(r, n);
      const A = project(a),
        end = project(b),
        radius = zoom * profile.reduce((r, p) => Math.max(r, p[1], p[2] || 0), 0);
      if (
        Math.max(A[0], end[0]) < -radius ||
        Math.min(A[0], end[0]) > w + radius ||
        Math.max(A[1], end[1]) < -radius ||
        Math.min(A[1], end[1]) > h + radius
      )
        return;
      const metal = color === steel || color === frame,
        matte = color === cloth || color === pad || color === rubber,
        heat = heatByLitColor?.get(color),
        hot = color === hotColor || color === secondHot || heat !== undefined,
        finish = metal
          ? FINISH.metal
          : hot
            ? FINISH.hot + (heat ?? 0) * HEAT_RANGE
            : matte
              ? FINISH.matte
              : FINISH.clay;
      const N = project(n, true),
        R = project(r, true),
        F = project(f, true),
        curve = bow && project(bow, true);
      for (let i = 0; i < profile.length; i++) {
        const [t, rx, ry = rx] = profile[i],
          lo = profile[Math.max(i - 1, 0)],
          hi = profile[Math.min(i + 1, profile.length - 1)],
          ds = L * (hi[0] - lo[0]),
          dx = hi[1] - lo[1],
          dy = (hi[2] ?? hi[1]) - (lo[2] ?? lo[1]),
          z = L * t,
          bend = curve ? 4 * t * (1 - t) : 0,
          cx = A[0] + N[0] * z + (curve ? curve[0] * bend : 0),
          cy = A[1] + N[1] * z + (curve ? curve[1] * bend : 0),
          cz = A[2] + N[2] * z + (curve ? curve[2] * bend : 0);
        if (gpu) ringStart = -1;
        for (let k = 0; k < sides; k++) {
          const [u, v] = cs[k];
          const x = box ? Math.sign(u) * Math.abs(u) ** 0.32 : u,
            y = box ? Math.sign(v) * Math.abs(v) ** 0.32 : v;
          const nx = (box ? x ** 5 : x) / rx,
            ny = (box ? y ** 5 : y) / ry,
            nz = -(dx * x * nx + dy * y * ny) / ds,
            q = Math.hypot(nx, ny, nz) * zoom;
          const lx = (R[0] * nx + F[0] * ny + N[0] * nz) / q,
            ly = (R[1] * nx + F[1] * ny + N[1] * nz) / q,
            lz = (R[2] * nx + F[2] * ny + N[2] * nz) / q;
          const across = rx * x,
            deep = ry * y,
            px = cx + R[0] * across + F[0] * deep,
            py = cy + R[1] * across + F[1] * deep,
            pz = cz + R[2] * across + F[2] * deep;
          if (gpu) {
            const index = gpu.vertex(px, py, pz, lx, ly, lz, color, finish);
            if (ringStart < 0) ringStart = index;
            continue;
          }
          // Diffuse clay under a high left key, with a cool edge light.
          const key = -0.48 * lx - 0.72 * ly + 0.5 * lz,
            edge = 1 - Math.min(1, Math.abs(lz));
          const point = ring[k];
          point[0] = px;
          point[1] = py;
          point[2] = pz;
          point[3] = (hot ? 0.82 : matte ? 0.61 : 0.69) + 0.34 * Math.tanh(1.8 * key);
          point[4] = (metal ? 65 : 14) * edge ** 3 + (metal ? 60 * Math.max(0, 1 - 6 * Math.abs(lz - 0.78)) : 0);
        }
        if (i) joinRings(sides, color);
        nextRing();
      }
    }
    function tube(a: Vec3, b: Vec3, x: number, color: number, y = x, axis = X, box = false) {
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
      );
    }
    const count = w < 320 ? 7 : 14,
      ellipse = Array.from({length: count + 1}, (_, i): [number, number] => [
        (1 - cos((i * 180) / count)) / 2,
        Math.max(0.001, sin((i * 180) / count)),
      ]);
    function oval(a: Vec3, b: Vec3, x: number, color: number, y = x, axis = X) {
      loft(
        a,
        b,
        ellipse.map(([t, r]): ProfileRing => [t, r * x, r * y]),
        color,
        axis,
      );
    }
    function finish() {
      if (gpu) return gpu.finish(ctx, zoom * 0.72, effort);
      if (w <= 400) {
        ctx.putImageData(img, 0, 0);
        return;
      }
      // Depth-aware contact shading. Nearby surfaces occlude one another,
      // while objects far in front (e.g. a grip) do not cast an outline.
      const p = Math.max(1, Math.round(zoom * 0.72)),
        row = p * w;
      const occlude = (delta: number) => {
        const t = delta / p;
        return t > 1.6 && t < 19 ? Math.min(1, (t - 1.6) * 0.65, (19 - t) * 0.1) : 0;
      };
      for (let i = 0; i < depth.length; i++) {
        const z = depth[i];
        if (!z) continue;
        const shade =
          occlude(depth[i + p] - z) +
          occlude(depth[i - p] - z) +
          occlude(depth[i + row] - z) +
          occlude(depth[i - row] - z) +
          occlude(depth[i + p + row] - z) +
          occlude(depth[i - p - row] - z) +
          occlude(depth[i + p - row] - z) +
          occlude(depth[i - p + row] - z);
        const k = i * 4,
          l = 1 - 0.068 * shade;
        data[k] = data[k] * l;
        data[k + 1] = data[k + 1] * l;
        data[k + 2] = data[k + 2] * l + 3;
      }
      ctx.putImageData(img, 0, 0);
    }
    function clear(projection: Projection, scale: number, u: number, heatByColor?: ReadonlyMap<number, number>) {
      heatByLitColor = heatByColor;
      hotColor = accent(u);
      effort = u;
      project = projection;
      zoom = scale;
      // Each size class has its own surface, so a frame never waits on another's resize.
      gpu = studioGPU(closeUp ? 1 : w >= 560 ? 0 : 2);
      if (gpu) return gpu.start(w, h);
      if (!img) {
        img = ctx.createImageData(w, h);
        data = img.data;
        depth = new Float32Array(w * h);
      }
      depth.fill(0);
      data.fill(0);
    }
    return {mesh, loft, tube, oval, finish, clear};
  }
  type Renderer = ReturnType<typeof renderer>;
  // Matte study model. The same local coordinate frames drive the full
  // figure and the macro camera. Dimensions are radii in centimetres.
  const accent = (u: number) => 0xff794e - Math.round(32 * u) * 256;
  /** The body map's color for a muscle lit to `heat` (0-1): clay warming to the target orange. The renderer looks it up
      in the map given to clear(), color to heat. */
  function litColor(heat: number) {
    const cold = 0x7d6275,
      hot = 0xff6440,
      warmth = heat ** 0.8;
    const channel = (shift: number) => {
      const from = (cold >> shift) & 255,
        to = (hot >> shift) & 255;
      return Math.round(from + (to - from) * warmth) << shift;
    };
    return channel(16) | channel(8) | channel(0);
  }
  function athlete(m: AthleteModel, g: Renderer, grip = false) {
    const {loft, oval, tube} = g,
      {H, B, C, U, F, N, D, face, limbs, muscle, effort, delt, lit} = m;
    // the body map's figure stands in the dark, so the trained muscles are what glows
    const clay = lit ? 0x7f86a6 : 0xdce4ee,
      skin = lit ? 0x737a99 : 0xced9e6,
      ink = 0x29334d,
      hot = accent(effort);
    const sphere = (p: Vec3, r: number, c: number) => oval(at(p, Y, -r), at(p, Y, r), r, c);
    const target = (zone: string, base = clay) =>
      lit ? (lit[zone] ? litColor(lit[zone]) : base) : muscle === zone ? hot : base;
    const standsOut = (zone: string) => (lit ? !!lit[zone] : muscle === zone);
    for (const {s, S, E, W, G, th, off} of limbs) {
      if (grip && s !== m.s) continue;
      const paint = (zone: string, base = clay) => (off ? base : target(zone, base));
      const arm = unit(sub(E, S)),
        fore = unit(sub(W, E)),
        side = mul(X, s);
      if (!grip) {
        // Flexor side follows the plane of the elbow even near extension.
        const ref = m.reference[s === 1 ? 0 : 1],
          hint = unit(sub(ref.W, ref.E));
        const flex = perp(arm, Math.abs(dot(arm, fore)) < 0.998 ? fore : Math.abs(dot(arm, hint)) < 0.998 ? hint : F);
        const belly = (t: number, z: number) => at(mix(S, E, t), flex, z);
        loft(
          S,
          E,
          [
            [0, 6],
            [0.18, 7],
            [0.38, 6.4],
            [0.61, 6.1],
            [0.82, 5.2],
            [1, 4.6],
          ],
          skin,
        );
        oval(
          belly(0.16, 2.3),
          belly(0.94, 2.6),
          4.8,
          paint('biceps'),
          4.1 + 0.85 * (1 - dot(arm, fore)),
          cross(arm, flex),
        );
        oval(belly(0.09, -2.7), belly(0.91, -2.5), 5.6, paint('triceps', skin), 4.9, cross(arm, flex));
        sphere(E, 4.65, skin);
        const shoulder = at(S, side, 0.8),
          cap = at(mix(S, E, 0.39), side, 2);
        // The lateral head wraps over the upper arm as it rises.
        const lateral = unit(at(side, U, Math.max(0, dot(arm, side)) * 1.9));
        oval(at(C, side, 6), shoulder, 6.5, skin, 7, U);
        sphere(shoulder, 8, clay);
        for (const [part, v] of [
          ['front', F],
          ['rear', mul(F, -1)],
          ['side', lateral],
        ] as const) {
          if (off || (lit ? !lit['delt-' + part] : delt !== part)) continue;
          oval(
            at(at(shoulder, U, 3), v, 4.3),
            at(cap, v, 3),
            6.45,
            lit ? litColor(lit['delt-' + part]) : hot,
            5.9,
            part === 'side' ? F : X,
          );
        }
      }
      loft(
        E,
        W,
        [
          [0, 4.5],
          [0.09, 5.1],
          [0.22, 5.65],
          [0.36, 5.35],
          [0.65, 4],
          [0.92, 3.1],
          [1, 3.2],
        ],
        paint('forearms'),
      );
      const along = unit(sub(G, W)),
        back = mul(cross(along, th), -s);
      const palm = (h: number, z: number, x = 0) => at(at(at(G, along, h), back, z), th, x);
      sphere(W, 3.15, skin);
      loft(
        palm(-7, 0),
        palm(1, 2.4),
        [
          [0, 3, 2.4],
          [0.46, 4.3, 2.2],
          [0.85, 4.5, 1.65],
          [1, 4, 1.4],
        ],
        clay,
        th,
      );
      for (let j = 0; j < 4; j++) {
        const x = (j - 1.5) * 2.1,
          l = j === 0 ? 2.25 : 3;
        const a = palm(-0.6, 2.45, x),
          b = palm(l, 1.4, x),
          c = palm(l - 0.7, -1.9, x);
        tube(a, b, 1.08, clay);
        sphere(b, 1.08, clay);
        tube(b, c, 1.04, clay);
        sphere(c, 1.04, clay);
        tube(c, palm(-0.8, -2.5, x), 0.98, skin);
      }
      oval(palm(-7, 1, 2), palm(-2, -2.9, 4.6), 1.9, clay);
      tube(palm(-3, -2.2, 4.25), palm(0.2, -3, 1.2), 1.38, grip ? 0x70ebd8 : clay);
    }
    if (grip) return;
    const body = (x: number, y: number, z: number) => at(at(at(B, X, x), U, y), F, z);
    loft(
      H,
      B,
      [
        [0, 15, 10],
        [0.44, 14, 10],
        [0.8, 12.9, 9],
        [1, 13, 9],
      ],
      skin,
    );
    loft(
      body(0, -6, 0),
      body(0, 37, 0),
      [
        [0, 12.8, 9],
        [0.24, 13.5, 9.5],
        [0.46, 16, 10.6],
        [0.67, 19, 11],
        [0.82, 20, 10],
        [0.91, 18, 8],
        [1, 6, 5],
      ],
      skin,
    );
    for (const {s, S, off} of limbs) {
      const zone = (id: string, color = clay) => (off ? color : target(id, color));
      const p = (x: number, y: number, z: number) => body(s * x, y, z);
      loft(
        p(8, 14, 6.5),
        p(10, 32, 6),
        [
          [0, 4, 1],
          [0.1, 7, 3.3],
          [0.28, 8.6, 5.4],
          [0.59, 9.5, 5.7],
          [0.85, 9, 4.3],
          [1, 5, 2],
        ],
        zone('chestM'),
        X,
      );
      oval(
        p(0.4, 26, 8.5),
        at(S, F, 4.5),
        5.4,
        delt === 'front' && muscle === 'chestU' ? secondHot : zone('chestU'),
        standsOut('chestU') ? 6 : 3.7,
        U,
      );
      oval(p(5, 1, -5), p(15, 28, -4), 7, zone('lats', skin), 6.5);
      oval(p(3, 10, -7), at(S, F, -4), 7.4, delt === 'rear' && muscle === 'back' ? secondHot : zone('back'), 5.4);
      oval(at(C, U, 7), at(S, F, -2), 5.4, zone('traps'), 5.8);
      oval(p(1, 6, -8), p(5, 35, -5), 4.7, zone('traps', skin), 4);
      for (let i = 0; i < 3; i++) {
        const y = i * 6 - 4;
        const z = (standsOut('abs') ? 7.7 : 6.7) + i * 0.5;
        loft(
          p(4.4, y, z),
          p(4.4, y + 6.4, z),
          [
            [0, 3, 1.6],
            [0.22, 4, 2.7],
            [0.55, 4.2, 3],
            [0.85, 4, 2.8],
            [1, 3, 1.8],
          ],
          target('abs'),
          X,
          true,
        );
      }
    }
    const head = (h: number, z: number, x = 0) => at(at(at(N, D, h), face, z), X, x);
    loft(
      C,
      N,
      [
        [0, 7],
        [0.55, 5.7],
        [1, 6],
      ],
      target('neck', skin),
    );
    for (const s of [-1, 1]) oval(at(C, F, 5), head(-2, 0, 5 * s), 2.7, target('neck', skin));
    loft(
      head(-9, 3),
      head(13, 0),
      [
        [0, 3, 4],
        [0.09, 5.6, 6],
        [0.29, 7, 8.5],
        [0.45, 7.6, 9.2],
        [0.5, 7.8, 9.4],
        [0.62, 7.65, 8.55],
        [0.7, 7.3, 7.75],
        [0.85, 5.7, 6],
        [0.95, 3.2, 3.3],
        [1, 0.1, 0.1],
      ],
      clay,
    );
    oval(head(-2.8, 10.2), head(2, 9.2), 1.35, clay, 1.65);
    for (const s of [-1, 1]) oval(head(-3, 0, s * 7.3), head(2.1, 0, s * 7.3), 1.2, skin, 1.55);
    const {mesh} = g;
    mesh(crown, N, D, face);
    mesh(bandMesh, N, D, face);
    // Crown piping, knot, folded flap and two slim ties. Keep the ends close
    // to the neck on a pad, and let them hang under gravity when upright.
    const cap = (t: number, a: number) => {
      const [, h, z] = capPoint(t, a, 0.18);
      return head(h, z);
    };
    for (const a of [0, 180]) for (let j = 2; j < 10; j++) tube(cap(j / 10, a), cap((j + 1) / 10, a), 0.19, 0x9186bf);
    const knot = head(-2.8, -10);
    oval(head(-5.7, -9.7), head(-1.4, -10.6), 2.65, cloth, 2.2);
    const down = unit(at(mul(D, -1), Y, -0.45)),
      tail = at(knot, down, 14);
    loft(
      knot,
      tail,
      [
        [0, 2, 0.9],
        [0.25, 4.8, 1.25],
        [0.82, 6, 0.85],
        [1, 5.6, 0.5],
      ],
      0x514878,
    );
    for (const {s} of limbs) {
      const R = mul(X, s);
      const tie = at(at(knot, R, 4), face, -1),
        tip = at(at(tail, R, s === 1 ? 6.3 : 4.5), down, s === 1 ? 1.4 : 4.6);
      oval(knot, tie, 1.5, seam);
      loft(
        tie,
        at(tip, face, -1.6),
        [
          [0, 1.5, 1],
          [0.4, 1.2, 0.65],
          [0.9, 1.64, 0.42],
          [1, 1.4, 0.34],
        ],
        0x625588,
      );
    }
    const waist = unit(sub(B, H));
    loft(
      at(H, waist, -10),
      at(H, waist, 11),
      [
        [0, 10, 8],
        [0.25, 16.8, 11.5],
        [0.52, 17.5, 12],
        [0.9, 15, 10.6],
        [1, 14.5, 10.5],
      ],
      ink,
    );
    tube(at(H, waist, 9), at(H, waist, 11), 14.9, cloth, 11);
    for (const {s, J, K, A, T, off} of limbs) {
      const side = mul(X, s),
        shin = unit(sub(A, K)),
        q = unit(cross(sub(K, J), X)),
        front = unit(cross(shin, X));
      const leg = (t: number, z: number) => at(mix(J, K, t), q, z);
      const paint = (id: string) => (off ? clay : target(id));
      loft(
        J,
        K,
        [
          [0, 9],
          [0.31, 10.1],
          [0.58, 9],
          [0.84, 6.6],
          [1, 5.8],
        ],
        skin,
      );
      oval(leg(0.15, 4), leg(0.97, 2), 8.6, paint('quads'), 7.4);
      oval(leg(0.11, -4), leg(0.93, -2.6), 8, paint('hams'), 6.7);
      oval(at(leg(0.22, 0), side, -7), at(leg(0.84, 0), side, -5.5), 5.6, paint('adductors'), 5);
      loft(
        at(J, unit(sub(J, K)), 4),
        leg(0.33, 0),
        [
          [0, 9.6, 11],
          [0.36, 10.7, 12],
          [1, 10.6, 12],
        ],
        ink,
      );
      // the map's glutes are always there, slightly smaller, in the shorts' ink until trained
      if (lit)
        oval(
          at(at(at(J, waist, 10), F, -5), side, -0.6),
          at(leg(0.38, -5.4), side, -0.6),
          9.2,
          target('glutes', ink),
          9.6,
        );
      else if (muscle === 'glutes')
        oval(at(at(at(J, waist, 10), F, -7), side, 1.5), at(leg(0.38, -7), side, 1.5), 10.4, paint('glutes'), 9.6);
      sphere(K, 5.9, clay);
      loft(
        K,
        A,
        [
          [0, 5.7],
          [0.24, 6.4],
          [0.43, 5.9],
          [0.74, 3.8],
          [1, 3.7],
        ],
        skin,
      );
      oval(at(mix(K, A, 0.06), front, -2), at(mix(K, A, 0.79), front, -2.4), 6.5, paint('calves'), 6.1);
      const sole = unit(cross(X, T)),
        foot = (t: number, z: number) => at(at(A, T, t), sole, z);
      tube(at(A, shin, -7), A, 4.1, clay);
      loft(
        foot(-6, 1),
        foot(19, 4),
        [
          [0, 0.001, 0.001],
          [0.01, 3.6, 4],
          [0.15, 5, 7],
          [0.38, 5, 6],
          [0.75, 5.7, 4],
          [0.94, 5, 3],
          [0.99, 3, 2],
          [1, 0.001, 0.001],
        ],
        ink,
      );
      tube(foot(-6, 7), foot(19, 7), 5.6, clay, 1.45, X, true);
      tube(foot(-5, 8.6), foot(18, 8.6), 5.4, rubber, 0.55, X, true);
    }
  }
  return {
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
    cloth,
    trim,
    pad,
    frame,
    steel,
    rubber,
    wire,
    seam,
    renderer,
    athlete,
    litColor,
  };
})();
