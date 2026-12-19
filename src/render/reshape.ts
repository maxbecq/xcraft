import { AdditiveBlending, MathUtils, BufferAttribute, BufferGeometry, Matrix3, Matrix4, Vector3, type Material, type Mesh, type Object3D, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { owned } from './models';

/**
 * One tree morphing into another (backlog 254, the Yggdrasill protecteur become Yggdrasill furieux; the user 19/12, on
 * the trees bent round their axis: « Est-ce possible de faire un vrai morphing de l'un à l'autre? », then « Oui,
 * lance-le »). The two trees' meshes differ, so each point of one is given its place on the other: every vertex of a
 * tree's wood the nearest point of the other's wood, every leaf clump the clump of the other's crown at the same place
 * in it (both crowns set in their own box first, so the Furieux's leaning crown answers the Protecteur's three tiers).
 * Those places are kept as a displacement on its own copy of each geometry (aMorph), smoothed along the mesh so no fold
 * opens where neighbours go to far apart places. Both trees then stand the whole time and move together: the
 * Protecteur from its own shape onto the Furieux's, the Furieux from the Protecteur's shape onto its own. Where they
 * coincide one colour passes into the other through a fine screen grain, each pixel drawn by one tree or the other.
 * The Protecteur's rune stones fade out. Materials and geometries are its own copies, given back at the end.
 * Computed in the game when the morph starts (about 0.6 s on the two Yggdrasills; shortcut: not cached nor spread over
 * frames, do it if the hitch shows in play), not in Blender: the leaf cards are built in the game (leaves.ts), so a
 * model's morph targets would not survive them.
 */

type U = { value: number };
export interface Side {
  /** How far it has moved to its other place (0 its own shape). */
  w: U;
  saved: [Mesh, Material | Material[], BufferGeometry, boolean, boolean, boolean][];
  stones: [Material, number][];
  glows: Object3D[];
}
export interface Reshape {
  old: Side;
  neu: Side;
  /** The Furieux's share of the pixels where the two trees coincide. */
  vis: U;
}

const isEffect = (o: Object3D) => {
  const m = (o as Mesh).material as { isShaderMaterial?: boolean; blending?: number } | undefined;
  return !!m && (!!m.isShaderMaterial || m.blending === AdditiveBlending);
};

interface Part {
  mesh: Mesh;
  /** The mesh's frame into the root's, and back for directions. */
  toRoot: Matrix4;
  back: Matrix3;
  /** Its vertices in the root's frame. */
  pts: Float32Array;
}
interface Tree {
  wood: Part[];
  leaf: Part[];
  stones: Mesh[];
  glows: Object3D[];
}

function tree(body: Object3D, root: Object3D): Tree {
  root.updateMatrixWorld(true);
  body.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert();
  const t: Tree = { wood: [], leaf: [], stones: [], glows: [] };
  const ring = body.getObjectByName('armillary_0');
  const v = new Vector3();
  body.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    if (isEffect(mesh)) return void t.glows.push(mesh);
    if (ring?.getObjectById(mesh.id)) return void t.stones.push(mesh);
    const toRoot = inv.clone().multiply(mesh.matrixWorld);
    const pos = mesh.geometry.getAttribute('position');
    const pts = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).applyMatrix4(toRoot).toArray(pts, i * 3);
    (mesh.name === 'fx_leaves' ? t.leaf : t.wood).push({ mesh, toRoot, back: new Matrix3().setFromMatrix4(toRoot.clone().invert()), pts });
  });
  return t;
}

/** A k-d tree over points for nearest-point queries: each node a point, split on the axis its depth gives. */
class KdTree {
  /** The points' indices, laid out as a balanced tree: node at the middle of its range. */
  private readonly order: Int32Array;
  constructor(readonly pts: Float32Array) {
    this.order = Int32Array.from({ length: pts.length / 3 }, (_, i) => i);
    this.build(0, this.order.length, 0);
  }
  private build(lo: number, hi: number, axis: number): void {
    if (hi - lo <= 1) return;
    const mid = (lo + hi) >> 1;
    this.select(lo, hi - 1, mid, axis);
    this.build(lo, mid, (axis + 1) % 3);
    this.build(mid + 1, hi, (axis + 1) % 3);
  }
  /** Puts the k-th of order[l..r] (on the axis) at k, smaller ones before it, larger after (quickselect). */
  private select(l: number, r: number, k: number, axis: number): void {
    const o = this.order, p = this.pts;
    while (r > l) {
      const pivot = p[o[(l + r) >> 1] * 3 + axis];
      let i = l, j = r;
      while (i <= j) {
        while (p[o[i] * 3 + axis] < pivot) i++;
        while (p[o[j] * 3 + axis] > pivot) j--;
        if (i <= j) {
          const t = o[i];
          o[i] = o[j];
          o[j] = t;
          i++;
          j--;
        }
      }
      if (k <= j) r = j;
      else if (k >= i) l = i;
      else return;
    }
  }
  private best = -1;
  private bd = Infinity;
  /** The index of the point nearest (x, y, z). */
  nearest(x: number, y: number, z: number): number {
    this.best = -1;
    this.bd = Infinity;
    this.search(0, this.order.length, 0, x, y, z);
    return this.best;
  }
  private search(lo: number, hi: number, axis: number, x: number, y: number, z: number): void {
    if (hi <= lo) return;
    const mid = (lo + hi) >> 1;
    const i = this.order[mid];
    const p = this.pts;
    const d = (p[i * 3] - x) ** 2 + (p[i * 3 + 1] - y) ** 2 + (p[i * 3 + 2] - z) ** 2;
    if (d < this.bd) (this.bd = d), (this.best = i);
    const diff = (axis === 0 ? x : axis === 1 ? y : z) - p[i * 3 + axis];
    const next = (axis + 1) % 3;
    if (diff < 0) {
      this.search(lo, mid, next, x, y, z);
      if (diff * diff < this.bd) this.search(mid + 1, hi, next, x, y, z);
    } else {
      this.search(mid + 1, hi, next, x, y, z);
      if (diff * diff < this.bd) this.search(lo, mid, next, x, y, z);
    }
  }
}

/** The triangles of a part, as vertex index triples. */
function triangles(p: Part): ArrayLike<number> {
  const idx = p.mesh.geometry.index;
  return idx ? idx.array : Array.from({ length: p.pts.length / 3 }, (_, i) => i);
}

/** Points over the wood's surface, in the root's frame: its vertices and more spread on its triangles by their area. */
function surface(parts: Part[], n: number): Float32Array {
  const out: number[] = [];
  let area = 0;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  const tri: [Part, number, number, number, number][] = [];
  for (const p of parts) {
    for (let i = 0; i < p.pts.length; i++) out.push(p.pts[i]);
    const t = triangles(p);
    for (let i = 0; i + 2 < t.length; i += 3) {
      a.fromArray(p.pts, t[i] * 3), b.fromArray(p.pts, t[i + 1] * 3), c.fromArray(p.pts, t[i + 2] * 3);
      const s = b.sub(a).cross(c.sub(a)).length() / 2;
      area += s;
      tri.push([p, t[i], t[i + 1], t[i + 2], s]);
    }
  }
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const [p, i, j, k, s] of tri) {
    for (let m = (s / Math.max(area, 1e-9)) * n; m > 0; m--) {
      if (m < 1 && rnd() > m) break;
      let u = rnd(), v = rnd();
      if (u + v > 1) (u = 1 - u), (v = 1 - v);
      for (let d = 0; d < 3; d++) out.push(p.pts[i * 3 + d] + (p.pts[j * 3 + d] - p.pts[i * 3 + d]) * u + (p.pts[k * 3 + d] - p.pts[i * 3 + d]) * v);
    }
  }
  return new Float32Array(out);
}

/** The low corner and the size of a set of points' box. */
function bounds(sets: Float32Array[]): [number[], number[]] {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const s of sets)
    for (let i = 0; i < s.length; i++) (lo[i % 3] = Math.min(lo[i % 3], s[i])), (hi[i % 3] = Math.max(hi[i % 3], s[i]));
  return [lo, hi.map((h, a) => Math.max(1e-3, h - lo[a]))];
}

/**
 * Each wood vertex's way (root frame) to the nearest point of the other's wood, smoothed along the mesh: a vertex
 * takes the mean of its neighbours' ways, its own weighing half, its seams welded, so neighbours keep together.
 */
function woodWays(mine: Part[], other: Part[], smooth: number): Float32Array[] {
  const target = surface(other, 30000);
  if (!target.length) return mine.map((p) => new Float32Array(p.pts.length));
  // matched in each wood's own box, so the Protecteur's tall trunk goes up the Furieux's whole height and back
  const [tlo, tsz] = bounds([target]);
  const [mlo, msz] = bounds(mine.map((p) => p.pts));
  const grid = new KdTree(target.map((x, i) => (x - tlo[i % 3]) / tsz[i % 3]));
  return mine.map((p) => {
    const n = p.pts.length / 3;
    const d = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const j = grid.nearest(...([0, 1, 2].map((a) => (p.pts[i * 3 + a] - mlo[a]) / msz[a]) as [number, number, number]));
      for (let a = 0; a < 3; a++) d[i * 3 + a] = target[j * 3 + a] - p.pts[i * 3 + a];
    }
    // welded: one id for the vertices a seam splits
    const weld = new Int32Array(n);
    const ids = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      const k = `${Math.round(p.pts[i * 3] * 1e4)},${Math.round(p.pts[i * 3 + 1] * 1e4)},${Math.round(p.pts[i * 3 + 2] * 1e4)}`;
      let id = ids.get(k);
      if (id === undefined) ids.set(k, (id = ids.size));
      weld[i] = id;
    }
    const m = ids.size;
    const nb: Set<number>[] = Array.from({ length: m }, () => new Set());
    const t = triangles(p);
    for (let i = 0; i + 2 < t.length; i += 3)
      for (const [x, y] of [[t[i], t[i + 1]], [t[i + 1], t[i + 2]], [t[i + 2], t[i]]]) {
        const a = weld[x], b = weld[y];
        if (a !== b) nb[a].add(b), nb[b].add(a);
      }
    let w = new Float32Array(m * 3);
    const count = new Float32Array(m);
    for (let i = 0; i < n; i++) {
      for (let a = 0; a < 3; a++) w[weld[i] * 3 + a] += d[i * 3 + a];
      count[weld[i]]++;
    }
    for (let i = 0; i < m; i++) for (let a = 0; a < 3; a++) w[i * 3 + a] /= count[i];
    for (let it = 0; it < smooth; it++) {
      const next = new Float32Array(m * 3);
      for (let i = 0; i < m; i++) {
        const s = nb[i];
        for (let a = 0; a < 3; a++) {
          let sum = 0;
          for (const j of s) sum += w[j * 3 + a];
          next[i * 3 + a] = s.size ? 0.5 * w[i * 3 + a] + (0.5 * sum) / s.size : w[i * 3 + a];
        }
      }
      w = next;
    }
    for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) d[i * 3 + a] = w[weld[i] * 3 + a];
    return d;
  });
}

const keyOf = (v: Vector3) => `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`;

/** Each leaf card's way: its clump's middle to the middle of the other crown's clump at the same place in its box. */
function leafWays(mine: Part[], other: Part[]): Float32Array[] {
  const v = new Vector3(), q = new Vector3();
  const centres = (ps: Part[]) => {
    const all = new Map<string, Vector3>();
    for (const p of ps) {
      const c = p.mesh.geometry.getAttribute('aCentre');
      if (c) for (let i = 0; i < c.count; i++) v.fromBufferAttribute(c, i).applyMatrix4(p.toRoot), all.set(keyOf(v), v.clone());
    }
    return [...all.values()];
  };
  const box = (cs: Vector3[]) => {
    const lo = new Vector3(Infinity, Infinity, Infinity), hi = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const c of cs) lo.min(c), hi.max(c);
    return [lo, hi.sub(lo).max(new Vector3(1e-3, 1e-3, 1e-3))] as const;
  };
  const theirs = centres(other);
  const ours = centres(mine);
  if (!theirs.length || !ours.length) return mine.map((p) => new Float32Array(p.pts.length));
  const [olo, osz] = box(theirs);
  const [mlo, msz] = box(ours);
  const norm = theirs.map((c) => c.clone().sub(olo).divide(osz));
  return mine.map((p) => {
    const c = p.mesh.geometry.getAttribute('aCentre');
    const d = new Float32Array(p.pts.length);
    if (!c) return d;
    const memo = new Map<string, Vector3>();
    for (let i = 0; i < c.count; i++) {
      v.fromBufferAttribute(c, i).applyMatrix4(p.toRoot);
      const k = keyOf(v);
      let to = memo.get(k);
      if (!to) {
        q.copy(v).sub(mlo).divide(msz);
        let best = 0, bd = Infinity;
        norm.forEach((n, j) => {
          const dd = n.distanceToSquared(q);
          if (dd < bd) (bd = dd), (best = j);
        });
        memo.set(k, (to = theirs[best].clone().sub(v)));
      }
      to.toArray(d, i * 3);
    }
    return d;
  });
}

function morphed(m: Material, s: Side, vis: U, old: boolean): Material {
  const c = owned(m.clone());
  const prev = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey.bind(m);
  c.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms, r: WebGLRenderer) => {
    prev(sh, r);
    Object.assign(sh.uniforms, { uRmW: s.w, uRmVis: vis });
    sh.vertexShader = `attribute vec3 aMorph;\nuniform float uRmW;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed += aMorph * uRmW;');
    // one tree or the other at each pixel, the Furieux on a growing share of them
    sh.fragmentShader = `uniform float uRmVis;\n${sh.fragmentShader}`.replace(
      'void main() {',
      `void main() {\n  float rmH = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));\n  if (rmH ${old ? '<' : '>='} uRmVis) discard;`,
    );
  };
  c.customProgramCacheKey = () => `${key()}-morph-${old ? 'o' : 'n'}`;
  return c;
}

function side(t: Tree, ways: [Part, Float32Array][], vis: U, old: boolean): Side {
  const s: Side = { w: { value: 0 }, saved: [], stones: [], glows: t.glows };
  const v = new Vector3();
  for (const [p, d] of ways) {
    const mesh = p.mesh;
    s.saved.push([mesh, mesh.material, mesh.geometry, mesh.castShadow, !!mesh.userData.noAo, mesh.frustumCulled]);
    // its own copy of the geometry, sharing the arrays, with its way in its own frame
    const g = new BufferGeometry();
    for (const [name, a] of Object.entries(mesh.geometry.attributes)) g.setAttribute(name, a);
    g.setIndex(mesh.geometry.index);
    for (const gr of mesh.geometry.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
    for (let i = 0; i < d.length / 3; i++) v.fromArray(d, i * 3).applyMatrix3(p.back).toArray(d, i * 3);
    g.setAttribute('aMorph', new BufferAttribute(d, 3));
    mesh.geometry = g;
    mesh.frustumCulled = false; // moved off its own bounds
    mesh.userData.noAo = true; // the ambient-occlusion pass would draw it unmoved
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => morphed(m, s, vis, old)) : morphed(mesh.material, s, vis, old);
  }
  // the rune stones, unmoved: faded out (the user, 19/12: « par opacité »)
  for (const mesh of t.stones) {
    s.saved.push([mesh, mesh.material, mesh.geometry, mesh.castShadow, !!mesh.userData.noAo, mesh.frustumCulled]);
    const one = owned((Array.isArray(mesh.material) ? mesh.material[0] : mesh.material).clone());
    one.transparent = true;
    s.stones.push([one, one.opacity]);
    mesh.material = one;
  }
  return s;
}

/** How many times each wood vertex's way is averaged with its neighbours'. */
const SMOOTH = 12;

/** Starts it: `old` the tree standing, `neu` the one it becomes, both in `root` at its foot. */
export function reshapeStart(old: Object3D, neu: Object3D, root: Object3D): Reshape {
  const o = tree(old, root), n = tree(neu, root);
  const vis = { value: 0 };
  const zip = (ps: Part[], ds: Float32Array[]) => ps.map((p, i) => [p, ds[i]] as [Part, Float32Array]);
  const ow = [...zip(o.wood, woodWays(o.wood, n.wood, SMOOTH)), ...zip(o.leaf, leafWays(o.leaf, n.leaf))];
  const nw = [...zip(n.wood, woodWays(n.wood, o.wood, SMOOTH)), ...zip(n.leaf, leafWays(n.leaf, o.leaf))];
  return { old: side(o, ow, vis, true), neu: side(n, nw, vis, false), vis };
}

const S = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/** One frame at progress k (0..1): both trees move together from the Protecteur's shape to the Furieux's. */
export function reshapeStep(r: Reshape, k: number): void {
  const m = k; // at the morph's own even pace
  r.old.w.value = m;
  r.neu.w.value = 1 - m;
  r.vis.value = MathUtils.smoothstep(k, 0.35, 0.65); // the grain kept short
  for (const [mat, opacity] of r.old.stones) mat.opacity = opacity * (1 - S(k, 0.1, 0.6));
  const swap = k >= 0.5;
  for (const [mesh, , , shadow] of r.old.saved) mesh.castShadow = !swap && shadow;
  for (const [mesh, , , shadow] of r.neu.saved) mesh.castShadow = swap && shadow;
  for (const g of r.old.glows) g.visible = k < 0.45;
  for (const g of r.neu.glows) g.visible = k > 0.85;
}

/** Ends it: the shared materials and geometries back, the copies freed. */
export function reshapeEnd(r: Reshape): void {
  for (const s of [r.old, r.neu]) {
    for (const [mesh, material, geometry, shadow, noAo, culled] of s.saved) {
      for (const c of ([] as Material[]).concat(mesh.material)) c.dispose();
      if (mesh.geometry !== geometry) {
        // the copy freed with only its own way in it: the shared arrays stay on the card
        const g = mesh.geometry;
        for (const name of Object.keys(g.attributes)) if (name !== 'aMorph') g.deleteAttribute(name);
        g.setIndex(null);
        g.dispose();
        mesh.geometry = geometry;
      }
      mesh.material = material;
      mesh.castShadow = shadow;
      mesh.userData.noAo = noAo;
      mesh.frustumCulled = culled;
    }
    for (const o of s.glows) o.visible = true;
  }
}
