import { BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, type Scene, Vector3 } from 'three';

/**
 * The grass Gaïa sows as she walks (the user 03/12: grass grows just ahead of her and is gone behind her; then smaller,
 * closer to her, more like real grass). Low tufts of thin blades and a rare flower spring up from the ground just
 * in front of her hem, stand a while as she passes, then wither and draw back into the ground: no lasting trace.
 * Render only, one pool of tufts for every Gaïa (reused oldest first), one draw.
 */
const POOL = 400;
/** A tuft's life (s): rising, standing, withering back into the ground. */
const RISE = 0.45, STAND = 1.8, WITHER = 1.1;
/** Model units: how far ahead of her centre a patch rises, how wide the band is each side, how far apart patches are. */
const AHEAD = 1.55, HALF = 1.1, STEP = 0.3, PER = 6;
/** A tuft's height and spread, model units. */
const SIZE = 0.42;

const GREEN = new Color(0xffffff), DRY = new Color(0x9a8040);

function tuftGeometry(): BufferGeometry {
  const pos: number[] = [], col: number[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const base = new Color(0x26401a);
  // Several greens, as a real sward: yellow-green, fresh, blue-green, dark.
  const greens = [0x7da23c, 0x8fb54a, 0x5f8f3a, 0x6c9a52, 0x4f7a2e, 0x9aa85a].map((c) => new Color(c));
  const tri = (a: number[], b: number[], c: number[], ca: Color, cb: Color, cc: Color) => {
    pos.push(...a, ...b, ...c);
    col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
  };
  // Blades: thin, many, mostly short with a few long ones, each bending its own way, some near upright.
  for (let i = 0; i < 64; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.5, h = 0.12 + rnd() ** 1.8 * 0.5, w = 0.012 + rnd() * 0.014;
    const lean = rnd() * rnd() * 0.45 * (0.5 + h), twist = a + (rnd() - 0.5) * 1.2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, dx = Math.cos(twist), dz = Math.sin(twist), sx = -dz * w, sz = dx * w;
    // Bent: most of the lean in its upper half.
    const mid = [x + dx * lean * 0.25, h * 0.55, z + dz * lean * 0.25], top = [x + dx * lean, h, z + dz * lean];
    const t = greens[Math.floor(rnd() * greens.length)].clone().multiplyScalar(0.85 + rnd() * 0.3), m = base.clone().lerp(t, 0.6);
    tri([x - sx, 0, z - sz], [x + sx, 0, z + sz], [mid[0] + sx * 0.7, mid[1], mid[2] + sz * 0.7], base, base, m);
    tri([x - sx, 0, z - sz], [mid[0] + sx * 0.7, mid[1], mid[2] + sz * 0.7], [mid[0] - sx * 0.7, mid[1], mid[2] - sz * 0.7], base, m, m);
    tri([mid[0] - sx * 0.7, mid[1], mid[2] - sz * 0.7], [mid[0] + sx * 0.7, mid[1], mid[2] + sz * 0.7], top, m, m, t);
  }
  // Two small wild flowers on thin stems, among the blades.
  const petals = [new Color(0xeeeadc), new Color(0xe8c840)];
  for (let i = 0; i < 2; i++) {
    const a = rnd() * Math.PI * 2, r = 0.1 + rnd() * 0.2, h = 0.3 + rnd() * 0.15, c = petals[i], heart = new Color(0xd9a520);
    const x = Math.cos(a) * r, z = Math.sin(a) * r, s = 0.07;
    for (let k = 0; k < 5; k++) {
      const p = (k / 5) * Math.PI * 2, q = ((k + 0.5) / 5) * Math.PI * 2;
      tri([x, h + 0.01, z], [x + Math.cos(p) * s * 0.35, h, z + Math.sin(p) * s * 0.35], [x + Math.cos(q) * s, h + 0.015, z + Math.sin(q) * s], heart, c, c);
    }
    tri([x - 0.008, 0, z], [x + 0.008, 0, z], [x, h, z], base, base, base);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  // Lit as the ground they grow from.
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
   * walking (0–1), at time `t` (s): a patch rises ahead of her each STEP of ground she covers.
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

  /** Every tuft at time `t` (s): rising, standing, withering back in; the dead ones shrunk away. */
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
      // Up with a little spring, then down and in, drying as it goes.
      const up = age < 0 ? 0 : age < RISE ? 1 - (1 - age / RISE) ** 3 * Math.cos((age / RISE) * 2.4) : 1;
      const w = Math.max(0, (age - RISE - STAND) / WITHER);
      const h = up * (1 - w * w), spread = Math.min(1, up * 1.2) * (1 - 0.4 * w);
      Q.setFromAxisAngle(UP, f.yaw);
      P.set(f.x, f.y - 0.15 * f.size * w, f.z);
      S.set(f.size * spread, f.size * Math.max(0.001, h), f.size * spread);
      this.mesh.setMatrixAt(i, M.compose(P, Q, S));
      this.mesh.setColorAt(i, C.copy(GREEN).lerp(DRY, Math.min(1, w * 1.6)));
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
