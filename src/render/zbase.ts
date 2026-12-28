import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, Color, Group, MathUtils, Matrix4, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { eggPaint, owned } from './models';

/**
 * The Drone turning into the base of the building it raises, as the eggs do: rigid plates on hinges, nothing swells nor
 * stretches (the user 28/12: « un processus mécanique exactement comme pour les œufs […] les pans de la benne s'étendent
 * et se déplient par terre »). The sides of its bin come down on the ground, each with the plates packed against it, which
 * unroll from its edge, end over end, then sideways, until they floor the footprint but its four corners; meanwhile the
 * cabin parts in four big blocks, which telescopic arms out of the hull carry to those corners and set down there (the user
 * 28/12: « que la cabine se divise en quatre grandes structures avec des bras qui viennent les poser plus loin pour
 * compléter le socle »); last, the machine goes down a hatch that two shutters close flush.
 * Everything is laid out in the model's frame (`machine`, +z ahead), the sizes measured on drone-meshy.glb.
 */
const OPEN = [0.1, 1.1], ARM = [0.55, 1.2], SINK = [1.7, 2.3], SETTLE = [1.3, 2];
/** A plate's own turn, and how long after the one before it (s). */
const TURN = 0.38, NEXT = 0.22;
/** A quarter of the floor after the other, its corner plates opening as one (s). */
const QUARTER = 0.28;
/** How far the bin and cab come down, the whole machine as it settles, then down its hatch; a plate's longest reach packed upright in the bin, its
 * thickness, its height on the ground. */
const DOWN = 0.17, DIG = 0.12, DIVE = 0.55, PACK = 0.24, THICK = 0.02, FLOOR = 0.035;
/** The hull's edges on the ground: its half-width, its nose, its tail, and where the bin meets the cab. */
const HX = 0.29, NOSE = 0.41, TAIL = -0.53, SPLIT = -0.05;
/** The bin's bottom edge, on its sides and tail. */
const RIM_X = 0.2, RIM_Y = 0.335, RIM_Z = -0.48;
/** How far inside its sides the plates are packed. */
const CLEAR = 0.05;
/** Its shoulder, elbow and wrist folded onto itself over the bin, clear of the plates' way (rad). */
const ARM_FOLD = [-1.7, 2, -1.87];
/** In the eggs' painted sheet (z-oeuf.webp, 1500 x 2000 from its top left), as x0, y0, x1, y1: its long strapped plate,
 * laid across a plate of the floor, and two whole panels, a vent with its lamp in the player's colour and a plain one. */
const STRAPPED = [1040, 470, 1470, 1790], PANELS = [[524, 330, 976, 892], [522, 1132, 978, 1624]];

const [_s, _h, _e, _k, _u, _d, _z] = [0, 0, 0, 0, 0, 0, 1].map((z) => new Vector3(0, 0, z));
const ramp = (t: number, a: number, b: number) => MathUtils.smootherstep(t, a, b);

/** The triangles of `mesh` sorted by `sort` (its connected pieces' bounds in `frame`, then each triangle's middle), each lot
 * a mesh of its own in `frame`, its paint as it was. */
function split(mesh: Mesh, frame: Object3D, sort: (lo: Vector3, hi: Vector3, mid: Vector3) => string): Map<string, Mesh> {
  const g = mesh.geometry, P = g.getAttribute('position'), n = g.index?.count ?? P.count;
  const m = new Matrix4().copy(frame.matrixWorld).invert().multiply(mesh.matrixWorld);
  const at = (i: number) => (g.index ? g.index.getX(i) : i);
  const pts = Array.from({ length: P.count }, (_, i) => new Vector3().fromBufferAttribute(P, i).applyMatrix4(m));
  // Pieces: triangles sharing a corner's place.
  const up = new Map<string, string>();
  const key = (p: Vector3) => p.toArray().map((x) => x.toFixed(3)).join();
  const find = (k: string): string => {
    while (up.get(k)! !== k) k = up.get(k)!;
    return k;
  };
  for (const p of pts) up.set(key(p), key(p));
  for (let t = 0; t < n; t += 3) for (const j of [1, 2]) up.set(find(key(pts[at(t)])), find(key(pts[at(t + j)])));
  const boxes = new Map<string, [Vector3, Vector3]>();
  for (let i = 0; i < n; i++) {
    const p = pts[at(i)], k = find(key(p));
    const b = boxes.get(k) ?? [p.clone(), p.clone()];
    b[0].min(p);
    b[1].max(p);
    boxes.set(k, b);
  }
  const lots = new Map<string, number[]>();
  for (let t = 0; t < n; t += 3) {
    const v = [0, 1, 2].map((j) => at(t + j));
    const mid = pts[v[0]].clone().add(pts[v[1]]).add(pts[v[2]]).divideScalar(3);
    const lot = sort(...boxes.get(find(key(pts[v[0]])))!, mid);
    lots.set(lot, [...(lots.get(lot) ?? []), ...v]);
  }
  const out = new Map<string, Mesh>();
  for (const [lot, list] of lots) {
    const cut = new BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) {
      const data = new Float32Array(list.length * a.itemSize);
      list.forEach((i, j) => { for (let c = 0; c < a.itemSize; c++) data[j * a.itemSize + c] = a.getComponent(i, c); });
      cut.setAttribute(name, new BufferAttribute(data, a.itemSize));
    }
    const piece = new Mesh(cut.applyMatrix4(m), mesh.material);
    piece.castShadow = mesh.castShadow;
    piece.receiveShadow = mesh.receiveShadow;
    out.set(lot, piece);
  }
  return out;
}

/** A plate from its hinge (z = 0) out to `reach`, `wide` across, its top at y = 0; one in six with the panels. */
function plate(wide: number, reach: number, n: number): BufferGeometry {
  const panels = n % 6 === 2, tiles = panels ? Math.max(2, Math.round(wide / reach)) : 1, one = wide / tiles;
  return mergeGeometries(Array.from({ length: tiles }, (_, i) => {
    const g = new BoxGeometry(one - 0.006, THICK, reach - 0.006).translate((i + 0.5) * one - wide / 2, -THICK / 2, reach / 2);
    const [x0, y0, x1, y1] = panels ? PANELS[i % 2] : STRAPPED;
    const long = Math.min(y1 - y0, ((x1 - x0) * wide) / reach), from = y0 + ((n * 0.37) % 1) * (y1 - y0 - long);
    const uv = g.getAttribute('uv'), N = g.getAttribute('normal');
    // Its top and underside show the paint; its edges, the sheet's bare steel.
    for (let k = 0; k < uv.count; k++) {
      const [a, b] = [uv.getX(k), uv.getY(k)];
      const [u, w] = Math.abs(N.getY(k)) < 0.5 ? [1250, 900] : panels ? [x0 + a * (x1 - x0), y0 + b * (y1 - y0)] : [x0 + b * (x1 - x0), from + a * long];
      uv.setXY(k, u / 1500, 1 - w / 2000);
    }
    return g;
  }));
}

/** The blocks: when they part, how long each is carried at least, how long after the one before; how high over the ground they go. */
const PART = 1.25, CARRY = 1.7, AFTER = 0.28, LIFT = 0.4;
/** An arm's reach out to its block, and back into the hull (s); its two links are of `TUBE` long tubes, one inside the other. */
const REACH = 0.55, TUBE = 0.5, TUBES = 3;

/** `mesh` cut in two by the plane where `axis` is `at`, its paint as it was: what lies under it, what lies over it. */
export function cut(mesh: Mesh, axis: 0 | 1 | 2, at: number): [Mesh, Mesh] {
  const g = mesh.geometry, names = Object.keys(g.attributes);
  const corner = (i: number) => names.map((n) => Array.from({ length: g.getAttribute(n).itemSize }, (_, c) => g.getAttribute(n).getComponent(i, c)));
  const where = names.indexOf('position');
  return [-1, 1].map((s) => {
    const out: number[][] = names.map(() => []);
    for (let t = 0; t < (g.index?.count ?? g.getAttribute('position').count); t += 3) {
      const tri = [0, 1, 2].map((j) => corner(g.index ? g.index.getX(t + j) : t + j));
      const poly: number[][][] = [];
      tri.forEach((a, j) => {
        const b = tri[(j + 1) % 3], da = s * (a[where][axis] - at), db = s * (b[where][axis] - at);
        if (da >= 0) poly.push(a);
        if (da * db < 0) poly.push(a.map((v, n) => v.map((x, c) => x + ((b[n][c] - x) * da) / (da - db))));
      });
      for (let j = 2; j < poly.length; j++) for (const p of [poly[0], poly[j - 1], poly[j]]) p.forEach((v, n) => out[n].push(...v));
    }
    const piece = new BufferGeometry();
    names.forEach((n, i) => piece.setAttribute(n, new BufferAttribute(new Float32Array(out[i]), g.getAttribute(n).itemSize)));
    const o = new Mesh(piece, mesh.material);
    o.castShadow = o.receiveShadow = true;
    return o;
  }) as [Mesh, Mesh];
}

/** A quarter of the cabin on its plate of the floor: where it leaves from and lands, its top over its foot and where it is gripped along it, when it goes; the
 * arm that carries it: its shoulder, its two links' tubes, its hand. */
type Block = { o: Group; from: Vector3; to: Vector3; top: number; grip: number; start: number; carry: number; walls: Group; side: number; ahead: number; shoulder: Vector3; links: Mesh[][]; joints: Object3D[] };

type Hinge = { o: Object3D; axis: 'x' | 'z'; from: number; start: number; turn: number };

export class ZBase {
  private readonly top = new Group();
  private readonly blocks: Block[] = [];
  private readonly cabin = new Group();
  private readonly arms = new Group();
  private readonly steel: MeshStandardMaterial;
  private readonly hinges: Hinge[] = [];
  /** A pack: where it starts from, as far in from its place on the ground as `inside`, as high as `up`; when it comes out. */
  private readonly packs: { o: Object3D; inside: number; up: number; span: number[] }[] = [];
  /** The machine's own parts and their rest heights, its lamps. */
  private readonly body: [Object3D, number][];
  private readonly lamps: Object3D[] = [];
  /** The hatch's dark bottom, and its two shutters, which slide out from under the floor. */
  private readonly bed: Mesh;
  private readonly doors: Mesh[];
  private readonly shut: number;
  private readonly joints: Object3D[];
  private readonly floor = new Group();
  private readonly mat: MeshStandardMaterial;
  /** How long it takes (s). */
  readonly length: number;
  private done = false;

  /** `half`: half the width of the floor it makes. */
  constructor(machine: Object3D, half: number) {
    machine.updateWorldMatrix(true, true);
    const skin = (machine.getObjectByName('corps') as Mesh | undefined)?.material as MeshStandardMaterial | undefined;
    this.mat = owned(skin ? skin.clone() : new MeshStandardMaterial({ color: new Color(0x5a5650), roughness: 0.7 }));
    if (skin) this.mat.onBeforeCompile = skin.onBeforeCompile;
    if (skin) this.mat.customProgramCacheKey = skin.customProgramCacheKey;
    if (eggPaint) Object.assign(this.mat, eggPaint, { roughnessMap: null, metalnessMap: null, emissiveMap: null });
    this.mat.color.setRGB(0.6, 0.66, 0.76); // the machine's own dark steel
    this.steel = owned(this.mat.clone()); // the arms': the same paint, lighter
    this.steel.onBeforeCompile = this.mat.onBeforeCompile;
    this.steel.customProgramCacheKey = this.mat.customProgramCacheKey;
    this.steel.color.setRGB(2.1, 2.9, 4);
    machine.add(this.top, this.floor, this.cabin, this.arms);
    this.joints = ['zepaule', 'zcoude', 'zpoignet'].map((n) => machine.getObjectByName(n)).filter((o): o is Object3D => !!o);
    const cab: Mesh[] = [];
    const sides: [string, Mesh][] = [];
    for (const name of ['corps', 'cyan_drone_glow', 'feu_drone_glow']) {
      const mesh = machine.getObjectByName(name) as Mesh | undefined;
      if (!mesh) continue;
      const lots = split(mesh, machine, (lo, hi, mid) => {
        if ((lo.y + hi.y) / 2 < 0.2) return 'hull';
        const side = mid.x > 0 ? 'right' : 'left';
        if (hi.x - lo.x > 0.4 && hi.y > 0.45) return Math.abs(mid.x) > 0.17 ? side : mid.z < -0.42 ? 'tail' : 'cab';
        // Its corner posts and its lamps go with its sides.
        if (lo.y > 0.3 && hi.x - lo.x < 0.1 && Math.abs(mid.x) > 0.15 && mid.z < 0.05) return side;
        return Math.max(-lo.z, hi.z) < 0.08 ? 'top' : 'cab'; // the arm's own foot stays
      });
      for (const [lot, piece] of lots) {
        if (lot === 'cab') {
          cab.push(piece);
          continue;
        }
        if (name !== 'corps') this.lamps.push(piece);
        if (lot !== 'hull' && lot !== 'top') sides.push([lot, piece]);
        (lot === 'top' ? this.top : machine).add(piece);
      }
      // Its own place is a bone of the machine's one skin (models.ts rigidSkin): nothing of it is drawn there any more.
      mesh.scale.setScalar(0);
    }
    for (const n of ['ztourelle', 'cargo']) {
      const o = machine.getObjectByName(n);
      if (o) this.top.attach(o);
    }

    // The packs: one against each side of the bin and its tail, one flat under the cab, whose plates carry the corners'.
    const [ahead, behind] = [half - NOSE, half + TAIL];
    let last = 0;
    const later: [Object3D, number, boolean, number, number, number, number][] = [];
    const pack = (yaw: number, x: number, z: number, wide: number, reach: number, inside: number, up: number, span: number[], right: number, left: number, wall?: string) => {
      const n = Math.max(1, Math.ceil(reach / PACK)), d = reach / n;
      const root = new Group();
      root.rotation.y = yaw;
      root.position.set(x, 0, z);
      this.floor.add(root);
      const slide = new Group();
      root.add(slide);
      this.packs.push({ o: slide, inside, up, span });
      let from: Object3D = slide;
      for (let k = 0; k < n; k++) {
        const o = this.leaf(from, plate(wide, d, k + this.packs.length), k ? d : 0);
        this.hinges.push({ o, axis: 'x', from: k ? -Math.PI : wall ? -Math.PI / 2 : 0, start: k ? span[1] + NEXT * (k - 1) : span[0], turn: k ? TURN : span[1] - span[0] });
        later.push([o, this.packs.length < 3 ? 2 * this.packs.length - 2 : 0, this.packs.length < 3 && k === n - 1, wide, d, right, left]);
        if (!k && wall) {
          // The bin's own side stands against its first plate, and lies down with it.
          slide.position.set(0, up, -inside);
          o.rotation.x = -Math.PI / 2;
          o.updateWorldMatrix(true, false);
          for (const [side, piece] of sides) if (side === wall) o.attach(piece);
        }
        from = o;
      }
      last = Math.max(last, span[1] + NEXT * (n - 1));
    };
    // Seen from the side it goes to, a pack's right is the machine's tail on its right side, its nose on the left one.
    const [rear, fore] = [SPLIT - TAIL, half - SPLIT];
    pack(Math.PI / 2, HX, TAIL + rear / 2, rear, half - HX, HX - RIM_X + CLEAR, RIM_Y, OPEN, behind, fore, 'right');
    pack(-Math.PI / 2, -HX, TAIL + rear / 2, rear, half - HX, HX - RIM_X + CLEAR, RIM_Y, OPEN, fore, behind, 'left');
    pack(Math.PI, 0, TAIL, 0.42, behind, RIM_Z - TAIL + CLEAR, RIM_Y, OPEN, HX - 0.21, HX - 0.21, 'tail');
    pack(0, 0, NOSE, 0.42, ahead, 0.3, FLOOR, [0.9, 1.35], HX - 0.21, HX - 0.21);
    this.bed = this.leaf(this.floor, plate(2 * HX + 0.06, NOSE - TAIL + 0.06, 0), TAIL - 0.03);
    this.bed.material = owned(new MeshStandardMaterial({ color: 0x080a0c, roughness: 1 }));
    this.doors = [1, -1].map((s) => this.leaf(this.floor, plate(NOSE - TAIL, HX, 1).rotateY((s * Math.PI) / 2).translate(0, 0, (NOSE + TAIL) / 2), 0));
    // The corners', folded over on their plates, opened once those are down, a quarter of the floor after the other.
    let end = last;
    for (const [o, quarter, far, wide, d, ...sides] of later)
      sides.forEach((reach, i) => {
        if (reach < 0.02) return;
        const s = i ? -1 : 1, n = Math.ceil(reach / wide), w = reach / n;
        let from = o;
        if (far) {
          // The footprint's corner: a block's.
          const right = quarter === 0 ? 1 : -1, ahead = right * (i ? 1 : -1);
          this.block(cab, right, ahead, plate(d, w, 1 + quarter + i).translate(0, 0, -w / 2), d, w, last + QUARTER * (quarter + i) + NEXT * (n - 2) + TURN, new Vector3(right * (half - d / 2), FLOOR, ahead * (half - w / 2)));
        }
        for (let k = 0; k < n - +far; k++) {
          const g = plate(d, w, k + i + this.hinges.length).rotateY((s * Math.PI) / 2);
          const at = k ? s * w : (s * wide) / 2;
          const leaf = this.leaf(from, k ? g : g.translate(0, 0, d / 2), 0);
          leaf.position.x = at;
          this.hinges.push({ o: leaf, axis: 'z', from: s * Math.PI, start: last + QUARTER * (quarter + i) + NEXT * k, turn: TURN });
          if (k) g.translate(0, 0, d / 2);
          from = leaf;
        }
        end = Math.max(end, last + QUARTER * (quarter + i) + NEXT * (n - 1));
      });
    for (const g of cab) g.geometry.dispose();
    this.shut = Math.max(end + TURN, ...this.blocks.map((b) => b.start + b.carry + REACH));
    this.length = this.shut + 1.1;
    this.body = machine.children.filter((o) => ![this.floor, this.cabin, this.arms].includes(o as Group) && !sides.some(([, p]) => p === o)).map((o) => [o, o.position.y]);
    this.step(0);
  }

  /** The quarter of `cab` on that side and that end, walled where it is cut, on its `pallet` of the floor, and its arm. */
  private block(cab: Mesh[], side: number, ahead: number, pallet: BufferGeometry, wide: number, long: number, ready: number, to: Vector3): void {
    const o = new Group();
    for (const mesh of cab) {
      const half = cut(mesh, 0, 0)[side > 0 ? 1 : 0], piece = cut(half, 2, SPLIT)[ahead > 0 ? 1 : 0];
      half.geometry.dispose();
      if (piece.geometry.getAttribute('position').count) o.add(piece);
      else piece.geometry.dispose();
    }
    const box = new Box3().setFromObject(o), c = box.getCenter(new Vector3()), size = box.getSize(new Vector3());
    for (const piece of o.children) (piece as Mesh).geometry.translate(-c.x, -box.min.y, -c.z);
    // Closed by plates of its own height where it was cut; the bin's halves, whose sides are down on the ground, all round.
    const walls = new Group();
    o.add(walls);
    const wall = (wide: number) => plate(wide, size.y, 2).rotateX(-Math.PI / 2);
    for (const s of ahead > 0 ? [-1] : [-1, 1]) {
      this.leaf(walls, wall(size.z).rotateY((s * side * Math.PI) / 2).translate((s * side * size.x) / 2, 0, 0), 0);
      this.leaf(walls, wall(size.x).rotateY(s * ahead > 0 ? 0 : Math.PI).translate(0, 0, (s * ahead * size.z) / 2), 0);
    }
    // A lid the arm grips: whole on the bin's halves, on the cab's, which slope to its nose, along the cut only.
    const lid = ahead < 0 ? size.z : 0.18;
    this.leaf(walls, plate(size.x, lid, 2).translate(0, size.y, -size.z / 2), 0);
    // Wider than its corner plate on the smallest footprints: over the rest of the floor, not out of it.
    const over = new Vector3(side * Math.max(0, size.x + THICK - wide) / 2, 0, ahead * Math.max(0, size.z + THICK - long) / 2);
    this.leaf(o, pallet.translate(over.x, 0, over.z), 0);
    this.cabin.add(o);
    const bar = (x: number, y: number, z: number, at = 0) => {
      const g = new BoxGeometry(x, y, z).translate(0, 0, at), uv = g.getAttribute('uv');
      // Each face a stretch of the strapped plate's paint.
      const [x0, y0, x1, y1] = STRAPPED;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, (x0 + uv.getX(k) * (x1 - x0)) / 1500, 1 - (y0 + uv.getY(k) * (y1 - y0) * 0.4) / 2000);
      const m = this.leaf(this.arms, g, 0);
      m.material = this.steel;
      return m;
    };
    const links = [0, 1].map((l) => Array.from({ length: TUBES }, (_, k) => {
      const w = 0.085 - 0.017 * k - 0.012 * l;
      return bar(w, w, TUBE, TUBE / 2);
    }));
    const joints = [0.12, 0.1, 0.11].map((w, k) => (k < 2 ? bar(w, w, w) : bar(0.16, 0.035, 0.16)));
    const start = PART + AFTER * this.blocks.length;
    // Set down once the floor has come up to its corner: it completes it.
    this.blocks.push({ o, walls, carry: Math.max(CARRY, ready - start + 0.4), from: new Vector3(c.x, box.min.y, c.z), to: to.sub(over), top: size.y, grip: (lid - size.z) / 2, start, side, ahead, shoulder: new Vector3(side * 0.25, 0.2, SPLIT + ahead * 0.2), links, joints });
  }

  /** The blocks and their arms `t` seconds in, the hull `dug` into the ground. */
  private carry(t: number, dug: number): void {
    for (const b of this.blocks) {
      const u = MathUtils.clamp((t - b.start) / b.carry, 0, 1), away = ramp(u, 0.12, 0.82);
      // Out of the others first, up, over to its corner, then straight down on it.
      b.o.position.lerpVectors(b.from, b.to, away);
      b.o.position.x += b.side * 0.1 * ramp(u, 0, 0.15) * (1 - away);
      b.o.position.z += b.ahead * 0.1 * ramp(u, 0, 0.15) * (1 - away);
      b.o.position.y = MathUtils.lerp(b.from.y, b.to.y, ramp(u, 0.72, 1)) + LIFT * ramp(u, 0.03, 0.4) * (1 - ramp(u, 0.72, 1));
      b.walls.position.y = -0.24 * (1 - ramp(t, 0.2, 0.9)); // out of the hull
      const out = ramp(t, b.start - REACH, b.start) * (1 - ramp(t, b.start + b.carry + 0.05, b.start + b.carry + REACH));
      const show = out > 0;
      for (const m of [...b.links.flat(), ...b.joints]) m.visible = show;
      if (!show) continue;
      // Its hand from the hull to the block's top, its elbow from flat along the hull to high over it.
      const s = _s.copy(b.shoulder);
      s.y -= dug;
      const hand = _h.copy(b.o.position);
      hand.y += b.top + 0.02;
      hand.z += b.grip;
      hand.lerpVectors(_e.copy(s).add(_k.set(0, 0, b.ahead * 0.12)), hand, out);
      hand.x += b.side * 0.8 * out * (1 - out); // round the cabin's flank, not through it
      const way = _k.subVectors(hand, s), d = way.length(), long = MathUtils.clamp(d * 0.6, TUBE, TUBE * TUBES * 0.94);
      way.normalize();
      const up = _u.set(b.side * (1 - out), out, -b.ahead * (1 - out) * 0.6);
      up.addScaledVector(way, -up.dot(way)).normalize();
      const elbow = _e.lerpVectors(s, hand, 0.5).addScaledVector(up, Math.sqrt(Math.max(0, long * long - (d * d) / 4)));
      [s, elbow, hand].forEach((p, i) => b.joints[i].position.copy(p));
      b.links.forEach((tubes, l) => {
        const [p, q] = l ? [elbow, hand] : [s, elbow], dir = _d.subVectors(q, p).normalize();
        tubes.forEach((o, k) => {
          o.position.copy(p).addScaledVector(dir, ((long - TUBE) * k) / (TUBES - 1));
          o.quaternion.setFromUnitVectors(_z, dir);
        });
      });
    }
  }

  private leaf(parent: Object3D, g: BufferGeometry, z: number): Mesh {
    const o = new Mesh(g, this.mat);
    o.castShadow = o.receiveShadow = true;
    o.position.z = z;
    parent.add(o);
    return o;
  }

  /** Where it is `t` seconds in, the works done in `left`: at their end its floor goes down into the ground, whose corners
   * would stick out from under a round building, then vanish. */
  step(t: number, left = Infinity): void {
    this.floor.position.y = -0.1 * (1 - ramp(left, 0.3, 1.1));
    this.cabin.position.y = -0.5 * (1 - ramp(left, 0.3, 1.5));
    if (this.done) return;
    const arm = ramp(t, ARM[0], ARM[1]);
    this.joints.forEach((j, i) => j.rotation.set(ARM_FOLD[i] * arm, 0, 0));
    const set = ramp(t, SETTLE[0], SETTLE[1]), dug = DIG * set + DIVE * ramp(t, this.shut - 0.1, this.shut + 0.7);
    for (const [o, y] of this.body) o.position.y = y - dug - (o === this.top ? DOWN * ramp(t, SINK[0], SINK[1]) : 0);
    this.bed.position.y = MathUtils.lerp(-0.06, 0.004, set);
    // Kept under the ground until the floor they come from under is down.
    const out = ramp(t, this.shut + 0.5, this.length);
    this.doors.forEach((o, i) => o.position.set((i ? -1 : 1) * HX * (1 - out), t < this.shut ? -0.06 : FLOOR - 0.003 - 0.012 * (1 - out), 0));
    for (const o of this.lamps) o.visible = t < this.shut;
    this.carry(t, dug);
    // Out over the tracks first, then down.
    for (const { o, inside, up, span: [a, b] } of this.packs) {
      const mid = (a + b) / 2;
      o.position.set(0, MathUtils.lerp(up, FLOOR, ramp(t, (a + mid) / 2, b)), -inside * (1 - ramp(t, a, mid)));
    }
    for (const h of this.hinges) h.o.rotation[h.axis] = h.from * (1 - ramp(t, h.start, h.start + h.turn));
    if (t >= this.length) this.settle();
  }

  /** All down: the plates, which no longer move, drawn as one (not the bin's sides, flat under theirs). */
  private settle(): void {
    this.done = true;
    for (const [o] of this.body) o.visible = false; // under its shutters
    this.arms.traverse((o) => o instanceof Mesh && o.geometry.dispose());
    this.arms.clear();
    this.floor.updateWorldMatrix(true, true);
    const inv = this.floor.matrixWorld.clone().invert();
    const parts: BufferGeometry[] = [], old: BufferGeometry[] = [];
    this.floor.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      old.push(o.geometry);
      if (o.material === this.mat) parts.push(o.geometry.applyMatrix4(inv.clone().multiply(o.matrixWorld)));
    });
    this.floor.clear();
    this.leaf(this.floor, mergeGeometries(parts), 0);
    for (const g of old) g.dispose();
  }
}
