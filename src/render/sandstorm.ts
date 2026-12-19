import { Color, IcosahedronGeometry, InstancedMesh, MathUtils, Matrix4, Mesh, MeshStandardMaterial, NormalBlending, PlaneGeometry, Quaternion, type Scene, ShaderMaterial, Vector3 } from 'three';

/**
 * Seth's Tempête de sable (the user 06/12, after a sheet of VFX clouds: « les nuages du fond, avec un aspect tournoyant
 * et spirale, couleur sable/or et quelques scintillements »; then « il faut retrouver la sensation de nuage comme sur
 * cette image. Là c'est glowy »): a mass of sand-coloured vapour over the zone, turning slowly in a spiral, thick in its
 * middle and fading out at a fuzzy edge, soft lumps and wisps in it, paler but not shining; lit softly, its underside
 * in shade and its top in the light; a few small glints. Flat layers stacked up the air in a dome (two on the low
 * graphics level), each turning at its own pace, blended over (not added), thin enough to see the units through; out
 * to the storm's radius. Each its own small shader material on one shared quad, with the ground (the fx pass did not
 * show custom meshes); freed as the storm ends.
 */
const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const FRAG = /* glsl */ `uniform float uK; uniform float uTime; uniform float uSpin; uniform float uConv; uniform float uSeed; uniform float uGlint; uniform float uLight; uniform vec3 uShade; uniform vec3 uBase; uniform vec3 uLit; uniform vec3 uShadow; uniform float uFlash; varying vec2 vUv;
float sH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float sN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(sH(i), sH(i + vec2(1, 0)), f.x), mix(sH(i + vec2(0, 1)), sH(i + vec2(1, 1)), f.x), f.y); }
float sF(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * sN(p); p = p * 2.02 + 17.1; a *= 0.5; } return v; }
mat2 sR(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
// The wind in this layer at p (units of the radius a second): turning faster near the middle than at the rim, each
// layer at its own pace (shear); drawn in at the bottom and spread out at the top (convection); and eddies a few
// seconds long, the curl of a noise that drifts and changes.
vec2 wind(vec2 p, float r) {
  vec2 swirl = vec2(-p.y, p.x) * uSpin * (1.7 - r);
  vec2 conv = p / max(r, 1e-3) * uConv * sin(3.1416 * min(r, 1.0));
  vec2 e = vec2(0.04, 0.0), m = p * 1.8 + vec2(uTime * 0.07, -uTime * 0.05) + uSeed;
  vec2 curl = vec2(sN(m + e.yx) - sN(m - e.yx), sN(m - e) - sN(m + e)) / 0.08;
  return swirl + conv + curl * 0.07;
}
// The vapour carried along by the wind: looked up where it came from, two looks half a cycle apart cross-faded (a
// flow map), so it flows on without ever smearing out; each look its own noise, so the cycles do not show.
float vapour(vec2 p, float o, out vec2 at) {
  at = p + o * 3.7;
  float n = sF(at * 2.1 + uSeed);
  float lumps = smoothstep(0.42, 0.72, sF(at * 3.8 - uSeed * 0.7));
  return 0.58 * n + 0.52 * lumps;
}
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;
  vec2 v = wind(p, r);
  float T = 1.6, ph = fract(uTime / T);
  vec2 a0, a1;
  float c0 = vapour(p - v * ph * T, floor(uTime / T), a0);
  float c1 = vapour(p - v * fract(ph + 0.5) * T, floor(uTime / T + 0.5) + 0.5, a1);
  float k0 = 1.0 - abs(2.0 * ph - 1.0);
  // The cross-fade evens the noise out: its contrast put back (as a blend of two independent looks).
  float c = 0.5 + (mix(c1, c0, k0) - 0.5) / sqrt(k0 * k0 + (1.0 - k0) * (1.0 - k0));
  // Its slow arms, turning with the whole.
  vec2 q = sR(uTime * uSpin * 0.6 + 1.1 * (1.0 - r)) * p;
  c *= 0.76 + 0.24 * sin(3.0 * atan(q.y, q.x) - 6.0 * r + uSeed);
  // A thick, fuzzy edge, lumpy and drifting (its own noise per layer, so the layers' rims never line up as discs).
  float rim = sF(q * 2.4 + uSeed * 1.9 + vec2(uTime * 0.09, 0.0)) - 0.5;
  float fray = sF((p - v * 0.6) * 9.0 + uSeed - vec2(0.0, uTime * 0.2)) - 0.5;
  float edge = 1.0 - smoothstep(0.62, 1.02, r + 0.42 * rim + 0.1 * fray);
  float d = smoothstep(0.03, 0.44, c) * edge * (0.6 + 0.4 * smoothstep(0.0, 0.35, r));
  if (uLight < 0.0) {
    // Its shadow on the ground: soft, dark, under the thick of it.
    gl_FragColor = vec4(uShadow, uK * d * 0.32);
    return;
  }
  // Soft light from above: the side of each lump toward it lit, its crests brighter higher up, its underside in shade.
  vec2 lp = k0 > 0.5 ? a0 : a1;
  float lit = clamp(0.5 + 1.8 * (sF(lp * 3.8 - uSeed * 0.7) - sF((lp + vec2(0.04, 0.05)) * 3.8 - uSeed * 0.7)), 0.0, 1.0);
  vec3 col = mix(uShade, uBase, uLight);
  col = mix(col, uLit, lit * (0.25 + 0.55 * uLight) + 0.3 * uLight * smoothstep(0.55, 0.95, c));
  col *= mix(0.68, 1.0, edge);
  // A few glints, small and rare, flickering.
  vec2 g = q * 11.0 + uSeed;
  vec2 cell = floor(g);
  float h = sH(cell);
  float glint = 0.0;
  if (h > 1.0 - uGlint) {
    vec2 o = vec2(sH(cell + 3.1), sH(cell + 7.7)) * 0.6 + 0.2;
    glint = pow(max(0.0, sin(uTime * (1.2 + 2.0 * h) + h * 60.0)), 8.0) * smoothstep(0.22, 0.0, length(fract(g) - o)) * edge;
  }
  col = mix(col, vec3(1.0, 0.93, 0.7), glint * 0.8);
  // Lightning inside it (a storm sky): the lumps lit from within, a moment.
  col += vec3(0.3, 0.36, 0.5) * uFlash * (0.25 + 0.75 * smoothstep(0.3, 0.8, c));
  gl_FragColor = vec4(col, clamp(uK * (d * (0.62 - 0.16 * uLight) + glint * 0.5), 0.0, 1.0));
}`;

/** Each layer, low to high: height over the ground (world units), size against the radius (a dome), pace of turning
 * (rad/s), its convection (in at the bottom, out at the top: radii a second), how lit (the underside in shade, the top in the light; below 0, its shadow on the ground). */
const LAYERS = [
  { y: 0.03, s: 0.95, spin: 0.45, conv: -0.1, light: -1 },
  { y: 0.2, s: 1.0, spin: 0.45, conv: -0.12, light: 0.0 },
  { y: 0.75, s: 0.96, spin: 0.36, conv: -0.04, light: 0.35 },
  { y: 1.35, s: 0.86, spin: 0.28, conv: 0.08, light: 0.7 },
  { y: 1.95, s: 0.66, spin: 0.2, conv: 0.14, light: 1.0 },
];
const LOW = [0, 2, 4];
/** A storm sky (Tempête de Zeus): how high its ceiling hangs over the ground, and the seconds its clouds take to gather. */
const SKY_LIFT = 3.1;
const SKY_GATHER = 2.6;
/** The vapour's colours (linear: the frame is turned to sRGB after): sand and gold, or the slate of a storm sky. */
const palette = (sky: boolean) =>
  sky
    ? { uShade: { value: new Color(0.008, 0.01, 0.018) }, uBase: { value: new Color(0.03, 0.035, 0.055) }, uLit: { value: new Color(0.1, 0.115, 0.16) }, uShadow: { value: new Color(0.005, 0.008, 0.02) } }
    : { uShade: { value: new Color(0.28, 0.18, 0.09) }, uBase: { value: new Color(0.7, 0.5, 0.26) }, uLit: { value: new Color(0.97, 0.82, 0.52) }, uShadow: { value: new Color(0.16, 0.1, 0.05) } };
/** Seconds to gather at the start and to blow away at the end. */
const FADE = 0.8;

/** A puff of vapour: rising in the middle and falling back at the rim (kind 0), or sand torn off the rim (kind 1). */
type Puff = { kind: 0 | 1; age: number; life: number; r0: number; a: number };
/** A grain of gold carried in the wind: where it is (r against the radius, angle, height), its size and shape, how it tumbles. */
type Grain = { age: number; life: number; r: number; a: number; y: number; size: number; shape: Vector3; axis: Vector3; spin: number; turn: number };
/** The most grains of gold drawn at once, all storms together (one instanced mesh). */
const MAX_GRAINS = 800;
const GRAIN_M = new Matrix4();
const GRAIN_Q = new Quaternion();
const GRAIN_S = new Vector3();
type Storm = { sky: boolean; t: number; seed: number; meshes: Mesh<PlaneGeometry, ShaderMaterial>[]; k: number; seen: boolean; puffs: Puff[]; grains: Grain[]; due: [number, number, number] };
/** Draws one soft puff of vapour this frame (render/effects.ts holds it in the shared particle pool). */
type PuffDraw = (color: number, at: Vector3, size: number, alpha: number) => void;
const PUFF_C = new Color();
const BOLT_LIT = new Color(0.75, 0.82, 1);
const SPOT = new Vector3();

export class SandStorms {
  private readonly live = new Map<object, Storm>();
  private readonly geo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

  /**
   * Grains of gold sand (the user 06/12: « de vraies particules comme le jet de sable du sphinx, pas des boules de
   * lumière »): small flat chips of matter, irregular, lit by the scene like the ground, gold with a little metal sheen
   * and no glow; tumbling, so they catch the light now and then. One instanced mesh for all storms.
   */
  private readonly chips = new InstancedMesh(
    new IcosahedronGeometry(1, 0),
    new MeshStandardMaterial({ color: 0xc8962e, roughness: 0.42, metalness: 0.55, flatShading: true }),
    MAX_GRAINS,
  );
  private chipN = 0;

  constructor(private readonly ground: Scene) {
    this.chips.count = 0;
    this.chips.frustumCulled = false;
    this.chips.userData.noPick = true;
    ground.add(this.chips);
  }

  /** One frame: `storms` are those still blowing, each with its key, its centre on the ground, radius and seconds left. */
  step(storms: { key: object; at: Vector3; R: number; left: number; sky?: boolean; flash?: number }[], dt: number, low: boolean, draw: PuffDraw): void {
    for (const s of this.live.values()) s.seen = false;
    this.chipN = 0;
    for (const st of storms) {
      let s = this.live.get(st.key);
      if (!s) {
        const seed = Math.random() * 20;
        const meshes = (low ? LOW : LAYERS.map((_, i) => i)).map((i, n) => {
          const m = new Mesh(
            this.geo,
            new ShaderMaterial({
              vertexShader: VERT,
              fragmentShader: FRAG,
              uniforms: { uK: { value: 0 }, uTime: { value: 0 }, uSpin: { value: LAYERS[i].spin }, uConv: { value: LAYERS[i].conv }, uSeed: { value: seed + i * 0.45 }, uGlint: { value: i === LAYERS.length - 1 && !st.sky ? 0.05 : 0 }, uLight: { value: LAYERS[i].light }, uFlash: { value: 0 }, ...palette(!!st.sky) },
              blending: NormalBlending,
              transparent: true,
              depthWrite: false,
            }),
          );
          m.renderOrder = 4 + n;
          m.userData.noPick = true;
          m.userData.layer = i;
          this.ground.add(m);
          return m;
        });
        s = { sky: !!st.sky, t: 0, seed, meshes, k: 0, seen: true, puffs: [], grains: [], due: [0, 0, 0] };
        this.live.set(st.key, s);
      }
      s.seen = true;
      // A storm sky gathers slowly; the sand rises at once.
      s.k = Math.min(s.k + dt / (s.sky ? SKY_GATHER : FADE), Math.min(1, st.left / FADE));
      for (const m of s.meshes) {
        const L = LAYERS[m.userData.layer as number];
        // A storm sky: a flat ceiling high over the zone, drawing in as it gathers; its shadow stays on the ground.
        m.position.copy(st.at).setY(st.at.y + (s.sky && L.light >= 0 ? SKY_LIFT + L.y * 0.4 : L.y));
        m.scale.setScalar(st.R * 2 * (s.sky ? (L.light < 0 ? 1.3 : 1.25 + 0.1 * L.s) * (1.35 - 0.35 * MathUtils.smoothstep(s.k, 0, 1)) : L.s));
        m.material.uniforms.uFlash.value = st.flash ?? 0;
      }
      s.t += dt;
      if (s.sky) {
        this.billows(s, st.at, st.R, st.flash ?? 0, low ? 0.5 : 1, draw);
        continue;
      }
      this.puffs(s, st.at, st.R, dt, low ? 0.5 : 1, draw);
      this.grains(s, st.at, st.R, dt, low ? 0.5 : 1);
    }
    for (const [key, s] of this.live) {
      if (!s.seen) s.k -= dt / FADE;
      if (s.k <= 0 && !s.seen) {
        for (const m of s.meshes) {
          m.removeFromParent();
          m.material.dispose();
        }
        this.live.delete(key);
        continue;
      }
      const k = MathUtils.smoothstep(Math.max(0, s.k), 0, 1);
      for (const m of s.meshes) {
        m.material.uniforms.uK.value = k;
        m.material.uniforms.uTime.value += dt;
      }
    }
    this.chips.count = this.chipN;
    this.chips.instanceMatrix.needsUpdate = true;
  }

  /**
   * The vapour's own life, apart from the turning: puffs born low in the middle that swell as they rise, spread out
   * over the top and come down at the rim, tearing in two and thinning out as they go; and sand torn off the rim,
   * curling in low. Each carried round by the same wind as the layers, a little slower high up.
   */
  private puffs(s: Storm, at: Vector3, R: number, dt: number, density: number, draw: PuffDraw): void {
    const rate = [6 * (R / 5) * density, 7 * (R / 5) * density];
    for (const kind of [0, 1] as const) {
      s.due[kind] += dt * rate[kind];
      for (; s.due[kind] >= 1; s.due[kind]--)
        s.puffs.push(kind ? { kind, age: 0, life: 1.6 + Math.random() * 0.8, r0: 1.02, a: Math.random() * 6.2832 } : { kind, age: 0, life: 4.5 + Math.random() * 1.5, r0: Math.sqrt(Math.random()) * 0.35, a: Math.random() * 6.2832 });
    }
    s.puffs = s.puffs.filter((p) => (p.age += dt) < p.life);
    for (const p of s.puffs) {
      const u = p.age / p.life;
      let r: number, y: number, size: number, alpha: number, c: number;
      if (p.kind === 0) {
        r = p.r0 + (0.88 - p.r0) * MathUtils.smoothstep(u, 0.1, 0.9);
        y = 0.25 + 2.1 * Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 0.8;
        size = 0.9 + 1.4 * u;
        alpha = 0.2 * MathUtils.smoothstep(u, 0, 0.15) * (1 - MathUtils.smoothstep(u, 0.65, 1));
        c = 0.42 + 0.5 * Math.min(1, y / 2.2);
      } else {
        r = 1.02 - 0.45 * u;
        y = 0.08 + 0.5 * u;
        size = 0.5 + 0.7 * u;
        alpha = 0.3 * MathUtils.smoothstep(u, 0, 0.2) * (1 - MathUtils.smoothstep(u, 0.6, 1));
        c = 0.55;
      }
      p.a += dt * MathUtils.lerp(0.45, 0.2, Math.min(1, y / 2)) * (1.7 - r) * (p.kind ? 1.6 : 1);
      const k = MathUtils.smoothstep(Math.max(0, s.k), 0, 1);
      const color = PUFF_C.setRGB(0.86 * c, 0.68 * c, 0.42 * c).getHex();
      // Torn in two past its middle age, the halves drifting apart along the way round.
      const halves = p.kind === 0 && u > 0.55 ? [-1, 1] : [0];
      for (const h of halves) {
        const a = p.a + h * (u - 0.55) * 0.5 / Math.max(r, 0.2);
        SPOT.set(at.x + Math.cos(a) * r * R, at.y + y, at.z + Math.sin(a) * r * R);
        draw(color, SPOT.clone(), h ? size * 0.75 : size, alpha * k);
      }
    }
  }

  /**
   * A storm sky's cloud (the user 19/12, on the audit: « tenter d'améliorer le réalisme des nuages plutôt qu'une nuée
   * grise bof »): over its flat layers, billows of cloud heaped into a low dome over the zone, each a soft lump that
   * swells and shrinks slowly and drifts round; their tops paler where the sky lights them, their bellies dark, a few
   * hanging lower at the rim; lit blue-white from within while a bolt flashes in it. Gathering in with the layers.
   * Stateless: each billow's place, size and shade hashed from its number.
   */
  private billows(s: Storm, at: Vector3, R: number, flash: number, density: number, draw: PuffDraw): void {
    const k = MathUtils.smoothstep(Math.max(0, s.k), 0, 1);
    const n = Math.round(46 * density * Math.max(0.6, R / 5));
    const hash = (i: number, j: number) => {
      const x = Math.sin(i * 12.9898 + j * 78.233 + s.seed * 37.7) * 43758.5453;
      return x - Math.floor(x);
    };
    const spread = R * 1.15 * (1.35 - 0.35 * k);
    for (let i = 0; i < n; i++) {
      const r = Math.sqrt(hash(i, 1)) * 0.95;
      const a = hash(i, 2) * 6.2832 + s.t * 0.06 * (1.6 - r);
      const top = hash(i, 3);
      // Higher in the middle (a dome), the lowest lumps hanging under the rim.
      const y = SKY_LIFT - 0.35 + 0.9 * top + 0.7 * (1 - r) - (r > 0.75 && top < 0.3 ? 0.4 : 0);
      const size = R * (0.36 + 0.3 * hash(i, 4)) * (1 + 0.14 * Math.sin(s.t * (0.4 + 0.3 * hash(i, 5)) + i)) * (top < 0.3 ? 1.25 : 1);
      // Shade by height: dark bellies, pale tops; a flash lights them from within, more in the thick of it.
      const lift = Math.min(1, Math.max(0, (y - SKY_LIFT + 0.4) / 1.9));
      const f = flash * (0.5 + 0.5 * (1 - r));
      PUFF_C.setRGB(0.035 + 0.2 * lift ** 1.6, 0.04 + 0.21 * lift ** 1.6, 0.06 + 0.25 * lift ** 1.6).lerp(BOLT_LIT, f * 0.6);
      SPOT.set(at.x + Math.cos(a) * r * spread, at.y + y, at.z + Math.sin(a) * r * spread);
      draw(PUFF_C.getHex(), SPOT.clone(), size, (0.42 + 0.3 * (1 - lift)) * k);
    }
  }

  /**
   * Grains of gold sand in the storm (the user 06/12: « ajouter des particules dorées », then « de vraies particules
   * comme le jet de sable du sphinx, pas des boules de lumière »): small chips of matter (the instanced `chips`) carried
   * by the same wind as the vapour, round faster in the middle and slower high up, drawn in low and thrown out high,
   * rising in the middle and sinking at the rim, a little jitter of their own, tumbling.
   */
  private grains(s: Storm, at: Vector3, R: number, dt: number, density: number): void {
    s.due[2] += dt * 100 * (R / 5) * density;
    for (; s.due[2] >= 1; s.due[2]--)
      s.grains.push({
        age: 0, life: 2.5 + Math.random() * 1.5, r: 0.1 + Math.sqrt(Math.random()) * 0.85, a: Math.random() * 6.2832, y: 0.2 + Math.random() * 1.8,
        size: 0.03 + Math.random() * 0.02, shape: new Vector3(1, 0.3 + Math.random() * 0.3, 0.6 + Math.random() * 0.4),
        axis: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), spin: 14 + Math.random() * 14, turn: Math.random() * 6.2832,
      });
    s.grains = s.grains.filter((g) => (g.age += dt) < g.life);
    const k = MathUtils.smoothstep(Math.max(0, s.k), 0, 1);
    for (const g of s.grains) {
      const swell = Math.sin(Math.PI * Math.min(1, g.r));
      // Whipped round by the wind about twice as fast as the vapour it is in.
      g.a += dt * MathUtils.lerp(0.45, 0.2, Math.min(1, g.y / 2)) * (1.7 - g.r) * 2.2;
      g.r = Math.min(1, Math.max(0.05, g.r + dt * ((g.y < 1 ? -0.1 : 0.12) * swell + (Math.random() - 0.5) * 0.1)));
      g.y = Math.min(2.3, Math.max(0.1, g.y + dt * (0.7 * (0.45 - g.r) + (Math.random() - 0.5) * 0.4)));
      if (this.chipN >= MAX_GRAINS) continue;
      // Grown in and shrunk away at the ends of its life (it is opaque: no fading), tumbling as it goes.
      const u = g.age / g.life;
      const grow = MathUtils.smoothstep(u, 0, 0.12) * (1 - MathUtils.smoothstep(u, 0.8, 1)) * k;
      g.turn += dt * g.spin;
      GRAIN_S.copy(g.shape).multiplyScalar(g.size * grow + 1e-4);
      GRAIN_M.compose(SPOT.set(at.x + Math.cos(g.a) * g.r * R, at.y + g.y, at.z + Math.sin(g.a) * g.r * R), GRAIN_Q.setFromAxisAngle(g.axis, g.turn), GRAIN_S);
      this.chips.setMatrixAt(this.chipN++, GRAIN_M);
    }
  }
}
