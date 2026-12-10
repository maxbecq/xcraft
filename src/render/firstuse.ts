import { Mesh, type Object3D, type Texture, type WebGLRenderer } from 'three';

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
