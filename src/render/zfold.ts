import { BufferAttribute, BufferGeometry, DoubleSide, MathUtils, Matrix4, Mesh, MeshStandardMaterial, type Object3D, Quaternion, Vector3 } from 'three';

/**
 * A walker folding itself up for its egg (the user 23/12, 540: « une animation où l'unité se replie sur elle-même (au lieu
 * de dégonfler) pour entrer dans l'œuf […] ça doit être mécanique »): it crouches on its planted feet, its gun drawn into
 * its snout, or down into its back off a turret, whose deck follows; its legs fold under its belly segment by segment, the
 * front pair first; then its hull closes like a telescope, the snout and the tail sliding into its middle, its legs up in it. The egg's plates shut round what is left (zshell.ts).
 */
export const FOLD = { crouch: [0, 0.5], gun: [0.1, 0.6], sink: [0.1, 0.8], deck: [0.65, 1.05], legs: [0.45, 1.5], tuck: [1.35, 1.7], hull: [1.55, 2.2], fit: [1.95, 2.75] };

type Leg = { o: Object3D; shin: Object3D; ik: { hip: Vector3; l1: number; l2: number; qf: Quaternion; qs: Quaternion; at: Vector3 }; plant: () => void; pair: number };
type Slide = { mesh: Mesh; end: number; z: number };

const ramp = (t: number, [a, b]: number[]) => MathUtils.smootherstep(t, a, b);
/** When a leg of the `pair` (0 the front one) starts folding, and how long it takes (s). */
const legTime = (pair: number): [number, number] => [FOLD.legs[0] + (pair ? 0.2 : 0), FOLD.legs[1] - FOLD.legs[0] - 0.2];
const shinFold = (t: number, [start, len]: [number, number]) => ramp(t, [start, start + len * 0.6]);
/** How much of its foot's contact shadow a leg has at `t` s: whole on the ground, none once lifted. */
export const footing = (t: number, pair: number): number => 1 - MathUtils.smoothstep(shinFold(t, legTime(pair)), 0, 0.25);
/** The bulkheads closing the open ends of a hull cut across. */
export const BULKHEAD = new MeshStandardMaterial({ color: 0x4a443d, metalness: 0, roughness: 0.9, side: DoubleSide });

/** What of `geo` stands between `lo` and `hi` along the z of the frame `m` takes it to, its triangles cut clean at both;
 * `caps`: the two cuts' outlines, filled. */
export function slice(geo: BufferGeometry, m: Matrix4, lo: number, hi: number, caps?: Vector3[][]): BufferGeometry {
  const names = Object.keys(geo.attributes);
  const attrs = names.map((n) => geo.getAttribute(n));
  const out: number[][] = names.map(() => []);
  const size = attrs.reduce((sum, a) => sum + a.itemSize, 0);
  const n = geo.index?.count ?? attrs[0].count;
  const p = new Vector3();
  type Corner = { z: number; d: number[] };
  const corner = (i: number): Corner => {
    const d: number[] = [];
    for (const a of attrs) for (let c = 0; c < a.itemSize; c++) d.push(a.getComponent(i, c));
    return { z: p.fromBufferAttribute(geo.getAttribute('position'), i).applyMatrix4(m).z, d };
  };
  const at = names.indexOf('position');
  const skip = attrs.slice(0, at).reduce((sum, a) => sum + a.itemSize, 0);
  const P = attrs[at], z = [0, 0, 0];
  for (let t = 0; t < n; t += 3) {
    const v = [0, 1, 2].map((k) => (geo.index ? geo.index.getX(t + k) : t + k));
    v.forEach((i, k) => (z[k] = p.fromBufferAttribute(P, i).applyMatrix4(m).z));
    if (Math.max(...z) < lo || Math.min(...z) > hi) continue;
    let poly = v.map(corner);
    [lo, hi].forEach((cut, side) => {
      const inside = (c: Corner) => (side ? c.z <= cut : c.z >= cut);
      const next: Corner[] = [];
      const edge: Vector3[] = [];
      poly.forEach((a, i) => {
        const b = poly[(i + 1) % poly.length];
        if (inside(a)) next.push(a);
        if (inside(a) === inside(b)) return;
        const u = (cut - a.z) / (b.z - a.z);
        const d = a.d.map((x, k) => x + (b.d[k] - x) * u);
        next.push({ z: cut, d });
        edge.push(new Vector3(d[skip], d[skip + 1], d[skip + 2]));
      });
      if (caps && edge.length === 2) caps[side].push(...edge);
      poly = next;
    });
    for (let k = 2; k < poly.length; k++)
      for (const c of [poly[0], poly[k - 1], poly[k]]) {
        let i = 0;
        attrs.forEach((a, j) => (out[j].push(...c.d.slice(i, i + a.itemSize)), (i += a.itemSize)));
        if (i !== size) throw new Error('slice');
      }
  }
  const g = new BufferGeometry();
  names.forEach((name, j) => g.setAttribute(name, new BufferAttribute(new Float32Array(out[j]), attrs[j].itemSize)));
  return g;
}

/** A cut's outline filled, fanned from its middle, its paint (models.ts: a steel hatch) laid over it whole. */
function bulkhead(edges: Vector3[]): BufferGeometry {
  const mid = edges.reduce((sum, e) => sum.add(e), new Vector3()).divideScalar(edges.length || 1);
  const g = new BufferGeometry().setFromPoints(edges.flatMap((e, i) => (i % 2 ? [e] : [mid, e])));
  g.computeVertexNormals();
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!, P = g.getAttribute('position'), uv = new Float32Array(P.count * 2);
  for (let i = 0; i < P.count; i++) uv.set([(P.getX(i) - min.x) / (max.x - min.x), (P.getY(i) - min.y) / (max.y - min.y)], i * 2);
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  return g;
}

export class ZFold {
  private readonly frame: Object3D;
  private readonly hidden: Mesh[] = [];
  /** Its legs' own meshes, kept unseen under the model's skins (models.ts rigidSkin) but while it folds, and their layers. */
  private readonly limbs: [Mesh, number][] = [];
  private readonly slides: Slide[] = [];
  private readonly parts: Mesh[] = [];
  private readonly guns: { o: Object3D; z: number; to: number }[] = [];
  /** What stands on its back: how far down it goes to be under the roof and in from the snout, how small to stay within the flanks. */
  private readonly sinks: { o: Object3D; y: number; to: number; z: number; in: number; scale: Vector3; k: number; at: number[] }[] = [];
  /** Half the hull's width and its shut length, in the model's own frame. */
  private readonly wide: number;
  private readonly long: number;
  private readonly y: number;
  /** The hull's middle, all that is left once shut, in the legs' frame. */
  private readonly centre = new Vector3();
  /** How high it stands in the model's own frame, and its half-width across its corners (the model's scale left out). */
  private readonly high: number;
  readonly half: number;
  private readonly unit: number;
  private readonly nest = new Vector3();
  private readonly travel: [number, number];
  private readonly low: number;

  /** `machine`: the unit's model (its wrapper), `legs`: its legs as they walk, `plant`: puts a leg's foot back where it stood. */
  constructor(private readonly machine: Object3D, private readonly legs: Leg[]) {
    this.frame = legs[0].o.parent!;
    this.y = machine.position.y;
    machine.updateMatrixWorld(true);
    const inv = new Matrix4().copy(this.frame.matrixWorld).invert();
    const hull: { mesh: Mesh; m: Matrix4 }[] = [];
    this.frame.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      if (o.userData.rigid) return void this.hidden.push(o);
      for (let a: Object3D | null = o; a && a !== this.frame; a = a.parent) {
        if (a.userData.mounted) return;
        if (/^zleg_/.test(a.name)) return void (this.limbs.push([o, o.layers.mask]), o.layers.set(0));
      }
      hull.push({ mesh: o, m: new Matrix4().multiplyMatrices(inv, o.matrixWorld) });
    });
    const lo = new Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate(), p = new Vector3();
    const each = (o: Mesh, m: Matrix4, f: (p: Vector3) => void) => {
      const P = o.geometry.getAttribute('position');
      for (let i = 0; i < P.count; i++) f(p.fromBufferAttribute(P, i).applyMatrix4(m));
    };
    for (const { mesh, m } of hull) each(mesh, m, (q) => (lo.min(q), hi.max(q)));
    const long = hi.z - lo.z, a = lo.z + long * 0.34, b = lo.z + long * 0.66;
    let roof = lo.y;
    for (const { mesh, m } of hull) each(mesh, m, (q) => void (q.z > a && q.z < b && (roof = Math.max(roof, q.y))));
    for (const { mesh, m } of hull) {
      ([[-Infinity, a, -1], [a, b, 0], [b, Infinity, 1]] as const).forEach(([from, to, end]) => {
        const caps: Vector3[][] | undefined = end ? undefined : [[], []];
        const part = new Mesh(slice(mesh.geometry, m, from, to, caps), mesh.material);
        const add = (o: Mesh) => {
          o.position.copy(mesh.position);
          o.quaternion.copy(mesh.quaternion);
          o.scale.copy(mesh.scale);
          o.castShadow = mesh.castShadow;
          o.receiveShadow = true;
          o.userData.noPick = true;
          mesh.parent!.add(o);
          this.parts.push(o);
        };
        add(part);
        if (end) this.slides.push({ mesh: part, end, z: part.position.z });
        // a hull's own cut alone: a light's, a few triangles, has no outline worth filling
        for (const edge of caps ?? []) if (edge.length > 30) add(new Mesh(bulkhead(edge), BULKHEAD));
      });
      this.hidden.push(mesh);
    }
    for (const m of this.hidden) m.visible = false;
    // each end's whole length slides in, short of meeting the other
    this.travel = [a - lo.z, hi.z - b];
    for (const o of this.frame.children) if (o.userData.mounted) {
      const from = new Vector3(Infinity, Infinity, Infinity), to = from.clone().negate();
      o.traverseVisible((c) => void (c instanceof Mesh && each(c, new Matrix4().multiplyMatrices(inv, c.matrixWorld), (q) => (from.min(q), to.max(q)))));
      if (from.x === Infinity) continue;
      // at its nose (units.ts, the gun that turns only so far): drawn in until its muzzle is behind the hull's front bulkhead
      if (o.userData.yawMost !== undefined) this.guns.push({ o, z: o.position.z, to: Math.min(o.position.z, o.position.z - (to.z - b) - 0.03) });
      else {
        const { y, z } = o.position, k = Math.min(1, (0.72 * (hi.x - lo.x)) / (to.x - from.x), (0.7 * (roof - lo.y)) / (to.y - Math.min(y, roof)));
        // its flat deck last, over the gun gone down
        const deck = to.y - from.y < 0.4 * (to.x - from.x);
        this.sinks.push({ o, y, z, in: Math.max(0, z + (to.z - z) * k - b + 0.05), to: roof - 0.12 * (roof - lo.y) - (to.y - y) * k, scale: o.scale.clone(), k, at: deck ? FOLD.deck : FOLD.sink });
      }
    }
    this.centre.set((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (a + b) / 2);
    const toMachine = new Matrix4().copy(machine.matrixWorld).invert().multiply(this.frame.matrixWorld);
    this.unit = toMachine.getMaxScaleOnAxis();
    this.high = this.centre.clone().applyMatrix4(toMachine).y;
    this.wide = ((hi.x - lo.x) / 2) * this.unit;
    this.long = ((b - a) / 2) * this.unit;
    this.half = Math.hypot((hi.x - lo.x) / 2, (b - a) / 2) * this.unit;
    this.low = lo.y;
  }

  /** Its frame at `t` s; `size`: how small it ends, `sit`: how high (world, over the unit's ground) its middle ends. */
  step(t: number, size: number, sit: number): void {
    const { machine } = this;
    const scale = machine.scale.x;
    // crouching: its belly down to the height its folded legs leave it
    const down = Math.max(0, this.low - 0.06) * this.unit * scale * ramp(t, FOLD.crouch);
    machine.position.y = this.y - down;
    // in, it is out of sight: longer than the hull it would come out of its back as this one closes
    const gun = ramp(t, FOLD.gun);
    for (const g of this.guns) (g.o.position.z = MathUtils.lerp(g.z, g.to, gun)), (g.o.visible = gun < 1);
    for (const s of this.sinks) {
      const k = ramp(t, s.at);
      s.o.position.y = MathUtils.lerp(s.y, s.to, k);
      s.o.position.z = s.z - s.in * k * (2 - k); // back before it is down: its muzzle never through the snout
      s.o.scale.copy(s.scale).multiplyScalar(MathUtils.lerp(1, s.k, k));
      s.o.visible = k < 1;
    }
    machine.updateMatrixWorld(true);
    for (const l of this.legs) this.foldLeg(l, t);
    const shut = ramp(t, FOLD.hull);
    for (const s of this.slides) s.mesh.position.z = s.z - s.end * this.travel[s.end > 0 ? 1 : 0] * shut;
    const fit = ramp(t, FOLD.fit);
    if (fit > 0) {
      const k = MathUtils.lerp(1, size, fit);
      machine.scale.multiplyScalar(k);
      machine.position.y = MathUtils.lerp(machine.position.y, sit - this.high * scale * k, fit);
    }
  }

  /** Its hull's middle now, over the unit's ground, and half its width and its length once shut. */
  hull(): { mid: number; wide: number; long: number } {
    const { x } = this.machine.scale;
    return { mid: this.machine.position.y + this.high * x, wide: this.wide * x, long: this.long * x };
  }

  private foldLeg(l: Leg, t: number): void {
    l.plant();
    const [start, len] = legTime(l.pair);
    const shinK = shinFold(t, [start, len]), thighK = ramp(t, [start + len * 0.35, start + len]);
    const { ik } = l;
    // folded, drawn up into the hull before this one closes, then out of sight in it
    const up = ramp(t, FOLD.tuck);
    l.o.visible = up < 1;
    const x0 = l.shin.position.clone().normalize().applyQuaternion(ik.qf);
    // the thigh in under the belly, towards its middle; the shin shut back along it
    const inward = new Vector3(-Math.sign(ik.hip.x) * 0.62, -0.16, -Math.sign(ik.hip.z - this.centre.z) * 0.78).normalize();
    const qf = new Quaternion().setFromUnitVectors(x0, inward).multiply(ik.qf);
    // the shin's rest line: from the knee to the foot at rest; what of it is longer than the thigh stays under the belly
    const { line: s0, long } = this.shinLine(l);
    const over = Math.max(0, long - l.shin.position.length());
    l.o.position.copy(ik.hip).addScaledVector(this.nest.copy(inward).setY(0), over * thighK).lerp(this.nest.set(ik.hip.x * 0.2, this.centre.y, this.centre.z + (ik.hip.z - this.centre.z) * 0.3), up);
    if (!shinK) return;
    const qs = new Quaternion().setFromUnitVectors(s0, l.shin.position.clone().normalize().negate());
    l.shin.quaternion.slerp(qs, shinK);
    l.o.quaternion.slerp(qf, thighK);
  }

  private readonly lines = new Map<Leg, { line: Vector3; long: number }>();
  /** From a knee to its foot, in the shin's own frame: which way its farthest point is, and how far. */
  private shinLine(l: Leg): { line: Vector3; long: number } {
    const known = this.lines.get(l);
    if (known) return known;
    const s = new Vector3();
    const p = new Vector3(), inv = new Matrix4().copy(l.shin.matrixWorld).invert(), m = new Matrix4();
    l.shin.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      m.multiplyMatrices(inv, o.matrixWorld);
      const P = o.geometry.getAttribute('position');
      for (let i = 0; i < P.count; i++) if (p.fromBufferAttribute(P, i).applyMatrix4(m).lengthSq() > s.lengthSq()) s.copy(p);
    });
    const found = { long: s.length(), line: s.normalize() };
    this.lines.set(l, found);
    return found;
  }

  /** The unit whole again, as it was (hidden in its shut egg, or dead before). */
  dispose(): void {
    for (const p of this.parts) (p.removeFromParent(), p.geometry.dispose());
    for (const m of this.hidden) m.visible = true;
    for (const [m, mask] of this.limbs) m.layers.mask = mask;
    for (const g of this.guns) (g.o.position.z = g.z), (g.o.visible = true);
    for (const s of this.sinks) (s.o.position.y = s.y), (s.o.position.z = s.z), s.o.scale.copy(s.scale), (s.o.visible = true);
    for (const l of this.legs) l.o.position.copy(l.ik.hip), (l.o.visible = true);
    this.machine.position.y = this.y;
  }
}
