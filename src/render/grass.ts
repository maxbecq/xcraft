import { BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, type Scene, Vector3 } from 'three';

/**
 * The ivy Gaïa leaves on the ground as she walks (the user 03/12: ivy, not grass, growing on the ground in her wake;
 * 04/12: a thinner trail, gone sooner and more gradually, the same ivy as on her robe). Patches of ivy creep out from
 * under her hem: runners spread flat over the ground, their lobed leaves unfold along them, pale veins and now and
 * then a small gold flower as on her robe; the patch stays a short while behind her, then dries brown and draws back
 * into the ground little by little: no lasting trace.
 * Render only, one pool of patches for every Gaïa (reused oldest first), one draw.
 */
const POOL = 400;
/** A patch's life (s): creeping out, staying, drying back into the ground. */
const RISE = 0.6, STAND = 0.9, WITHER = 1.8;
/** Model units: how far ahead of her centre a patch starts (under her), how wide the band is each side, how far apart patches are. */
const AHEAD = 0, HALF = 0.7, STEP = 0.3, PER = 3;
/** A patch's spread, model units. */
const SIZE = 0.5;

// under full sun on the flat ground, the leaves' own greens came out lime (03/12): dimmed as a whole
const GREEN = new Color(0.6, 0.6, 0.6), DRY = new Color(0x5a4426);

/** An ivy leaf's outline: five rounded lobes, a notch at the stalk; radius at angle `a` off the leaf's axis. */
const lobes = (a: number) => (0.72 + 0.28 * Math.cos(5 * a)) * (1 - 0.45 * Math.exp(-((Math.abs(a) - Math.PI) ** 2) / 0.12));

function tuftGeometry(): BufferGeometry {
  const pos: number[] = [], col: number[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const stem = new Color(0x5a5a28);
  // Ivy greens, those of her robe's ivy: deep to fresh, younger and lighter leaves at the runners' tips; pale veins.
  const greens = [0x2f6a22, 0x3d7e2a, 0x2a5e1e, 0x4a8a30, 0x36722a].map((c) => new Color(c)), young = new Color(0x7aae44);
  const vein = new Color(0xb8d27c), petal = new Color(0xf2dc96), pistil = new Color(0xd8a033);
  const tri = (a: number[], b: number[], c: number[], ca: Color, cb: Color, cc: Color) => {
    pos.push(...a, ...b, ...c);
    col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
  };
  const leaf = (x: number, z: number, dir: number, size: number, c: Color) => {
    // Lying on the ground, its tip a little up; a fan of 20 slices from a lighter heart, the veins' meeting point.
    const cx = x + Math.cos(dir) * size * 0.6, cz = z + Math.sin(dir) * size * 0.6, y0 = 0.012 + rnd() * 0.01;
    const heart = c.clone().lerp(young, 0.45), rim = c.clone().multiplyScalar(0.55);
    const pt = (a: number) => {
      const r = lobes(a) * size * 0.75;
      const u = Math.cos(a) * r, w = Math.sin(a) * r;
      return [cx + Math.cos(dir) * u - Math.sin(dir) * w, y0 + 0.004 + Math.max(0, u) * 0.18, cz + Math.sin(dir) * u + Math.cos(dir) * w];
    };
    const n = 20;
    for (let k = 0; k < n; k++) {
      const a0 = -Math.PI + (k / n) * 2 * Math.PI, a1 = -Math.PI + ((k + 1) / n) * 2 * Math.PI;
      tri([cx, y0 + 0.012, cz], pt(a1), pt(a0), heart, rim, rim); // facing up: lit from above
    }
    // The midrib and two side veins, from the heart out to the lobes, just above the leaf.
    for (const a of [0, 1.25, -1.25]) {
      const e = pt(a), r = lobes(a) * size * 0.75 * 0.8, w = size * (a ? 0.025 : 0.04);
      const ex = cx + (e[0] - cx) * 0.8, ez = cz + (e[2] - cz) * 0.8, ey = y0 + 0.016 + Math.max(0, Math.cos(a) * r) * 0.18;
      const sx = -Math.sin(dir + a) * w, sz = Math.cos(dir + a) * w;
      tri([cx - sx, y0 + 0.016, cz - sz], [ex, ey, ez], [cx + sx, y0 + 0.016, cz + sz], vein, vein, vein);
    }
  };
  // A small gold flower lying on the leaves: five petals round a darker heart.
  const flower = (x: number, z: number, size: number) => {
    const y = 0.05;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + rnd(), d = 0.45;
      const tip = [x + Math.cos(a) * size, y, z + Math.sin(a) * size];
      const l = [x + Math.cos(a - d) * size * 0.45, y, z + Math.sin(a - d) * size * 0.45];
      const r = [x + Math.cos(a + d) * size * 0.45, y, z + Math.sin(a + d) * size * 0.45];
      tri([x, y + 0.004, z], r, tip, pistil, petal, petal);
      tri([x, y + 0.004, z], tip, l, pistil, petal, petal);
    }
  };
  // Runners from the patch's heart, curving over the ground, leaves on alternate sides, smaller towards the tip.
  for (let i = 0; i < 5; i++) {
    let a = (i / 5) * Math.PI * 2 + rnd() * 0.6, x = (rnd() - 0.5) * 0.08, z = (rnd() - 0.5) * 0.08;
    const len = 0.3 + rnd() * 0.25, bend = (rnd() - 0.5) * 3, steps = 7;
    for (let k = 0; k < steps; k++) {
      const seg = len / steps, nx = x + Math.cos(a) * seg, nz = z + Math.sin(a) * seg, w = 0.007, sx = -Math.sin(a) * w, sz = Math.cos(a) * w;
      tri([x - sx, 0.01, z - sz], [x + sx, 0.01, z + sz], [nx + sx, 0.01, nz + sz], stem, stem, stem);
      tri([x - sx, 0.01, z - sz], [nx + sx, 0.01, nz + sz], [nx - sx, 0.01, nz - sz], stem, stem, stem);
      const tip = k / steps, side = k % 2 ? 1 : -1;
      const c = greens[Math.floor(rnd() * greens.length)].clone().lerp(young, tip * tip * 0.6);
      leaf(nx, nz, a + side * (0.9 + rnd() * 0.4), (0.15 - tip * 0.06) * (0.85 + rnd() * 0.3), c);
      x = nx;
      z = nz;
      a += (bend / steps) * (0.6 + rnd() * 0.8);
    }
    if (i % 2 === 0) flower(x, z, 0.05 + rnd() * 0.02);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  // Lit as the ground they grow on.
  const n = new Float32Array(pos.length);
  for (let i = 1; i < n.length; i += 3) n[i] = 1;
  g.setAttribute('normal', new BufferAttribute(n, 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  return g;
}

type Tuft = { x: number; y: number; z: number; born: number; size: number; yaw: number };
// shortcut: a dead Gaïa's entry stays (a few numbers per god ever made); drop it if gods ever come by the hundred.
type Sower = { at?: [number, number]; dist: number };

const M = new Matrix4(), Q = new Quaternion(), P = new Vector3(), S = new Vector3(), UP = new Vector3(0, 1, 0), C = new Color();

export class GaiaGrass {
  private readonly mesh: InstancedMesh;
  private readonly tufts: (Tuft | undefined)[] = new Array(POOL);
  private next = 0;
  private alive = 0;
  private readonly sowers = new Map<number, Sower>();
  private seed = 1;

  constructor(scene: Scene, private readonly ground: (x: number, z: number) => number) {
    const mat = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
    mat.name = 'gaiagrass';
    this.mesh = new InstancedMesh(tuftGeometry(), mat, POOL);
    this.mesh.name = 'fx_gaiagrass';
    this.mesh.frustumCulled = false; // spread over the map
    this.mesh.userData.noPick = true;
    this.mesh.userData.noAo = true;
    M.makeScale(0, 0, 0);
    for (let i = 0; i < POOL; i++) {
      this.mesh.setMatrixAt(i, M);
      this.mesh.setColorAt(i, GREEN);
    }
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  private rnd(): number {
    return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
  }

  /**
   * One Gaïa (`id`) at world x, z facing `heading`, `scale` the world size of her model units, `walk` how much she is
   * walking (0–1), at time `t` (s): a patch creeps out from under her hem each STEP of ground she covers.
   */
  sow(id: number, x: number, z: number, heading: number, scale: number, walk: number, t: number): void {
    let s = this.sowers.get(id);
    if (!s) this.sowers.set(id, (s = { dist: 0 }));
    // A jump (teleport, first frame) is not a step.
    const moved = s.at ? Math.hypot(x - s.at[0], z - s.at[1]) : 0;
    s.at = [x, z];
    if (moved > 1 || walk < 0.3 || scale <= 0) return;
    s.dist += moved / scale;
    if (s.dist < STEP) return;
    s.dist %= STEP;
    const fx = Math.sin(heading), fz = Math.cos(heading);
    for (let k = 0; k < PER; k++) {
      // Across the band, a little off from patch to patch so no rows show.
      const across = ((k + 0.5) / PER - 0.5) * 2 * HALF + (this.rnd() - 0.5) * 0.45, on = AHEAD + (this.rnd() - 0.5) * 0.4;
      const wx = x + (fx * on + fz * across) * scale, wz = z + (fz * on - fx * across) * scale;
      this.tufts[this.next] = { x: wx, y: this.ground(wx, wz), z: wz, born: t + this.rnd() * 0.12, size: SIZE * scale * (0.7 + this.rnd() * 0.6), yaw: this.rnd() * 6.28 };
      this.next = (this.next + 1) % POOL;
    }
    this.alive += PER;
  }

  /** Every patch at time `t` (s): creeping out, staying, drying back in; the dead ones shrunk away. */
  update(t: number): void {
    if (!this.alive) return;
    let alive = 0;
    for (let i = 0; i < POOL; i++) {
      const f = this.tufts[i];
      if (!f) continue;
      const age = t - f.born;
      if (age > RISE + STAND + WITHER) {
        this.tufts[i] = undefined;
        M.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, M);
        continue;
      }
      alive++;
      // Creeps out from its heart, eased; drying, it browns first, then shrinks back and sinks, smoothly to nothing.
      const up = age < 0 ? 0 : age < RISE ? 1 - (1 - age / RISE) ** 3 : 1;
      const w0 = Math.min(1, Math.max(0, (age - RISE - STAND) / WITHER)), w = w0 * w0 * (3 - 2 * w0);
      const spread = up * (1 - w);
      Q.setFromAxisAngle(UP, f.yaw);
      P.set(f.x, f.y - 0.03 * f.size * w, f.z);
      S.set(f.size * spread, f.size * Math.max(0.001, up * (1 - w)), f.size * spread);
      this.mesh.setMatrixAt(i, M.compose(P, Q, S));
      this.mesh.setColorAt(i, C.copy(GREEN).lerp(DRY, Math.min(1, w0 * 1.8)));
    }
    this.alive = alive;
    this.mesh.visible = alive > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshLambertMaterial).dispose();
    this.mesh.dispose();
  }
}
