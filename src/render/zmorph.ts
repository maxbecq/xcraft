import { Box3, DoubleSide, Mesh, MeshStandardMaterial, Vector3, type BufferGeometry, type Material, type Object3D, type ShaderMaterial, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { owned } from './models';

/**
 * Trials (backlog 254, transition 09; the user 19/12: « Trouve autre chose » then, on the mock-ups, « Pistes A et C en
 * vidéo »): the Intelligence centrale become Intelligence suprême over the sim's whole morph, like a building site.
 * A, the circuit growing: green circuit traces climb its shell from the ground; then the Suprême grows out of it cell
 * by cell along them, from the foot up but ragged, rising to its height as it does, the old shell gone cell by cell
 * where the new one comes. C, the resin cocoon: a dark glossy resin oozes up over it from the ground, green LED pixels
 * running in it like a console; inside it, the cocoon swells to the Suprême's shape and height; at the end it drains
 * back down from the top, showing the Suprême. Behind the trial setting Z09_KEY ('A' or 'C'), off by default.
 */
export const Z09_KEY = 'xcraft.essai.z09';

export function z09(): 'A' | 'C' | undefined {
  try {
    const k = localStorage.getItem(Z09_KEY);
    return k === 'A' || k === 'C' ? k : undefined;
  } catch {
    return undefined;
  }
}

type U = { value: number };
export interface ZMorph {
  kind: 'A' | 'C';
  oldBody: Object3D;
  pivot: Object3D;
  /** Heights in the view's root frame: the lowest, the old one's top, the new one's (at its full height). */
  lo: number;
  oldHi: number;
  newHi: number;
  base: { value: Vector3 };
  clock: U;
  /** A: the traces' front (world height), how far the new one has grown (0..1). C: the resin's front going up, then down (world heights), its thickness. */
  trace: U;
  grow: U;
  up: U;
  down: U;
  thick: U;
  saved: [Mesh, Material | Material[]][];
  glows: [Object3D, boolean][];
  resinOld: Mesh[];
  resinNew: Mesh[];
  newMeshes: Mesh[];
  ao: [Object3D, boolean][];
  shadows: [Mesh, boolean][];
}

const isOwn = (m: Material) => (m as ShaderMaterial).isShaderMaterial;

const COMMON = `
uniform vec3 uZBase;
uniform float uZClock;
varying vec3 vZW;
float zh(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
// round the building: its height and the way round it, in world units
vec2 zuv(vec3 w) { vec2 d = w.xz - uZBase.xz; return vec2(atan(d.y, d.x) * max(length(d), 0.6), w.y - uZBase.y); }
// a circuit board's traces: in each cell a run across, a run up, or a pad
float ztrace(vec2 uv) {
  vec2 c = floor(uv / 0.3), f = fract(uv / 0.3);
  float h = zh(c);
  if (h < 0.38) return step(abs(f.y - 0.5), 0.09);
  if (h < 0.72) return step(abs(f.x - 0.5), 0.09);
  if (h < 0.82) return step(max(abs(f.x - 0.5), abs(f.y - 0.5)), 0.2);
  return 0.0;
}`;

function hook(c: Material, m: Material, key: string, uniforms: Record<string, unknown>, vertex: string, head: string, main: string, emissive: string): Material {
  const prev = m.onBeforeCompile.bind(m);
  const was = m.customProgramCacheKey.bind(m);
  c.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms, r: WebGLRenderer) => {
    prev(sh, r);
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = `varying vec3 vZW;\n${vertex ? 'uniform float uZThick;\nuniform float uZScl;\n' : ''}${sh.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vZW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = `${COMMON}\n${head}\n${sh.fragmentShader}`
      .replace('void main() {', `void main() {\n${main}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${emissive}`);
  };
  c.customProgramCacheKey = () => `${was()}-z09-${key}`;
  return c;
}

/** A: the old shell (keep: where the new one has not come yet) or the new one, cut cell by cell, traces lit on both. */
function circuit(m: Material, z: ZMorph, old: boolean): Material {
  const c = owned(m.clone());
  c.side = DoubleSide;
  return hook(c, m, old ? 'a-old' : 'a-new', { uZBase: z.base, uZClock: z.clock, uZTrace: z.trace, uZGrow: z.grow, uZLo: { value: z.lo }, uZHi: { value: z.newHi } }, '',
    'uniform float uZTrace;\nuniform float uZGrow;\nuniform float uZLo;\nuniform float uZHi;',
    `vec2 zp = zuv(vZW);
  vec2 zc = floor(zp / 0.45);
  // when its cell turns: mostly by height, partly at random, so it grows up the building raggedly, not as one line
  float zt = 0.62 * clamp((zp.y - uZLo) / max(uZHi - uZLo, 0.1), 0.0, 1.0) + 0.38 * zh(zc + 3.7);
  if (${old ? 'zt < uZGrow' : 'zt >= uZGrow'}) discard;`,
    `{
    float tr = ztrace(zp) * step(zp.y + 0.3 * zh(floor(zp / 0.3) + 1.3), uZTrace - uZBase.y);
    float edge = ${old ? '0.0' : '1.0 - smoothstep(0.0, 0.04, uZGrow - zt)'};
    float blink = 0.55 + 0.45 * step(0.5, zh(zc + floor(uZClock * 6.0)));
    totalEmissiveRadiance += vec3(0.3, 1.0, 0.4) * (0.9 * tr * blink * (1.0 - smoothstep(0.85, 1.0, uZGrow)) + 0.45 * edge);
  }`);
}

/** C: the resin over a model, pushed out along its normals, cut above its fronts, LED pixels running in it. */
function resin(z: ZMorph, scl: number): Material {
  const m = owned(new MeshStandardMaterial({ color: 0x060707, roughness: 0.22, metalness: 0.1 }));
  return hook(m, m, 'resin', { uZBase: z.base, uZClock: z.clock, uZUp: z.up, uZDown: z.down, uZThick: z.thick, uZScl: { value: scl } },
    'transformed += normalize(objectNormal) * uZThick / uZScl;',
    'uniform float uZUp;\nuniform float uZDown;',
    `vec2 zp = zuv(vZW);
  // its edge runs in drips: each strip round the building a little higher or lower, a few hanging lower still
  float zs = floor(zp.x / 0.22);
  float zd = 0.18 * zh(vec2(zs, 1.0)) + 0.35 * step(0.82, zh(vec2(zs, 2.0)));
  if (vZW.y > uZUp - zd || vZW.y > uZDown - zd) discard;`,
    `{
    vec2 zg = zp / 0.11;
    vec2 zc = floor(zg), zf = fract(zg);
    float row = floor(uZClock * 7.0) * (zh(vec2(zc.y, 5.0)) < 0.5 ? 1.0 : -1.0);
    float led = step(0.955, zh(vec2(zc.x + row, zc.y))) * step(max(abs(zf.x - 0.5), abs(zf.y - 0.5)), 0.32);
    totalEmissiveRadiance += vec3(0.25, 1.0, 0.35) * 0.9 * led;
  }`);
}

/** A smooth copy of a mesh's geometry, its faces welded, for the resin to swell round it without cracks. */
function smooth(g: BufferGeometry): BufferGeometry {
  const c = g.clone();
  for (const name of Object.keys(c.attributes)) if (name !== 'position') c.deleteAttribute(name);
  const w = mergeVertices(c, 1e-3);
  c.dispose();
  w.computeVertexNormals();
  return w;
}

/** Starts it: `oldBody` the Intelligence's model in `root`, `pivot` the Suprême's (its body inside), just added to `root`. */
export function zmorphStart(kind: 'A' | 'C', root: Object3D, oldBody: Object3D, pivot: Object3D): ZMorph {
  root.updateMatrixWorld(true);
  const back = root.matrixWorld.clone().invert();
  const ob = new Box3().setFromObject(oldBody).applyMatrix4(back);
  const nb = new Box3().setFromObject(pivot).applyMatrix4(back);
  const z: ZMorph = {
    kind, oldBody, pivot, lo: Math.min(ob.min.y, nb.min.y), oldHi: ob.max.y, newHi: nb.max.y, base: { value: root.getWorldPosition(new Vector3()) }, clock: { value: 0 },
    trace: { value: -1e4 }, grow: { value: -1 }, up: { value: -1e4 }, down: { value: 1e4 }, thick: { value: 0.1 },
    saved: [], glows: [], resinOld: [], resinNew: [], newMeshes: [], ao: [], shadows: [],
  };
  const each = (body: Object3D, old: boolean) => {
    const meshes: Mesh[] = [];
    body.traverse((o) => void ((o as Mesh).isMesh && meshes.push(o as Mesh))); // first: the resin is added to them
    for (const mesh of meshes) {
      z.ao.push([mesh, !!mesh.userData.noAo]);
      mesh.userData.noAo = true; // the ambient-occlusion pass draws it whole (post.ts)
      if ([mesh.material].flat().some(isOwn)) {
        z.glows.push([mesh, old]);
        continue;
      }
      if (!old) z.newMeshes.push(mesh);
      if (kind === 'A') {
        z.saved.push([mesh, mesh.material]);
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => circuit(m, z, old)) : circuit(mesh.material, z, old);
      } else {
        const coat = new Mesh(smooth(mesh.geometry), resin(z, mesh.getWorldScale(new Vector3()).x));
        coat.castShadow = false;
        coat.userData.noAo = true;
        coat.visible = false;
        // beside it, not in it: the new one's own meshes are hidden under its resin until it drains (zmorphStep)
        coat.position.copy(mesh.position);
        coat.quaternion.copy(mesh.quaternion);
        coat.scale.copy(mesh.scale);
        mesh.parent!.add(coat);
        (old ? z.resinOld : z.resinNew).push(coat);
      }
    }
  };
  each(oldBody, true);
  each(pivot, false);
  return z;
}

const L = (x: number, a: number, b: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));
const S = (x: number, a: number, b: number) => {
  const t = L(x, a, b);
  return t * t * (3 - 2 * t);
};

/** One frame at the morph's progress p (0..1); dt for its lights. `root` is the view's root. */
export function zmorphStep(z: ZMorph, p: number, dt: number, root: Object3D): void {
  z.clock.value += dt;
  root.getWorldPosition(z.base.value);
  const y = z.base.value.y;
  const ratio = Math.min(1, (z.oldHi - z.lo) / Math.max(0.1, z.newHi - z.lo));
  if (z.kind === 'A') {
    z.trace.value = y + z.lo - 0.4 + (z.oldHi - z.lo + 0.8) * L(p, 0, 0.4);
    z.grow.value = -0.05 + 1.12 * L(p, 0.3, 0.97);
    z.pivot.scale.y = ratio + (1 - ratio) * S(p, 0.3, 1);
    for (const [o, old] of z.glows) o.visible = old ? p < 0.55 : p > 0.9;
    return;
  }
  // C: up over the old one; inside, it becomes the new one and swells to its height; then down off it
  const swap = p >= 0.4;
  z.oldBody.visible = !swap;
  for (const m of z.newMeshes) m.visible = p >= 0.75;
  for (const c of z.resinOld) c.visible = !swap && p > 0;
  for (const c of z.resinNew) c.visible = swap;
  z.thick.value = 0.06 + 0.16 * S(p, 0, 0.35) - 0.12 * S(p, 0.75, 0.97);
  z.up.value = y + z.lo - 0.2 + (z.oldHi - z.lo + 0.9) * L(p, 0, 0.35) + (swap ? 1e3 : 0);
  z.down.value = y + z.newHi + 0.6 - (z.newHi - z.lo + 1) * L(p, 0.75, 0.97);
  z.pivot.scale.y = swap ? ratio + (1 - ratio) * S(p, 0.4, 0.75) : ratio;
  for (const [o, old] of z.glows) o.visible = old ? p < 0.25 : p > 0.9;
}

/** Ends it (morph done or given up): the materials back, the resin gone, the old one shown. */
export function zmorphEnd(z: ZMorph): void {
  for (const [mesh, m] of z.saved) {
    for (const c of [mesh.material].flat()) c.dispose();
    mesh.material = m;
  }
  for (const c of [...z.resinOld, ...z.resinNew]) {
    c.removeFromParent();
    c.geometry.dispose();
    (c.material as Material).dispose();
  }
  for (const [o, was] of z.ao) o.userData.noAo = was;
  for (const [o] of z.glows) o.visible = true;
  for (const m of z.newMeshes) m.visible = true;
  z.oldBody.visible = true;
  z.pivot.scale.y = 1;
}
