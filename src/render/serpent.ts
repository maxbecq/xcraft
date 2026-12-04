import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, DodecahedronGeometry, DoubleSide, Group, InstancedMesh, type Material,
  Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, type Texture, Points, PointsMaterial, Quaternion, Sphere, SphereGeometry, Sprite,
  SpriteMaterial, SRGBColorSpace, Vector3,
} from 'three';
import { smoothstep } from './gait';
import { owned } from './models';

/**
 * The Avatar de Jörmungand drawn as a living serpent (the main session, 04/12), in place of its Blender coil, which only
 * swayed: a tube rebuilt each frame along a path, head first, and a jointed head over it.
 * - It rises out of a hole in the ground, head first, along the coil it settles in (earth and foam thrown up), and
 *   dives back head first when its time is up or it is killed; the hole closes behind it.
 * - It moves by lateral undulation: the head's ground point weaves, and every ring follows the head's trail exactly, so
 *   nothing slides; the head itself stays raised and steady.
 * - At rest it lies coiled, the head raised and swaying slowly, flicking its tongue now and then.
 * - It strikes: the neck draws back in an S, springs at the foe mouth open, and comes back.
 * - It feeds (the sim's Festin): the head dives onto the body, a bulge runs down the body, a green glow heals it.
 * World units throughout; the group sits under the unit's pivot with the pivot's transform undone, so its coordinates
 * are the world's less the root's position, and the hit flash and see-through silhouettes still reach its meshes.
 */

/** Rings along the body. */
const N = 60;
/** Body length, its thickest radius, the neck's share of the length, and the trail the neck covers on the ground. */
/** Its size against the rest (Thor stood a head over it at 1). */
const K = 1.4;
const LEN = 9 * K;
const R0 = 0.28 * K;
const NECK = 2.2 * K;
const NECK_GROUND = 1.2 * K;
const DS = LEN / (N - 1);
/** The Meshy model (model units): its rigid head's length from the snout, where its jaw hinges and how low it lies;
 * how much wider than the model it is drawn, and how much longer its head. */
const HEAD_Z = 0.11;
const JAW_Z = 0.09;
const JAW_Y = -0.012;
/** Its eyes (model units: half the gap between them, height, distance from the snout), found on Meshy's texture. */
const EYE = [0.02, 0.007, 0.0465];
const WIDE = 10 * (K / 1.4);
const HEAD_L = 10 * (K / 1.4);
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

/** A small seeded random, so each serpent's hole keeps its shape. */
function rand(seed: number): () => number {
  let x = (seed * 2654435761) % 4294967296 || 1;
  return () => ((x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296);
}

/**
 * The hole it comes out of and goes back into (the user, 04/12: a real hole, its edge of cracked earth): a pit black at
 * its heart, a lip falling into it, a ring of heaved-up clods round it, cracks running out over the ground, a few
 * thrown stones. Local: centred on the hole, on the ground.
 */
function hole(seed: number): Group {
  const g = new Group();
  const r = rand(seed + 7);
  const R = 0.75 * K;
  const n = 28;
  const edge = Array.from({ length: n }, () => R * (0.82 + 0.3 * r()));
  const at = (i: number, k: number, y: number): [number, number, number] => {
    const a = (i / n) * Math.PI * 2;
    return [Math.cos(a) * edge[i % n] * k, y, Math.sin(a) * edge[i % n] * k];
  };
  const flat = (o: { polygonOffsetFactor?: number } = {}) => owned(new MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: o.polygonOffsetFactor ?? -2, side: DoubleSide }));
  // The pit: black in the middle, the darkest earth at its edge, and a lip sloping into it.
  const pv: number[] = [0, 0.05, 0];
  const pc: number[] = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    pv.push(...at(i, 0.78, 0.05));
    pc.push(0.03, 0.02, 0.015);
  }
  for (let i = 0; i < n; i++) {
    pv.push(...at(i, 1, 0.07));
    pc.push(0.16, 0.11, 0.07);
  }
  const pi: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    pi.push(0, 1 + j, 1 + i, 1 + i, 1 + j, 1 + n + i, 1 + j, 1 + n + j, 1 + n + i);
  }
  const pit = new BufferGeometry();
  pit.setAttribute('position', new BufferAttribute(new Float32Array(pv), 3));
  pit.setAttribute('color', new BufferAttribute(new Float32Array(pc), 3));
  pit.setIndex(pi);
  const pitMesh = new Mesh(pit, flat());
  // The rim: clods of earth heaved up and torn, highest just outside the edge, lighter on top.
  const rings = [1, 1.12, 1.32, 1.6, 1.85];
  const lift = [0.06, 0.2, 0.16, 0.06, 0.01];
  const rv: number[] = [];
  const rc: number[] = [];
  for (let k = 0; k < rings.length; k++)
    for (let i = 0; i < n; i++) {
      const h = lift[k] * (k === 0 || k === rings.length - 1 ? 1 : 0.6 + 0.8 * r()) * K;
      rv.push(...at(i, rings[k] * (k ? 0.95 + 0.1 * r() : 1), h));
      const lit = k === 1 || k === 2 ? 0.55 + 0.25 * r() : 0.4;
      rc.push(0.36 * lit + 0.03, 0.24 * lit + 0.02, 0.14 * lit + 0.01);
    }
  const ri: number[] = [];
  for (let k = 0; k + 1 < rings.length; k++)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = k * n + i;
      const b = k * n + j;
      ri.push(a, b, a + n, b, b + n, a + n);
    }
  const rim = new BufferGeometry();
  rim.setAttribute('position', new BufferAttribute(new Float32Array(rv), 3));
  rim.setAttribute('color', new BufferAttribute(new Float32Array(rc), 3));
  rim.setIndex(ri);
  rim.computeVertexNormals();
  const rimMesh = new Mesh(rim, owned(new MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true, side: DoubleSide })));
  rimMesh.receiveShadow = true;
  // Cracks running out over the ground, jagged and narrowing.
  const cv: number[] = [];
  for (let c = 0; c < 9; c++) {
    let a = (c / 9) * Math.PI * 2 + r() * 0.5;
    let d = R * 1.5;
    let w = 0.045 * K;
    const end = R * (2 + 0.9 * r());
    while (d < end) {
      const nd = d + 0.14 * K;
      const na = a + (r() - 0.5) * 0.45;
      const nw = w * 0.86;
      const p = (aa: number, dd: number, ww: number, side: number): [number, number, number] => [Math.cos(aa) * dd - Math.sin(aa) * ww * side, 0.035, Math.sin(aa) * dd + Math.cos(aa) * ww * side];
      cv.push(...p(a, d, w, -1), ...p(a, d, w, 1), ...p(na, nd, nw, 1), ...p(a, d, w, -1), ...p(na, nd, nw, 1), ...p(na, nd, nw, -1));
      [a, d, w] = [na, nd, nw];
    }
  }
  const cracks = new BufferGeometry();
  cracks.setAttribute('position', new BufferAttribute(new Float32Array(cv), 3));
  cracks.setAttribute('color', new BufferAttribute(new Float32Array(cv.length).map((_, i) => [0.1, 0.065, 0.04][i % 3]), 3));
  const crackMesh = new Mesh(cracks, flat({ polygonOffsetFactor: -1 }));
  // Stones thrown out on the rim.
  const stones = new InstancedMesh(new DodecahedronGeometry(1, 0), owned(new MeshStandardMaterial({ color: 0x6b5038, roughness: 1, flatShading: true })), 12);
  const m = new Matrix4();
  for (let i = 0; i < stones.count; i++) {
    const a = r() * Math.PI * 2;
    const d = R * (1.2 + 0.9 * r());
    const s = (0.06 + 0.1 * r()) * K;
    m.compose(new Vector3(Math.cos(a) * d, s * 0.5, Math.sin(a) * d), new Quaternion().setFromAxisAngle(new Vector3(r(), r(), r()).normalize(), r() * 6), new Vector3(s, s * 0.7, s));
    stones.setMatrixAt(i, m);
  }
  stones.castShadow = true;
  for (const o of [pitMesh, rimMesh, crackMesh, stones]) {
    o.userData.noPick = true;
    o.renderOrder = 1;
    g.add(o);
  }
  return g;
}

/** A soft round glow, for its eyes' halo. */
let haloTex: CanvasTexture | undefined;
function halo(): CanvasTexture {
  if (haloTex) return haloTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,232,110,1)');
  grad.addColorStop(0.25, 'rgba(255,220,60,0.8)');
  grad.addColorStop(1, 'rgba(255,200,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  haloTex = new CanvasTexture(c);
  haloTex.colorSpace = SRGBColorSpace;
  return haloTex;
}

/** A dorsal spine: a thin blade, swept back toward the tail (+z), dark at its root, its side's colour toward the tip. */
function spine(): BufferGeometry {
  const h = 0.55 * K;
  const geo = new ConeGeometry(0.1 * K, h, 8, 6).translate(0, h / 2, 0);
  const p = geo.getAttribute('position');
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / h;
    p.setX(i, p.getX(i) * 0.4);
    p.setZ(i, p.getZ(i) + 0.45 * h * t * t);
    const k = 0.22 + 0.78 * smoothstep((t - 0.15) / 0.7);
    c.set([k, k, k], i * 3);
  }
  geo.setAttribute('color', new BufferAttribute(c, 3));
  geo.computeVertexNormals();
  return geo;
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
  private readonly body: Mesh;
  private readonly pos: BufferAttribute;
  private readonly nrm: BufferAttribute;
  /** The straight model's positions and normals (x, y, z, nx, ny, nz per vertex). */
  private readonly rest: Float32Array;
  /** World length per model unit along the body. */
  private readonly stretch: number;
  /** The model's top at each ring (model units), where the fins sit. */
  private readonly top = new Float32Array(N);
  private readonly skin: MeshStandardMaterial;
  private readonly head = new Group();
  private readonly tongue = new Group();
  private readonly eyes: Sprite[] = [];
  private readonly spines: InstancedMesh;
  private readonly crack: Group;
  private readonly sparks: Points;
  private readonly parts: Particle[] = [];

  /** The rings' centres (world) this frame, head to tail. */
  private readonly pts = Array.from({ length: N }, () => new Vector3());
  /** Each ring's frame this frame: along, side, up. */
  private readonly frames = [0, 1, 2].map(() => Array.from({ length: N }, () => new Vector3(1, 0, 0)));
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
    shape: BufferGeometry,
    materials: { team?: Material; map?: Texture },
    private readonly ground: (x: number, z: number) => number,
    seed: number,
    rising: boolean,
    s: SerpentState,
  ) {
    // Its own material, Meshy's painted scales: the feast's glow lights this serpent only.
    // Its scales in relief: the painted map doubles as a bump map, so their edges catch the light.
    this.skin = owned(new MeshStandardMaterial({ map: materials.map, bumpMap: materials.map, bumpScale: 1.5, roughness: 0.55 }));
    // The body: Meshy's snake straightened along +z (tools: xcraft-revues/dieux/jormungand/meshy/straighten.py), its
    // snout at z 0; bent along the rings each frame, its head kept rigid.
    const geo = shape.clone();
    const rp = shape.getAttribute('position');
    const rn = shape.getAttribute('normal');
    const n = rp.count;
    this.rest = new Float32Array(n * 6);
    let zmax = 0;
    for (let i = 0; i < n; i++) {
      this.rest.set([rp.getX(i), rp.getY(i), rp.getZ(i), rn.getX(i), rn.getY(i), rn.getZ(i)], i * 6);
      zmax = Math.max(zmax, rp.getZ(i));
    }
    this.stretch = LEN / (zmax - HEAD_Z);
    this.pos = geo.getAttribute('position') as BufferAttribute;
    this.nrm = geo.getAttribute('normal') as BufferAttribute;
    for (let i = 0; i < n; i++) {
      // The top of the body at each ring, for the fins along its back.
      const z = rp.getZ(i);
      if (z < HEAD_Z) continue;
      const k = Math.min(N - 1, Math.round(((z - HEAD_Z) * this.stretch) / DS));
      this.top[k] = Math.max(this.top[k], rp.getY(i));
    }
    geo.setAttribute('aUnit', new BufferAttribute(new Float32Array(n).fill(1), 1));
    // Rebuilt each frame: a sphere wide enough for any pose, so it is neither culled nor missed by a click.
    geo.boundingSphere = new Sphere(new Vector3(), LEN + 4);
    this.body = new Mesh(geo, this.skin);
    this.body.castShadow = true;
    this.body.receiveShadow = true;
    this.body.frustumCulled = false;
    this.group.add(this.body);

    // In the head's frame (+z forward, from the back of the skull): the inside of the mouth, seen when it opens, and a
    // forked tongue.
    const mouth = new Mesh(new SphereGeometry(1, 10, 6), owned(new MeshStandardMaterial({ color: 0x5a1016, roughness: 0.7 })));
    mouth.scale.set(0.022 * WIDE, 0.012 * WIDE, 0.04 * HEAD_L);
    mouth.position.set(0, (JAW_Y - 0.004) * WIDE, HEAD_Z * HEAD_L * 0.55);
    const red = owned(new MeshStandardMaterial({ color: 0xc0283a, roughness: 0.5 }));
    for (const side of [-1, 1]) {
      const fork = new Mesh(new ConeGeometry(0.018, 0.3, 4).rotateX(Math.PI / 2).translate(0, 0, 0.15), red);
      fork.rotation.y = side * 0.25;
      fork.position.z = 0.32;
      this.tongue.add(fork);
    }
    const stem = new Mesh(new ConeGeometry(0.03, 0.36, 4).rotateX(-Math.PI / 2).translate(0, 0, 0.18), red);
    this.tongue.add(stem);
    this.tongue.position.set(0, JAW_Y * WIDE, HEAD_Z * HEAD_L * 0.8);
    this.tongue.scale.setScalar(0.001);
    this.head.add(mouth, this.tongue);
    // Its eyes glow, a yellow halo round each (the user, 04/12); where Meshy painted them, in the head's frame.
    for (const side of [-1, 1]) {
      const eye = new Sprite(owned(new SpriteMaterial({ map: halo(), color: 0xffd23a, blending: AdditiveBlending, depthWrite: false, transparent: true })));
      eye.position.set(side * EYE[0] * WIDE, EYE[1] * WIDE, (HEAD_Z - EYE[2]) * HEAD_L);
      eye.scale.setScalar(0.28 * K);
      eye.userData.noPick = true;
      this.eyes.push(eye);
      this.head.add(eye);
    }
    this.head.rotation.order = 'YXZ';
    this.group.add(this.head);

    // Along its back: a ridge of fins in its side's colour.
    const team = materials.team ?? new MeshStandardMaterial({ color: 0xcc3333 });
    // Its side's colour shared (a new palette reaches it), shaded dark at the root by the spine's vertex colours.
    const fin = owned((team as MeshStandardMaterial).clone());
    fin.color = (team as MeshStandardMaterial).color;
    fin.vertexColors = true;
    this.spines = new InstancedMesh(spine(), fin, 22);
    this.spines.castShadow = true;
    this.spines.frustumCulled = false;
    this.spines.geometry.setAttribute('aUnit', new BufferAttribute(new Float32Array(this.spines.geometry.getAttribute('position').count).fill(1), 1));
    this.group.add(this.spines);

    this.crack = hole(seed);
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

    // Each ring's frame: along the body (head to tail), to its side, and up.
    const Ts = this.frames[0];
    const Ss = this.frames[1];
    const Us = this.frames[2];
    for (let i = 0; i < N; i++) {
      const T = Ts[i].subVectors(pts[Math.min(N - 1, i + 1)], pts[Math.max(0, i - 1)]);
      if (T.lengthSq() < 1e-8) T.set(0, 0, 1);
      T.normalize();
      const sd = Ss[i].crossVectors(UP, T);
      if (sd.lengthSq() > 1e-4) sd.normalize();
      else sd.copy(Ss[Math.max(0, i - 1)]);
      Us[i].crossVectors(T, sd).normalize();
    }
    // The head's frame: its facing, reversed (the model runs snout to tail along +z).
    const hT = new Vector3().copy(dir).negate();
    const hS = new Vector3().crossVectors(UP, hT);
    if (hS.lengthSq() < 1e-4) hS.copy(Ss[0]);
    hS.normalize();
    const hU = new Vector3().crossVectors(hT, hS).normalize();
    const pos = this.pos.array as Float32Array;
    const nrm = this.nrm.array as Float32Array;
    const rest = this.rest;
    const open = 0.75 * jaw;
    const [co, si] = [Math.cos(open), Math.sin(open)];
    const P = new Vector3();
    const T = new Vector3();
    const S = new Vector3();
    const U = new Vector3();
    for (let v = 0, k = 0; v < rest.length; v += 6, k += 3) {
      let x = rest[v];
      let y = rest[v + 1];
      let z = rest[v + 2];
      let nx = rest[v + 3];
      let ny = rest[v + 4];
      let nz = rest[v + 5];
      let w = WIDE;
      if (z < HEAD_Z) {
        // The head, rigid; its lower jaw turns down about its hinge.
        if (open > 0 && z < JAW_Z && y < JAW_Y) {
          const u = JAW_Z - z;
          const t = y - JAW_Y;
          z = JAW_Z - (u * co + t * si);
          y = JAW_Y + t * co - u * si;
          const nu = -nz;
          [nz, ny] = [-(nu * co + ny * si), ny * co - nu * si];
        }
        P.copy(pts[0]).addScaledVector(hT, (z - HEAD_Z) * HEAD_L);
        T.copy(hT);
        S.copy(hS);
        U.copy(hU);
      } else {
        const sd = (z - HEAD_Z) * this.stretch;
        const f = Math.min(N - 1.001, sd / DS);
        const i = Math.floor(f);
        const g = f - i;
        P.lerpVectors(pts[i], pts[i + 1], g);
        T.lerpVectors(Ts[i], Ts[i + 1], g);
        S.lerpVectors(Ss[i], Ss[i + 1], g);
        U.lerpVectors(Us[i], Us[i + 1], g);
        if (bulge >= 0) w *= 1 + 0.65 * Math.exp(-(((sd - bulge) / (0.45 * K)) ** 2));
      }
      x *= w;
      y *= w;
      pos[k] = P.x + S.x * x + U.x * y - origin.x;
      pos[k + 1] = P.y + S.y * x + U.y * y - origin.y;
      pos[k + 2] = P.z + S.z * x + U.z * y - origin.z;
      nrm[k] = S.x * nx + U.x * ny + T.x * nz;
      nrm[k + 1] = S.y * nx + U.y * ny + T.y * nz;
      nrm[k + 2] = S.z * nx + U.z * ny + T.z * nz;
    }
    this.pos.needsUpdate = true;
    this.nrm.needsUpdate = true;
    this.skin.emissive.setRGB(0.03 * glow, 0.22 * glow, 0.06 * glow);

    // Fins along the back.
    const m = new Matrix4();
    const q = new Quaternion();
    const peak = this.top[4] || 0.04;
    for (let n = 0; n < this.spines.count; n++) {
      const i = Math.min(N - 2, 3 + n * 2);
      const h = Math.max(0, this.top[i]);
      const p0 = pts[i].clone().addScaledVector(Us[i], h * WIDE * 0.8).sub(origin);
      m.makeBasis(Ss[i], Us[i], Ts[i]);
      q.setFromRotationMatrix(m);
      m.compose(p0, q, new Vector3().setScalar(Math.max(0.15, Math.min(1.1, (h / peak) * (1 - 0.5 * (n / this.spines.count))))));
      this.spines.setMatrixAt(n, m);
    }
    this.spines.instanceMatrix.needsUpdate = true;

    // The head; its tongue flicks out now and then while it rests.
    this.head.position.copy(pts[0]).sub(origin);
    this.head.rotation.set(-Math.asin(Math.max(-1, Math.min(1, dir.y))), Math.atan2(dir.x, dir.z), 0);
    this.tongueAt -= dt;
    if (this.tongueAt < -0.45) this.tongueAt = 2.5 + Math.random() * 3;
    const flick = jaw < 0.1 && this.tongueAt < 0 ? Math.sin((-this.tongueAt / 0.45) * Math.PI) : 0;
    this.tongue.scale.setScalar(Math.max(0.001, flick));
    for (const e of this.eyes) e.material.opacity = 0.55 + 0.2 * Math.sin(this.t * 2.2) + 0.25 * jaw;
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
