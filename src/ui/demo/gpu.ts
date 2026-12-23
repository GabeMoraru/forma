/* One lazily allocated WebGL surface for the exercise sheet. Reuse its buffers
   across exercises. The 2D layer composites the result with labels and guides.
   Lighting runs per pixel: hemisphere ambient, a wrapped key light, specular on
   metal, a violet rim (mint on the target muscle) and depth-aware contact shading
   from a depth pass. Positions are screen px (y down) with depth
   growing toward the viewer; normals use the same frame. */
/** A projected vertex for the CPU rasterizer: screen x, y and depth, then diffuse light and specular (0-255). */
export type ShadedPoint = ArrayLike<number>;
/** How a surface reflects light: clay (skin, plastic), metal, matte (cloth, pads), hot (the target muscle). */
export const FINISH = {clay: 0, metal: 1, matte: 2, hot: 3} as const;
/** the part of a finish value above FINISH.hot that carries a surface's heat (0-1 of it) */
export const HEAT_RANGE = 0.9;
/** Turns the mesh on the GPU: about `pivot`, by a column-major 3x3 matrix (scale included), to `origin`. */
export interface Turntable {
  matrix: number[];
  pivot: number[];
  origin: number[];
  /** false: the GPU's buffers already hold this mesh */
  uploadMesh: boolean;
}
const UNTURNED: Turntable = {
  matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  pivot: [0, 0, 0],
  origin: [0, 0, 0],
  uploadMesh: true,
};
export interface StudioSurface {
  start(width: number, height: number): void;
  /** Adds a vertex (screen position, screen-frame normal, 0xRRGGBB, finish) and returns its index.
      `finish`: a Finish, or FINISH.hot + up to HEAT_RANGE for a hot surface with a heat of its own. */
  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, color: number, finish: number): number;
  /** Joins two rings of `count` vertices that start at the given indices into a closed band of triangles. */
  band(previous: number, next: number, count: number): void;
  /** Draws everything added since start into ctx. reach = contact-shading distance in px, effort 0-1. */
  finish(ctx: CanvasRenderingContext2D, reach: number, effort: number, turntable?: Turntable): void;
  /** Counts start() calls: a mesh kept across frames is stale once another view has started one. */
  meshSerial(): number;
  gl: WebGLRenderingContext;
}
const highp = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;
const depthVertex = `
attribute vec3 position;
uniform vec2 scale;
uniform mat3 turn;
uniform vec3 pivot, origin;
varying float depth;
void main(){
  vec3 at=turn*(position-pivot)+origin;
  depth=at.z/10000.;
  gl_Position=vec4(at.xy*scale+vec2(-1.,1.),(5000.-at.z)/5000.,1.);
}`;
// Packs depth into 24 bits of colour so the main pass can compare neighbours.
const depthFragment = `${highp}
varying float depth;
void main(){
  vec3 e=fract(depth*vec3(1.,255.,65025.));
  e-=e.yzz*vec3(1./255.,1./255.,0.);
  gl_FragColor=vec4(e,1.);
}`;
const mainVertex = `
attribute vec3 position, normal;
attribute vec2 paint;
uniform vec2 scale;
uniform mat3 turn;
uniform vec3 pivot, origin;
varying vec3 vNormal, vColor;
varying float vDepth, vFinish;
void main(){
  vec3 at=turn*(position-pivot)+origin;
  vNormal=turn*normal;
  float c=paint.x;
  vColor=vec3(floor(c/65536.),mod(floor(c/256.),256.),mod(c,256.))/255.;
  vFinish=paint.y;
  vDepth=at.z;
  gl_Position=vec4(at.xy*scale+vec2(-1.,1.),(5000.-at.z)/5000.,1.);
}`;
const mainFragment = `${highp}
varying vec3 vNormal, vColor;
varying float vDepth, vFinish;
uniform sampler2D depthMap;
uniform vec2 texel;
uniform float reach, effort;
float occlude(vec2 offset){
  vec4 c=texture2D(depthMap,gl_FragCoord.xy*texel+offset*texel);
  float t=(dot(c.rgb,vec3(1.,1./255.,1./65025.))*10000.-vDepth)/reach;
  return t>1.6&&t<19.?min(1.,min((t-1.6)*.65,(19.-t)*.1)):0.;
}
void main(){
  vec3 n=normalize(vNormal);
  // Screen frame: +x right, +y down, +z toward the viewer.
  vec3 key=normalize(vec3(-.4,-.55,.73));
  float metal=float(vFinish>.5&&vFinish<1.5),
    matte=float(vFinish>1.5&&vFinish<2.5),
    hot=float(vFinish>2.5), heat=hot*max(effort,(vFinish-3.)/${HEAT_RANGE.toFixed(1)});
  float wrap=clamp((dot(n,key)+.3)/1.3,0.,1.);
  float sky=.5-.5*n.y;
  vec3 ambient=mix(vec3(.19,.18,.25),vec3(.33,.34,.4),sky);
  vec3 sun=vec3(1.,.97,.93);
  vec3 c=vColor*(ambient+sun*wrap*(.78-.1*matte));
  // A soft fill from the right keeps the shadow side readable.
  c+=vColor*vec3(.07,.09,.13)*max(0.,dot(n,normalize(vec3(.75,-.1,.55))));
  float h=max(0.,dot(n,normalize(key+vec3(0.,0.,1.))));
  c+=sun*(metal*(.85*pow(h,46.)+.18*pow(h,6.))+(1.-metal)*(1.-matte)*.1*pow(h,18.));
  float rim=pow(1.-abs(n.z),4.);
  c+=mix(vec3(.74,.67,1.),vec3(.47,.88,.76),hot)*rim*(.16+.2*hot-.06*matte);
  c+=hot*vColor*(.08+.2*heat);
  vec2 x=vec2(reach,0.),y=vec2(0.,-reach);
  float shade=occlude(x)+occlude(-x)+occlude(y)+occlude(-y)+occlude(x+y)+occlude(-x-y)+occlude(x-y)+occlude(y-x);
  gl_FragColor=vec4(c*(1.-.068*shade)+vec3(0.,0.,.012*shade),1.);
}`;
/** The shared surface for a slot (0: large views, 1: the grip close-up, 2: thumbnails), or null without WebGL. */
export const studioGPU = ((): ((slot?: number) => StudioSurface | null) => {
  const shared: (StudioSurface | null | undefined)[] = [];
  // a canvas whose context was lost while starting stays referenced so its webglcontextrestored can retry
  const waitingForRestore: (HTMLCanvasElement | undefined)[] = [];
  function create(slot: number): StudioSurface | null {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl', {antialias: true, alpha: true, depth: true});
    if (!context) return null;
    const gl = context;
    const wideIndices = !!gl.getExtension('OES_element_index_uint');
    canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => {
      shared[slot] = undefined;
      waitingForRestore[slot] = undefined;
    });
    function program(vertexSource: string, fragmentSource: string) {
      const linked = gl.createProgram();
      for (const [type, source] of [
        [gl.VERTEX_SHADER, vertexSource],
        [gl.FRAGMENT_SHADER, fragmentSource],
      ] as const) {
        const stage = gl.createShader(type);
        if (!stage) return null;
        gl.shaderSource(stage, source);
        gl.compileShader(stage);
        if (!gl.getShaderParameter(stage, gl.COMPILE_STATUS) && !gl.isContextLost())
          console.warn('Studio shader failed to compile', gl.getShaderInfoLog(stage));
        gl.attachShader(linked, stage);
        gl.deleteShader(stage);
      }
      gl.linkProgram(linked);
      if (!gl.getProgramParameter(linked, gl.LINK_STATUS)) {
        if (!gl.isContextLost()) console.warn('Studio program failed to link', gl.getProgramInfoLog(linked));
        return null;
      }
      return linked;
    }
    const shadedOrNull = program(mainVertex, mainFragment),
      depthOrNull = program(depthVertex, depthFragment);
    if (!shadedOrNull || !depthOrNull) {
      if (gl.isContextLost()) waitingForRestore[slot] = canvas;
      return null;
    }
    const shaded = shadedOrNull,
      depthOnly = depthOrNull;
    const uniform = (p: WebGLProgram, name: string) => gl.getUniformLocation(p, name);
    const turntableUniforms = (p: WebGLProgram) => ({
      turn: uniform(p, 'turn'),
      pivot: uniform(p, 'pivot'),
      origin: uniform(p, 'origin'),
    });
    const u = {
      scale: uniform(shaded, 'scale'),
      depthScale: uniform(depthOnly, 'scale'),
      texel: uniform(shaded, 'texel'),
      reach: uniform(shaded, 'reach'),
      effort: uniform(shaded, 'effort'),
      depthMap: uniform(shaded, 'depthMap'),
      depthTurntable: turntableUniforms(depthOnly),
      shadedTurntable: turntableUniforms(shaded),
    };
    const stride = 8;
    const vertices = gl.createBuffer(),
      indices = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    // Both programs read position from the same buffer layout.
    function attributes(p: WebGLProgram, layout: [string, number, number][]) {
      for (const [name, length, offset] of layout) {
        const id = gl.getAttribLocation(p, name);
        if (id < 0) continue;
        gl.enableVertexAttribArray(id);
        gl.vertexAttribPointer(id, length, gl.FLOAT, false, 4 * stride, 4 * offset);
      }
    }
    const layout: [string, number, number][] = [
      ['position', 3, 0],
      ['normal', 3, 3],
      ['paint', 2, 6],
    ];
    // Depth target for contact shading.
    const depthTexture = gl.createTexture(),
      depthBuffer = gl.createRenderbuffer(),
      target = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, depthTexture);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
      [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    let data = new Float32Array(stride * 32768),
      order: Uint32Array | Uint16Array = wideIndices ? new Uint32Array(196608) : new Uint16Array(196608),
      count = 0,
      offset = 0,
      meshesStarted = 0,
      width = 0,
      height = 0,
      // a new canvas is already 300×150, so its size says nothing about the depth target: track what was allocated
      allocatedWidth = 0,
      allocatedHeight = 0;
    gl.enable(gl.SCISSOR_TEST);
    // The surface only grows: views of different sizes draw into its top-left corner, so
    // switching between them never reallocates.
    function start(w: number, h: number) {
      width = w;
      height = h;
      if (w > allocatedWidth || h > allocatedHeight) {
        canvas.width = allocatedWidth = Math.max(w, allocatedWidth);
        canvas.height = allocatedHeight = Math.max(h, allocatedHeight);
        const {width: cw, height: ch} = canvas;
        gl.bindTexture(gl.TEXTURE_2D, depthTexture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cw, ch, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindRenderbuffer(gl.RENDERBUFFER, depthBuffer);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, cw, ch);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, depthTexture, 0);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthBuffer);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      count = 0;
      offset = 0;
      meshesStarted++;
    }
    function vertex(
      x: number,
      y: number,
      z: number,
      nx: number,
      ny: number,
      nz: number,
      color: number,
      finish: number,
    ) {
      if (offset + stride > data.length) {
        const next = new Float32Array(data.length * 2);
        next.set(data);
        data = next;
      }
      data[offset++] = x;
      data[offset++] = y;
      data[offset++] = z;
      data[offset++] = nx;
      data[offset++] = ny;
      data[offset++] = nz;
      data[offset++] = color;
      data[offset++] = finish;
      return offset / stride - 1;
    }
    function band(previous: number, next: number, ring: number) {
      if (count + 6 * ring > order.length) {
        const grown = wideIndices ? new Uint32Array(order.length * 2) : new Uint16Array(order.length * 2);
        grown.set(order);
        order = grown;
      }
      // shortcut: without OES_element_index_uint, vertices past 65535 are skipped; every current phone has it.
      if (!wideIndices && next + ring > 65535) return;
      for (let k = 0; k < ring; k++) {
        const j = k + 1 === ring ? 0 : k + 1;
        order[count++] = previous + k;
        order[count++] = next + k;
        order[count++] = next + j;
        order[count++] = previous + k;
        order[count++] = next + j;
        order[count++] = previous + j;
      }
    }
    function place(uniforms: ReturnType<typeof turntableUniforms>, {matrix, pivot, origin}: Turntable) {
      gl.uniformMatrix3fv(uniforms.turn, false, matrix);
      gl.uniform3fv(uniforms.pivot, pivot);
      gl.uniform3fv(uniforms.origin, origin);
    }
    function draw(p: WebGLProgram) {
      gl.useProgram(p);
      attributes(p, layout);
      gl.drawElements(gl.TRIANGLES, count, wideIndices ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
    }
    function finish(ctx: CanvasRenderingContext2D, reach: number, effort: number, turntable = UNTURNED) {
      gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
      if (turntable.uploadMesh) gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, offset), gl.STREAM_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
      if (turntable.uploadMesh) gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order.subarray(0, count), gl.STREAM_DRAW);
      // GL counts rows from the bottom: the top-left corner starts at canvas.height - height.
      const bottom = canvas.height - height;
      gl.viewport(0, bottom, width, height);
      gl.scissor(0, bottom, width, height);
      // Pass 1: depth into the target.
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(depthOnly);
      gl.uniform2f(u.depthScale, 2 / width, -2 / height);
      place(u.depthTurntable, turntable);
      draw(depthOnly);
      // Pass 2: lit surfaces, sampling the depth pass for contact shading.
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(shaded);
      gl.uniform2f(u.scale, 2 / width, -2 / height);
      gl.uniform2f(u.texel, 1 / canvas.width, 1 / canvas.height);
      gl.uniform1f(u.reach, Math.max(1, reach));
      gl.uniform1f(u.effort, effort);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, depthTexture);
      gl.uniform1i(u.depthMap, 0);
      place(u.shadedTurntable, turntable);
      draw(shaded);
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(canvas, 0, 0, width, height, 0, 0, width, height);
    }
    return {start, vertex, band, finish, gl, meshSerial: () => meshesStarted};
  }
  return (slot = 0) => {
    if (shared[slot] === undefined) {
      try {
        shared[slot] = create(slot);
      } catch {
        shared[slot] = null;
      }
    }
    const surface = shared[slot];
    return surface && !surface.gl.isContextLost() ? surface : null;
  };
})();
