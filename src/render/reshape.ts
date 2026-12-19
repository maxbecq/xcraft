import { AdditiveBlending, Color, Vector2, Vector3, type Material, type Mesh, type Object3D, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { owned } from './models';

/**
 * One tree turning into another (backlog 254, the Yggdrasill protecteur become Yggdrasill furieux; the user 19/12, on
 * a front climbing it: « Non, c'est un effet scan, pas une transformation »; on two trees passing one into the other
 * halfway: « Il n'y a pas vraiment de transformation continue puisqu'il y a une rupture nette »). Both stand the whole
 * time, bent in the vertex shader in world space round the tree's axis: each height band of a tree's wood and of its
 * foliage widened or narrowed to the other's width there, its height range moved onto the other's, a twist about its
 * axis growing with height, its crown leaning to the other's side. The Furieux grows out from inside the Protecteur,
 * thin at first and bent to its shape, thickening and unbending into its own while its clumps open; the Protecteur
 * bends towards it, twists, leans, its silver foliage burning to embers, and is taken back into it, thinning, its clumps
 * closing; its rune stones fade out. Materials are its own copies, given back at the end.
 */
const BANDS = 16;

type U<T = number> = { value: T };
/** The wood's or the leaves' bending: the other's width over its own per height band, its height range and the other's. */
interface Shape {
  ratio: U<number[]>;
  lo: U;
  span: U;
  loO: U;
  spanO: U;
}
export interface Side {
  wood: Shape;
  leaf: Shape;
  /** Its whole height (for the twist). */
  h: U;
  bend: U;
  twist: U;
  tint: U<Color>;
  tintK: U;
  /** Its width, of its bent own (thinner: taken in, or not yet grown out), and its clumps' size. */
  thin: U;
  clump: U;
  /** Its crown pushed over towards the other's side (world xz at its top). */
  lean: U<Vector2>;
  /** Its rune stones' own materials and opacity, faded out (not bent). */
  stones: [Material, number][];
  /** The other's crown's middle less its own (xz). */
  lean0: Vector2;
  saved: [Mesh, Material | Material[], boolean, boolean][];
  glows: Object3D[];
}
export interface Reshape {
  base: U<Vector3>;
  old: Side;
  neu: Side;
}

const isEffect = (o: Object3D) => {
  const m = (o as Mesh).material as { isShaderMaterial?: boolean; blending?: number } | undefined;
  return !!m && (!!m.isShaderMaterial || m.blending === AdditiveBlending);
};

type Prof = { w: number[]; lo: number; hi: number; mid: Vector2 };
/** The wood's (or the leaves') widest reach from the axis in each band of its height range, in world space from `base`. */
function profile(body: Object3D, base: Vector3, leaves: boolean): Prof {
  body.updateWorldMatrix(true, true);
  const pts: [number, number][] = [];
  const mid = new Vector2();
  const v = new Vector3();
  let lo = Infinity, hi = -Infinity;
  body.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || isEffect(mesh) || (mesh.name === 'fx_leaves') !== leaves) return;
    const pos = mesh.geometry.getAttribute('position');
    const step = Math.max(1, Math.floor(pos.count / 4000));
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).sub(base);
      pts.push([v.y, Math.hypot(v.x, v.z)]);
      mid.x += v.x;
      mid.y += v.z;
      lo = Math.min(lo, v.y);
      hi = Math.max(hi, v.y);
    }
  });
  if (!pts.length) return { w: new Array<number>(BANDS).fill(0.5), lo: 0, hi: 1, mid };
  mid.divideScalar(pts.length);
  hi = Math.max(hi, lo + 0.1);
  const w = new Array<number>(BANDS).fill(0);
  for (const [y, r] of pts) {
    const b = Math.min(BANDS - 1, Math.max(0, Math.floor(((y - lo) / (hi - lo)) * BANDS)));
    w[b] = Math.max(w[b], r);
  }
  // an empty band takes its neighbours'
  for (let i = 0; i < BANDS; i++) if (!w[i]) w[i] = w[i - 1] || w.find((x) => x > 0) || 0.5;
  return { w, lo, hi, mid };
}

function bent(m: Material, s: Side, base: U<Vector3>, old: boolean, leaf: boolean): Material {
  const c = owned(m.clone());
  const prev = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey.bind(m);
  c.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms, r: WebGLRenderer) => {
    prev(sh, r);
    const k = leaf ? s.leaf : s.wood;
    Object.assign(sh.uniforms, { uRsBase: base, uRsRatio: k.ratio, uRsLo: k.lo, uRsSpan: k.span, uRsLoO: k.loO, uRsSpanO: k.spanO, uRsH: s.h, uRsBend: s.bend, uRsTwist: s.twist, uRsTint: s.tint, uRsTintK: s.tintK, uRsThin: s.thin, uRsClump: s.clump, uRsLean: s.lean });
    let vs = `uniform vec3 uRsBase;\nuniform float uRsRatio[${BANDS}];\nuniform float uRsLo;\nuniform float uRsSpan;\nuniform float uRsLoO;\nuniform float uRsSpanO;\nuniform float uRsH;\nuniform float uRsBend;\nuniform float uRsTwist;\nuniform float uRsThin;\nuniform float uRsClump;\nuniform vec2 uRsLean;\n${sh.vertexShader}`;
    // a leaf card shrunk to its clump's middle as the clump closes (or not yet open)
    if (leaf) vs = `attribute vec3 aCentre;\n${vs}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = aCentre + (transformed - aCentre) * uRsClump;');
    sh.vertexShader = vs.replace(
      '#include <project_vertex>',
      `vec4 rsW = modelMatrix * vec4(transformed, 1.0);
  {
    vec3 d = rsW.xyz - uRsBase;
    float b = clamp((d.y - uRsLo) / uRsSpan, 0.0, 1.0) * ${(BANDS - 1).toFixed(1)};
    int i = int(floor(b));
    float ratio = mix(uRsRatio[i], uRsRatio[min(i + 1, ${BANDS - 1})], fract(b));
    float up = clamp(d.y / uRsH, 0.0, 1.0);
    float a = uRsTwist * up;
    d.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * d.xz * mix(1.0, ratio, uRsBend) * uRsThin;
    d.y = mix(d.y, uRsLoO + (d.y - uRsLo) * uRsSpanO / uRsSpan, uRsBend); // its range onto the other's
    d.xz += uRsLean * up * up;
    rsW.xyz = uRsBase + d;
  }
  vec4 mvPosition = viewMatrix * rsW;
  gl_Position = projectionMatrix * mvPosition;`,
    );
    sh.fragmentShader = `uniform vec3 uRsTint;\nuniform float uRsTintK;\n${sh.fragmentShader}`
      // on the colour it ends with: paled to its lightness first, then warmed (straight from silver-blue to ember it went pink)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>${leaf ? `
  {
    float rsL = dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(rsL), clamp(uRsTintK * 2.0, 0.0, 1.0));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, uRsTint * rsL * 1.5, clamp(uRsTintK * 2.0 - 1.0, 0.0, 1.0));
  }` : ''}`);
  };
  c.customProgramCacheKey = () => `${key()}-reshape-${old ? 'o' : 'n'}${leaf ? 'l' : ''}`;
  return c;
}

const shape = (mine: Prof, other: Prof): Shape => ({
  ratio: { value: mine.w.map((w, i) => Math.min(3, Math.max(0.33, other.w[i] / w))) },
  lo: { value: mine.lo }, span: { value: mine.hi - mine.lo }, loO: { value: other.lo }, spanO: { value: other.hi - other.lo },
});

function side(body: Object3D, mine: Prof[], other: Prof[], base: U<Vector3>, old: boolean, tint: number): Side {
  const s: Side = {
    wood: shape(mine[0], other[0]), leaf: shape(mine[1], other[1]), h: { value: Math.max(mine[0].hi, mine[1].hi) },
    bend: { value: 0 }, twist: { value: 0 }, tint: { value: new Color(tint) }, tintK: { value: 0 }, thin: { value: 1 }, clump: { value: 1 },
    lean: { value: new Vector2() }, lean0: other[1].mid.clone().sub(mine[1].mid), stones: [], saved: [], glows: [],
  };
  const ring = body.getObjectByName('armillary_0');
  body.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    if (isEffect(mesh)) return void s.glows.push(mesh);
    s.saved.push([mesh, mesh.material, mesh.castShadow, !!mesh.userData.noAo]);
    // the rune stones, unbent: faded out (the user, 19/12: « par opacité »)
    if (ring?.getObjectById(mesh.id)) {
      const one = owned((Array.isArray(mesh.material) ? mesh.material[0] : mesh.material).clone());
      one.transparent = true;
      s.stones.push([one, one.opacity]);
      mesh.material = one;
      return;
    }
    const leaf = mesh.name === 'fx_leaves';
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => bent(m, s, base, old, leaf)) : bent(mesh.material, s, base, old, leaf);
    mesh.userData.noAo = true; // the ambient-occlusion pass would draw it unbent
  });
  return s;
}

/** Starts it: `old` the tree standing, `neu` the one it becomes, both in `root` at its foot. */
export function reshapeStart(old: Object3D, neu: Object3D, root: Object3D): Reshape {
  root.updateMatrixWorld(true);
  const base = { value: root.getWorldPosition(new Vector3()) };
  const po = [profile(old, base.value, false), profile(old, base.value, true)];
  const pn = [profile(neu, base.value, false), profile(neu, base.value, true)];
  return { base, old: side(old, po, pn, base, true, 0xff6a1a), neu: side(neu, pn, po, base, false, 0xffffff) };
}

const S = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/** One frame at progress k (0..1): the two overlap the whole way, neither ever put in the other's place. */
export function reshapeStep(r: Reshape, k: number, root: Object3D): void {
  root.getWorldPosition(r.base.value);
  const TWIST = 1.4;
  const o = r.old, n = r.neu;
  // the Protecteur: bent towards the Furieux, twisting and leaning, then taken into it, thinner, its clumps closing
  const a = S(k, 0, 0.6);
  o.bend.value = a;
  o.twist.value = TWIST * a;
  o.lean.value.copy(o.lean0).multiplyScalar(a);
  o.tintK.value = S(k, 0.1, 0.55);
  o.thin.value = 1 - 0.92 * S(k, 0.35, 1);
  o.clump.value = 1 - S(k, 0.4, 0.95);
  for (const [m, opacity] of o.stones) m.opacity = opacity * (1 - S(k, 0.1, 0.6));
  // the Furieux: grown out from inside it, thin and bent to its shape at first, thickening and unbending into its own
  const b = 1 - S(k, 0.1, 1);
  n.bend.value = b;
  n.twist.value = -TWIST * b;
  n.lean.value.copy(n.lean0).multiplyScalar(b);
  n.thin.value = 0.3 + 0.7 * S(k, 0.05, 0.9);
  n.clump.value = S(k, 0.3, 0.97);
  const swap = k >= 0.5;
  for (const [mesh, , shadow] of o.saved) mesh.castShadow = !swap && shadow;
  for (const [mesh, , shadow] of n.saved) mesh.castShadow = swap && shadow;
  for (const g of o.glows) g.visible = k < 0.45;
  for (const g of n.glows) g.visible = k > 0.85;
  // all but gone inside the Furieux by then
  for (const [mesh] of o.saved) mesh.visible = k < 0.985;
}

/** Ends it: the shared materials back, the copies freed. */
export function reshapeEnd(r: Reshape): void {
  for (const s of [r.old, r.neu]) {
    for (const [mesh, material, shadow, noAo] of s.saved) {
      for (const c of ([] as Material[]).concat(mesh.material)) c.dispose();
      mesh.material = material;
      mesh.castShadow = shadow;
      mesh.userData.noAo = noAo;
    }
    for (const o of s.glows) o.visible = true;
    for (const [mesh] of s.saved) mesh.visible = true;
  }
}

