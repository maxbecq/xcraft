import { Box3, type Material, type Mesh, type Object3D, type ShaderMaterial, Vector3, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { owned } from './models';
import { ZShell } from './zshell';

/**
 * Trial (backlog 254, transition 09; the user 19/12, on track A: « ce n'est pas dans l'esprit Z d'avoir un bâtiment qui
 * "gonfle" par magie. Peut-être reprendre la métaphore du cocon utilisée pour les socles Z. D'abord l'invasion des
 * motifs de circuits imprimés. Puis des pans métalliques surgissent du sol pour se refermer sur le bâtiment. A la fin,
 * le cocon se rétracte dans le sol. Et le bâtiment définitif apparaît »): the Intelligence centrale become Intelligence
 * suprême over the sim's whole morph. Green circuit traces climb its shell from the ground; then the Z socles' steel egg
 * (zshell.ts), its plates splayed, comes up out of the ground round it and shuts over it, its LCD band filling; hidden
 * in it, the old building gives way to the new one; the egg sinks back into the ground, showing the Suprême, its traces
 * dying out. Behind the trial setting Z09_KEY ('A'), off by default.
 */
export const Z09_KEY = 'xcraft.essai.z09';

export function z09(): boolean {
  try {
    return localStorage.getItem(Z09_KEY) === 'A';
  } catch {
    return false;
  }
}

type U = { value: number };
export interface ZMorph {
  oldBody: Object3D;
  pivot: Object3D;
  shell: ZShell;
  lo: number;
  hi: number;
  base: { value: Vector3 };
  clock: U;
  /** The traces' front (world height) and how bright they are. */
  trace: U;
  glow: U;
  saved: [Mesh, Material | Material[]][];
  glows: [Object3D, boolean][];
}

const isOwn = (m: Material) => (m as ShaderMaterial).isShaderMaterial;

/** Green circuit-board traces lit on a model below the front: in each cell round it, a run across, a run up, or a pad. */
function traced(m: Material, z: ZMorph): Material {
  const c = owned(m.clone());
  const prev = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey.bind(m);
  c.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms, r: WebGLRenderer) => {
    prev(sh, r);
    Object.assign(sh.uniforms, { uZBase: z.base, uZClock: z.clock, uZTrace: z.trace, uZGlow: z.glow });
    sh.vertexShader = `varying vec3 vZW;\n${sh.vertexShader}`.replace('#include <project_vertex>', '#include <project_vertex>\n  vZW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = `uniform vec3 uZBase;\nuniform float uZClock;\nuniform float uZTrace;\nuniform float uZGlow;\nvarying vec3 vZW;
float zh(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
${sh.fragmentShader}`.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
  {
    vec2 d = vZW.xz - uZBase.xz;
    vec2 zp = vec2(atan(d.y, d.x) * max(length(d), 0.6), vZW.y - uZBase.y);
    vec2 zc = floor(zp / 0.3), zf = fract(zp / 0.3);
    float h = zh(zc);
    float tr = h < 0.38 ? step(abs(zf.y - 0.5), 0.09) : h < 0.72 ? step(abs(zf.x - 0.5), 0.09) : h < 0.82 ? step(max(abs(zf.x - 0.5), abs(zf.y - 0.5)), 0.2) : 0.0;
    tr *= step(zp.y + 0.3 * zh(zc + 1.3), uZTrace - uZBase.y);
    float blink = 0.55 + 0.45 * step(0.5, zh(floor(zp / 0.45) + floor(uZClock * 6.0)));
    totalEmissiveRadiance += vec3(0.3, 1.0, 0.4) * 0.9 * tr * blink * uZGlow;
  }`,
    );
  };
  c.customProgramCacheKey = () => `${key()}-z09`;
  return c;
}

/** Starts it: `oldBody` the Intelligence's model in `root`, `pivot` the Suprême's (its body inside), just added to `root`; `r` the building's radius. */
export function zmorphStart(root: Object3D, oldBody: Object3D, pivot: Object3D, r: number): ZMorph {
  root.updateMatrixWorld(true);
  const shell = new ZShell(pivot, r, root);
  root.add(shell.mesh);
  const z: ZMorph = { oldBody, pivot, shell, lo: -0.4, hi: 0, base: { value: root.getWorldPosition(new Vector3()) }, clock: { value: 0 }, trace: { value: -1e4 }, glow: { value: 1 }, saved: [], glows: [] };
  const back = root.matrixWorld.clone().invert();
  const v = new Vector3();
  for (const [body, old] of [[oldBody, true], [pivot, false]] as const)
    body.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      if ([mesh.material].flat().some(isOwn)) return void z.glows.push([mesh, old]);
      z.saved.push([mesh, mesh.material]);
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => traced(m, z)) : traced(mesh.material, z);
      const pos = mesh.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i += 50) z.hi = Math.max(z.hi, v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(back).y);
    });
  // just round both at their foot and just over the Suprême, its bowl half sunk in the ground (SEAT): widened and
  // heightened apart, so it keeps close to the building
  const box = new Box3().setFromObject(oldBody).union(new Box3().setFromObject(pivot)).applyMatrix4(back);
  const half = Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z);
  const tall = (z.hi + 0.1) / (SEAT + 1.2);
  shell.mesh.scale.set(half * 1.2, tall, half * 1.2);
  pivot.visible = false;
  return z;
}

/** How high the egg's waist stands, of its size: low, its bowl sunk, so it is wide where the building meets the ground. */
const SEAT = 0.3;

const S = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One frame at the morph's progress p (0..1); dt for its lights. `root` is the view's root. */
export function zmorphStep(z: ZMorph, p: number, dt: number, root: Object3D): void {
  z.clock.value += dt;
  root.getWorldPosition(z.base.value);
  // the traces climb it over the first third; on the new one, they die out as the egg sinks off it
  z.trace.value = z.base.value.y + z.lo + (z.hi - z.lo + 0.6) * S(p, 0, 0.3);
  z.glow.value = 1 - S(p, 0.8, 1);
  // the egg: up out of the ground, plates splayed; shut; held while the building changes in it; sunk back
  // each column of plates comes up slowly on its own, one after another round it, and goes back down the same way
  const order = [0, 4, 2, 6, 1, 5, 3, 7];
  const rise = (i: number) => {
    const o = order.indexOf(i) / 8;
    return Math.min(S(p, 0.12 + 0.2 * o, 0.32 + 0.2 * o), 1 - S(p, 0.72 + 0.12 * o, 0.86 + 0.12 * o));
  };
  z.shell.drive(rise, Math.min(S(p, 0.5, 0.62), 1 - S(p, 0.68, 0.74)), S(p, 0.5, 0.75), dt, SEAT);
  const swapped = p >= 0.64;
  z.oldBody.visible = !swapped;
  z.pivot.visible = swapped;
  for (const [o, old] of z.glows) o.visible = old ? !swapped : swapped;
}

/** Ends it (morph done or given up): the materials back, the egg gone, the old one shown. */
export function zmorphEnd(z: ZMorph): void {
  for (const [mesh, m] of z.saved) {
    for (const c of [mesh.material].flat()) c.dispose();
    mesh.material = m;
  }
  for (const [o] of z.glows) o.visible = true;
  z.shell.dispose();
  z.oldBody.visible = true;
  z.pivot.visible = true;
}
