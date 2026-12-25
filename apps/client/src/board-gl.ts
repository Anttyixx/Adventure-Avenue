/**
 * The board's still layer, drawn by the graphics card (WebGL 2): the grass, the river, the foliage
 * and the board picture. It sits on its own canvas under the one with everything that moves
 * (`BoardView.ctx`), so:
 * - while the camera stands still, nothing here is drawn at all;
 * - while it moves, the pictures already on the card are only put somewhere else;
 * - when a square changes (a shop is bought), only the patch of board around it is painted again.
 *
 * The board picture is painted with the ordinary canvas code (`paint`, from board.ts) into square
 * patches, which are handed to the card once. Devices without a usable WebGL 2 get null from
 * `createBoardGL` and draw everything on the one canvas (`BoardView.drawBackdrop`).
 */
import type { GameState } from '@aa/engine';
import { FOLIAGE_KEYS, piecesIn, RIVER, sceneFor, type Scene } from './foliage';
import { propCanvas } from './props';

/** How the world sits on the canvas: pixel = world * z + (x, y). */
export interface GLView {
  z: number;
  x: number;
  y: number;
}

/** Paints the board picture around a world box; false when nothing of the board is in there. */
export type PatchPainter = (
  ctx: CanvasRenderingContext2D,
  scale: number,
  left: number,
  top: number,
  size: number,
) => boolean;

/** World units per patch: small enough that one shop's change is quick, big enough to be few. */
const PATCH = 256;
/** Extra pixels painted around each patch, so neighbors blend into each other without a seam. */
const GUTTER = 8;
/** The smallest copy of a patch used far out: the gutter is one pixel wide there. */
const PATCH_LOD = 3;
/** Milliseconds a frame may spend painting patches that can wait (a sharper picture). */
const BUDGET_MS = 4;
/** Foliage pictures share one stack of layers this big. */
const LAYER = 256;
/** Picks a slightly sharper copy than the default when shrinking, as the canvas did. */
const SHARPEN = '-0.5';
/** World units between the river mesh's rows. */
const RIVER_STEP = 20;

interface Patch {
  x: number;
  y: number;
  /** Null: nothing of the board in this patch. */
  tex: WebGLTexture | null;
  /** Pixels per world unit it was painted at (0: never). */
  scale: number;
  /** Must be painted again: its look changed. */
  stale: boolean;
}

const PATCH_VS = `#version 300 es
in vec2 q;
uniform vec4 box; // in clip space: left, top, width, height
uniform vec2 uv; // the gutter's share, and the patch's
out vec2 t;
void main() {
  t = uv.x + q * uv.y;
  gl_Position = vec4(box.xy + q * box.zw, 0.0, 1.0);
}`;
const PATCH_FS = `#version 300 es
precision mediump float;
in highp vec2 t;
uniform sampler2D img;
out vec4 c;
void main() { c = texture(img, t, ${SHARPEN}); }`;

const PLANT_VS = `#version 300 es
in vec2 q;
in vec4 at; // middle x, top y, width, height (world)
in float layer;
uniform vec3 view;
uniform vec2 px;
uniform float least;
out vec3 t;
void main() {
  // Too small to see far out: folded into a point, which draws nothing.
  float on = step(least, at.z * view.x);
  vec2 p = (at.xy + (q - vec2(0.5, 0.0)) * at.zw * on) * view.x + view.yz;
  t = vec3(q, layer);
  gl_Position = vec4(p / px * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;
const PLANT_FS = `#version 300 es
precision mediump float;
precision mediump sampler2DArray;
in highp vec3 t;
uniform sampler2DArray img;
out vec4 c;
void main() { c = texture(img, t, ${SHARPEN}); }`;

const RIVER_VS = `#version 300 es
in vec2 pos;
in vec3 one; // sideways distance from the middle, how steep, length along the river
in vec2 two; // the second row of ripples: sideways distance, length along
uniform vec3 view;
uniform vec2 px;
out vec3 a;
out vec2 b;
void main() {
  a = one;
  b = two;
  gl_Position = vec4((pos * view.x + view.yz) / px * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;
const RIVER_FS = `#version 300 es
precision highp float;
in vec3 a;
in vec2 b;
uniform float z;
uniform vec3 bank;
uniform vec3 water;
out vec4 c;
// How much of this pixel lies within r of something d away (world units).
float inside(float d, float r) { return clamp((r - d) * z + 0.5, 0.0, 1.0); }
// Distance to a rounded dash: on for the first units of every period.
float dash(float side, float along, float on, float period) {
  float s = mod(along, period);
  float past = s <= on ? 0.0 : min(s - on, period - s);
  return length(vec2(side, past));
}
void main() {
  float d = abs(a.x * a.y);
  float edge = inside(d, ${(RIVER.width / 2 + RIVER.bank).toFixed(1)});
  vec3 col = mix(bank, water, inside(d, ${(RIVER.width / 2).toFixed(1)}));
  float shine = inside(dash((a.x + 11.0) * a.y, a.z, 18.0, 88.0), 2.0);
  col = mix(col, vec3(1.0), shine * ${RIVER.shine});
  shine = inside(dash(b.x * a.y, b.y, 12.0, 102.0), 2.0);
  col = mix(col, vec3(1.0), shine * ${RIVER.shine});
  c = vec4(col * edge, edge);
}`;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** Some browsers offer WebGL worked out by the processor, which is far slower than plain canvas. */
function imitated(gl: WebGL2RenderingContext) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

/** Null when the device has no WebGL 2, or only a slow imitation of it without a graphics card. */
export function createBoardGL(canvas: HTMLCanvasElement, grass: string, force = false): BoardGL | null {
  try {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      failIfMajorPerformanceCaveat: !force,
    });
    if (!gl || gl.isContextLost() || (!force && imitated(gl))) return null;
    return new BoardGL(gl, grass);
  } catch {
    return null;
  }
}

export class BoardGL {
  private patches: Patch[] = [];
  private scale = 0;
  private paint: PatchPainter = () => false;
  private scratch = document.createElement('canvas');
  private pen = this.scratch.getContext('2d')!;
  private shown: GLView | null = null;
  private dirty = true;

  private patchProg: Prog;
  private plantProg: Prog;
  private riverProg: Prog;
  private plantVao: WebGLVertexArrayObject;
  private plantBuf: WebGLBuffer;
  private plantCount = 0;
  private layers: WebGLTexture | null = null;
  private riverVao: WebGLVertexArrayObject;
  private riverBuf: WebGLBuffer;
  private riverCount = 0;
  /** The scenery pieces on the card: for which board, and which chunks. */
  private plantsFor: { scene: Scene; key: string } | null = null;
  private riverFor: { scene: Scene; top: number; bottom: number } | null = null;

  constructor(
    private gl: WebGL2RenderingContext,
    grass: string,
  ) {
    this.patchProg = program(gl, PATCH_VS, PATCH_FS);
    this.plantProg = program(gl, PLANT_VS, PLANT_FS);
    this.riverProg = program(gl, RIVER_VS, RIVER_FS);
    const [r, g, b] = rgb(grass);
    gl.clearColor(r, g, b, 1);
    gl.enable(gl.BLEND);
    // Every picture is handed over with its colors already multiplied by their opacity.
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

    const quad = gl.createBuffer()!;
    const corners = (prog: Prog) => {
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      attrib(gl, prog, 'q', 2, 8, 0);
      return vao;
    };
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    this.quadVao = corners(this.patchProg);

    this.plantVao = corners(this.plantProg);
    this.plantBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.plantBuf);
    attrib(gl, this.plantProg, 'at', 4, 20, 0, 1);
    attrib(gl, this.plantProg, 'layer', 1, 20, 16, 1);

    this.riverVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.riverVao);
    this.riverBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.riverBuf);
    attrib(gl, this.riverProg, 'pos', 2, 28, 0);
    attrib(gl, this.riverProg, 'one', 3, 28, 8);
    attrib(gl, this.riverProg, 'two', 2, 28, 20);
    gl.bindVertexArray(null);

    gl.useProgram(this.riverProg.id);
    gl.uniform3fv(this.riverProg.at('bank'), rgb(RIVER.bankColor));
    gl.uniform3fv(this.riverProg.at('water'), rgb(RIVER.waterColor));
  }
  private quadVao: WebGLVertexArrayObject;

  /**
   * The whole board picture must be painted again, at `scale` pixels per world unit. What is on
   * the card stays up until each patch's new version is ready, so there is never a pause for it.
   */
  repaintAll(width: number, height: number, scale: number, paint: PatchPainter) {
    this.paint = paint;
    this.scale = scale;
    const cols = Math.ceil(width / PATCH),
      rows = Math.ceil(height / PATCH);
    const last = this.patches[this.patches.length - 1];
    if (!last || last.x !== (cols - 1) * PATCH || last.y !== (rows - 1) * PATCH) {
      for (const p of this.patches) this.gl.deleteTexture(p.tex);
      this.patches = [];
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++)
          this.patches.push({ x: x * PATCH, y: y * PATCH, tex: null, scale: 0, stale: true });
    }
    for (const p of this.patches) p.stale = true;
  }

  /** These squares look different now: `reach` is how far a square's drawing goes from its middle. */
  repaintAround(points: { x: number; y: number }[], reach: number) {
    for (const p of this.patches)
      p.stale ||= points.some(
        (c) =>
          c.x + reach > p.x && c.x - reach < p.x + PATCH && c.y + reach > p.y && c.y - reach < p.y + PATCH,
      );
  }

  /** The foliage pictures changed (one arrived late): hand them over again. */
  reloadPictures() {
    if (this.layers) this.gl.deleteTexture(this.layers);
    this.layers = null;
    this.dirty = true;
  }

  /** Patches still wait for a newer version: keep the frames coming. */
  get pending() {
    return this.patches.some((p) => p.stale);
  }

  /** The canvas was resized, which wipes it. */
  resized() {
    this.dirty = true;
  }

  /**
   * Draw the layer if anything about it changed. `finish`: paint every patch in view now, however
   * long it takes (the last frame before the board freezes).
   */
  draw(G: GameState, portals: { x: number; y: number }[], view: GLView, finish = false) {
    const { gl } = this;
    const { width, height } = gl.canvas;
    const left = -view.x / view.z,
      top = -view.y / view.z,
      right = left + width / view.z,
      bottom = top + height / view.z;
    this.refresh(left, top, right, bottom, finish);
    // The camera's last creep towards its target (under a five-hundredth of a pixel) can't be seen.
    const s = this.shown;
    const k = s ? s.z / view.z : 0;
    const dx = s ? s.x - view.x * k : 0,
      dy = s ? s.y - view.y * k : 0;
    if (
      s &&
      !this.dirty &&
      Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dx + width * (k - 1)), Math.abs(dy + height * (k - 1))) <
        0.002
    )
      return;
    this.dirty = false;
    this.shown = { ...view };

    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const scene = sceneFor(G, portals);
    this.drawRiver(scene, view, left, top, right, bottom);
    this.drawPlants(scene, view, left, top, right, bottom);

    gl.useProgram(this.patchProg.id);
    gl.bindVertexArray(this.quadVao);
    for (const p of this.patches) {
      if (!p.tex || p.x > right || p.y > bottom || p.x + PATCH < left || p.y + PATCH < top) continue;
      const side = PATCH * p.scale;
      gl.uniform4f(
        this.patchProg.at('box'),
        ((p.x * view.z + view.x) / width) * 2 - 1,
        1 - ((p.y * view.z + view.y) / height) * 2,
        ((PATCH * view.z) / width) * 2,
        ((-PATCH * view.z) / height) * 2,
      );
      gl.uniform2f(this.patchProg.at('uv'), GUTTER / (side + 2 * GUTTER), side / (side + 2 * GUTTER));
      gl.bindTexture(gl.TEXTURE_2D, p.tex);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.bindVertexArray(null);
  }

  /** Paint waiting patches: at once where something changed in view, otherwise a few each frame. */
  private refresh(left: number, top: number, right: number, bottom: number, finish: boolean) {
    const start = performance.now();
    const seen = (p: Patch) => p.x < right && p.y < bottom && p.x + PATCH > left && p.y + PATCH > top;
    const first = this.patches.every((p) => !p.scale);
    for (const wanted of [true, false])
      for (const p of this.patches) {
        if (!p.stale || seen(p) !== wanted) continue;
        // Only sharper (or a font arrived): the old version will do for a few more frames.
        const canWait = !first && !(wanted && (finish || !p.scale));
        if (canWait && performance.now() - start > BUDGET_MS) return;
        this.paintPatch(p);
      }
  }

  private paintPatch(p: Patch) {
    const { gl, scratch, pen, scale } = this;
    p.stale = false;
    p.scale = scale;
    this.dirty = true;
    const side = PATCH * scale + 2 * GUTTER;
    if (scratch.width !== side) scratch.width = scratch.height = side;
    else {
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.clearRect(0, 0, side, side);
    }
    const g = GUTTER / scale;
    pen.save();
    pen.setTransform(scale, 0, 0, scale, GUTTER - p.x * scale, GUTTER - p.y * scale);
    const any = this.paint(pen, scale, p.x - g, p.y - g, PATCH + 2 * g);
    pen.restore();
    if (!any) {
      gl.deleteTexture(p.tex);
      p.tex = null;
      return;
    }
    p.tex ??= gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, p.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scratch);
    smooth(gl, gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, PATCH_LOD);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  private drawPlants(scene: Scene, view: GLView, left: number, top: number, right: number, bottom: number) {
    const { gl } = this;
    const { key, pieces } = piecesIn(scene, left, top, right, bottom);
    if (this.plantsFor?.scene !== scene || this.plantsFor.key !== key) {
      this.plantsFor = { scene, key };
      const all = pieces();
      const data = new Float32Array(all.length * 5);
      all.forEach((p, i) => {
        const img = propCanvas(p.key, '#808080');
        const tall = img ? (p.size * img.height) / img.width : 0;
        data.set([p.x, p.y - p.size / 2, p.size, tall, FOLIAGE_KEYS.indexOf(p.key)], i * 5);
      });
      gl.bindBuffer(gl.ARRAY_BUFFER, this.plantBuf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      this.plantCount = all.length;
    }
    if (!this.plantCount) return;
    this.layers ??= this.stackPictures();
    gl.useProgram(this.plantProg.id);
    this.place(this.plantProg, view);
    gl.uniform1f(this.plantProg.at('least'), scene.leastPixels);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.layers);
    gl.bindVertexArray(this.plantVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.plantCount);
  }

  private stackPictures() {
    const { gl } = this;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 9, gl.RGBA8, LAYER, LAYER, FOLIAGE_KEYS.length);
    const cv = Object.assign(document.createElement('canvas'), { width: LAYER, height: LAYER });
    const ctx = cv.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    FOLIAGE_KEYS.forEach((key, i) => {
      const img = propCanvas(key, '#808080');
      ctx.clearRect(0, 0, LAYER, LAYER);
      if (img) ctx.drawImage(img, 0, 0, LAYER, LAYER);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, LAYER, LAYER, 1, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    });
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    smooth(gl, gl.TEXTURE_2D_ARRAY);
    return tex;
  }

  private drawRiver(scene: Scene, view: GLView, left: number, top: number, right: number, bottom: number) {
    const river = scene.river;
    if (!river) return;
    const { gl } = this;
    if (Math.abs((left + right) / 2 - river.middle) > (right - left) / 2 + 250) return;
    const f = this.riverFor;
    if (f?.scene !== scene || top < f.top || bottom > f.bottom) {
      // A good way past the view, so the next one is a long pan away.
      const more = Math.max(800, bottom - top);
      const y0 = Math.floor((top - more) / RIVER_STEP) * RIVER_STEP;
      const y1 = bottom + more;
      this.riverFor = { scene, top: y0, bottom: y1 };
      const reach = RIVER.width / 2 + RIVER.bank + 30;
      const rows: number[] = [];
      for (let y = y0; y <= y1; y += RIVER_STEP) {
        const mid = river.x(y);
        const slope = river.x(y + 1) - river.x(y - 1);
        const steep = 1 / Math.hypot(1, slope / 2);
        const along = river.along(y);
        const mid2 = river.x(y - 35) + 9;
        const along2 = river.along(y - 35);
        for (const o of [-reach, reach]) rows.push(mid + o, y, o, steep, along, mid + o - mid2, along2);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.riverBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(rows), gl.STATIC_DRAW);
      this.riverCount = rows.length / 7;
    }
    gl.useProgram(this.riverProg.id);
    this.place(this.riverProg, view);
    gl.uniform1f(this.riverProg.at('z'), view.z);
    gl.bindVertexArray(this.riverVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.riverCount);
  }

  private place(prog: Prog, view: GLView) {
    const { gl } = this;
    gl.uniform3f(prog.at('view'), view.z, view.x, view.y);
    gl.uniform2f(prog.at('px'), gl.canvas.width, gl.canvas.height);
  }

  /** Give the memory back right away instead of whenever the browser gets to it. */
  destroy() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

interface Prog {
  id: WebGLProgram;
  at(name: string): WebGLUniformLocation | null;
}

function program(gl: WebGL2RenderingContext, vs: string, fs: string): Prog {
  const id = gl.createProgram()!;
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    gl.attachShader(id, sh);
  }
  gl.linkProgram(id);
  if (!gl.getProgramParameter(id, gl.LINK_STATUS))
    throw new Error(`board shader: ${gl.getProgramInfoLog(id) ?? 'failed'}`);
  const spots = new Map<string, WebGLUniformLocation | null>();
  return {
    id,
    at(name) {
      let spot = spots.get(name);
      if (spot === undefined) spots.set(name, (spot = gl.getUniformLocation(id, name)));
      return spot;
    },
  };
}

function attrib(
  gl: WebGL2RenderingContext,
  prog: Prog,
  name: string,
  size: number,
  stride: number,
  offset: number,
  divisor = 0,
) {
  const at = gl.getAttribLocation(prog.id, name);
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride, offset);
  if (divisor) gl.vertexAttribDivisor(at, divisor);
}

function smooth(gl: WebGL2RenderingContext, target: number) {
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}
