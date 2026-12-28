import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Group, MathUtils, Matrix4, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { eggPaint, owned } from './models';

/**
 * The Drone turning into the base of the building it raises, as the eggs do: rigid plates on hinges, nothing swells nor
 * stretches (the user 28/12: « un processus mécanique exactement comme pour les œufs […] les pans de la benne s'étendent
 * et se déplient par terre »). The sides of its bin come down on the ground, each with the plates packed against it, which
 * unroll from its edge, end over end, then sideways, until they floor the footprint; meanwhile the bin's front lies back,
 * the arm folds over it, bin and cab come down between the tracks; last, the machine goes down a hatch that two shutters close flush.
 * Everything is laid out in the model's frame (`machine`, +z ahead), the sizes measured on drone-meshy.glb.
 */
const OPEN = [0.1, 1.1], ARM = [0.55, 1.2], SINK = [0.6, 1.1], SETTLE = [1.3, 2];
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

type Hinge = { o: Object3D; axis: 'x' | 'z'; from: number; start: number; turn: number };

export class ZBase {
  private readonly top = new Group();
  /** The bin's front, hinged at its bottom edge. */
  private readonly front = new Group();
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
    machine.add(this.top, this.floor);
    this.joints = ['zepaule', 'zcoude', 'zpoignet'].map((n) => machine.getObjectByName(n)).filter((o): o is Object3D => !!o);
    this.front.position.y = RIM_Y;
    this.top.add(this.front);
    const sides: [string, Mesh][] = [];
    for (const name of ['corps', 'cyan_drone_glow', 'feu_drone_glow']) {
      const mesh = machine.getObjectByName(name) as Mesh | undefined;
      if (!mesh) continue;
      const lots = split(mesh, machine, (lo, hi, mid) => {
        if ((lo.y + hi.y) / 2 < 0.2) return 'hull';
        const side = mid.x > 0 ? 'right' : 'left';
        if (hi.x - lo.x > 0.4 && hi.y > 0.45) return Math.abs(mid.x) > 0.17 ? side : mid.z < -0.42 ? 'tail' : mid.z > -0.08 ? 'front' : 'top';
        // Its corner posts and its lamps go with its sides.
        return lo.y > 0.3 && hi.x - lo.x < 0.1 && Math.abs(mid.x) > 0.15 && mid.z < 0.05 ? side : 'top';
      });
      for (const [lot, piece] of lots) {
        if (name !== 'corps') this.lamps.push(piece);
        if (lot === 'front') piece.position.y = -RIM_Y;
        else if (lot !== 'hull' && lot !== 'top') sides.push([lot, piece]);
        (lot === 'front' ? this.front : lot === 'top' ? this.top : machine).add(piece);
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
    const later: [Object3D, number, number, number, number, number][] = [];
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
        later.push([o, this.packs.length < 3 ? 2 * this.packs.length - 2 : 0, wide, d, right, left]);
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
    for (const [o, quarter, wide, d, ...sides] of later)
      sides.forEach((reach, i) => {
        if (reach < 0.02) return;
        const s = i ? -1 : 1, n = Math.ceil(reach / wide), w = reach / n;
        let from = o;
        for (let k = 0; k < n; k++) {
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
    this.shut = end + TURN;
    this.length = this.shut + 1.1;
    this.body = machine.children.filter((o) => o !== this.floor && !sides.some(([, p]) => p === o)).map((o) => [o, o.position.y]);
    this.step(0);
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
    this.front.rotation.x = (-Math.PI / 2) * ramp(t, OPEN[0], SINK[0]);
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
