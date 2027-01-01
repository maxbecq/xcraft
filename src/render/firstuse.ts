import { Mesh, type Object3D, type Texture, TextureSource, type WebGLRenderer } from 'three';

/**
 * What a shader program or a picture costs the first time it is drawn, paid ahead (the match's warm-up, the portraits'),
 * a slice at a time: each program's uniforms asked for one by one, each answer awaited, and each picture sent to the
 * graphics chip, all held the first draw up (mesures iPhone 10/12, render/prewarm.ts).
 */

/** A shader program as three keeps it (renderer.info.programs): `program` gone once it is freed. */
export interface Program {
  program?: unknown;
  isReady(): boolean;
  getUniforms(): unknown;
  getAttributes(): unknown;
}

/** The renderer's programs not in `known`. */
export const programsSince = (renderer: WebGLRenderer, known: Set<unknown>): Program[] => (renderer.info.programs ?? []).filter((p) => !known.has(p)) as unknown as Program[];

/** A program's first use: its uniforms and attributes asked for one by one, each answer awaited (what a first draw
 * with it would pay). */
export function useOnce(p: Program): void {
  if (!p.program) return;
  p.getUniforms();
  p.getAttributes();
}

/**
 * A program's two sources let go once it is linked: three deletes them but leaves them fastened to the program, so the
 * browser kept their text and its own compiled copy for as long as the program lives, which is the whole match
 * (post.ts keepPrograms): 950 programs, 50 to 60 MB on a phone with four camps (backlog 646). three deletes them at the
 * program's first use, its errors read by then.
 */
export function freeSources(gl: WebGLRenderingContext | WebGL2RenderingContext): void {
  const owner = new WeakMap<WebGLShader, WebGLProgram>();
  const linked = new WeakSet<WebGLProgram>(); // (one deleted before the link is still needed by it)
  const link = gl.linkProgram.bind(gl);
  const attach = gl.attachShader.bind(gl);
  const free = gl.deleteShader.bind(gl);
  gl.attachShader = (program, shader) => void (owner.set(shader, program), attach(program, shader));
  gl.linkProgram = (program) => void (linked.add(program), link(program));
  gl.deleteShader = (shader) => {
    const program = shader && owner.get(shader);
    if (program && linked.has(program)) {
      owner.delete(shader);
      gl.shaderSource(shader, ''); // three still holds the shader itself
      gl.detachShader(program, shader);
    }
    free(shader);
  };
}

/** Runs `steps` one after the other, the page let breathe (a task of its own) every SLICE_MS: the loading bar is drawn
 * meanwhile. `done(i)` after each break; stops when `stop` says so. */
export async function sliced<T>(items: Iterable<T>, step: (x: T) => void, stop?: () => boolean, done?: (i: number) => void): Promise<void> {
  let t = performance.now();
  let i = 0;
  for (const x of items) {
    if (stop?.()) return;
    step(x);
    i++;
    if (performance.now() - t < SLICE_MS) continue;
    done?.(i);
    await new Promise((r) => setTimeout(r));
    t = performance.now();
  }
}
const SLICE_MS = 50;

/** Every picture the meshes under `root` wear (hidden ones too). */
export function picturesOf(root: Object3D): Texture[] {
  const found = new Set<Texture>();
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    for (const mat of [o.material].flat()) for (const v of Object.values(mat)) if ((v as Texture | null)?.isTexture && (v as Texture).image) found.add(v as Texture);
  });
  return [...found];
}

/** A picture three would send whole: an image, a canvas or a bitmap (not a render target's, a data texture's). */
const sent = (v: unknown): v is Texture => {
  const im = (v as Texture | null)?.isTexture ? (v as Texture).image : undefined;
  return !!im && ((typeof HTMLImageElement !== 'undefined' && im instanceof HTMLImageElement) || (typeof HTMLCanvasElement !== 'undefined' && im instanceof HTMLCanvasElement) || (typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap));
};
let blank: TextureSource<HTMLCanvasElement> | null = null;
const standIns = new WeakMap<Texture, Texture>();
const isStandIn = new WeakSet<Texture>();
/** A picture's stand-in: the same in everything a program is made of (its kind, channel, colour space, a big colour
 * picture read as plain bytes: gltf.ts quick), its pixels one blank pixel. */
function standIn(t: Texture): Texture {
  let s = standIns.get(t);
  if (s) return s;
  if (!blank) {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    blank = new TextureSource(c);
    blank.needsUpdate = true; // sent once (three sends nothing of a version 0)
  }
  s = t.clone();
  s.source = blank;
  const video = t as Texture & { isVideoTexture?: boolean };
  if (video.isVideoTexture) Object.assign(s, { isVideoTexture: true, update: () => {} });
  standIns.set(t, s);
  isStandIn.add(s);
  return s;
}

/** A picture of a material, and its stand-in. */
export type Swap = [Record<string, unknown>, string, Texture, Texture];

/** The pictures of `root`'s meshes, each with its stand-in (see withoutPictures). */
export function pictureSwaps(root: Object3D): Swap[] {
  const swaps: Swap[] = [];
  const seen = new Set<unknown>();
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    for (const mat of [o.material].flat() as unknown as Record<string, unknown>[]) {
      if (seen.has(mat)) continue;
      seen.add(mat);
      for (const [k, v] of Object.entries(mat)) if (sent(v) && !isStandIn.has(v)) swaps.push([mat, k, v, standIn(v)]);
    }
  });
  return swaps;
}

/**
 * `body` run with the pictures of `root`'s meshes (or the swaps pictureSwaps found) swapped for stand-ins of one
 * pixel: the same programs made and used, nothing of the pictures sent to the graphics chip. Phones below haute, the
 * warm-up in play (prewarm.ts LateWarm): it sent every type of every side, whether it would show or not (point 434,
 * 0.9.287: a four-player Sanctuaire on an iPhone killed for want of memory, 288 MB of pictures on the graphics chip);
 * a type sends its own on its first show. The pictures are back once `body` is done: the materials are the views'.
 */
export function withoutPictures<T>(root: Object3D | Swap[], body: () => T): T {
  const swaps = Array.isArray(root) ? root : pictureSwaps(root);
  for (const [mat, k, , s] of swaps) mat[k] = s;
  try {
    return body();
  } finally {
    for (const [mat, k, t] of swaps) mat[k] = t;
  }
}
