import { Box3, BufferAttribute, BufferGeometry, MathUtils, type Mesh, type Object3D, Quaternion, Vector3 } from 'three';
import { SHARED } from './models';

/**
 * A building site's scaffolding going up piece by piece as the work goes on, and its hoist's wheel turning (the user
 * 26/12: « il faudrait au contraire qu'elles montent et que l'échafaudage se construise petit à petit », « une roue de
 * montage qui tourne »). Its model (<type>-echafaudage-meshy.glb, site-states.ts): « echafaudage », every piece in one
 * mesh, each vertex with its piece's rank (`_PIECE`), the lowest pieces first; and the hoist, « roue » wound about its
 * own x by the rope, « charge » at its low place, « charge_haut » where it is lifted to, « corde » one unit long, hung from its top.
 *
 * All of it follows the work alone: stopped, taken up again or seen late, it stands as the work does. The pieces standing
 * are one draw, the mesh's triangles sorted by piece and drawn up to the last one up; only those rising are drawn apart.
 */
interface Pieces {
  readonly index: BufferAttribute;
  /** Per piece: where its triangles end in the index, how far under its place it starts, the bounds with those before it. */
  readonly ends: number[];
  readonly lift: number[];
  readonly bounds: Box3[];
  /** Views' geometries given back, all on the same buffers: never disposed of, that would take the others' buffers. */
  readonly spare: BufferGeometry[];
}
const PIECES = new WeakMap<BufferGeometry, Pieces>();
/** How long a piece rises (s of the work), and the most drawn rising at once. */
const RAISE_S = 0.9;
const RISING = 3;
/** The scaffolding is whole a little before the work ends. */
const WHOLE_AT = 0.96;
/** The hoist: its drum's radius (the rope wound on it; the model's is 0.055, at which the spokes flicker, seeming to turn
 * backwards at 30 frames a second), a load's round (s of the work), the shares of it going up, then held at the top. */
const DRUM = 0.14;
const ROUND_S = 14;
const UP = 0.55;
const HELD = 0.1;
const X = new Vector3(1, 0, 0);
const Q = new Quaternion();

function piecesOf(mesh: Mesh, wheel?: Mesh): Pieces {
  const g = mesh.geometry;
  let made = PIECES.get(g);
  if (made) return made;
  const rank = g.getAttribute('_piece'), pos = g.getAttribute('position');
  const at = (i: number) => (g.index ? g.index.getX(i) : i);
  const tris: number[][] = [];
  for (let i = 0; i < (g.index?.count ?? pos.count); i += 3) (tris[Math.round(rank.getX(at(i)))] ??= []).push(at(i), at(i + 1), at(i + 2));
  const all = Array.from(tris, (t) => t ?? []);
  const p = new Vector3(), up = mesh.matrix;
  mesh.updateMatrix();
  const ends: number[] = [], lift: number[] = [], bounds: Box3[] = [];
  const box = new Box3();
  let end = 0;
  for (const t of all) {
    let lo = Infinity, hi = -Infinity;
    for (const i of t) {
      box.expandByPoint(p.fromBufferAttribute(pos, i));
      p.applyMatrix4(up);
      lo = Math.min(lo, p.y);
      hi = Math.max(hi, p.y);
    }
    ends.push((end += t.length));
    // from the ground up to its place; one that stands on the ground comes up out of it
    lift.push(t.length ? (lo > 0.15 ? lo : hi - lo) : 0);
    bounds.push(box.clone());
  }
  // The wheel's height counted once, in the pieces' bounds: its own box, turned with it, would swing the site's health bar.
  if (wheel) {
    wheel.geometry.computeBoundingBox();
    const top = wheel.position.y + wheel.geometry.boundingBox!.max.y;
    for (const b of bounds) b.max.y = Math.max(b.max.y, top);
    wheel.geometry.boundingBox!.makeEmpty();
  }
  const list = all.flat();
  made = { index: new BufferAttribute(pos.count > 65535 ? new Uint32Array(list) : new Uint16Array(list), 1), ends, lift, bounds, spare: [] };
  PIECES.set(g, made);
  return made;
}

/** A geometry of one view's own on the model's buffers: what it draws of them is its own. */
function lend(source: BufferGeometry, pieces: Pieces): BufferGeometry {
  const spare = pieces.spare.pop();
  if (spare) return spare.boundingBox!.makeEmpty(), spare; // the last site's bounds not kept by a rising piece
  const g = new BufferGeometry();
  for (const name of Object.keys(source.attributes)) if (name !== '_piece') g.setAttribute(name, source.getAttribute(name));
  g.setIndex(pieces.index);
  source.computeBoundingSphere();
  g.boundingSphere = source.boundingSphere;
  g.boundingBox = new Box3();
  SHARED.add(g);
  return g;
}

export class Scaffold {
  /** How many pieces stand. */
  up = 0;
  private readonly source: BufferGeometry;
  private readonly pieces: Pieces;
  private readonly body: Mesh;
  private readonly rising: Mesh[];
  private readonly hoist: Object3D[];
  private readonly wheel?: { o: Object3D; rest: Quaternion };
  private readonly load?: { o: Object3D; low: Vector3; high: Vector3; rope?: Object3D };

  /** `root`: a view's own copy of the model. `total`: the whole work (s); `lite`: one piece alone seen rising; `type`: the building it is for. */
  constructor(readonly root: Object3D, private readonly total: number, lite = false, readonly type = '') {
    this.body = root.getObjectByName('echafaudage') as Mesh;
    this.source = this.body.geometry;
    this.pieces = piecesOf(this.body, root.getObjectByName('roue') as Mesh | undefined);
    this.rising = Array.from({ length: lite ? 1 : RISING }, () => {
      const m = this.body.clone();
      m.geometry = lend(this.source, this.pieces);
      m.name = '';
      m.visible = false;
      this.body.parent!.add(m);
      return m;
    });
    this.body.geometry = lend(this.source, this.pieces);
    const [wheel, frame, load, rope, top] = ['roue', 'treuil', 'charge', 'corde', 'charge_haut'].map((n) => root.getObjectByName(n));
    this.hoist = [wheel, frame, load, rope].filter((o) => !!o);
    if (wheel) this.wheel = { o: wheel, rest: wheel.quaternion.clone() };
    if (load && top) this.load = { o: load, low: load.position.clone(), high: top.position.clone(), rope };
    this.work(0);
  }

  /** At `p` of the work (0 to 1): its pieces up, those rising, the wheel and its load; `built`: how far up its pieces
   * are, when not in step with the work. */
  work(p: number, built = p): void {
    const n = this.pieces.ends.length;
    const at = Math.min(1, built / WHOLE_AT);
    // each piece starts in turn, the last one up as the scaffolding is whole
    const w = Math.min(0.5, RAISE_S / (this.total * WHOLE_AT));
    const start = (i: number) => (i / Math.max(1, n - 1)) * (1 - w);
    this.stand(at < w ? 0 : Math.min(n, Math.floor(((at - w) / (1 - w)) * (n - 1) + 1e-6) + 1));
    this.rising.forEach((m, k) => {
      const i = this.up + k;
      m.visible = i < n && at > start(i);
      if (!m.visible) return;
      const from = i ? this.pieces.ends[i - 1] : 0;
      m.geometry.setDrawRange(from, this.pieces.ends[i] - from);
      const left = 1 - Math.min(1, (at - start(i)) / w);
      m.position.y = this.body.position.y - this.pieces.lift[i] * left * left;
    });
    if (!this.load) return;
    const { o, low, high, rope } = this.load;
    const k = ((p * this.total) / ROUND_S) % 1;
    // always on its rope, never the bare rope coming back for seconds
    o.position.lerpVectors(low, high, k < UP + HELD ? MathUtils.smoothstep(k, 0, UP) : 1 - MathUtils.smoothstep(k, UP + HELD, 1));
    // the rope wound as the load goes up, let out as it comes back
    this.wheel?.o.quaternion.copy(this.wheel.rest).multiply(Q.setFromAxisAngle(X, (low.y - o.position.y) / DRUM));
    if (rope) rope.scale.y = Math.max(0.01, rope.position.y - o.position.y);
  }

  /** The work done, taken down from the top: `k` of it gone (0 to 1), nothing falling; `hoistFirst`: its hoist gone at once;
   * `from`: how many pieces are left to take down. */
  down(k: number, hoistFirst = false, from = this.pieces.ends.length): void {
    this.rest();
    this.stand(Math.round(Math.min(from, this.pieces.ends.length) * (1 - k)));
    for (const o of this.hoist) o.visible = !hoistFirst && k < 0.4;
  }

  /** Out of sight, or gone: nothing left on its way up. */
  rest(): void {
    for (const m of this.rising) m.visible = false;
  }

  private stand(count: number): void {
    this.up = count;
    this.body.visible = count > 0;
    this.body.geometry.boundingBox!.copy(this.pieces.bounds[Math.max(0, count - 1)]);
    if (!count) return;
    this.body.geometry.setDrawRange(0, this.pieces.ends[count - 1]);
  }

  /** Destroyed: what stands in a geometry of its own, no more of it than shows, for the ruin to break up. */
  wreck(): void {
    for (const m of this.rising) m.removeFromParent();
    if (this.load?.rope) this.load.rope.visible = false; // gone slack: never a stiff rod among the pieces
    if (!this.up) return void this.body.removeFromParent();
    const g = new BufferGeometry();
    const n = this.pieces.ends[this.up - 1];
    for (const [name, a] of Object.entries(this.body.geometry.attributes)) {
      const out = new Float32Array(n * a.itemSize);
      for (let i = 0; i < n; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.getComponent(this.pieces.index.getX(i), c);
      g.setAttribute(name, new BufferAttribute(out, a.itemSize));
    }
    this.pieces.spare.push(this.body.geometry);
    this.body.geometry = g;
  }

  /** The view gone: its geometries kept for the next site. */
  release(): void {
    this.root.removeFromParent();
    for (const m of [this.body, ...this.rising]) {
      if (SHARED.has(m.geometry)) this.pieces.spare.push(m.geometry);
      else m.geometry.dispose();
    }
  }
}
