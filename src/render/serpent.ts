import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, DoubleSide, Group, InstancedMesh, type Material, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, Points, PointsMaterial, Quaternion, Shape, ShapeGeometry, Sphere, SphereGeometry, SRGBColorSpace, Vector3,
} from 'three';
import { smoothstep } from './gait';
import { owned } from './models';

/**
 * The Avatar de Jörmungand drawn as a living serpent (the main session, 04/12), in place of its Blender coil, which only
 * swayed: a tube rebuilt each frame along a path, head first, and a jointed head over it.
 * - It rises out of a crack in the ground, head first, along the coil it settles in (earth and foam thrown up), and
 *   dives back head first when its time is up or it is killed; the crack closes behind it.
 * - It moves by lateral undulation: the head's ground point weaves, and every ring follows the head's trail exactly, so
 *   nothing slides; the head itself stays raised and steady.
 * - At rest it lies coiled, the head raised and swaying slowly, flicking its tongue now and then.
 * - It strikes: the neck draws back in an S, springs at the foe mouth open, and comes back.
 * - It feeds (the sim's Festin): the head dives onto the body, a bulge runs down the body, a green glow heals it.
 * World units throughout; the group sits under the unit's pivot with the pivot's transform undone, so its coordinates
 * are the world's less the root's position, and the hit flash and see-through silhouettes still reach its meshes.
 */

/** Rings along the body, sides round each. */
const N = 60;
const SIDES = 10;
/** Body length, its thickest radius, the neck's share of the length, and the trail the neck covers on the ground. */
/** Its size against the rest (Thor stood a head over it at 1). */
const K = 1.4;
const LEN = 9 * K;
const R0 = 0.34 * K;
const NECK = 2.2 * K;
const NECK_GROUND = 1.2 * K;
const DS = LEN / (N - 1);
const NECK_RINGS = Math.round(NECK / DS);
/** The head's height when it moves and when it rests (above its ground). */
const HEAD_MOVE = 1.5 * K;
const HEAD_REST = 2.3 * K;
/** The weave: its half-width and wavelength along the ground. */
const WAVE_A = 0.38 * K;
const WAVE_L = 3.4 * K;
/** Rising out of the ground and diving back (s). */
export const RISE_S = 2.4;
export const SINK_S = 2;
/** The feast: how long the head's dive and the bulge's run take (s). */
const FEED_S = 2.4;

const UP = new Vector3(0, 1, 0);

/** Radius along the body (s from the head, 0..LEN): a slim neck behind the skull, thickest a fifth along, a thin tail. */
function radius(s: number): number {
  const u = s / LEN;
  if (u < 0.12) return R0 * (0.72 + 0.28 * smoothstep(u / 0.12));
  return R0 * Math.max(0.06, 1 - 0.94 * Math.pow((u - 0.12) / 0.88, 1.5));
}

let dotTex: CanvasTexture | undefined;
function dot(): CanvasTexture {
  if (dotTex) return dotTex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.arc(16, 16, 13, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();
  dotTex = new CanvasTexture(c);
  dotTex.colorSpace = SRGBColorSpace;
  return dotTex;
}

/** A jagged crack in the ground: an outer lip of torn earth and a dark gap inside. */
function crack(seed: number): Group {
  const g = new Group();
  const jag = (r: number, k: number) => {
    const s = new Shape();
    const n = 24;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const j = i % n;
      const rr = r * (0.5 + 0.35 * Math.abs(Math.sin(j * 2.7 + seed * k)) + (j % 2 ? 0.25 : 0) + (j % 5 === 0 ? 0.3 : 0));
      if (i === 0) s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    return new ShapeGeometry(s).rotateX(-Math.PI / 2);
  };
  for (const [r, c, y, k] of [[1.35 * K, 0x4a3826, 0.03, 1], [0.85 * K, 0x0d0906, 0.05, 2.3]] as const) {
    const m = new Mesh(jag(r, k), owned(new MeshBasicMaterial({ color: c, polygonOffset: true, polygonOffsetFactor: -2, side: DoubleSide })));
    m.position.y = y;
    m.userData.noPick = true;
    m.renderOrder = 1;
    g.add(m);
  }
  return g;
}

export interface SerpentState {
  /** The unit's position (world, its ground under it) and facing. */
  x: number;
  z: number;
  heading: number;
  moving: boolean;
  /** Fighting: how far through its blow's cooldown (1 at the blow, 0 before the next) and its length (s); the foe (world). */
  strike?: { fired: number; cycle: number; at: Vector3 };
  /** The sim's feast cooldown, to see a feast start; corpses within reach (world), the nearest one taken. */
  feedCd: number;
  corpse?: Vector3;
  /** Seconds left before it must be gone (its lifetime), or Infinity. */
  left: number;
}

interface Particle {
  p: Vector3;
  v: Vector3;
  life: number;
  age: number;
  c: Color;
  g: number;
}

export class Serpent {
  readonly group = new Group();
  private readonly tube: Mesh;
  private readonly pos: BufferAttribute;
  private readonly nrm: BufferAttribute;
  private readonly col: BufferAttribute;
  private readonly skin: MeshStandardMaterial;
  private readonly headSkin: MeshStandardMaterial;
  private readonly head = new Group();
  private readonly jaw = new Group();
  private readonly tongue = new Group();
  private readonly spines: InstancedMesh;
  private readonly spots: InstancedMesh;
  private readonly crack: Group;
  private readonly sparks: Points;
  private readonly parts: Particle[] = [];

  /** The rings' centres (world) this frame, head to tail. */
  private readonly pts = Array.from({ length: N }, () => new Vector3());
  /** The head's ground trail (world x, z pairs), newest first. */
  private trail: number[] = [];
  private travel = 0;
  private lastX = NaN;
  private lastZ = NaN;
  /** 1 coiled, 0 stretched along its trail. */
  private coil = 1;
  private still = 1;
  private yaw = 0;
  private t = 0;
  private headPos = new Vector3();
  private headDir = new Vector3(0, 0, 1);
  /** Rise / dive: the pose followed (world), where the crack is, how far out of the ground it is (1 out). */
  private track?: Vector3[];
  private out = 1;
  private sinking = false;
  private hole = new Vector3();
  private open = 0;
  private feed = -1;
  private feedAt = new Vector3();
  private lastCd = 0;
  private corpse?: Vector3;
  private tongueAt = 2;

  constructor(
    materials: Record<string, Material | undefined>,
    private readonly ground: (x: number, z: number) => number,
    seed: number,
    rising: boolean,
    s: SerpentState,
  ) {
    const jade = (materials.jade as MeshStandardMaterial | undefined) ?? new MeshStandardMaterial({ color: 0x3f8a5c, roughness: 0.5 });
    // Its own copy: the feast's glow lights this serpent only. Vertex colours paint a pale belly and darker bands.
    this.skin = owned(jade.clone());
    this.skin.vertexColors = true;
    this.skin.emissive = new Color(0x000000);
    const geo = new BufferGeometry();
    this.pos = new BufferAttribute(new Float32Array(N * SIDES * 3), 3);
    this.nrm = new BufferAttribute(new Float32Array(N * SIDES * 3), 3);
    this.col = new BufferAttribute(new Float32Array(N * SIDES * 3), 3);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('normal', this.nrm);
    geo.setAttribute('color', this.col);
    geo.setAttribute('aUnit', new BufferAttribute(new Float32Array(N * SIDES).fill(1), 1));
    const idx: number[] = [];
    for (let i = 0; i < N - 1; i++)
      for (let j = 0; j < SIDES; j++) {
        const a = i * SIDES + j;
        const b = i * SIDES + ((j + 1) % SIDES);
        idx.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
      }
    geo.setIndex(idx);
    // Rebuilt each frame: a sphere wide enough for any pose, so it is neither culled nor missed by a click.
    geo.boundingSphere = new Sphere(new Vector3(), LEN + 4);
    this.tube = new Mesh(geo, this.skin);
    this.tube.castShadow = true;
    this.tube.receiveShadow = true;
    this.tube.frustumCulled = false;
    this.group.add(this.tube);

    // The head, along +z: a long skull, a lower jaw that drops open, amber eyes, two swept horns, a forked tongue.
    const mark = (m: Mesh) => {
      m.geometry.setAttribute('aUnit', new BufferAttribute(new Float32Array(m.geometry.getAttribute('position').count).fill(1), 1));
      m.castShadow = true;
      return m;
    };
    // The head's own copy, without the tube's vertex colours (its spheres carry none: they drew black).
    this.headSkin = owned(jade.clone());
    this.headSkin.vertexColors = false;
    this.headSkin.emissive = this.skin.emissive;
    const skull = mark(new Mesh(new SphereGeometry(0.3, 16, 10), this.headSkin));
    skull.scale.set(0.95, 0.62, 1.45);
    skull.position.set(0, 0.04, 0.12);
    const brow = mark(new Mesh(new SphereGeometry(0.2, 12, 8), this.headSkin));
    brow.scale.set(1.25, 0.6, 1);
    brow.position.set(0, 0.14, 0.02);
    this.jaw.position.set(0, -0.08, -0.12);
    const jawBone = mark(new Mesh(new SphereGeometry(0.28, 12, 8), this.headSkin));
    jawBone.scale.set(0.82, 0.32, 1.35);
    jawBone.position.set(0, -0.02, 0.3);
    this.jaw.add(jawBone);
    const mouth = new Mesh(new SphereGeometry(0.22, 10, 6), owned(new MeshStandardMaterial({ color: 0x5a1016, roughness: 0.7 })));
    mouth.scale.set(0.8, 0.35, 1.3);
    mouth.position.set(0, -0.06, 0.2);
    const amber = (materials.amber as MeshStandardMaterial | undefined) ?? new MeshStandardMaterial({ color: 0xffb020, emissive: 0xff9000, emissiveIntensity: 0.6 });
    const horn = (materials.horn as MeshStandardMaterial | undefined) ?? new MeshStandardMaterial({ color: 0xd9cfae, roughness: 0.6 });
    for (const side of [-1, 1]) {
      const eye = mark(new Mesh(new SphereGeometry(0.065, 8, 6), amber));
      eye.position.set(side * 0.2, 0.12, 0.28);
      const h = mark(new Mesh(new ConeGeometry(0.075, 0.6, 7), horn));
      h.position.set(side * 0.18, 0.2, -0.18);
      h.rotation.set(-1.15, 0, -side * 0.4);
      const fang = mark(new Mesh(new ConeGeometry(0.03, 0.14, 5), horn));
      fang.position.set(side * 0.12, -0.12, 0.42);
      fang.rotation.x = Math.PI;
      this.head.add(eye, h, fang);
    }
    const red = owned(new MeshStandardMaterial({ color: 0xc0283a, roughness: 0.5 }));
    for (const side of [-1, 1]) {
      const fork = new Mesh(new ConeGeometry(0.018, 0.3, 4).rotateX(Math.PI / 2).translate(0, 0, 0.15), red);
      fork.rotation.y = side * 0.25;
      fork.position.z = 0.32;
      this.tongue.add(fork);
    }
    const stem = new Mesh(new ConeGeometry(0.03, 0.36, 4).rotateX(-Math.PI / 2).translate(0, 0, 0.18), red);
    this.tongue.add(stem);
    this.tongue.position.set(0, -0.08, 0.35);
    this.tongue.scale.setScalar(0.001);
    this.head.add(skull, brow, mouth, this.jaw, this.tongue);
    this.head.rotation.order = 'YXZ';
    this.head.scale.setScalar(K);
    this.group.add(this.head);

    // Along its back: a ridge of fins in its side's colour, moss-green scales between.
    const team = materials.team ?? new MeshStandardMaterial({ color: 0xcc3333 });
    const moss = materials.moss ?? new MeshStandardMaterial({ color: 0x55733a });
    this.spines = new InstancedMesh(new ConeGeometry(0.09 * K, 0.32 * K, 5).translate(0, 0.16 * K, 0), team, 12);
    this.spots = new InstancedMesh(new SphereGeometry(0.11 * K, 8, 5).scale(1, 0.45, 1.4), moss, 16);
    for (const m of [this.spines, this.spots]) {
      m.castShadow = true;
      m.frustumCulled = false;
      m.geometry.setAttribute('aUnit', new BufferAttribute(new Float32Array(m.geometry.getAttribute('position').count).fill(1), 1));
      this.group.add(m);
    }

    this.crack = crack(seed);
    this.crack.visible = false;
    this.group.add(this.crack);
    const pg = new BufferGeometry();
    pg.setAttribute('position', new BufferAttribute(new Float32Array(240 * 3), 3));
    pg.setAttribute('color', new BufferAttribute(new Float32Array(240 * 3), 3));
    pg.setDrawRange(0, 0);
    this.sparks = new Points(pg, owned(new PointsMaterial({ map: dot(), size: 7, sizeAttenuation: false, vertexColors: true, alphaTest: 0.4 })));
    this.sparks.frustumCulled = false;
    this.sparks.userData.noPick = true;
    this.group.add(this.sparks);

    this.group.matrixAutoUpdate = false;
    this.yaw = s.heading;
    this.lastCd = s.feedCd;
    this.dir = seed % 2 ? 1 : -1;
    if (rising) {
      // Out of the ground along the coil it will lie in, from beyond its tail: the head comes up first.
      this.track = this.coilPose(s, 0).map((p) => p.clone());
      this.out = 0;
      const tail = this.track[N - 1];
      this.hole.set(tail.x, this.ground(tail.x, tail.z), tail.z);
    }
  }

  /** Which way its coil winds (by its id). */
  private readonly dir: number;

  /** The coiled pose (world): the neck rising from the top of a stacked spiral, the head over it. */
  private coilPose(s: SerpentState, sway: number): Vector3[] {
    const out: Vector3[] = [];
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    const g = this.ground(s.x, s.z);
    const span = LEN - NECK;
    let a = s.heading + Math.PI;
    const body: Vector3[] = [];
    for (let i = NECK_RINGS; i < N; i++) {
      const k = (i - NECK_RINGS) * DS / span;
      const rho = (0.42 + 0.8 * k) * K;
      if (i > NECK_RINGS) a += (this.dir * DS) / rho;
      const px = s.x + Math.sin(a) * rho;
      const pz = s.z + Math.cos(a) * rho;
      body.push(new Vector3(px, Math.max(g, this.ground(px, pz)) + radius(i * DS) + 0.85 * K * (1 - k) * (1 - k), pz));
    }
    const head = new Vector3(s.x + (fx * 0.75 + Math.cos(s.heading) * sway * 0.3) * K, g + HEAD_REST + 0.08 * Math.sin(this.t * 1.3), s.z + (fz * 0.75 - Math.sin(s.heading) * sway * 0.3) * K);
    const dir = new Vector3(fx, -0.12, fz).normalize();
    this.neck(out, head, dir, body[0], 0);
    return out.concat(body);
  }

  /** The neck's rings (s 0..NECK) from the skull's back to its base on the body: a curve that leaves each straight. */
  private neck(out: Vector3[], head: Vector3, dir: Vector3, base: Vector3, recoil: number): void {
    const p0 = head.clone().addScaledVector(dir, -0.32 * K);
    const p1 = p0.clone().addScaledVector(dir, (-0.8 - 0.4 * recoil) * K).addScaledVector(UP, -0.35 * recoil * K);
    const toward = new Vector3(p0.x - base.x, 0, p0.z - base.z);
    const len = toward.length();
    toward.multiplyScalar(len > 1e-3 ? 1 / len : 0);
    const p2 = base.clone().addScaledVector(UP, (0.8 + 0.4 * recoil) * K).addScaledVector(toward, (0.25 - 0.7 * recoil) * K);
    for (let i = 0; i < NECK_RINGS; i++) {
      const u = i / NECK_RINGS;
      const v = 1 - u;
      out.push(new Vector3()
        .addScaledVector(p0, v * v * v)
        .addScaledVector(p1, 3 * v * v * u)
        .addScaledVector(p2, 3 * v * u * u)
        .addScaledVector(base, u * u * u));
    }
  }

  /** The trail's point `d` behind the head's ground point (world x, z), straight on past its end. */
  private trailAt(d: number, out: Vector3): Vector3 {
    const t = this.trail;
    let acc = 0;
    for (let i = 0; i + 3 < t.length; i += 2) {
      const dx = t[i + 2] - t[i];
      const dz = t[i + 3] - t[i + 1];
      const l = Math.hypot(dx, dz);
      if (acc + l >= d && l > 1e-6) {
        const f = (d - acc) / l;
        return out.set(t[i] + dx * f, 0, t[i + 1] + dz * f);
      }
      acc += l;
    }
    const n = t.length;
    if (n >= 4) {
      const dx = t[n - 2] - t[n - 4];
      const dz = t[n - 1] - t[n - 3];
      const l = Math.hypot(dx, dz) || 1;
      return out.set(t[n - 2] + (dx / l) * (d - acc), 0, t[n - 1] + (dz / l) * (d - acc));
    }
    return out.set(t[0] - Math.sin(this.yaw) * d, 0, t[1] - Math.cos(this.yaw) * d);
  }

  /** The head's ground point: the unit's, weaving across its way as it goes. */
  private weave(s: SerpentState): [number, number] {
    const w = WAVE_A * Math.sin((this.travel / WAVE_L) * Math.PI * 2);
    return [s.x + Math.cos(s.heading) * w, s.z - Math.sin(s.heading) * w];
  }

  /** One frame. `origin`: the root's world position; `pivot`: the unit's pivot, whose transform the group undoes. */
  step(s: SerpentState, dt: number, origin: Vector3, pivot: Object3D): void {
    this.t += dt;
    const t = this.t;
    // Feast: the sim took a corpse when its cooldown jumped back up.
    if (s.feedCd > this.lastCd && this.feed < 0) {
      this.feed = 0;
      this.feedAt.copy(this.corpse ?? new Vector3(s.x + Math.sin(s.heading) * 2, 0, s.z + Math.cos(s.heading) * 2));
      this.feedAt.y = this.ground(this.feedAt.x, this.feedAt.z);
    }
    this.lastCd = s.feedCd;
    this.corpse = s.corpse?.clone();
    if (this.feed >= 0 && (this.feed += dt) > FEED_S) this.feed = -1;

    // Moving or coiled: a short pause does not coil it up, a longer one does.
    const moved = Number.isNaN(this.lastX) ? 0 : Math.hypot(s.x - this.lastX, s.z - this.lastZ);
    this.lastX = s.x;
    this.lastZ = s.z;
    this.still = s.moving ? 0 : this.still + dt;
    const want = this.still > 0.5 ? 1 : 0;
    if (want === 0 && this.coil > 0.5 && this.trail.length < 4) this.restart();
    if (want === 0 && this.coil >= 0.999) this.restart();
    this.coil = Math.max(0, Math.min(1, this.coil + (want ? dt / 1.2 : -dt / 0.6)));
    this.travel += moved;
    const d = Math.atan2(Math.sin(s.heading - this.yaw), Math.cos(s.heading - this.yaw));
    this.yaw += d * Math.min(1, dt * 4);
    const [gx, gz] = this.weave(s);
    if (!this.trail.length || Math.hypot(gx - this.trail[0], gz - this.trail[1]) > 0.06) {
      this.trail.unshift(gx, gz);
      // Keep what the body covers, and a little more.
      let acc = 0;
      for (let i = 0; i + 3 < this.trail.length; i += 2) {
        acc += Math.hypot(this.trail[i + 2] - this.trail[i], this.trail[i + 3] - this.trail[i + 1]);
        if (acc > LEN + 2) {
          this.trail.length = i + 4;
          break;
        }
      }
    }

    // The live pose: the body along its trail (or coiled), the neck up to a head placed by what it does.
    const c = smoothstep(this.coil);
    const sway = Math.sin(t * 0.6 + this.dir);
    const coiled = c > 0 ? this.coilPose({ ...s, heading: this.yaw }, sway) : undefined;
    const body: Vector3[] = [];
    const tmp = new Vector3();
    for (let i = NECK_RINGS; i < N; i++) {
      const sd = i * DS;
      this.trailAt(NECK_GROUND + sd - NECK, tmp);
      const p = new Vector3(tmp.x, this.ground(tmp.x, tmp.z) + radius(sd), tmp.z);
      if (coiled) p.lerp(coiled[i], c);
      body.push(p);
    }
    const g = this.ground(s.x, s.z);
    const fwd = new Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const moveHead = new Vector3(s.x, g + HEAD_MOVE + 0.05 * Math.sin(t * 5), s.z).addScaledVector(fwd, 0.45 * K);
    const head = coiled ? moveHead.lerp(coiled[0].clone().addScaledVector(new Vector3(fwd.x, -0.12, fwd.z).normalize(), 0.32 * K), c) : moveHead;
    let yaw = this.yaw + c * 0.25 * Math.sin(t * 0.6 + 1 + this.dir);
    let pitch = -0.12;
    let jaw = 0;
    let recoil = 0;
    // The strike: drawn back in an S, a spring at the foe, mouth wide, and back.
    if (s.strike && this.out >= 1) {
      const T = Math.max(0.5, s.strike.cycle);
      const since = (1 - s.strike.fired) * T; // since the last blow
      const until = s.strike.fired * T; // before the next (fired is 0 just before it)
      const ready = Math.min(0.5, T * 0.4);
      let a = 0;
      if (since < 0.08) a = 1;
      else if (since < 0.5) a = 1 - smoothstep((since - 0.08) / 0.42);
      if (until < ready) a = until < 0.1 ? -1 + 2 * smoothstep(1 - until / 0.1) : -smoothstep(1 - (until - 0.1) / (ready - 0.1));
      const to = new Vector3(s.strike.at.x - body[0].x, 0, s.strike.at.z - body[0].z);
      const far = to.length();
      to.multiplyScalar(far > 1e-3 ? 1 / far : 0);
      yaw = Math.atan2(to.x, to.z);
      if (a < 0) {
        recoil = -a;
        head.addScaledVector(to, -0.7 * K * recoil).addScaledVector(UP, 0.45 * K * recoil);
        pitch += 0.35 * recoil;
        jaw = 0.35 * recoil;
      } else if (a > 0) {
        const reach = Math.max(0.5, Math.min(2.8 * K, far - 0.4));
        const bite = new Vector3(body[0].x, 0, body[0].z).addScaledVector(to, reach);
        bite.y = Math.max(this.ground(bite.x, bite.z), s.strike.at.y - 0.5) + 0.75 * K;
        head.lerp(bite, a);
        pitch -= 0.45 * a;
        jaw = Math.max(jaw, a > 0.6 ? 1 : a / 0.6);
      }
    }
    // The feast: the head dives onto the body and gulps it down.
    let bulge = -1;
    let glow = 0;
    if (this.feed >= 0) {
      const f = this.feed;
      const dive = f < 0.5 ? smoothstep(f / 0.5) : f < 0.85 ? 1 : 1 - smoothstep((f - 0.85) / 0.45);
      const to = new Vector3(this.feedAt.x - body[0].x, 0, this.feedAt.z - body[0].z);
      const far = to.length();
      to.multiplyScalar(far > 1e-3 ? 1 / far : 0);
      const at = new Vector3(body[0].x, 0, body[0].z).addScaledVector(to, Math.min(2.6 * K, Math.max(0.6, far)));
      at.y = this.ground(at.x, at.z) + 0.35 * K;
      head.lerp(at, dive);
      yaw += (Math.atan2(to.x, to.z) - yaw) * dive;
      yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      pitch -= 0.9 * dive;
      jaw = Math.max(jaw, f < 0.55 ? smoothstep(f / 0.4) : f < 0.75 ? 1 - smoothstep((f - 0.55) / 0.2) : 0);
      if (f > 0.7) bulge = ((f - 0.7) / (FEED_S - 0.7)) * (LEN + 1);
      glow = Math.sin(Math.min(1, f / FEED_S) * Math.PI);
      if (f > 0.4 && f < 1.6 && Math.random() < dt * 30) this.emit(this.feedAt.clone().setY(this.feedAt.y + 0.3), 0x8aff4a, 1.4, 0.7, 1.5);
    }
    const dir = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const live: Vector3[] = [];
    this.neck(live, head, dir, body[0], recoil);
    live.push(...body);

    // Rising or diving: along the frozen track instead, pushed back into the ground by how far it is still in.
    const sinkNow = s.left < SINK_S;
    if (sinkNow && !this.sinking) this.beginSink(live);
    if (this.sinking) this.out = Math.max(0, Math.min(this.out, s.left / SINK_S));
    else if (this.out < 1) this.out = Math.min(1, this.out + dt / RISE_S);
    this.pose(live, head, dir, jaw, bulge, glow, origin, pivot, dt);
  }

  /** Dying before its time (or its time just up): it dives the rest of the way. True once it is gone. */
  vanish(dt: number, origin: Vector3, pivot: Object3D): boolean {
    this.t += dt;
    if (!this.sinking) this.beginSink(this.pts.map((p) => p.clone()));
    this.out = Math.max(0, this.out - dt / SINK_S);
    this.pose(this.pts.map((p) => p.clone()), this.headPos.clone(), this.headDir.clone(), 0.3, -1, 0, origin, pivot, dt);
    return this.out <= 0 && this.open <= 0 && this.parts.length === 0;
  }

  private beginSink(live: Vector3[]): void {
    this.sinking = true;
    // Lowered toward the ground first: the raised neck would leave a stalk standing as the body follows the head down.
    this.track = live.map((p, i) => {
      const g = this.ground(p.x, p.z) + radius(i * DS);
      return p.clone().setY(g + Math.max(0, p.y - g) * 0.3);
    });
    const h = this.track[0];
    this.hole.set(h.x, this.ground(h.x, h.z), h.z);
  }

  /** The trail restarts from the body as it lies (it uncoils along itself). */
  private restart(): void {
    const t: number[] = [];
    const [hx, hz] = [this.headPos.x, this.headPos.z];
    t.push(hx, hz);
    for (let i = NECK_RINGS; i < N; i++) t.push(this.pts[i].x, this.pts[i].z);
    if (this.pts[N - 1].lengthSq() > 0) this.trail = t;
    this.coil = Math.min(this.coil, 0.999);
  }

  /** The track's point `v` along it (world): its rings, then under the ground past either end. */
  private along(v: number, out: Vector3): Vector3 {
    const tr = this.track!;
    // Off the head end: straight down from the head, through the ground; off the tail's: straight down from it.
    if (v <= 0) return out.copy(tr[0]).setY(tr[0].y + v);
    const f = v / DS;
    const i = Math.floor(f);
    if (i >= N - 1) return out.copy(tr[N - 1]).setY(tr[N - 1].y - (v - LEN));
    return out.lerpVectors(tr[i], tr[i + 1], f - i);
  }

  private pose(live: Vector3[], head: Vector3, dir: Vector3, jaw: number, bulge: number, glow: number, origin: Vector3, pivot: Object3D, dt: number): void {
    const pts = this.pts;
    if (this.track && this.out < 1) {
      // Rising: each ring at its place along the coil less what is still in the ground (head first out of the hole
      // past the tail's end). Diving: head first into the ground under where the head was, the body after it.
      const q = this.sinking ? -(1 - this.out) * (LEN + HEAD_REST + 1) : (1 - this.out) * (LEN + 1);
      const v = new Vector3();
      for (let i = 0; i < N; i++) {
        this.along(i * DS + q, v);
        // Blend into the live pose as it settles (rising), out of it as it starts (diving).
        const w = this.sinking ? smoothstep(1 - (1 - this.out) / 0.15) : smoothstep((this.out - 0.85) / 0.15);
        pts[i].copy(v).lerp(live[i], Math.max(0, w));
      }
      const ahead = this.along(q - 0.3, new Vector3()).sub(this.along(q, new Vector3()));
      if (ahead.lengthSq() > 1e-6) {
        ahead.normalize();
        const w = this.sinking ? smoothstep(1 - (1 - this.out) / 0.1) : smoothstep((this.out - 0.85) / 0.15);
        dir = ahead.lerp(dir, w).normalize();
      }
      head = pts[0].clone().addScaledVector(dir, 0.32 * K);
      if (!this.sinking && this.out < 0.75 && Math.random() < dt * 60) {
        this.emit(this.hole.clone(), Math.random() < 0.55 ? 0x5a4128 : 0xe6f2ee, 3.2, 1.8, 1.2);
      }
      if (this.sinking && this.out > 0.1 && Math.random() < dt * 40) this.emit(this.hole.clone(), Math.random() < 0.55 ? 0x5a4128 : 0xe6f2ee, 2.4, 1.2, 1);
    } else for (let i = 0; i < N; i++) pts[i].copy(live[i]);
    this.headPos.copy(head);
    this.headDir.copy(dir);
    // The crack opens as it comes up or goes down, and closes a moment after.
    const busy = this.track !== undefined && (this.sinking ? this.out > 0 : this.out < 1);
    this.open = Math.max(0, Math.min(1, this.open + (busy ? dt / 0.35 : -dt / 0.9)));
    this.crack.visible = this.open > 0;
    this.crack.scale.setScalar(Math.max(0.001, smoothstep(this.open)));
    this.crack.position.copy(this.hole).sub(origin);

    // The tube.
    const pos = this.pos.array as Float32Array;
    const nrm = this.nrm.array as Float32Array;
    const col = this.col.array as Float32Array;
    const T = new Vector3();
    const side = new Vector3(1, 0, 0);
    const up = new Vector3();
    const r = new Vector3();
    for (let i = 0; i < N; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(N - 1, i + 1)];
      T.subVectors(b, a);
      if (T.lengthSq() < 1e-8) T.set(0, 0, 1);
      T.normalize();
      const s2 = new Vector3().crossVectors(UP, T);
      if (s2.lengthSq() > 1e-4) side.copy(s2.normalize());
      up.crossVectors(T, side).normalize();
      const sd = i * DS;
      let rad = radius(sd);
      if (bulge >= 0) rad *= 1 + 0.65 * Math.exp(-(((sd - bulge) / (0.45 * K)) ** 2));
      const band = 0.82 + 0.18 * Math.cos(sd * 5.2);
      for (let j = 0; j < SIDES; j++) {
        const ang = (j / SIDES) * Math.PI * 2;
        r.copy(side).multiplyScalar(Math.cos(ang)).addScaledVector(up, Math.sin(ang));
        const k = (i * SIDES + j) * 3;
        pos[k] = pts[i].x + r.x * rad - origin.x;
        pos[k + 1] = pts[i].y + r.y * rad - origin.y;
        pos[k + 2] = pts[i].z + r.z * rad - origin.z;
        nrm[k] = r.x;
        nrm[k + 1] = r.y;
        nrm[k + 2] = r.z;
        // A pale belly under it, banded darker along its back.
        const belly = Math.max(0, -Math.sin(ang));
        col[k] = band + belly * 0.55;
        col[k + 1] = band + belly * 0.5;
        col[k + 2] = band + belly * 0.15;
      }
    }
    this.pos.needsUpdate = true;
    this.nrm.needsUpdate = true;
    this.col.needsUpdate = true;
    this.skin.emissive.setRGB(0.06 * glow, 0.4 * glow, 0.1 * glow);

    // Fins and scales along the back.
    const m = new Matrix4();
    const q = new Quaternion();
    const one = new Vector3(1, 1, 1);
    const at = new Vector3();
    for (let n = 0; n < this.spines.count + this.spots.count; n++) {
      const fin = n < this.spines.count;
      const i = fin ? 4 + n * 4 : 6 + (n - this.spines.count) * 3;
      const k = Math.min(N - 2, i);
      T.subVectors(pts[k + 1], pts[k - 1]).normalize();
      const s2 = new Vector3().crossVectors(UP, T);
      if (s2.lengthSq() > 1e-4) side.copy(s2.normalize());
      up.crossVectors(T, side).normalize();
      const rad = radius(k * DS);
      const lean = fin ? 0 : (n % 2 ? 0.9 : -0.9);
      at.copy(up).multiplyScalar(Math.cos(lean)).addScaledVector(side, Math.sin(lean));
      const p0 = pts[k].clone().addScaledVector(at, rad * 0.92).sub(origin);
      m.makeBasis(side, up, T);
      q.setFromRotationMatrix(m);
      if (!fin) q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -lean));
      const sc = Math.max(0.2, rad / R0);
      m.compose(p0, q, one.clone().multiplyScalar(sc));
      (fin ? this.spines : this.spots).setMatrixAt(fin ? n : n - this.spines.count, m);
    }
    this.spines.instanceMatrix.needsUpdate = true;
    this.spots.instanceMatrix.needsUpdate = true;

    // The head; its tongue flicks out now and then while it rests.
    this.head.position.copy(head).sub(origin);
    this.head.rotation.set(-Math.asin(Math.max(-1, Math.min(1, dir.y))), Math.atan2(dir.x, dir.z), 0);
    this.jaw.rotation.x = 0.75 * jaw;
    this.tongueAt -= dt;
    if (this.tongueAt < -0.45) this.tongueAt = 2.5 + Math.random() * 3;
    const flick = jaw < 0.1 && this.tongueAt < 0 ? Math.sin((-this.tongueAt / 0.45) * Math.PI) : 0;
    this.tongue.scale.setScalar(Math.max(0.001, flick));
    this.tongue.rotation.y = 0.25 * Math.sin(this.t * 30);

    // Particles: earth and foam from the crack, green motes of the feast.
    const parts = this.parts;
    for (let i = parts.length - 1; i >= 0; i--) {
      const o = parts[i];
      o.age += dt;
      if (o.age > o.life) {
        parts.splice(i, 1);
        continue;
      }
      o.v.y -= o.g * dt;
      o.p.addScaledVector(o.v, dt);
      const gy = this.ground(o.p.x, o.p.z);
      if (o.p.y < gy + 0.03) {
        o.p.y = gy + 0.03;
        o.v.multiplyScalar(0.3);
      }
    }
    const pa = this.sparks.geometry.getAttribute('position') as BufferAttribute;
    const ca = this.sparks.geometry.getAttribute('color') as BufferAttribute;
    for (let i = 0; i < parts.length; i++) {
      const o = parts[i];
      pa.setXYZ(i, o.p.x - origin.x, o.p.y - origin.y, o.p.z - origin.z);
      const fade = 1 - Math.max(0, (o.age / o.life - 0.6) / 0.4);
      ca.setXYZ(i, o.c.r * fade, o.c.g * fade, o.c.b * fade);
    }
    pa.needsUpdate = true;
    ca.needsUpdate = true;
    this.sparks.geometry.setDrawRange(0, parts.length);

    // Undo the pivot's turn: the group's coordinates are the world's less the root's.
    pivot.updateMatrix();
    this.group.matrix.copy(pivot.matrix).invert();
  }

  private emit(at: Vector3, color: number, speed: number, up: number, life: number): void {
    if (this.parts.length >= 240) return;
    const a = Math.random() * Math.PI * 2;
    const r = speed * (0.3 + Math.random() * 0.7);
    this.parts.push({
      p: at.clone().add(new Vector3((Math.random() - 0.5) * 0.6, 0.05, (Math.random() - 0.5) * 0.6)),
      v: new Vector3(Math.cos(a) * r * 0.5, up * (1.5 + Math.random() * 2), Math.sin(a) * r * 0.5),
      life: life * (0.6 + Math.random() * 0.4),
      age: 0,
      c: new Color(color),
      g: color === 0x8aff4a ? -0.5 : 9,
    });
  }
}
