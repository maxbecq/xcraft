import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, type Scene, ShaderMaterial, Vector3 } from 'three';
import { isLite } from './textures';

/**
 * The ivy Gaïa leaves on the ground as she walks (the user 03/12: ivy, not grass, growing on the ground in her wake;
 * 04/12: a thinner trail, gone sooner and more gradually, the same ivy as on her robe; then lianas clinging to the
 * ground, not tufts). Ivy runners creep out from under her hem and trail back along her way, overlapping: thin stems
 * gripping the ground with rootlets, branching now and then, a few lobed leaves with pale veins as on her robe; each stays a short while behind her, then dries brown and draws back into the ground
 * little by little: no lasting trace.
 * Fresh, they glow a little, water-green, the glow going as they dry; now and then a fine light rises off them and
 * goes out (the user 05/12).
 * Render only, one pool of runners for every Gaïa (reused oldest first), one draw; one more for the rising lights.
 */
const POOL = 400;
/** A runner's life (s): creeping out, staying, drying back into the ground. */
const RISE = 0.6, STAND = 0.9, WITHER = 1.8;
/** Model units: how far ahead of her centre a runner roots (under her), how wide the band is each side, how far apart runners are. */
const AHEAD = 0, HALF = 0.55, STEP = 0.45, PER = 2;
/** A runner's length, model units: trailing back from where it roots, each overlapping the next ones (a liana along her way). */
const SIZE = 1.3;
/** How far a runner turns off her way (rad): the lianas cross a little, not ruled lines. */
const SPLAY = 0.45;
/** The rising lights: how many at most, how often one leaves a fresh runner (per s), how long one lives (s). */
const SPARKS = 96, SPARK_RATE = isLite() ? 0.1 : 0.3, SPARK_LIFE = 1.7;
/** How much the fresh ivy glows (its light added, water-green). */
const GLOW = isLite() ? 0.1 : 0.16;

// under full sun on the flat ground, the leaves' own greens came out lime (03/12): dimmed as a whole
const GREEN = new Color(0.6, 0.6, 0.6), DRY = new Color(0.75, 0.52, 0.26); // dry straw-brown: 0x5a4426 (sRGB, so far darker in linear) made the drying ivy read black (04/12)

/** An ivy leaf's outline: five rounded lobes, a notch at the stalk; radius at angle `a` off the leaf's axis. */
const lobes = (a: number) => (0.72 + 0.28 * Math.cos(5 * a)) * (1 - 0.45 * Math.exp(-((Math.abs(a) - Math.PI) ** 2) / 0.12));

function tuftGeometry(): BufferGeometry {
  const pos: number[] = [], col: number[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const stem = new Color(0x8a9440); // a young green-brown stem: darker, it read as black twigs (04/12)
  // Ivy greens, those of her robe's ivy: deep to fresh, younger and lighter leaves at the runners' tips; pale veins.
  const greens = [0x2f6a22, 0x3d7e2a, 0x2a5e1e, 0x4a8a30, 0x36722a].map((c) => new Color(c)), young = new Color(0x7aae44);
  const vein = new Color(0x8fb060);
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
      const e = pt(a), r = lobes(a) * size * 0.75 * 0.8, w = size * (a ? 0.015 : 0.025);
      const ex = cx + (e[0] - cx) * 0.8, ez = cz + (e[2] - cz) * 0.8, ey = y0 + 0.016 + Math.max(0, Math.cos(a) * r) * 0.18;
      const sx = -Math.sin(dir + a) * w, sz = Math.cos(dir + a) * w;
      tri([cx - sx, y0 + 0.016, cz - sz], [ex, ey, ez], [cx + sx, y0 + 0.016, cz + sz], vein, vein, vein);
    }
  };
  // A creeping runner from its root (0, 0) along +z: lying on the ground, it clings to it at each rootlet (a few short
  // dark hairs) and arches a little between; it sways, branches once or twice, a few ivy leaves on alternate sides.
  const root = new Color(0x6a5a30);
  const runner = (x: number, z: number, a: number, len: number, w0: number, leafEvery: number, depth: number) => {
    const seg = 0.035, steps = Math.max(2, Math.round(len / seg)), grip = 0.13, phase = rnd() * 6, sway = 0.05 + rnd() * 0.05;
    let since = leafEvery * (0.4 + rnd() * 0.5), side = rnd() < 0.5 ? 1 : -1, branched = depth > 0;
    for (let k = 0; k < steps; k++) {
      const s0 = k * seg, s1 = s0 + seg, tip = s1 / len, w = w0 * (1 - 0.6 * tip);
      const nx = x + Math.cos(a) * seg, nz = z + Math.sin(a) * seg;
      const y0 = 0.006 + 0.016 * Math.abs(Math.sin((Math.PI * s0) / grip)), y1 = 0.006 + 0.016 * Math.abs(Math.sin((Math.PI * s1) / grip));
      const sx = -Math.sin(a) * w, sz = Math.cos(a) * w;
      tri([x - sx, y0, z - sz], [x + sx, y0, z + sz], [nx + sx, y1, nz + sz], stem, stem, stem);
      tri([x - sx, y0, z - sz], [nx + sx, y1, nz + sz], [nx - sx, y1, nz - sz], stem, stem, stem);
      // Where it touches the ground: rootlets gripping it, out to both sides and back.
      if (Math.floor(s1 / grip) > Math.floor(s0 / grip)) {
        for (const off of [-1.4 - rnd() * 0.5, 1.4 + rnd() * 0.5, Math.PI - 0.3 + rnd() * 0.6]) {
          const ra = a + off, rl = 0.025 + rnd() * 0.03, rw = 0.0025, rx = -Math.sin(ra) * rw, rz = Math.cos(ra) * rw;
          tri([nx - rx, 0.006, nz - rz], [nx + rx, 0.006, nz + rz], [nx + Math.cos(ra) * rl, 0.002, nz + Math.sin(ra) * rl], root, root, root);
        }
      }
      since -= seg;
      if (since <= 0 && tip < 0.95) {
        since = leafEvery * (0.8 + rnd() * 0.5);
        side = -side;
        const c = greens[Math.floor(rnd() * greens.length)].clone().lerp(young, tip * tip * 0.6);
        leaf(nx, nz, a + side * (0.9 + rnd() * 0.4), (0.11 - tip * 0.04) * (0.85 + rnd() * 0.3), c);
      }
      if (!branched && tip > 0.3 + rnd() * 0.3 && rnd() < 0.15) {
        branched = true;
        runner(nx, nz, a + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.4), len * (0.3 + rnd() * 0.2), w * 0.8, leafEvery * 1.2, depth + 1);
      }
      x = nx;
      z = nz;
      a += Math.sin(s1 * 9 + phase) * sway;
    }
    // A young leaf at the tip (no flower: every runner is the same mesh, one flower showed on each, 04/12).
    leaf(x, z, a, 0.06, young);
  };
  runner(0, 0, Math.PI / 2, 1, 0.011, 0.2, 0);
  runner(0.04, 0.05, Math.PI / 2 + 0.25, 0.75, 0.008, 0.26, 0); // a thinner one beside it, the two twining apart
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  // Lit as the ground they grow on.
  const n = new Float32Array(pos.length);
  for (let i = 1; i < n.length; i += 3) n[i] = 1;
  g.setAttribute('normal', new BufferAttribute(n, 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  return g;
}

/** `lit`: a Transfusion's runner, how much it glows; `stay`: the seconds more it stays; `u`: how far along its way it is (0 to 1). */
type Tuft = { x: number; y: number; z: number; born: number; size: number; yaw: number; lit?: number; stay?: number; u?: number };
// shortcut: a dead Gaïa's entry stays (a few numbers per god ever made); drop it if gods ever come by the hundred.
type Sower = { at?: [number, number]; dist: number };

const M = new Matrix4(), Q = new Quaternion(), P = new Vector3(), S = new Vector3(), UP = new Vector3(0, 1, 0), C = new Color();

export class GaiaGrass {
  private readonly mesh: InstancedMesh;
  private readonly tufts: (Tuft | undefined)[] = new Array(POOL);
  private next = 0;
  private alive = 0;
  private readonly sowers = new Map<number, Sower>();
  private readonly glow: InstancedBufferAttribute;
  private readonly sparks: InstancedMesh;
  private spark = 0;
  private last = 0;
  private seed = 1;

  constructor(scene: Scene, private readonly ground: (x: number, z: number) => number) {
    const mat = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
    mat.name = 'gaiagrass';
    // Its glow, each runner's own (aGlow), added as light of its own: water-green, a little more on the paler leaves.
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = `attribute float aGlow;\nvarying float vGlow;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGlow = aGlow;');
      shader.fragmentShader = `varying float vGlow;\n${shader.fragmentShader}`.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n  totalEmissiveRadiance += vec3(0.3, 0.95, 0.72) * vGlow * (0.6 + diffuseColor.g);`,
      );
    };
    mat.customProgramCacheKey = () => 'gaiagrass';
    const geo = tuftGeometry();
    geo.setAttribute('aGlow', (this.glow = new InstancedBufferAttribute(new Float32Array(POOL), 1)));
    this.mesh = new InstancedMesh(geo, mat, POOL);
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
    this.sparks = sparkMesh();
    scene.add(this.sparks);
  }

  private rnd(): number {
    return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
  }

  /**
   * One Gaïa (`id`) at world x, z facing `heading`, `scale` the world size of her model units, `walk` how much she is
   * walking (0–1), at time `t` (s): runners creep out from under her hem each STEP of ground she covers.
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
      // Across the band, a little off from runner to runner so no rows show.
      const across = ((k + 0.5) / PER - 0.5) * 2 * HALF + (this.rnd() - 0.5) * 0.45, on = AHEAD + (this.rnd() - 0.5) * 0.4;
      const wx = x + (fx * on + fz * across) * scale, wz = z + (fz * on - fx * across) * scale;
      this.tufts[this.next] = { x: wx, y: this.ground(wx, wz), z: wz, born: t + this.rnd() * 0.12, size: SIZE * scale * (0.75 + this.rnd() * 0.5), yaw: heading + Math.PI + (this.rnd() - 0.5) * 2 * SPLAY };
      this.next = (this.next + 1) % POOL;
    }
    this.alive += PER;
  }

  /**
   * Transfusion (the user 06/12: « des racines poussant sur le sol jusqu'au dieu, à la manière des racines qui trainent
   * derrière elle… lumineuses pour montrer qu'elles transfusent de l'énergie »; on run 2: « reprendre l'effet des
   * lianes qui suivent Gaia »): the same runners, grown along the ground from her (x0, z0) to the god (x1, z1) one
   * after the other, each trailing on toward it, lit from within, their light beating along the way to the god;
   * they stay some two seconds more than her wake's, then dry back the same way. `scale`: her model's.
   */
  vein(x0: number, z0: number, x1: number, z1: number, scale: number, t: number): void {
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 0.2 || scale <= 0) return;
    const [fx, fz] = [(x1 - x0) / len, (z1 - z0) / len];
    const heading = Math.atan2(fx, fz);
    const size = SIZE * scale;
    const n = Math.max(2, Math.ceil(len / (size * 0.42)));
    for (let i = 0; i < n; i++) {
      const u = i / n;
      for (let k = 0; k < 3; k++) {
        const across = (k - 1) * 0.16 * scale + (this.rnd() - 0.5) * 0.1 * scale + Math.sin(u * 7 + k * 2) * 0.12 * scale;
        const wx = x0 + fx * u * len + fz * across, wz = z0 + fz * u * len - fx * across;
        this.tufts[this.next] = { x: wx, y: this.ground(wx, wz), z: wz, born: t + u * 0.9 + this.rnd() * 0.08, size: Math.min(size * (0.8 + this.rnd() * 0.4), (1 - u) * len + size * 0.35), yaw: heading + (this.rnd() - 0.5) * 0.7, lit: 0.45, stay: 2.2, u };
        this.next = (this.next + 1) % POOL;
        this.alive++;
      }
    }
  }

  /** Every runner at time `t` (s): creeping out, staying, drying back in; the dead ones shrunk away. */
  update(t: number): void {
    const dt = Math.min(0.1, Math.max(0, t - this.last));
    this.last = t;
    (this.sparks.material as ShaderMaterial).uniforms.time.value = t;
    if (!this.alive) return;
    let alive = 0;
    for (let i = 0; i < POOL; i++) {
      const f = this.tufts[i];
      if (!f) continue;
      const age = t - f.born;
      const stand = STAND + (f.stay ?? 0);
      if (age > RISE + stand + WITHER) {
        this.tufts[i] = undefined;
        M.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, M);
        continue;
      }
      alive++;
      // Creeps out from its heart, eased; drying, it browns first, then shrinks back and sinks, smoothly to nothing.
      const up = age < 0 ? 0 : age < RISE ? 1 - (1 - age / RISE) ** 3 : 1;
      const w0 = Math.min(1, Math.max(0, (age - RISE - stand) / WITHER)), w = w0 * w0 * (3 - 2 * w0);
      const spread = up * (1 - w);
      Q.setFromAxisAngle(UP, f.yaw);
      P.set(f.x, f.y - 0.03 * f.size * w, f.z);
      S.set(f.size * spread, f.size * Math.max(0.001, up * (1 - w)), f.size * spread);
      this.mesh.setMatrixAt(i, M.compose(P, Q, S));
      this.mesh.setColorAt(i, C.copy(GREEN).lerp(DRY, Math.min(1, w0 * 1.8)));
      // A Transfusion's runner: far brighter, its light beating along the way to the god.
      const lit = f.lit ? f.lit * (0.55 + 0.45 * Math.max(0, Math.sin(t * 7 - (f.u ?? 0) * 12)) ** 2) : GLOW;
      this.glow.setX(i, lit * up * Math.max(0, 1 - w0 * 2.2));
      // Now and then a fine light rises off a fresh runner, somewhere along it.
      if (w0 < 0.3 && up > 0.5 && Math.random() < dt * SPARK_RATE * (f.lit ? 4 : 1)) {
        const along = Math.random() * f.size * 0.8, side = (Math.random() - 0.5) * f.size * 0.2;
        P.set(f.x + Math.sin(f.yaw) * along + Math.cos(f.yaw) * side, f.y + 0.03 * f.size, f.z + Math.cos(f.yaw) * along - Math.sin(f.yaw) * side);
        this.sparks.setMatrixAt(this.spark, M.makeTranslation(P.x, P.y, P.z));
        const born = this.sparks.geometry.getAttribute('iSpark') as InstancedBufferAttribute;
        born.setXYZW(this.spark, t, Math.random(), f.size / SIZE, Math.random() < 0.6 ? 0 : 1);
        born.needsUpdate = true;
        this.spark = (this.spark + 1) % SPARKS;
        this.sparks.instanceMatrix.needsUpdate = true;
      }
    }
    this.glow.needsUpdate = true;
    this.alive = alive;
    this.mesh.visible = alive > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.sparks.removeFromParent();
    this.sparks.geometry.dispose();
    (this.sparks.material as ShaderMaterial).dispose();
    this.sparks.dispose();
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshLambertMaterial).dispose();
    this.mesh.dispose();
  }
}

/**
 * The fine lights rising off the fresh ivy: camera-facing quads, one instance each (where it left, set once), their
 * rise and fading worked out by the shader from the time it left (iSpark: born, seed, size, yellow or green); one draw.
 */
function sparkMesh(): InstancedMesh {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(12), 3));
  g.setAttribute('aCorner', new BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const born = new Float32Array(SPARKS * 4);
  for (let i = 0; i < SPARKS; i++) born[i * 4] = -1e4; // none yet
  g.setAttribute('iSpark', new InstancedBufferAttribute(born, 4));
  const m = new ShaderMaterial({
    uniforms: { time: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
    vertexShader: `uniform float time;
      attribute vec2 aCorner;
      attribute vec4 iSpark;
      varying vec2 vCorner;
      varying float vGlow;
      varying float vYellow;
      void main() {
        float life = (time - iSpark.x) / ${SPARK_LIFE.toFixed(2)};
        if (life < 0.0 || life > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        float s = iSpark.y * 6.28;
        vec3 p = vec3(0.06 * sin(s + life * 5.0), 0.55 * life, 0.06 * cos(s + life * 4.0)) * iSpark.z;
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        mv.xy += aCorner * 0.07 * iSpark.z * (1.0 - 0.5 * life);
        gl_Position = projectionMatrix * mv;
        vGlow = sin(3.14159 * life) * (0.75 + 0.25 * sin(time * 9.0 + s));
        vYellow = iSpark.w;
        vCorner = aCorner;
      }`,
    fragmentShader: `varying vec2 vCorner;
      varying float vGlow;
      varying float vYellow;
      void main() {
        float r = length(vCorner);
        if (r > 1.0) discard;
        vec3 c = mix(vec3(0.42, 1.0, 0.78), vec3(1.0, 0.95, 0.62), vYellow);
        gl_FragColor = vec4(c * (exp(-r * r * 6.0) * 0.4 + exp(-r * r * 25.0) * 0.7) * vGlow, 1.0);
      }`,
  });
  m.name = 'gaiasparks';
  const mesh = new InstancedMesh(g, m, SPARKS);
  mesh.name = 'fx_gaiasparks';
  mesh.frustumCulled = false;
  mesh.userData.noPick = true;
  mesh.userData.noAo = true;
  return mesh;
}
