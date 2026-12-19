import { AdditiveBlending, BufferAttribute, BufferGeometry, MathUtils, Matrix3, Matrix4, Mesh, Vector3, type Material, type MeshStandardMaterial, type Object3D, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { gangue } from './gangue';
import { owned, veinTime } from './models';

/**
 * One tree morphing into another (backlog 254, the Yggdrasill protecteur become Yggdrasill furieux; the user 19/12:
 * « Je veux un vrai morphing », then « Oui, lance-le » to one mesh made in Blender). In three times: the Protecteur's
 * foliage goes, leaf by leaf, and its rune stones fade out; then its bare trunk turns into the Furieux's: one mesh
 * (public/models/ygg-morph.bin, tools/meshy/ygg_morph.py), the Protecteur's trunk at one end and registered onto the
 * Furieux's at the other, stands in for both, each vertex going its own way from one shape to the other while its
 * bark turns from one to the other; then the Furieux's own trunk takes its place, the two shown a moment grain by
 * grain where they do not quite coincide, its foliage comes in leaf by leaf and its eyes light up.
 * Materials are its own copies, given back at the end.
 */

type U = { value: number };
export interface Reshape {
  root: Object3D;
  /** The meshes it shows and hides, with what they had. */
  saved: [Mesh, Material | Material[], boolean][];
  oldWood: Mesh[];
  oldLeaf: Mesh[];
  newWood: Mesh[];
  newLeaf: Mesh[];
  oldGlows: Object3D[];
  newGlows: Object3D[];
  stones: [Material, number][];
  /** The Furieux's eyes' materials and their light, lit up as it ends. */
  eyes: [Material & { emissiveIntensity?: number; opacity: number }, number][];
  /** Shares of the Protecteur's and the Furieux's leaves shown. */
  oldLeafShown: U;
  newLeafShown: U;
  /** The Furieux's trunk's share of the pixels as it takes the morphing one's place. */
  vis: U;
  /** How far the morphing trunk has gone, in shape and in bark. */
  t: U;
  tex: U;
  /** Its shell of magic's light (gangue.ts) while it changes. */
  glow: U;
  /** How far that magic has turned dark red, going toward the Furieux. */
  red: U;
  /** The two trunks, to put the morphing one between them. */
  from?: Part;
  to?: Part;
  trunk?: Mesh;
  /** Its shell of magic (gangue.ts), beside the morphing trunk in the same frame: shown from the start, as its foliage goes. */
  shell?: Object3D;
  ended: boolean;
}

const isEffect = (o: Object3D) => {
  const m = (o as Mesh).material as { isShaderMaterial?: boolean; blending?: number } | undefined;
  return !!m && (!!m.isShaderMaterial || m.blending === AdditiveBlending);
};

interface Part {
  mesh: Mesh;
  /** The mesh's frame into the root's. */
  toRoot: Matrix4;
}
interface Tree {
  wood: Part[];
  leaf: Mesh[];
  stones: Mesh[];
  glows: Object3D[];
}

/** Leaves: the cards (leaves.ts), and what the Furieux's own foliage mesh keeps of its leaves once its clumps are taken. */
const isLeaf = (mesh: Mesh) => mesh.name === 'fx_leaves' || ([] as Material[]).concat(mesh.material).some((m) => m.name === 'ent_feuilles');
const matName = (mesh: Mesh) => ([] as Material[]).concat(mesh.material)[0]?.name;

function tree(body: Object3D, root: Object3D): Tree {
  root.updateMatrixWorld(true);
  body.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert();
  const t: Tree = { wood: [], leaf: [], stones: [], glows: [] };
  const ring = body.getObjectByName('armillary_0');
  body.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    if (isEffect(mesh)) return void t.glows.push(mesh);
    if (ring?.getObjectById(mesh.id)) return void t.stones.push(mesh);
    if (isLeaf(mesh)) return void t.leaf.push(mesh);
    t.wood.push({ mesh, toRoot: inv.clone().multiply(mesh.matrixWorld) });
  });
  return t;
}

/** A pixel's share, the same for all of them through a frame, so two meshes split the pixels between them. */
const GRAIN = 'fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))';

/** Its copy of `m`, its leaves coming and going grain by grain (grow.ts), or its pixels shown while `share` is above their grain. */
function shared(m: Material, share: U, leaf: boolean): Material {
  const c = owned(m.clone());
  const prev = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey.bind(m);
  c.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms, r: WebGLRenderer) => {
    prev(sh, r);
    sh.uniforms.uRmShare = share;
    if (leaf) sh.vertexShader = `varying vec3 vRmL;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRmL = position;');
    sh.fragmentShader = `uniform float uRmShare;\n${leaf ? 'varying vec3 vRmL;\n' : ''}${sh.fragmentShader}`.replace(
      'void main() {',
      leaf
        ? `void main() {\n  if (fract(sin(dot(floor(vRmL * 40.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453) >= uRmShare) discard;`
        : `void main() {\n  if (${GRAIN} >= uRmShare) discard;`,
    );
  };
  c.customProgramCacheKey = () => `${key()}-reshape-${leaf ? 'l' : 'w'}`;
  return c;
}

/** The morphing trunk's material: the Protecteur's bark, its shape and bark going to the Furieux's, its pixels given up to the Furieux's trunk at the end. */
function trunkMaterial(m: Material, to: Material, r: Reshape): Material {
  const c = owned(m.clone());
  const prev = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey.bind(m);
  const end = to as MeshStandardMaterial;
  c.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms, rr: WebGLRenderer) => {
    prev(sh, rr);
    Object.assign(sh.uniforms, { uRmT: r.t, uRmTex: r.tex, uRmVis: r.vis, uRmGlow: r.glow, uRmRed: r.red, veinTime, uRmCol: { value: end.color } });
    sh.vertexShader = `attribute vec3 aEnd;\nattribute vec3 aNormalEnd;\nattribute vec3 aColEnd;\nuniform float uRmT;\nvarying vec3 vRmCol;\n${sh.vertexShader}`
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  objectNormal = normalize(mix(objectNormal, aNormalEnd, uRmT));')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = mix(transformed, aEnd, uRmT);\n  vRmCol = pow(aColEnd, vec3(2.2));');
    sh.fragmentShader = `uniform float uRmRed;\nuniform float uRmTex;\nuniform float uRmVis;\nuniform float uRmGlow;\nuniform float veinTime;\nuniform vec3 uRmCol;\nvarying vec3 vRmCol;\n${sh.fragmentShader}`
      .replace('void main() {', `void main() {\n  if (${GRAIN} < uRmVis) discard;`)
      .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb = mix(diffuseColor.rgb, uRmCol * vRmCol, uRmTex);')
      // the shell of magic on the bark (gangue.ts): a water-green sheen on its rims, in bands running up it, dying out as the shell turns red toward the Furieux
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
  float rmRim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.5);
  float rmBand = 0.55 + 0.45 * sin(vViewPosition.y * 9.0 - veinTime * 2.5 + vViewPosition.x * 3.0);
  totalEmissiveRadiance += vec3(0.3, 0.95, 0.75) * rmRim * rmBand * uRmGlow * 0.9 * (1.0 - uRmRed);`,
      );
  };
  c.customProgramCacheKey = () => `${key()}-reshape-trunk`;
  return c;
}

let data: Promise<ArrayBuffer> | undefined;
const load = () => (data ??= fetch(`${import.meta.env.BASE_URL}models/ygg-morph.bin`).then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(`ygg-morph.bin: ${res.status}`)))));

/**
 * The morphing trunk, from ygg_morph.py's file: its two ends, each in its trunk's own mesh frame, put in the
 * Protecteur's, and added to the root where the Protecteur's trunk stands. Hidden until its time comes.
 */
export function reshapeTrunk(r: Reshape, buf: ArrayBuffer): void {
  if (r.ended || !r.from || !r.to || r.trunk) return;
  const head = new DataView(buf);
  const n = head.getUint32(0, true), m = head.getUint32(4, true);
  let at = 8;
  const take = <T>(make: (b: ArrayBuffer, at: number, len: number) => T, len: number, bytes: number): T => {
    const a = make(buf, at, len);
    at += len * bytes;
    return a;
  };
  const f32 = (len: number) => take((b, o, l) => new Float32Array(b, o, l), len, 4);
  const u16 = (len: number) => take((b, o, l) => new Uint16Array(b, o, l), len, 2);
  const i8 = (len: number) => take((b, o, l) => new Int8Array(b, o, l), len, 1);
  const start = f32(n * 3), end = f32(n * 3), uvStart = u16(n * 2);
  u16(n * 2); // the end's UVs, unused
  const index = u16(m), nStart = i8(n * 3), nEnd = i8(n * 3);
  const colEnd = new Uint8Array(buf, at, n * 3);
  const g = new BufferGeometry();
  const v = new Vector3();
  const place = (pts: Float32Array, to: Matrix4) => {
    const out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) v.fromArray(pts, i * 3).applyMatrix4(to).toArray(out, i * 3);
    return out;
  };
  const turn = (nrm: Int8Array, to: Matrix4) => {
    const out = new Float32Array(n * 3);
    const nm = new Matrix3().getNormalMatrix(to);
    for (let i = 0; i < n; i++) v.set(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]).applyMatrix3(nm).normalize().toArray(out, i * 3);
    return out;
  };
  // in the Protecteur's trunk's own frame, which its socle's dimming (models.ts socleDim) is measured in
  const toFrom = r.from.toRoot.clone().invert().multiply(r.to.toRoot);
  g.setAttribute('position', new BufferAttribute(start, 3));
  g.setAttribute('aEnd', new BufferAttribute(place(end, toFrom), 3));
  g.setAttribute('normal', new BufferAttribute(turn(nStart, new Matrix4()), 3));
  g.setAttribute('aNormalEnd', new BufferAttribute(turn(nEnd, toFrom), 3));
  g.setAttribute('uv', new BufferAttribute(uvStart, 2, true));
  // the Furieux's bark at each vertex: its UVs (uvEnd) would smear across its texture's islands inside a triangle
  g.setAttribute('aColEnd', new BufferAttribute(colEnd, 3, true));
  g.setIndex(new BufferAttribute(index, 1));
  const mesh = new Mesh(g, trunkMaterial(([] as Material[]).concat(r.from.mesh.material)[0], ([] as Material[]).concat(r.to.mesh.material)[0], r));
  mesh.name = 'reshape_trunk';
  mesh.frustumCulled = false; // its bounds are those of its start
  mesh.userData.noAo = true; // the ambient-occlusion pass would draw it unmoved
  mesh.castShadow = r.from.mesh.castShadow;
  mesh.receiveShadow = r.from.mesh.receiveShadow;
  mesh.visible = false;
  mesh.applyMatrix4(r.from.toRoot);
  // its shell of magic, as Gaïa's (the user 19/12: « une sorte de "gangue de magie" à la Gaïa autour du tronc pendant qu'il mute »)
  // beside it, not in it: born as the foliage starts to go, before the trunk changes (the user 19/12: « La gangue
  // magique de la branche pourrait commencer plus tôt avec la disparition du feuillage »)
  const shell = gangue(g, 1 / r.from.toRoot.getMaxScaleOnAxis(), r.t, r.glow, r.red);
  shell.applyMatrix4(r.from.toRoot);
  r.root.add(mesh, shell);
  r.shell = shell;
  r.trunk = mesh;
}

/** Starts it: `old` the tree standing, `neu` the one it becomes, both in `root` at its foot. */
export function reshapeStart(old: Object3D, neu: Object3D, root: Object3D): Reshape {
  const o = tree(old, root), n = tree(neu, root);
  const r: Reshape = {
    root,
    saved: [],
    oldWood: o.wood.map((p) => p.mesh),
    oldLeaf: o.leaf,
    newWood: n.wood.map((p) => p.mesh),
    newLeaf: n.leaf,
    oldGlows: o.glows,
    newGlows: [],
    stones: [],
    eyes: [],
    oldLeafShown: { value: 1 },
    newLeafShown: { value: 0 },
    vis: { value: 0 },
    t: { value: 0 },
    tex: { value: 0 },
    glow: { value: 0 },
    red: { value: 0 },
    from: o.wood.find((p) => matName(p.mesh) === 'meshy') ?? o.wood[0],
    to: n.wood.find((p) => matName(p.mesh) === 'meshy'),
    ended: false,
  };
  const own = (mesh: Mesh, make: (m: Material) => Material) => {
    r.saved.push([mesh, mesh.material, mesh.castShadow]);
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(make) : make(mesh.material);
    return mesh.material;
  };
  for (const mesh of o.leaf) own(mesh, (m) => shared(m, r.oldLeafShown, true));
  for (const mesh of n.leaf) own(mesh, (m) => shared(m, r.newLeafShown, true));
  for (const mesh of r.newWood) {
    const mat = own(mesh, (m) => shared(m, r.vis, false));
    const eye = ([] as Material[]).concat(mat).find((m) => m.name === 'ent_yeux') as Reshape['eyes'][number][0] | undefined;
    if (eye) r.eyes.push([eye, eye.emissiveIntensity ?? 1]);
  }
  for (const mesh of r.oldWood) r.saved.push([mesh, mesh.material, mesh.castShadow]);
  // its glows: the Furieux's eyes' (models.ts furieuxEyes) on their own copies, lit up; the others shown or not
  for (const g of n.glows) {
    const mesh = g as Mesh;
    if (!mesh.isMesh || g.parent?.name !== 'fx_yeux') {
      r.newGlows.push(g);
      continue;
    }
    const one = own(mesh, (m) => owned(m.clone())) as Reshape['eyes'][number][0];
    r.eyes.push([one, one.opacity]);
  }
  // the rune stones, unmoved: faded out (the user, 19/12: « par opacité »)
  for (const mesh of o.stones) {
    const one = own(mesh, (m) => owned(m.clone())) as Material;
    one.transparent = true;
    r.stones.push([one, one.opacity]);
  }
  // shortcut: if the file is not in when the trunk's time comes, the Protecteur's trunk stays and gives way to the Furieux's at the end
  load().then(
    (buf) => reshapeTrunk(r, buf),
    (e) => console.warn('reshape: no morphing trunk', e),
  );
  return r;
}

const S = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/** One frame at progress k (0..1), in three times: its foliage goes; its trunk turns into the Furieux's; the Furieux's foliage comes, its eyes lit. */
export function reshapeStep(r: Reshape, k: number): void {
  r.oldLeafShown.value = 1 - MathUtils.smoothstep(k, 0.02, 0.28);
  for (const [mat, opacity] of r.stones) mat.opacity = opacity * (1 - S(k, 0.05, 0.28));
  const t = MathUtils.clamp((k - 0.3) / 0.45, 0, 1);
  r.t.value = MathUtils.smoothstep(t, 0, 1);
  r.tex.value = MathUtils.smoothstep(t, 0.15, 0.85);
  r.vis.value = r.trunk ? MathUtils.smoothstep(k, 0.75, 0.79) : k > 0.75 ? 1 : 0;
  r.newLeafShown.value = MathUtils.smoothstep(k, 0.72, 0.97);
  // its shell of magic dies out slowly, over the whole second half of the change (the user 19/12: « la gangue peut s'effacer plus progressivement encore »)
  r.glow.value = S(k, 0.02, 0.14) * (1 - S(k, 0.48, 0.79));
  // its magic turns dark red by degrees, more and more as it nears the Furieux (the user 19/12)
  r.red.value = MathUtils.clamp((k - 0.06) / 0.7, 0, 1);
  for (const [mat, light] of r.eyes) {
    const on = S(k, 0.8, 1);
    if (mat.emissiveIntensity !== undefined && (mat as { isMeshBasicMaterial?: boolean }).isMeshBasicMaterial !== true) mat.emissiveIntensity = light * on;
    else mat.opacity = light * on;
  }
  if (r.trunk) r.trunk.visible = k >= 0.3 && k < 0.79;
  if (r.shell) r.shell.visible = k < 0.79;
  for (const mesh of r.oldWood) mesh.visible = r.trunk ? k < 0.3 : k < 0.75;
  for (const mesh of r.newWood) mesh.visible = k > 0.75;
  for (const mesh of r.oldLeaf) mesh.visible = k < 0.3;
  for (const mesh of r.newLeaf) mesh.visible = k > 0.72;
  for (const g of r.oldGlows) g.visible = k < 0.25;
  for (const g of r.newGlows) g.visible = k > 0.85;
}

/** Ends it: the shared materials back, the copies and the morphing trunk freed. */
export function reshapeEnd(r: Reshape): void {
  r.ended = true;
  for (const [mesh, material, shadow] of r.saved) {
    if (mesh.material !== material) for (const c of ([] as Material[]).concat(mesh.material)) c.dispose();
    mesh.material = material;
    mesh.castShadow = shadow;
    mesh.visible = true;
  }
  for (const g of [...r.oldGlows, ...r.newGlows]) g.visible = true;
  for (const o of [r.trunk, r.shell]) o?.removeFromParent();
  r.shell?.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    (m.material as Material).dispose();
  });
  r.shell = undefined;
  if (r.trunk) {
    r.trunk.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      (m.material as Material).dispose();
    });
    r.trunk = undefined;
  }
}
