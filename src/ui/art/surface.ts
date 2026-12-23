/* The one off-screen WebGL canvas behind the body map and every medal: they draw into it in turn and copy the picture
   into their own 2D canvas, so a sheet full of them costs one context (iOS allows few). */
import {screenOrSheetMoving} from '../../lib/motion.ts';

export interface ArtSurface {
  gl: WebGLRenderingContext;
  /** Compiles and links without blocking where the browser can; null when it fails (the reason is logged).
      `attributes` get the locations 0, 1, 2... */
  link(vertexSource: string, fragmentSource: string, attributes: string[]): Promise<WebGLProgram | null>;
  /** Makes room for a width x height picture (it only grows) and points the viewport at it, cleared. */
  begin(width: number, height: number): void;
  /** Copies the picture just drawn over all of `target`. */
  copyTo(target: CanvasRenderingContext2D): void;
}

let surface: ArtSurface | null | undefined;
let views = 0;
const redraws = new Set<() => void>();

function createSurface(): ArtSurface | null {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const gl = canvas.getContext('webgl', {antialias: true, alpha: true, depth: true, premultipliedAlpha: true});
  if (!gl) return null;
  const parallel = gl.getExtension('KHR_parallel_shader_compile') as {COMPLETION_STATUS_KHR: number} | null;
  // iOS drops contexts of a hidden app: what was drawn stays on the 2D canvases; views draw anew once it is back
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => {
    surface = undefined;
    for (const redraw of redraws) redraw();
  });
  let width = 0,
    height = 0;
  return {
    gl,
    async link(vertexSource, fragmentSource, attributes) {
      const program = gl.createProgram();
      const stages = (
        [
          [gl.VERTEX_SHADER, vertexSource],
          [gl.FRAGMENT_SHADER, fragmentSource],
        ] as const
      ).map(([type, source]) => {
        const stage = gl.createShader(type);
        if (!stage) return null;
        gl.shaderSource(stage, source);
        gl.compileShader(stage);
        gl.attachShader(program, stage);
        return stage;
      });
      attributes.forEach((name, location) => gl.bindAttribLocation(program, location, name));
      gl.linkProgram(program);
      while (parallel && !gl.isContextLost() && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR))
        await new Promise((resolve) => setTimeout(resolve, 8));
      const linked = !!gl.getProgramParameter(program, gl.LINK_STATUS);
      if (!linked && !gl.isContextLost())
        console.warn(
          'Art program failed to link',
          gl.getProgramInfoLog(program),
          ...stages.map((stage) => stage && gl.getShaderInfoLog(stage)),
        );
      for (const stage of stages) if (stage) gl.deleteShader(stage);
      return linked ? program : null;
    },
    begin(w, h) {
      width = w;
      height = h;
      if (canvas.width < w) canvas.width = w;
      if (canvas.height < h) canvas.height = h;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    },
    copyTo(target) {
      const {width: w, height: h} = target.canvas;
      target.imageSmoothingQuality = 'high';
      target.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, w, h);
    },
  };
}

/** The shared surface, or null without WebGL (or while its context is lost). */
export function artSurface(): ArtSurface | null {
  surface ??= createSurface();
  return surface && !surface.gl.isContextLost() ? surface : null;
}
/** Keeps the surface for a view on the page; `redraw` runs when a lost context is back. Returns the release: with no
    view left the picture's memory is freed (the context and its programs stay, so the next view opens at once). */
export function holdArtSurface(redraw: () => void): () => void {
  redraws.add(redraw);
  views++;
  return () => {
    if (!redraws.delete(redraw) || --views) return;
    const canvas = surface?.gl.canvas;
    if (canvas) canvas.width = canvas.height = 1;
  };
}
/** The next frame in which neither the screen nor a sheet moves: loading and first drawings wait for it. */
export async function stillFrame() {
  do await new Promise(requestAnimationFrame);
  while (screenOrSheetMoving());
}
/** A value built once per context (programs, buffers): a restored context builds it again. */
export function perSurface<Value>(build: (surface: ArtSurface) => Value): (surface: ArtSurface) => Value {
  const built = new WeakMap<ArtSurface, Value>();
  return (surface) => {
    let value = built.get(surface);
    if (value === undefined) built.set(surface, (value = build(surface)));
    return value;
  };
}
