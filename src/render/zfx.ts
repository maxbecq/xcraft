import { AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, EdgesGeometry, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, LineBasicMaterial, MathUtils, Matrix4, NearestFilter, PlaneGeometry, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, Quaternion, type Scene, TorusGeometry, Vector3 } from 'three';

/**
 * Rings of force sent from a caster to where its spell lands (the user 07/12, Impulsion magnétique and Gel électronique:
 * « un envoi comme des cercles concentriques envoyés plutôt qu'un éclair »): thin rings of light, each square to the
 * way it goes, flying one after the other and widening as they go.
 */
export class Pulses {
  private readonly geo = new TorusGeometry(1, 0.035, 6, 48);
  private live: { mesh: Mesh<TorusGeometry, MeshBasicMaterial>; from: Vector3; to: Vector3; age: number; T: number; r0: number; r1: number }[] = [];
  constructor(private readonly scene: Scene) {}

  /** `n` rings from → to, `gap` seconds apart, each taking `T`, widening from r0 to r1 (world units). */
  send(from: Vector3, to: Vector3, color: number, n: number, gap: number, T: number, r0: number, r1: number): void {
    for (let i = 0; i < n; i++) {
      const mesh = new Mesh(this.geo, new MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }));
      mesh.visible = false;
      this.scene.add(mesh);
      this.live.push({ mesh, from: from.clone(), to: to.clone(), age: -i * gap, T, r0, r1 });
    }
  }

  step(dt: number): void {
    this.live = this.live.filter((p) => {
      p.age += dt;
      if (p.age < 0) return true;
      const k = p.age / p.T;
      if (k >= 1) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        return false;
      }
      p.mesh.visible = true;
      p.mesh.position.lerpVectors(p.from, p.to, k);
      p.mesh.lookAt(p.to);
      p.mesh.scale.setScalar(p.r0 + (p.r1 - p.r0) * k);
      p.mesh.material.opacity = Math.min(1, k * 6) * (1 - k * k) * 0.95;
      return true;
    });
  }
}

/** Lines of field running over a shell, pole to pole, as one geometry of loops (a meridian each). */
function meridians(n: number): BufferGeometry {
  const pts: number[] = [];
  for (let m = 0; m < n; m++) {
    const a = (m / n) * Math.PI;
    for (let i = 0; i < 48; i++) {
      const [u, w] = [(i / 48) * Math.PI * 2, ((i + 1) / 48) * Math.PI * 2];
      for (const v of [u, w]) pts.push(Math.cos(a) * Math.sin(v) * 1.04, Math.cos(v) * 1.04, Math.sin(a) * Math.sin(v) * 1.04);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pts, 3));
  return g;
}

type Shell = { group: Group; skin: MeshStandardMaterial; cage: LineBasicMaterial; field: LineBasicMaterial; age: number; seen: boolean; gone: number; seed: number };

/**
 * A shell of magnetic stasis round what a Z spell holds (the user 07/12: « une gangue de stase magnétique autour de
 * chaque unité », and round the building the Gel électronique freezes): a faceted shell of dull green-grey metal
 * glass you see through, a cage of its edges, lines of field running over it pole to pole; it snaps shut round its
 * holder and stands still, its lines flickering a little, and falls away when the hold ends. Matter, no glow.
 */
export class Stasis {
  private readonly geo = new IcosahedronGeometry(1, 1);
  private readonly edges = new EdgesGeometry(this.geo);
  private readonly lines = meridians(6);
  private readonly live = new Map<number, Shell>();
  constructor(private readonly scene: Scene) {}

  /** The shell round one held, by id: its foot, its half-width and its height (world). Call every frame it holds. */
  put(id: number, foot: Vector3, r: number, h: number, color: number): void {
    let s = this.live.get(id);
    if (!s) {
      const group = new Group();
      const skin = new MeshStandardMaterial({ color: 0x8aa8a0, metalness: 0.85, roughness: 0.25, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide, flatShading: true });
      const cage = new LineBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false });
      const field = new LineBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending });
      group.add(new Mesh(this.geo, skin), new LineSegments(this.edges, cage), new LineSegments(this.lines, field));
      this.scene.add(group);
      s = { group, skin, cage, field, age: 0, seen: true, gone: 0, seed: id * 1.37 };
      this.live.set(id, s);
    }
    s.seen = true;
    s.gone = 0;
    // snaps shut: wide, then in past its size, then held
    const k = Math.min(1, s.age / 0.3);
    const snap = 1 + 0.35 * (1 - k) * Math.cos(k * Math.PI * 1.5);
    s.group.position.copy(foot).setY(foot.y + h * 0.5);
    s.group.scale.set(r * snap, h * 0.58 * snap, r * snap);
    s.group.rotation.y = s.seed;
    this.shade(s, Math.min(1, s.age / 0.2));
  }

  private shade(s: Shell, k: number): void {
    const flicker = 0.75 + 0.25 * Math.sin(s.age * 23 + s.seed) * Math.sin(s.age * 7.1);
    s.skin.opacity = 0.3 * k;
    s.cage.opacity = 0.7 * k;
    s.field.opacity = 0.55 * k * flicker;
  }

  /** Ages the shells; those not put this frame fall away, swelling and fading, then are taken out. */
  step(dt: number): void {
    for (const [id, s] of this.live) {
      s.age += dt;
      if (!s.seen) {
        s.gone += dt;
        const k = 1 - s.gone / 0.3;
        if (k <= 0) {
          this.scene.remove(s.group);
          s.skin.dispose();
          s.cage.dispose();
          s.field.dispose();
          this.live.delete(id);
          continue;
        }
        s.group.scale.multiplyScalar(1 + dt * 1.2);
        this.shade(s, k);
      }
      s.seen = false;
    }
  }
}

/** Each beacon model's geometry cut once in two: its body, and its horns over `cut` of its height, centred on their axis. */
const cuts = new WeakMap<BufferGeometry, { body: BufferGeometry; horns: BufferGeometry; cx: number; cz: number }>();
function cutHorns(g: BufferGeometry, cut: number) {
  let c = cuts.get(g);
  if (c) return c;
  const pos = g.getAttribute('position');
  g.computeBoundingBox();
  const box = g.boundingBox!;
  const y0 = box.min.y + (box.max.y - box.min.y) * cut;
  const index = g.index ? Array.from(g.index.array) : [...Array(pos.count).keys()];
  const low: number[] = [];
  const high: number[] = [];
  let [sx, sz, n] = [0, 0, 0];
  for (let i = 0; i < index.length; i += 3) {
    const tri = [index[i], index[i + 1], index[i + 2]];
    const up = tri.reduce((s, v) => s + pos.getY(v), 0) / 3 > y0;
    (up ? high : low).push(...tri);
    if (up) for (const v of tri) (sx += pos.getX(v)), (sz += pos.getZ(v)), n++;
  }
  const [cx, cz] = n ? [sx / n, sz / n] : [0, 0];
  const body = g.clone();
  body.setIndex(low);
  const horns = g.clone();
  horns.setIndex(high);
  horns.translate(-cx, 0, -cz);
  c = { body, horns, cx, cz };
  cuts.set(g, c);
  return c;
}

/**
 * The Balise de vacarme's loudspeakers turning on their axis (the user 07/12: « il faut que les hauts parleurs
 * tournent »): its one model is cut in code over 62 % of its height, the horns turned there; `dt` seconds on.
 */
export function spinHorns(model: Object3D, dt: number): void {
  let horns = model.getObjectByName('vacarmeHorns') as Mesh | undefined;
  if (!horns) {
    let mesh: Mesh | undefined;
    model.traverse((o) => void (!mesh && o instanceof Mesh && (mesh = o)));
    if (!mesh) return;
    const c = cutHorns(mesh.geometry, 0.62);
    mesh.geometry = c.body;
    horns = new Mesh(c.horns, mesh.material);
    horns.name = 'vacarmeHorns';
    horns.castShadow = mesh.castShadow;
    horns.position.set(c.cx, 0, c.cz);
    mesh.add(horns);
  }
  horns.rotation.y += dt * 1.6;
}

/**
 * Fronts of pressure off a Balise de vacarme (the user 07/12: « une animation d'air montre l'intensité du son émis »):
 * a band of troubled air rising off the ground, pale and see-through, running out from the beacon to its reach, as tall
 * as the cry is loud, thinning as it goes. Air, no light.
 */
export class Fronts {
  private readonly geo = new CylinderGeometry(1, 1, 1, 64, 1, true).translate(0, 0.5, 0);
  private live: { mesh: Mesh<CylinderGeometry, MeshBasicMaterial>; age: number; T: number; R: number; h: number }[] = [];
  constructor(private readonly scene: Scene) {}

  send(at: Vector3, R: number, h: number, T: number): void {
    const mesh = new Mesh(this.geo, new MeshBasicMaterial({ color: 0xf4f0e4, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide }));
    mesh.position.copy(at);
    this.scene.add(mesh);
    this.live.push({ mesh, age: 0, T, R, h });
  }

  step(dt: number): void {
    this.live = this.live.filter((f) => {
      const k = (f.age += dt) / f.T;
      if (k >= 1) {
        this.scene.remove(f.mesh);
        f.mesh.material.dispose();
        return false;
      }
      const r = 0.3 + f.R * Math.sqrt(k);
      f.mesh.scale.set(r, f.h * (1 - k * 0.7), r);
      f.mesh.material.opacity = 0.22 * Math.min(1, k * 8) * (1 - k);
      return true;
    });
  }
}

/** Preview only: ?nanites=b shows the Nuage de nanites' second track (a mesh of hexagonal plates), else the swarm in formation. */
const NANITES = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('nanites') ?? 'a' : 'a';
const MAX_FLAKES = 2400;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/**
 * The Nuage de nanites round each machine it covers (the user 07/12: « une idée plus technologique et moins
 * basique/magique »): micro-machines, small flakes of dull metal, no glow. Two tracks to choose from:
 * - a, a swarm in formation: three bands of flakes orbiting the machine, closing every two seconds into a lattice
 *   shell over it, then opening into bands again;
 * - b, a mesh of hexagonal plates fitting themselves together over it one by one, a few flakes crawling over it.
 */
export class Nanites {
  private readonly flakes = new InstancedMesh(new BoxGeometry(0.12, 0.12, 0.02), new MeshStandardMaterial({ color: 0x8a9290, metalness: 0.7, roughness: 0.6 }), MAX_FLAKES);
  private readonly plates = new InstancedMesh(new CylinderGeometry(1, 1, 0.012, 6).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: 0x3e4644, metalness: 0.9, roughness: 0.3, transparent: true, opacity: 0.85 }), MAX_FLAKES);
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();
  private readonly at = new Vector3();
  private readonly ages = new Map<number, { age: number; seen: boolean }>();
  private nf = 0;
  private np = 0;
  constructor(scene: Scene) {
    for (const im of [this.flakes, this.plates]) {
      im.count = 0;
      im.frustumCulled = false;
      im.castShadow = false;
      scene.add(im);
    }
  }

  /** Called every frame for each machine it covers: its foot, half-width, height. */
  put(id: number, foot: Vector3, r: number, h: number, t: number): void {
    const a = this.ages.get(id) ?? { age: 0, seen: true };
    a.seen = true;
    this.ages.set(id, a);
    const centre = this.at.copy(foot).setY(foot.y + h * 0.5);
    const R = r + 0.25;
    const H = h * 0.6 + 0.15;
    const grow = Math.min(1, a.age / 0.6);
    const point = (i: number, n: number, out: Vector3) => {
      // a point of a lattice over the shell (fibonacci sphere), squashed to its height
      const y = 1 - (2 * (i + 0.5)) / n;
      const rr = Math.sqrt(1 - y * y);
      return out.set(Math.cos(i * GOLDEN) * rr * R, y * H, Math.sin(i * GOLDEN) * rr * R);
    };
    if (NANITES === 'b') {
      const n = 46;
      for (let i = 0; i < n && this.np < MAX_FLAKES; i++) {
        const k = Math.min(1, Math.max(0, (a.age - i * 0.035) / 0.25));
        if (k <= 0) continue;
        const p = point(i, n, this.s);
        const dir = p.clone().normalize();
        this.q.setFromUnitVectors(new Vector3(0, 0, 1), dir);
        // each plate flies in from further out and settles
        const pos = p.multiplyScalar(1 + (1 - k) * 0.8).add(centre);
        const size = 0.17 * Math.min(R, 1.2) * (0.6 + 0.4 * k);
        this.m.compose(pos, this.q, new Vector3(size, size, 1));
        this.plates.setMatrixAt(this.np++, this.m);
      }
      for (let i = 0; i < 14 && this.nf < MAX_FLAKES; i++) {
        const lat = Math.sin(t * 0.7 + i) * 0.8;
        const lon = t * (0.8 + (i % 3) * 0.3) + i * 2.1;
        const pos = new Vector3(Math.cos(lon) * Math.cos(lat) * R * 1.05, Math.sin(lat) * H * 1.05, Math.sin(lon) * Math.cos(lat) * R * 1.05);
        this.q.setFromUnitVectors(new Vector3(0, 0, 1), pos.clone().normalize());
        this.m.compose(pos.add(centre), this.q, this.s.set(grow, grow, 1));
        this.flakes.setMatrixAt(this.nf++, this.m);
      }
    } else {
      const n = 96;
      // 0: three orbiting bands, 1: the lattice shell; two seconds each, closing and opening in half a second
      const phase = (a.age + id * 0.37) % 4;
      const shell = MathUtils.smoothstep(phase, 1.6, 2.1) * (1 - MathUtils.smoothstep(phase, 3.6, 4.1));
      for (let i = 0; i < n && this.nf < MAX_FLAKES; i++) {
        const band = i % 3;
        const ang = (Math.floor(i / 3) / (n / 3)) * Math.PI * 2 + t * (band === 1 ? -1.6 : 1.3);
        const ring = new Vector3(Math.cos(ang) * R * (1 + band * 0.12), (band - 1) * H * 0.55, Math.sin(ang) * R * (1 + band * 0.12));
        const lat = point(i, n, new Vector3()).applyAxisAngle(new Vector3(0, 1, 0), t * 0.4);
        const pos = ring.lerp(lat, shell).multiplyScalar(0.3 + 0.7 * grow);
        this.q.setFromUnitVectors(new Vector3(0, 0, 1), pos.clone().normalize());
        this.m.compose(pos.add(centre), this.q, this.s.set(1, 1, 1));
        this.flakes.setMatrixAt(this.nf++, this.m);
      }
    }
  }

  /** Ages the swarms, forgets those not put, and shows this frame's flakes. Call once a frame, after the puts. */
  step(dt: number): void {
    for (const [id, a] of this.ages) {
      if (!a.seen) this.ages.delete(id);
      else (a.age += dt), (a.seen = false);
    }
    this.flakes.count = this.nf;
    this.plates.count = this.np;
    this.flakes.instanceMatrix.needsUpdate = this.plates.instanceMatrix.needsUpdate = true;
    this.nf = this.np = 0;
  }
}

/** Preview only: ?balise=lcd shows the Balise de révélation's LCD track, else the radar sweep (Effects.zSpells). */
export const BALISE = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('balise') ?? '' : '';
const CELLS = 40;
const PX = 256;
// the seven segments (a b c d e f g) lit for each digit
const SEGS = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];

/**
 * The Balise de révélation as an LCD screen laid on the ground (the user 07/12: « tente une version un peu plus
 * inventive, LCD »): a disc of square pixels on a grid, a scan line running down it and leaving lit cells fading
 * behind, a few cells blinking where it finds something, the seconds left in big seven-segment digits, the whole
 * flickering now and then. It switches on from the centre out once the beacon is down.
 */
export class Lcd {
  private readonly screens = new Map<string, { mesh: Mesh; ctx: CanvasRenderingContext2D; tex: CanvasTexture; lit: Float32Array; age: number; seen: boolean; next: number }>();
  private readonly geo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  constructor(private readonly scene: Scene) {}

  put(key: string, at: Vector3, R: number, left: number): void {
    let s = this.screens.get(key);
    if (!s) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = PX;
      const ctx = canvas.getContext('2d')!;
      const tex = new CanvasTexture(canvas);
      tex.magFilter = NearestFilter;
      const mesh = new Mesh(this.geo, new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      s = { mesh, ctx, tex, lit: new Float32Array(CELLS * CELLS), age: 0, seen: true, next: 0 };
      this.screens.set(key, s);
    }
    s.seen = true;
    s.mesh.position.copy(at).setY(at.y + 0.07);
    s.mesh.scale.set(R * 2, 1, R * 2);
    if (s.age < s.next) return;
    s.next = s.age + 1 / 15; // an LCD's refresh, not the game's
    const { ctx, lit } = s;
    const c = CELLS / 2;
    const on = Math.min(1, s.age / 0.7) * (c + 1); // switching on from the centre out
    const row = Math.floor(((s.age * 0.6) % 1) * CELLS);
    for (let i = 0; i < lit.length; i++) lit[i] *= 0.82;
    for (let x = 0; x < CELLS; x++) lit[row * CELLS + x] = 1;
    if (Math.random() < 0.5) lit[Math.floor(Math.random() * lit.length)] = 1;
    // seven-segment seconds, two digits, each 6 cells wide and 11 high
    const digits = new Set<number>();
    const secs = Math.min(99, Math.max(0, Math.ceil(left)));
    const seg = (x0: number, y0: number, d: number) => {
      const lines: Record<string, [number, number, number, number]> = { a: [1, 0, 4, 0], b: [5, 1, 5, 4], c: [5, 6, 5, 9], d: [1, 10, 4, 10], e: [0, 6, 0, 9], f: [0, 1, 0, 4], g: [1, 5, 4, 5] };
      for (const k of SEGS[d]) {
        const [x1, y1, x2, y2] = lines[k];
        for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) digits.add((y0 + y) * CELLS + x0 + x);
      }
    };
    seg(c - 7, c - 5, Math.floor(secs / 10));
    seg(c + 1, c - 5, secs % 10);
    const flicker = Math.random() < 0.08 ? 0.55 : 1;
    const cell = PX / CELLS;
    ctx.clearRect(0, 0, PX, PX);
    for (let y = 0; y < CELLS; y++)
      for (let x = 0; x < CELLS; x++) {
        const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
        if (d > c || d > on) continue;
        const i = y * CELLS + x;
        const v = digits.has(i) ? 1 : lit[i] * 0.8;
        // the panel's dark green ground, its cells lit in LCD green, a black gap between cells
        ctx.fillStyle = v > 0.05 ? `rgba(${110 + 90 * v},255,${70 + 60 * v},${(0.35 + 0.6 * v) * flicker})` : `rgba(30,70,24,${0.35 * flicker})`;
        ctx.fillRect(x * cell + 0.6, y * cell + 0.6, cell - 1.2, cell - 1.2);
      }
    s.tex.needsUpdate = true;
  }

  step(dt: number): void {
    for (const [key, s] of this.screens) {
      if (s.seen) {
        s.age += dt;
        s.seen = false;
        continue;
      }
      this.scene.remove(s.mesh);
      (s.mesh.material as MeshBasicMaterial).dispose();
      s.tex.dispose();
      this.screens.delete(key);
    }
  }
}
