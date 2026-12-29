import { BufferAttribute, BufferGeometry, type Camera, Matrix3, CustomBlending, CylinderGeometry, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, type InterleavedBufferAttribute, Matrix4, Mesh, MirroredRepeatWrapping, type Object3D, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Quaternion, type Scene, ShaderMaterial, type Texture, TextureLoader, Vector3, AdditiveBlending } from 'three';
import { WAVE } from './orbital';
import { sendFirst } from './sendfirst';

/**
 * A destroyed building's explosion and the fire burning on its heap (backlog 203), after the technique studied in
 * StarCraft II (xcraft-revues/effets/sc2-analyse/rapport.md; the user 15/12: « assez partisan de tenter l'approche
 * SC2 »), drawn with our own pictures only:
 *  - a fireball, a flipbook of a volume boiling up white-hot, cooling to orange and into smoke that breaks up
 *    (public/textures/fx-boule.png, computed by tools/fx/boule.py), drawn opaque, never as additive light;
 *  - big smoke puffs lit from above in the picture itself, each living out its life in a flipbook (fx-fumee-volute.png):
 *    a dense billow torn into wisps and holes as it thins, never just fading (the user 18/12: « les fumées pourraient
 *    être mieux rendues »; after Warcraft III's smoke, xcraft-revues/effets/wc3-analyse/), warm underneath while the
 *    fire burns;
 *  - small blasts running up the building after the first (Warcraft III's buildings go in three), and a skirt of dust
 *    rolling out along the ground as it comes down (units.ts ruinStep: it collapses, it no longer vanishes);
 *  - a flash of light on the ground and a ring of embers running out along it (the shock);
 *  - then the fire that keeps burning on the heap, painted tongues glowing in soft gradients, variant 1 reworked
 *    (?feu=4 of the trials, kept by the user 15/12).
 * Each camp burns its own colour (the user 15/12): Humains and Z a normal fire, Isdaris blue, Dieux greenish.
 * The sparks (grains) and the scorch mark are effects.ts's; the falling pieces and the heap are units.ts's.
 */

/** A destroyed building's fire colours: 0 a normal fire (Humains, Z), 1 blue (Isdaris), 2 greenish (Dieux). */
export type Camp = 0 | 1 | 2;
/** Not a camp: the dust of a building coming down, its own colour, never glowing. */
const DUST = 3;
export const campOf = (faction?: string): Camp => (faction === 'isdaris' ? 1 : faction === 'dieux' ? 2 : 0);

/** Each camp's fire, four stops from its dark rim to its heart (linear). */
const RAMPS: number[][][] = [
  [[0.45, 0.04, 0.01], [1, 0.28, 0.03], [1, 0.62, 0.14], [1, 0.9, 0.7]],
  [[0.03, 0.06, 0.42], [0.12, 0.38, 1], [0.45, 0.78, 1], [0.88, 0.97, 1]],
  [[0.05, 0.17, 0.04], [0.26, 0.5, 0.12], [0.6, 0.78, 0.36], [0.9, 0.96, 0.76]],
  [[0.45, 0.04, 0.01], [1, 0.28, 0.03], [1, 0.62, 0.14], [1, 0.9, 0.7]],
];
/** Each camp's smoke: warm dark grey, blue grey, green grey; then the dust, light and earthy. */
const SMOKES: number[][] = [[0.12, 0.105, 0.095], [0.11, 0.125, 0.155], [0.11, 0.13, 0.1], [0.27, 0.235, 0.19]];
/** Each camp's embers and sparks (grains of matter). */
export const SPARKS: [number, number][] = [[0xffb347, 0xff7a2a], [0x9fdcff, 0x5ab8ff], [0xd2ff8c, 0x6ad84a]];

const COMMON = /* glsl */ `
uniform vec3 uRamp[16];
uniform vec3 uSmoke[4];
vec3 ramp(float k, int c) {
  vec3 col = mix(uRamp[c * 4], uRamp[c * 4 + 1], smoothstep(0.0, 0.35, k));
  col = mix(col, uRamp[c * 4 + 2], smoothstep(0.3, 0.7, k));
  return mix(col, uRamp[c * 4 + 3], smoothstep(0.85, 1.0, k));
}`;

// --- camera-facing shapes, one instanced mesh: tongues (0), fireballs (1), lit smoke puffs (2); + 3 x camp ----------

const VERT = /* glsl */ `
attribute vec4 aData; // seed, life (0-1), kind + 3 * camp, heat
uniform float uTime;
varying vec2 vUv;
varying vec4 vData;
void main() {
  vUv = uv;
  vData = aData;
  mat4 m = modelMatrix * instanceMatrix;
  vec3 base = (m * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float w = length(m[0].xyz), h = length(m[1].xyz);
  vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
  float kind = mod(aData.z, 3.0);
  vec2 p = position.xy;
  vec3 up;
  if (kind < 0.5) {
    // a tongue stands on its foot, upright, swaying at its tip
    up = vec3(0.0, 1.0, 0.0);
    p.x += (sin(uTime * 2.3 + aData.x * 9.0) + 0.5 * sin(uTime * 4.1 + aData.x * 5.0)) * 0.1 * uv.y * uv.y;
  } else {
    // a fireball or a puff is centred on its point, facing the camera, a puff turning slowly
    right = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]));
    up = normalize(vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]));
    p.y -= 0.5;
    float a = kind > 1.5 ? (aData.x - 0.5) * 1.2 + aData.y * (fract(aData.x * 7.0) < 0.5 ? 0.5 : -0.5) : 0.0;
    p = vec2(cos(a) * p.x - sin(a) * p.y, sin(a) * p.x + cos(a) * p.y);
  }
  vec3 q = base + right * p.x * w + up * p.y * h;
  gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0);
}`;

const FRAG = /* glsl */ `
uniform sampler2D uFlame, uBall, uVolute;
uniform float uTime;
varying vec2 vUv;
varying vec4 vData;
${COMMON}
// one frame of an atlas of n x n, counted from its top left
vec4 cell(sampler2D t, float i, float n, vec2 uv) {
  vec2 c = vec2(mod(i, n), n - 1.0 - floor(i / n));
  return texture2D(t, (c + clamp(uv, 0.01, 0.99)) / n);
}
void main() {
  float seed = vData.x, life = vData.y, heat = vData.w;
  float kind = mod(vData.z, 3.0);
  int camp = int(floor(vData.z / 3.0 + 0.01));
  vec2 uv = vUv;
  vec3 c;
  float a;
  if (kind < 0.5) {
    // a tongue: painted flame strokes rising through a teardrop, its edge soft, glowing to its heart (variant 1 reworked)
    float t = uTime + seed * 17.0;
    float n1 = texture2D(uFlame, vec2(uv.x * 0.55 + seed, uv.y * 0.6 - t * 0.55)).r;
    float n2 = texture2D(uFlame, vec2(uv.x * 0.9 - seed * 2.0 + 0.3, uv.y * 1.1 - t * 0.95)).r;
    float x = (uv.x - 0.5) * 2.0 + (n2 - 0.5) * 0.55 * uv.y;
    float w = pow(max(1.0 - uv.y, 0.0), 0.75) * 0.95;
    float shape = 1.0 - abs(x) / max(w, 1e-3);
    float v = shape * 0.55 + n1 * 0.55 + n2 * 0.25 - 0.42 - uv.y * 0.55 - life * 0.6;
    v *= smoothstep(0.0, 0.08, uv.y);
    if (v <= 0.0 || shape <= 0.0) discard;
    float k = clamp(v * 2.2 + (1.0 - uv.y) * 0.25 * heat, 0.0, 1.0);
    float flick = 0.9 + 0.1 * sin(t * 11.0 + seed * 30.0) * sin(t * 6.7);
    c = ramp(k, camp) * (0.95 + 0.35 * k) * flick;
    a = smoothstep(0.0, 0.16, v) * (0.75 + 0.25 * k);
  } else if (kind < 1.5) {
    // a fireball: the flipbook from white-hot to smoke, two frames blended; its fire tinted to the camp
    float f = clamp(life, 0.0, 1.0) * 63.0;
    float f0 = floor(f);
    vec4 s = mix(cell(uBall, f0, 8.0, uv), cell(uBall, min(f0 + 1.0, 63.0), 8.0, uv), f - f0);
    vec3 smoke = uSmoke[camp] * (0.25 + 0.95 * s.g);
    vec3 fire = ramp(s.r * 0.92, camp) * (0.55 + 0.5 * s.r);
    c = mix(smoke, fire, smoothstep(0.02, 0.3, s.r));
    // its smoke thinner as it cools, the building seen coming down through it
    a = s.a * (1.0 - 0.75 * smoothstep(0.3, 0.75, life));
  } else {
    // a puff of smoke lit from above living out its life (torn into wisps as it thins), half of them mirrored;
    // its frame's edge faded; warm underneath while the fire is under it
    if (fract(seed * 5.3) < 0.5) uv.x = 1.0 - uv.x;
    // each starting a little on in its life, not all alike
    float f = clamp(life * 0.85 + fract(seed * 3.7) * 0.15, 0.0, 1.0) * 15.0;
    float f0 = floor(f);
    vec4 s = mix(cell(uVolute, f0, 4.0, uv), cell(uVolute, min(f0 + 1.0, 15.0), 4.0, uv), f - f0);
    vec2 e = min(uv, 1.0 - uv);
    a = s.a * smoothstep(0.0, 0.08, life) * smoothstep(0.0, 0.07, min(e.x, e.y)) * (camp == 3 ? 0.38 : camp == 2 ? 0.42 : 0.6);
    c = uSmoke[camp] * (0.22 + 0.9 * s.g);
    c += ramp(0.45, camp) * 0.55 * heat * (1.0 - smoothstep(0.1, 0.45, life)) * (1.0 - s.g) * (1.0 - uv.y);
  }
  if (a < 0.004) discard;
  gl_FragColor = vec4(c * a, a);
}`;

// --- on the ground: the flash's light and the ring of the shock running out (additive, it is light on the ground) ---

const GROUND_VERT = /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const GROUND_FRAG = /* glsl */ `
uniform sampler2D uFlame;
uniform float uT, uSeed;
uniform int uCamp;
varying vec2 vP;
${COMMON}
void main() {
  float r = length(vP) * 2.0;
  float an = atan(vP.y, vP.x);
  // the ring: out to its rim in half a second, fast then slowing; a thin bright edge broken into embers
  float R = 1.0 - pow(1.0 - min(uT / 0.55, 1.0), 3.0);
  float n = texture2D(uFlame, vec2(an * 0.9 + uSeed, r * 1.5 - uT * 0.4)).r;
  float rim = (1.0 - smoothstep(0.0, 0.025 + 0.025 * R, abs(r - R))) * smoothstep(0.45, 0.75, n + 0.1);
  float ring = rim * (1.0 - smoothstep(0.15, 0.5, uT)) * step(r, 1.0);
  // the flash: a pool of light under the fireball, gone in a third of a second
  float pool = (1.0 - smoothstep(0.0, 0.6, r)) * (1.0 - smoothstep(0.0, 0.35, uT)) * 0.9;
  vec3 c = ramp(0.45, uCamp) * ring * 0.8 + ramp(0.7, uCamp) * pool * 0.7;
  if (c.r + c.g + c.b < 0.003) discard;
  gl_FragColor = vec4(c, 1.0);
}`;

const QUAD = new PlaneGeometry(1, 1).translate(0, 0.5, 0);
const DISC = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const MAX = 700;
const M = new Matrix4();
const Q = new Quaternion();
const S = new Vector3();

/** A fireball or a puff in the air: where, how fast it rises, its life 0-1 over `span` s, size and growth. */
type Shape = { kind: 1 | 2; camp: number; p: Vector3; v: Vector3; life: number; span: number; delay: number; size: number; grow: number; seed: number; heat: number; drag?: number };
type Ground = { mesh: Mesh; t: number };

const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export class Blasts {
  private readonly mesh: InstancedMesh;
  private readonly data = new Float32Array(MAX * 4);
  private readonly attr: InstancedBufferAttribute;
  private readonly order: number[] = [];
  private readonly depth = new Float32Array(MAX);
  private readonly mats = new Float32Array(MAX * 16);
  private readonly dataTmp = new Float32Array(MAX * 4);
  private n = 0;
  private readonly shapes: Shape[] = [];
  private readonly grounds: Ground[] = [];
  private readonly time = { value: 0 };
  private readonly uniforms: Record<string, { value: unknown }>;
  /** Each burning heap's age and its smoke's clock, by seed; those not kept up a frame are forgotten. */
  private readonly heaps = new Map<number, { age: number; due: number; seen: boolean }>();
  private readonly eyeAt = new Vector3();

  /** `aura`: the fire Élémentaire's own flames and glow among the tongues of a normal fire (render/fireaura.ts). */
  constructor(
    private readonly scene: Scene,
    private readonly aura: (id: number, at: Vector3, h: number, r: number) => void = () => {},
  ) {
    const load = (name: string, wrap: boolean): Texture => {
      const t = new TextureLoader().load(`${import.meta.env.BASE_URL}textures/${name}`);
      if (wrap) t.wrapS = t.wrapT = MirroredRepeatWrapping;
      return t;
    };
    this.uniforms = {
      uTime: this.time,
      uFlame: { value: load('fx-peint-flammes.png', true) },
      uBall: { value: load('fx-boule.png', false) },
      uVolute: { value: load('fx-fumee-volute.png', false) },
      uRamp: { value: RAMPS.flat().map((c) => new Vector3(...c)) },
      uSmoke: { value: SMOKES.map((c) => new Vector3(...c)) },
    };
    // premultiplied: smoke and fireballs cover what is behind them, the tongues' heart glows over it
    const mat = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms, transparent: true, depthWrite: false, toneMapped: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
    this.mesh = new InstancedMesh(QUAD.clone(), mat, MAX);
    this.attr = new InstancedBufferAttribute(this.data, 4);
    this.mesh.geometry.setAttribute('aData', this.attr);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.userData.noPick = true;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  private quad(p: Vector3, w: number, h: number, seed: number, life: number, kind: number, camp: number, heat: number): void {
    if (this.n >= MAX) return;
    S.set(w, h, 1);
    this.mesh.setMatrixAt(this.n, M.compose(p, Q, S));
    this.data.set([seed, life, kind + 3 * camp, heat], this.n * 4);
    this.n++;
  }

  /** For the warm-up (render/prewarm.ts): a blast's ground disc, whose program the first building destroyed compiled in play. */
  samples(): Object3D[] {
    const mesh = new Mesh(DISC, new ShaderMaterial({ vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG, uniforms: { uFlame: this.uniforms.uFlame, uRamp: this.uniforms.uRamp, uSmoke: this.uniforms.uSmoke, uT: { value: 0 }, uSeed: { value: 0 }, uCamp: { value: 0 } }, transparent: true, depthWrite: false, toneMapped: false, blending: AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 }));
    mesh.frustumCulled = false;
    Object.assign(mesh.userData, { keep: true, noPick: true });
    return [mesh];
  }

  /** Start of a frame. */
  begin(dt: number): void {
    this.time.value += dt;
    this.n = 0;
  }

  /**
   * A building blowing up, at the foot of its heap, its size (tiles) and height `h`: a big fireball and two smaller ones
   * a moment later, rising a little; small blasts running up the building; puffs of smoke rolling off them and
   * climbing for a second or two; the flash and the ring of the shock on the ground (its height there: `ground`); a
   * skirt of dust rolling out along the ground as the building comes down (units.ts ruinStep).
   */
  blast(seed: number, at: Vector3, ground: number, size: number, camp: Camp, h = size, chain = true, boom = 1): void {
    const s = size;
    // a Dieux temple comes down rather than blows up (the user 18/12: « garder le principe d'un effondrement plutôt
    // qu'une explosion », « la boule verte de l'explosion n'est pas encore convaincante »): no fireball, its stone
    // blown out in a burst of dust and smoke, lit green from within by the fire under it, thinning as it climbs
    // (thicker for some: more puffs, bigger); shorter and thinner since 26/12, as every building's cloud below
    const puffs = Math.round(6 * boom);
    if (camp === 2)
      for (let i = 0; i < puffs; i++) {
        const a = seed * 1.9 + (i / puffs) * 6.283 + hash(seed + i * 31) * 0.6;
        const out = new Vector3(Math.cos(a), 0, Math.sin(a));
        const y = h * (0.15 + 0.35 * hash(seed + i * 37));
        this.shapes.push({ kind: 2, camp: i % 2 ? DUST : camp, p: at.clone().addScaledVector(out, s * 0.15).setY(at.y + y), v: out.multiplyScalar(s * (0.9 + 0.5 * hash(seed + i * 41))).setY(s * (0.25 + 0.2 * hash(seed + i * 43))), life: 0, span: 1.2 + 0.5 * hash(seed + i * 47), delay: 0.03 * i, size: s * Math.sqrt(boom) * (0.5 + 0.2 * hash(seed + i * 53)), grow: 1.8, seed: Math.random(), heat: 1 });
      }
    // the main ball starts already swollen, to hide the building going (units.ts: not cut up, PLAIN_WRECKS)
    const ball = (p: Vector3, big: number, delay: number, span: number, life = 0) => camp !== 2 && this.shapes.push({ kind: 1, camp, p, v: new Vector3(0, s * 0.18, 0), life, span, delay, size: big, grow: 0.15, seed: Math.random(), heat: 1 });
    ball(at.clone().setY(at.y + s * 0.45), s * 1.55, 0, 1.8, 0.07);
    for (let i = 0; i < 2; i++) {
      const a = seed * 2.3 + i * 2.6;
      ball(at.clone().add(new Vector3(Math.cos(a) * s * 0.4, s * (0.25 + 0.2 * i), Math.sin(a) * s * 0.4)), s * (0.95 + 0.2 * i), 0.07 + 0.1 * i, 1.4);
    }
    // then the building giving way, blast after blast up its height, each smaller; but for those that go at once (the
    // user 18/12: « pas d'explosion secondaire après l'effondrement », of a Pod: « éviter les explosions secondaires »)
    for (let i = 0; i < (chain ? 3 : 0); i++) {
      const a = seed * 3.1 + i * 2.1, y = h * (0.35 + 0.25 * i);
      ball(at.clone().add(new Vector3(Math.cos(a) * s * 0.3, y, Math.sin(a) * s * 0.3)), Math.min(s * (0.95 - 0.15 * i), 0.5 + h * 0.4), 0.22 + 0.2 * i + 0.05 * hash(seed + i), 1.2);
    }
    // the dust of it coming down: low puffs rolling out along the ground, light and earthy, never glowing; thin, small and
    // soon gone (the user 26/12: « atténuer ou raccourcir le temps d'apparition des nuages de destruction, car cela nuit à
    // la lisibilité d'une base »)
    for (let i = 0; i < 7; i++) {
      const a = seed * 0.7 + (i / 7) * 6.283 + hash(seed + i * 11) * 0.5, o = s * (0.35 + 0.2 * hash(seed + i * 13));
      const out = new Vector3(Math.cos(a), 0, Math.sin(a));
      this.shapes.push({ kind: 2, camp: DUST, p: new Vector3(at.x, ground + s * 0.18, at.z).addScaledVector(out, o), v: out.multiplyScalar(s * (0.7 + 0.4 * hash(seed + i * 17))).setY(s * 0.05), life: 0, span: 1.4 + 0.6 * hash(seed + i * 19), delay: 0.75 + 0.35 * hash(seed + i * 23), size: s * (0.25 + 0.2 * hash(seed + i * 29)), grow: 1.6, seed: Math.random(), heat: 0 });
    }
    // the smoke the fireballs leave, rolling up and soon gone, for the same reason
    for (let i = 0; i < 2; i++) {
      const a = seed * 1.1 + i * 3.1, o = s * (0.15 + 0.35 * hash(seed + i));
      this.shapes.push({ kind: 2, camp, p: at.clone().add(new Vector3(Math.cos(a) * o, s * (0.5 + 0.5 * hash(seed + i * 3)), Math.sin(a) * o)), v: new Vector3(Math.cos(a) * 0.15, s * (0.12 + 0.1 * hash(seed + i * 5)), Math.sin(a) * 0.15), life: 0, span: 1.2 + 0.6 * hash(seed + i * 7), delay: 0.45 + 0.12 * i, size: s * (0.32 + 0.14 * hash(seed + i * 9)), grow: 1.3, seed: Math.random(), heat: 1 });
    }
    const mesh = new Mesh(DISC, new ShaderMaterial({ vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG, uniforms: { uFlame: this.uniforms.uFlame, uRamp: this.uniforms.uRamp, uSmoke: this.uniforms.uSmoke, uT: { value: 0 }, uSeed: { value: hash(seed) }, uCamp: { value: camp } }, transparent: true, depthWrite: false, toneMapped: false, blending: AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 }));
    mesh.position.set(at.x, ground + 0.05, at.z);
    mesh.scale.setScalar(s * 2.6);
    mesh.renderOrder = 2;
    mesh.frustumCulled = false;
    mesh.userData.noPick = true;
    this.scene.add(mesh);
    this.grounds.push({ mesh, t: 0 });
  }

  /**
   * The Canon orbital biting the ground (backlog 719, the user 29/12: « "enrichir" un peu la fin avec une explosion à
   * l'impact et de la fumée »), all of it within the zone of radius `R`: a blue heart at the beam's foot, soon out, and sand
   * rolling out; then smoke climbing off the burnt sand, torn into
   * wisps, gone within 4 s.
   */
  strike(at: Vector3, R: number, camp: Camp): void {
    const turn = Math.random() * 6.283;
    const round = (i: number, n: number, out: number) => {
      const a = turn + (i / n) * 6.283 + (Math.random() - 0.5) * 0.6;
      return new Vector3(Math.cos(a) * out, 0, Math.sin(a) * out);
    };
    const puff = (kind: 1 | 2, of: number, p: Vector3, y: number, v: Vector3, span: number, delay: number, size: number, grow: number, heat: number, life = 0) =>
      this.shapes.push({ kind, camp: of, p: p.add(at).setY(at.y + y), v, life, span, delay, size, grow, seed: Math.random(), heat });
    // its blue heart, soon out, inside the sand blown up (render/orbital.ts)
    puff(1, camp, new Vector3(), R * 0.3, new Vector3(0, R * 0.2, 0), 0.75, 0, R * 0.75, 0.2, 1, 0.18);
    // a little sand rolling out along the ground, thin and short so as not to bury the bodies
    for (let i = 0; i < 6; i++) {
      const out = round(i, 6, R * (0.15 + 0.17 * Math.random()));
      puff(2, DUST, out, R * 0.1, out.clone().multiplyScalar(1.4 + 0.6 * Math.random()).setY(R * 0.12), 0.5 + 0.3 * Math.random(), 0.05 * Math.random(), R * (0.17 + 0.08 * Math.random()), 1.1, 0);
    }
    // the wall of dust its shock wave (render/orbital.ts WAVE) rolls out just behind its front, low, slowing as the wave
    // does; every third billow lit blue by it, soon out
    for (let i = 0; i < 140; i++) {
      const blue = i % 3 === 0;
      const out = round(i, 140, 1), run = R * WAVE.reach * (blue ? 0.88 : 0.87 - 0.2 * Math.random() ** 1.5);
      this.shapes.push({ kind: 2, camp: blue ? camp : DUST, p: out.clone().multiplyScalar(R * 0.06).add(at).setY(at.y + R * 0.05), v: out.multiplyScalar(run * WAVE.slow), drag: WAVE.slow, life: 0, span: blue ? 0.68 : 1.1 + 0.6 * Math.random(), delay: 0.02, size: R * (0.11 + 0.04 * Math.random()), grow: 0.55, seed: Math.random(), heat: blue ? 2.2 : 0 });
    }
    // the burnt sand's smoke, a neutral dark grey (blue grey reads lilac over sand): one plume leaning with the wind, its
    // first billows big and quick, the next ever smaller and slower, so that a thin foot still holds it to the ground;
    // all thinning out together, no scrap left alone in the air
    for (let i = 0; i < 9; i++) {
      const k = i / 8, delay = 0.25 + 1.3 * k;
      const v = new Vector3(R * (0.13 - 0.1 * k), R * (0.46 - 0.38 * k) * (0.8 + 0.4 * Math.random()), 0);
      puff(2, 0, round(i * 4, 9, R * (0.22 - 0.14 * k) * Math.random()), R * (0.2 - 0.08 * k), v, 3.1 - delay + 0.3 * Math.random(), delay, R * (0.46 - 0.28 * k) * (0.8 + 0.4 * Math.random()), 1, 0);
    }
  }

  /** A destroyed building's heap burning this frame: its foot, size, heat (0-1) and camp; no `tongues` nor `glows`: its smoke alone. */
  ruin(seed: number, at: Vector3, size: number, heat: number, camp: Camp, dt: number, early = false, glows = 3, tongues = 8): void {
    let g = this.heaps.get(seed);
    if (!g) this.heaps.set(seed, (g = { age: 0, due: 0, seen: true }));
    g.seen = true;
    const age = (g.age += dt);
    const spot = (i: number, out: number) => {
      const a = seed * 1.7 + i * 2.4;
      return at.clone().add(new Vector3(Math.cos(a) * size * out * hash(seed + i), 0, Math.sin(a) * size * out * hash(seed + i)));
    };
    // the tongues catch once the fireball has cooled; or from the blast on, for some (units.ts RUIN_TUNE early)
    const k = heat * Math.min(1, early ? age * 4 : Math.max(0, age - 0.6) * 1.5);
    for (let i = 0; i < tongues; i++) {
      if (k <= 0.01) break;
      const h = size * (i ? 0.7 + 0.4 * hash(seed + i * 3) : 1.35) * (0.4 + 0.6 * k) * (0.92 + 0.08 * Math.sin(this.time.value * 3 + seed * 20 + i));
      this.quad(spot(i, i ? 0.42 : 0.05), h * 0.62, h, seed + i * 0.137, 1 - k, 0, camp, k);
    }
    // a normal fire has the fire Élémentaire's own flames and glow on the ground among its tongues
    if (camp === 0 && k > 0.02) for (let i = 0; i < glows; i++) this.aura(-2_000_000 - seed * 4 - i, spot(i + 11, 0.3).setY(at.y + size * 0.15), size * 0.9 * k, size * 0.13);
    // its smoke: lit puffs climbing off it while it burns, none once it dies down, never a last one left alone (the user
    // 18/12: « pas de petit nuage gris final »)
    const smoke = heat > 0.3 ? Math.min(1, heat * 1.5) : 0;
    g.due += smoke * 0.35 * dt * (age > 1.8 ? 1 : 0);
    while (g.due >= 1) {
      g.due -= 1;
      const p = at.clone().add(new Vector3((Math.random() - 0.5) * size * 0.5, size * 0.9, (Math.random() - 0.5) * size * 0.5));
      this.shapes.push({ kind: 2, camp, p, v: new Vector3(0.12, size * (0.22 + 0.1 * Math.random()), 0.04), life: 0, span: 3 + 1.5 * Math.random(), delay: 0, size: size * 0.26, grow: 1.4, seed: Math.random(), heat });
    }
  }

  /** End of a frame: shapes moved and drawn back to front from the camera, the ground pieces run, the rest let go. */
  end(dt: number, eye: Camera | null): void {
    for (let i = this.shapes.length - 1; i >= 0; i--) {
      const f = this.shapes[i];
      if (f.delay > 0) {
        f.delay -= dt;
        continue;
      }
      f.life += dt / f.span;
      if (f.life >= 1) {
        this.shapes.splice(i, 1);
        continue;
      }
      // rising, slowing; the smoke drifting with the wind
      f.p.addScaledVector(f.v, dt);
      f.v.multiplyScalar(1 - dt * (f.drag ?? (f.kind === 1 ? 1.2 : f.camp === DUST ? 1.4 : 0.35)));
      if (f.kind === 2) f.p.x += 0.12 * dt;
      const s = f.size * (1 + f.grow * Math.sqrt(f.life));
      this.quad(f.p, s, s, f.seed, f.life, f.kind, f.camp, f.heat);
    }
    this.sort(eye);
    this.mesh.count = this.n;
    sendFirst(this.n, this.mesh.instanceMatrix, this.attr);
    for (let i = this.grounds.length - 1; i >= 0; i--) {
      const g = this.grounds[i];
      g.t += dt;
      (g.mesh.material as ShaderMaterial).uniforms.uT.value = g.t;
      if (g.t < 0.8) continue;
      g.mesh.removeFromParent();
      (g.mesh.material as ShaderMaterial).dispose();
      this.grounds.splice(i, 1);
    }
    for (const [seed, g] of this.heaps) g.seen ? (g.seen = false) : this.heaps.delete(seed);
  }

  /** Back to front from the camera, or the smoke in front would be covered by the smoke behind it. */
  private sort(eye: Camera | null): void {
    if (!eye || this.n < 2) return;
    eye.getWorldPosition(this.eyeAt);
    const arr = this.mesh.instanceMatrix.array as Float32Array;
    this.order.length = 0;
    for (let i = 0; i < this.n; i++) {
      const dx = arr[i * 16 + 12] - this.eyeAt.x, dy = arr[i * 16 + 13] - this.eyeAt.y, dz = arr[i * 16 + 14] - this.eyeAt.z;
      this.depth[i] = dx * dx + dy * dy + dz * dz;
      this.order.push(i);
    }
    this.order.sort((a, b) => this.depth[b] - this.depth[a]);
    this.mats.set(arr.subarray(0, this.n * 16));
    this.dataTmp.set(this.data.subarray(0, this.n * 4));
    this.order.forEach((from, to) => {
      arr.set(this.mats.subarray(from * 16, from * 16 + 16), to * 16);
      this.data.set(this.dataTmp.subarray(from * 4, from * 4 + 4), to * 4);
    });
  }

  /** How many shapes are in the air (tests). */
  get live(): number {
    return this.shapes.length;
  }
}

/**
 * A broken piece for a destroyed building's heap, about 1 across: an uneven shard of stone (a jittered icosahedron,
 * flat faces) or, `beam`, a charred beam splintered at its ends. Not a cube (the user 15/12, of StarCraft II's
 * debris: « on voit bien que ce sont des cubes »). The jitter goes by each corner's place, so the faces stay closed.
 */
export function shard(seed: number, beam = false, sides = 5): BufferGeometry {
  const g = beam ? new CylinderGeometry(0.5, 0.5, 1, sides, 2).rotateX(Math.PI / 2) : new IcosahedronGeometry(0.5, 0);
  const p = g.getAttribute('position');
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // by its place rounded: a seam's two copies of a corner (0 and 1e-16) jitter alike
    const [x, y, z] = [v.x, v.y, v.z].map((c) => Math.round(c * 1e3));
    const h = (k: number) => hash(seed * 13.1 + x * 0.0713 + y * 0.0379 + z * 0.0197 + k);
    if (beam) {
      // its ends broken off unevenly, its sides a little rough
      if (Math.abs(v.z) > 0.49) v.z *= 0.75 + 0.5 * h(1);
      v.x *= 0.85 + 0.3 * h(2);
      v.y *= 0.85 + 0.3 * h(3);
    } else {
      // an uneven lump, flattened as a broken stone lies
      v.multiplyScalar(0.7 + 0.6 * h(1));
      v.y *= 0.65;
    }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  const flat = g.index ? g.toNonIndexed() : g;
  flat.computeVertexNormals();
  return flat;
}

/**
 * A building's mesh broken into `n` pieces, triangle by triangle, by where each triangle's middle lies (`cellOf`, in
 * world space): each piece a geometry in world space with all the mesh's attributes and its material groups, so it
 * draws with the building's own materials (no new shader program, no clipping plane). A piece with no triangle is null.
 */
export function breakUp(geo: BufferGeometry, toWorld: Matrix4, cellOf: (x: number, y: number, z: number) => number, n: number, cutY = Infinity): (BufferGeometry | null)[] {
  const steps = breakUpSteps(geo, toWorld, cellOf, n, cutY);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

/** Triangles worked through between two places to stop (breakUpSteps): well under a millisecond on a phone once the
 * browser has compiled the loop, but up to 80 for 2000 of them the first time. */
const BREAK_STEP = 250;
/** Vertices read between two places to stop. */
const BREAK_VERTS = 1000;

/** Vertices `from` to `to` of an attribute, read denormalised, into `out`; a place or a normal turned by `turn`. The
 * loops are here and not in the generators that call them: a browser leaves a generator's own unoptimised at first,
 * four times slower on the first building destroyed. */
function readVertices(at: BufferAttribute | InterleavedBufferAttribute, out: Float64Array, from: number, to: number, turn: Matrix4 | Matrix3 | null): void {
  const v = new Vector3();
  if (turn)
    for (let i = from; i < to; i++) {
      v.fromBufferAttribute(at, i);
      if (turn instanceof Matrix4) v.applyMatrix4(turn);
      else v.applyMatrix3(turn);
      out[i * 3] = v.x, out[i * 3 + 1] = v.y, out[i * 3 + 2] = v.z;
    }
  else for (let i = from; i < to; i++) for (let k = 0; k < at.itemSize; k++) out[i * at.itemSize + k] = at.getComponent(i, k);
}

/** The pieces' triangles worked out by breakUpSteps: each one's piece, its first vertex there, then its three corners,
 * each between two vertices ci and cj, cw of the way. */
interface Cut { cellT: Int32Array; to: Int32Array; ci: Int32Array; cj: Int32Array; cw: Float64Array }
/** Triangles `from` to `end` of an attribute written in their pieces: places lerped, normals lerped then normalised as
 * Vector3.normalize does, anything else mixed. */
function writePlaces(src: Float64Array, pieces: (Float32Array | null)[], { cellT, to, ci, cj, cw }: Cut, from: number, end: number): void {
  for (let t = from; t < end; t++) {
    const dst = pieces[cellT[t]]!;
    for (let q = 0; q < 3; q++) {
      const i = ci[t * 3 + q] * 3, j = cj[t * 3 + q] * 3, w = cw[t * 3 + q], o = (to[t] + q) * 3;
      for (let k = 0; k < 3; k++) dst[o + k] = src[i + k] + (src[j + k] - src[i + k]) * w;
    }
  }
}
function writeNormals(src: Float64Array, pieces: (Float32Array | null)[], { cellT, to, ci, cj, cw }: Cut, from: number, end: number): void {
  for (let t = from; t < end; t++) {
    const dst = pieces[cellT[t]]!;
    for (let q = 0; q < 3; q++) {
      const i = ci[t * 3 + q] * 3, j = cj[t * 3 + q] * 3, w = cw[t * 3 + q], o = (to[t] + q) * 3;
      const x = src[i] + (src[j] - src[i]) * w, y = src[i + 1] + (src[j + 1] - src[i + 1]) * w, z = src[i + 2] + (src[j + 2] - src[i + 2]) * w;
      const s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      dst[o] = x * s, dst[o + 1] = y * s, dst[o + 2] = z * s;
    }
  }
}
function writeOthers(src: Float64Array, pieces: (Float32Array | null)[], { cellT, to, ci, cj, cw }: Cut, from: number, end: number, size: number): void {
  for (let t = from; t < end; t++) {
    const dst = pieces[cellT[t]]!;
    for (let q = 0; q < 3; q++) {
      const i = ci[t * 3 + q] * size, j = cj[t * 3 + q] * size, w = cw[t * 3 + q], o = (to[t] + q) * size;
      for (let k = 0; k < size; k++) dst[o + k] = src[i + k] * (1 - w) + src[j + k] * w;
    }
  }
}

/** Points kept of a slice, for its bounds. */
const SLICE_PICKS = 120;
type Slices = { n: number; geos: (BufferGeometry | null)[]; picks: number[][] };
const SLICES = new WeakMap<BufferGeometry, Slices>();
/**
 * An indexed mesh on bones cut in `n` pieces, triangle by triangle, by where each lies at rest (`cellOf`, in world
 * space): each a geometry on the mesh's own vertices, with a list of triangles of its own, to be drawn on its bones
 * (units.ts heldPiece). Nothing posed, copied nor sent again but those lists. Cut once for all, the next one destroyed
 * in the same pieces; never disposed of, as the living draw from the same buffers. `picks`: some vertices of each.
 */
export function* sliceSteps(geo: BufferGeometry, toWorld: Matrix4, cellOf: (x: number, y: number, z: number) => number, n: number): Generator<void, Slices, void> {
  const kept = SLICES.get(geo);
  if (kept?.n === n) return kept;
  const pos = geo.getAttribute('position');
  const index = geo.index!;
  const P = new Float64Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += BREAK_VERTS) {
    readVertices(pos, P, i, Math.min(pos.count, i + BREAK_VERTS), toWorld);
    yield;
  }
  const cell = new Uint8Array(index.count / 3), sizes = new Uint32Array(n);
  for (let t = 0; t < cell.length; t += BREAK_STEP) {
    sliceCells(P, index, cell, sizes, cellOf, t, Math.min(cell.length, t + BREAK_STEP));
    yield;
  }
  const lists = Array.from(sizes, (k) => (pos.count > 65535 ? new Uint32Array(k) : new Uint16Array(k)));
  const at = new Uint32Array(n);
  for (let t = 0; t < cell.length; t += 10 * BREAK_STEP) {
    sliceLists(index, cell, lists, at, t, Math.min(cell.length, t + 10 * BREAK_STEP));
    yield;
  }
  const geos = lists.map((list) => {
    if (!list.length) return null;
    const g = new BufferGeometry().setIndex(new BufferAttribute(list, 1));
    for (const [name, a] of Object.entries(geo.attributes)) g.setAttribute(name, a);
    return g;
  });
  const picks = lists.map((list) => Array.from({ length: Math.min(SLICE_PICKS, list.length) }, (_, i) => list[Math.floor((i * list.length) / Math.min(SLICE_PICKS, list.length))]));
  const cut = { n, geos, picks };
  SLICES.set(geo, cut);
  return cut;
}
/** Triangles `from` to `to`: the piece each goes in, and how many indices each piece has. */
function sliceCells(P: Float64Array, index: BufferAttribute, cell: Uint8Array, sizes: Uint32Array, cellOf: (x: number, y: number, z: number) => number, from: number, to: number): void {
  for (let t = from; t < to; t++) {
    const i = index.getX(t * 3) * 3, j = index.getX(t * 3 + 1) * 3, k = index.getX(t * 3 + 2) * 3;
    sizes[(cell[t] = cellOf((P[i] + P[j] + P[k]) / 3, (P[i + 1] + P[j + 1] + P[k + 1]) / 3, (P[i + 2] + P[j + 2] + P[k + 2]) / 3))] += 3;
  }
}
/** Triangles `from` to `to` written in their pieces' lists. */
function sliceLists(index: BufferAttribute, cell: Uint8Array, lists: (Uint16Array | Uint32Array)[], at: Uint32Array, from: number, to: number): void {
  for (let t = from; t < to; t++) {
    const c = cell[t], list = lists[c];
    for (let q = 0; q < 3; q++) list[at[c]++] = index.getX(t * 3 + q);
  }
}

/**
 * breakUp a few thousand triangles at a time: it yields between them, for a destroyed building's breaking up to be
 * spread over frames (units.ts ruinBuild; one big mesh in one go held a phone's frame 40 ms and more). The same pieces.
 */
export function* breakUpSteps(geo: BufferGeometry, toWorld: Matrix4, cellOf: (x: number, y: number, z: number) => number, n: number, cutY = Infinity): Generator<void, (BufferGeometry | null)[], void> {
  const index = geo.index;
  const total = index ? index.count : geo.getAttribute('position').count;
  const groups = geo.groups.length ? geo.groups : [{ start: 0, count: total, materialIndex: 0 }];
  const names = Object.keys(geo.attributes);
  const attrs = names.map((name) => geo.getAttribute(name));
  const normalOf = new Matrix3().getNormalMatrix(toWorld);
  // Each vertex once (it was once per corner of each triangle: a heavy building froze a phone's frame): in world space
  // for the position and the normal (not normalised yet), read denormalised for the others; the same arithmetic as
  // before, so the same pieces to the last bit (blast.test.ts).
  const vals: Float64Array[] = [];
  for (let a = 0; a < attrs.length; a++) {
    const at = attrs[a];
    const out = new Float64Array(at.count * at.itemSize);
    for (let i = 0; i < at.count; i += BREAK_VERTS) {
      readVertices(at, out, i, Math.min(at.count, i + BREAK_VERTS), names[a] === 'position' ? toWorld : names[a] === 'normal' ? normalOf : null);
      yield;
    }
    vals.push(out);
  }
  const P = vals[names.indexOf('position')];
  // The pieces' triangles, in the order they come: cell, material, then three corners, each between two vertices, w of
  // the way from the first to the second.
  let tris = 0;
  for (const g of groups) tris += Math.max(0, Math.floor((Math.min(total, g.start + g.count) - g.start) / 3)) * 3;
  const cellT = new Int32Array(tris), matT = new Int32Array(tris), ci = new Int32Array(tris * 3), cj = new Int32Array(tris * 3), cw = new Float64Array(tris * 3);
  let m = 0;
  const put = (i0: number, j0: number, w0: number, i1: number, j1: number, w1: number, i2: number, j2: number, w2: number, mx: number, my: number, mz: number, materialIndex: number) => {
    cellT[m] = Math.max(0, Math.min(n - 1, cellOf(mx, my, mz)));
    matT[m] = materialIndex;
    ci[m * 3] = i0, cj[m * 3] = j0, cw[m * 3] = w0;
    ci[m * 3 + 1] = i1, cj[m * 3 + 1] = j1, cw[m * 3 + 1] = w1;
    ci[m * 3 + 2] = i2, cj[m * 3 + 2] = j2, cw[m * 3 + 2] = w2;
    m++;
  };
  // a point between two vertices of world positions (Vector3.lerp's own arithmetic)
  const lerpAt = (i: number, j: number, w: number, k: number) => P[i * 3 + k] + (P[j * 3 + k] - P[i * 3 + k]) * w;
  const third = 1 / 3;
  const sortOut = (from: number, end: number, materialIndex: number) => {
    for (let t = from; t + 2 < end; t += 3) {
      const i0 = index ? index.getX(t) : t, i1 = index ? index.getX(t + 1) : t + 1, i2 = index ? index.getX(t + 2) : t + 2;
      const a0 = P[i0 * 3 + 1] > cutY, a1 = P[i1 * 3 + 1] > cutY, a2 = P[i2 * 3 + 1] > cutY;
      if (a0 === a1 && a1 === a2) {
        put(i0, i0, 0, i1, i1, 0, i2, i2, 0, (0 + P[i0 * 3] + P[i1 * 3] + P[i2 * 3]) * third, (0 + P[i0 * 3 + 1] + P[i1 * 3 + 1] + P[i2 * 3 + 1]) * third, (0 + P[i0 * 3 + 2] + P[i1 * 3 + 2] + P[i2 * 3 + 2]) * third, materialIndex);
        continue;
      }
      // cut where it crosses cutY (a tall face of a spire broken at its middle), in the same turning order: the one
      // vertex alone on its side, then the two others
      const ids = [i0, i1, i2];
      const alone = a0 !== a1 && a0 !== a2 ? 0 : a1 !== a0 ? 1 : 2;
      const [l, a, b] = [ids[alone], ids[(alone + 1) % 3], ids[(alone + 2) % 3]];
      const wa = (cutY - P[l * 3 + 1]) / (P[a * 3 + 1] - P[l * 3 + 1]);
      const wb = (cutY - P[l * 3 + 1]) / (P[b * 3 + 1] - P[l * 3 + 1]);
      const la = [0, 1, 2].map((k) => lerpAt(l, a, wa, k));
      const lb = [0, 1, 2].map((k) => lerpAt(l, b, wb, k));
      const mid = (p: number[], q: number[], r: number[], k: number) => (0 + p[k] + q[k] + r[k]) * third;
      const L = [0, 1, 2].map((k) => P[l * 3 + k]), A = [0, 1, 2].map((k) => P[a * 3 + k]), B = [0, 1, 2].map((k) => P[b * 3 + k]);
      put(l, l, 0, l, a, wa, l, b, wb, mid(L, la, lb, 0), mid(L, la, lb, 1), mid(L, la, lb, 2), materialIndex);
      put(l, a, wa, a, a, 0, b, b, 0, mid(la, A, B, 0), mid(la, A, B, 1), mid(la, A, B, 2), materialIndex);
      put(l, a, wa, b, b, 0, l, b, wb, mid(la, B, lb, 0), mid(la, B, lb, 1), mid(la, B, lb, 2), materialIndex);
    }
  };
  for (const g of groups) {
    const end = Math.min(total, g.start + g.count);
    const materialIndex = g.materialIndex ?? 0;
    for (let t = g.start; t + 2 < end; t += 3 * BREAK_STEP) {
      sortOut(t, Math.min(end, t + 3 * BREAK_STEP), materialIndex);
      yield;
    }
  }
  const verts = new Int32Array(n);
  for (let t = 0; t < m; t++) verts[cellT[t]] += 3;
  const outs = Array.from({ length: n }, (_, c) => (verts[c] ? { data: attrs.map((at) => new Float32Array(verts[c] * at.itemSize)), groups: [] as { start: number; count: number; materialIndex: number }[], verts: 0 } : null));
  // where each triangle goes in its piece
  const to = new Int32Array(m);
  const place = (from: number, end: number) => {
    for (let t = from; t < end; t++) {
      const c = outs[cellT[t]]!;
      const last = c.groups[c.groups.length - 1];
      if (!last || last.materialIndex !== matT[t]) c.groups.push({ start: c.verts, count: 0, materialIndex: matT[t] });
      c.groups[c.groups.length - 1].count += 3;
      to[t] = c.verts;
      c.verts += 3;
    }
  };
  for (let t = 0; t < m; t += 10 * BREAK_STEP) {
    place(t, Math.min(m, t + 10 * BREAK_STEP));
    yield;
  }
  for (let a = 0; a < attrs.length; a++) {
    const pieces = outs.map((c) => c?.data[a] ?? null);
    const write = names[a] === 'position' ? writePlaces : names[a] === 'normal' ? writeNormals : writeOthers;
    for (let t = 0; t < m; t += BREAK_STEP) {
      write(vals[a], pieces, { cellT, to, ci, cj, cw }, t, Math.min(m, t + BREAK_STEP), attrs[a].itemSize);
      yield;
    }
  }
  return outs.map((c) => {
    if (!c) return null;
    const out = new BufferGeometry();
    // read denormalised (a quantised mesh's Int16 positions included), written as plain floats
    names.forEach((name, a) => out.setAttribute(name, new BufferAttribute(c.data[a], attrs[a].itemSize)));
    if (geo.groups.length) for (const g of c.groups) out.addGroup(g.start, g.count, g.materialIndex);
    return out;
  });
}
