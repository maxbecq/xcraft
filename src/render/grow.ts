import { AdditiveBlending, DoubleSide, Vector3, type Material, type Mesh, type Object3D, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { branchGrow, branchGrown } from './branchslap';
import { owned, standsFor } from './models';

/**
 * A Dieux tree growing while it is built (backlog 176, 04/12), in place of the warp-in's stretch: the trunk rises,
 * the branches reach out, then each leaf clump opens from its middle, and the pollen falls once it is built.
 * One growth front for the wood, along the tree: height above the foot plus REACH times the distance from the trunk's
 * axis, so the trunk comes first and a branch further out comes later; a warm line of sap at the front. The leaves
 * (leaves.ts cards, their `aCentre`) follow with their own front. Any model with leaf cards takes it (Branche,
 * Protecteur, Furieux): the measures come from the model. Materials are this view's own copies, given back at the end.
 * The other Dieux buildings appear the same way, without leaves, the wood's front taking the whole build (the user,
 * 04/12: no wireframe cube, no swelling).
 */
export interface Growing {
  base: { value: Vector3 };
  wood: { value: number };
  leaf: { value: number };
  /** A golden light on the leaves (0 to 1): the Protecteur's foliage opening gold out of the Branche's (units.ts bloom). */
  gild: { value: number };
  /** The warm line of sap at the wood's front (1), none (0): the old tree sinking out of a bloom shows none. */
  sap: { value: number };
  /** The leaves come in grain by grain as their front passes (1), not scaled from their clump's middle (0). */
  dither: { value: number };
  /** The furthest wood along the tree; the nearest and furthest leaf clumps' middles. */
  span: number;
  leafFrom: number;
  leafTo: number;
  originals: [Mesh, Material | Material[], boolean, boolean][];
  hidden: Object3D[];
  /** The Branche, which grows as its own movement has it (branchslap.ts), only its leaves' cards opened here. */
  body?: Object3D;
  /** how far it has grown (0 to 1), told for `body` only */
  grown?: number;
}

const REACH = 1.2;
/** Share of the build the wood takes; the leaves start as soon as the wood reaches the nearest clump (no pause, the user 04/12) and are all out at the end. */
const WOOD = 0.55;
/** The Branche's own movement opens its leaves between these; shut till then, or they stood as specks round its arm. */
const LEAFS = [0.4, 0.92];
/** Along-the-tree length over which a clump opens. */
export const OPEN = 0.6;

const ALONG = `float growAlong(vec3 w) { return w.y - uGrowBase.y + ${REACH.toFixed(2)} * length(w.xz - uGrowBase.xz); }`;

/** A model effect (pollen, a halo, a vortex, sparks, a glow card): hidden until built. */
const isEffect = (o: Object3D) => {
  const m = (o as Mesh).material as { isShaderMaterial?: boolean; blending?: number } | undefined;
  return !!m && (!!m.isShaderMaterial || m.blending === AdditiveBlending || !(o as Mesh).isMesh);
};

/** The wood, cut at the front, with the sap's warm line just under it. */
function wood(m: Material, g: Growing): Material {
  const c = standsFor(owned(m.clone()), m);
  const prev = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey.bind(m);
  c.side = DoubleSide; // the cut reads as solid, not hollow
  c.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms, r: WebGLRenderer) => {
    prev(sh, r);
    sh.uniforms.uGrowBase = g.base;
    sh.uniforms.uGrow = g.wood;
    sh.uniforms.uSap = g.sap;
    sh.vertexShader = `varying vec3 vGrowW;\n${sh.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>
      vGrowW = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = `uniform vec3 uGrowBase;\nuniform float uGrow;\nuniform float uSap;\nvarying vec3 vGrowW;\n${ALONG}\n${sh.fragmentShader}`
      .replace('void main() {', 'void main() {\n  float growD = uGrow - growAlong(vGrowW);\n  if (growD < 0.0) discard;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += vec3(1.0, 0.62, 0.18) * 0.9 * uSap * exp(-growD * 14.0);`);
  };
  c.customProgramCacheKey = () => `${key()}-grow`;
  return c;
}

/** The leaf cards: each clump scaled from its middle as the leaves' front passes it. */
function leaves(m: Material, g: Growing): Material {
  const c = standsFor(owned(m.clone()), m);
  const prev = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey.bind(m);
  c.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms, r: WebGLRenderer) => {
    prev(sh, r);
    sh.uniforms.uGrowBase = g.base;
    sh.uniforms.uGrowLeaf = g.leaf;
    sh.uniforms.uGild = g.gild;
    sh.uniforms.uGrowDither = g.dither;
    sh.vertexShader = `uniform vec3 uGrowBase;\nuniform float uGrowLeaf;\nuniform float uGrowDither;\nattribute vec3 aCentre;\nvarying float vGrowS;\nvarying vec3 vGrowL;\n${ALONG}\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      float growS = smoothstep(0.0, ${OPEN.toFixed(2)}, uGrowLeaf - growAlong((modelMatrix * vec4(aCentre, 1.0)).xyz));
      vGrowS = growS;
      vGrowL = position;
      transformed = aCentre + (transformed - aCentre) * mix(growS, 1.0, uGrowDither);`);
    sh.fragmentShader = `uniform float uGild;\nuniform float uGrowDither;\nvarying float vGrowS;\nvarying vec3 vGrowL;\n${sh.fragmentShader}`
      .replace('void main() {', 'void main() {\n  if (uGrowDither > 0.5 && fract(sin(dot(floor(vGrowL * 40.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453) > vGrowS) discard;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.66, 0.1), uGild);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += vec3(0.1, 0.06, 0.01) * uGild;`);
  };
  c.customProgramCacheKey = () => `${key()}-grow`;
  return c;
}

/** True when the model is a tree that grows (it has leaf cards). */
export const grows = (body: Object3D) => !!body.getObjectByName('fx_leaves');

/** Starts a tree's growth; `root` is the view's root, standing on the ground at the tree's foot. */
export function grow(body: Object3D, root: Object3D, ownWay = false): Growing {
  root.updateMatrixWorld(true);
  const g: Growing = { base: { value: root.getWorldPosition(new Vector3()) }, wood: { value: -1e3 }, leaf: { value: -1e3 }, gild: { value: 0 }, sap: { value: 1 }, dither: { value: 0 }, span: 0, leafFrom: Infinity, leafTo: 0, originals: [], hidden: [] };
  const v = new Vector3();
  const along = (p: Vector3) => p.y - g.base.value.y + REACH * Math.hypot(p.x - g.base.value.x, p.z - g.base.value.z);
  const meshes: Mesh[] = [];
  body.traverse((o) => {
    if (!(o as Mesh).material) return;
    if (isEffect(o)) {
      if (o.visible) g.hidden.push(o);
    } else meshes.push(o as Mesh);
  });
  for (const o of g.hidden) o.visible = false;
  if (ownWay && branchGrow(body, 0)) g.body = body;
  for (const mesh of meshes) {
    const card = mesh.name === 'fx_leaves';
    if (g.body && !card) continue;
    const pos = mesh.geometry.getAttribute(card ? 'aCentre' : 'position');
    for (let i = 0; i < pos.count; i++) {
      const d = along(v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
      if (!card) g.span = Math.max(g.span, d);
      else {
        g.leafFrom = Math.min(g.leafFrom, d);
        g.leafTo = Math.max(g.leafTo, d);
      }
    }
    g.originals.push([mesh, mesh.material, mesh.castShadow, !!mesh.userData.noAo]);
    const copy = (m: Material) => (card ? leaves(m, g) : wood(m, g));
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(copy) : copy(mesh.material);
    if (g.body) continue;
    // The shadow and ambient-occlusion passes would draw the whole tree, grown or not.
    mesh.castShadow = false;
    mesh.userData.noAo = true;
  }
  return g;
}

/** One frame at build progress p (0..1). */
export function growStep(g: Growing, p: number, root: Object3D): void {
  root.getWorldPosition(g.base.value);
  if (g.body) {
    g.grown = p;
    g.leaf.value = p < LEAFS[0] ? -1e3 : g.leafFrom + ((g.leafTo + OPEN - g.leafFrom) * (p - LEAFS[0])) / (LEAFS[1] - LEAFS[0]);
    return void branchGrow(g.body, p);
  }
  const share = Number.isFinite(g.leafFrom) ? WOOD : 1; // no leaves: the wood takes the whole build
  const w = Math.min(1, p / share);
  g.wood.value = (g.span + 0.05) * (1 - (1 - w) * (1 - w)); // fast out of the ground, slower as it spreads
  // When the wood's front reaches the nearest clump (inverse of the wood's curve above).
  const from = share * (1 - Math.sqrt(Math.max(0, 1 - g.leafFrom / (g.span + 0.05))));
  const l = Math.max(0, (p - from) / (1 - from));
  g.leaf.value = l > 0 ? g.leafFrom + (g.leafTo + OPEN - g.leafFrom) * l : -1e3;
}

/** Built: the shared materials, shadows and effects back, the copies freed. */
export function growEnd(g: Growing): void {
  if (g.body) branchGrown(g.body);
  for (const [mesh, material, shadow, noAo] of g.originals) {
    const copies = mesh.material;
    mesh.material = material;
    mesh.castShadow = shadow;
    mesh.userData.noAo = noAo;
    for (const c of ([] as Material[]).concat(copies)) c.dispose();
  }
  for (const o of g.hidden) o.visible = true;
}

/** Seconds the Yggdrasill protecteur takes to open out of the Branche once the morph is done (units.ts bloom, effects.ts treeMorph). */
export const BLOOM_S = 4.5;
