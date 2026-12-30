import { type GLTF, GLTFLoader } from './gltf';
import { AdditiveBlending, AnimationMixer, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, MathUtils, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, NormalBlending, PlaneGeometry, Quaternion, RepeatWrapping, type Scene, ShaderMaterial, type Texture, TextureLoader, Vector3 } from 'three';
import { canvas2d } from './canvas';
import { KeptTexture } from './kept';
import { sendFirst } from './sendfirst';

/**
 * The Dieux's spells, their drawn shapes (the user 06/12, his notes on the 18 mock-up sheets and his reference clips):
 * marks of light flat on the ground (GroundFx), shafts of rays standing in the air (Shafts), and grains of matter
 * thrown about (Chips: « un nuage de particules ne se fait jamais avec des boules de lumière »). All with the ground
 * (the fx pass did not show custom meshes), each mark its own small shader material on one shared quad, freed as it
 * ends. Render only.
 */
const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const NOISE = /* glsl */ `
float gH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gH(i), gH(i + vec2(1, 0)), f.x), mix(gH(i + vec2(0, 1)), gH(i + vec2(1, 1)), f.x), f.y); }
float gF(vec2 p) { return 0.6 * gN(p) + 0.3 * gN(p * 2.1 + 5.3) + 0.1 * gN(p * 4.3 + 9.1); }
float box(vec2 p, vec2 lo, vec2 hi) { vec2 s = step(lo, p) * step(p, hi); return s.x * s.y; }
`;

/** The kinds of mark, by number in the shader. */
const KIND = { meander: 0, hiero: 1, sun: 2, ering: 3, vortex: 4, crack: 5, disc: 6, glyph: 7, rim: 8, bind: 9, crescent: 10, shock: 11, cross: 12, pool: 13 } as const;
/** Kinds laid over the ground in plain blending (they darken it, or must read on pale sand), not added to it. */
const OPAQUE: GroundKind[] = ['crack', 'rim', 'bind', 'crescent'];
type GroundKind = keyof typeof KIND;

const GROUND = /* glsl */ `uniform int uKind; uniform float uK; uniform float uTime; uniform float uP; uniform float uSeed; uniform float uN; uniform vec3 uColor; varying vec2 vUv;
${NOISE}
const float TAU = 6.2832;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;
  float a = atan(p.y, p.x);
  float turn = fract(a / TAU + 0.25);
  vec3 col = uColor;
  float I = 0.0;
  if (uKind == 0) {
    // A Greek key round the rim: two rails and a hook a cell; lit so far as the count has run (uP), a glow turning on it.
    float v = (r - 0.9) / 0.1;
    vec2 c = vec2(fract(turn * uN), v);
    float key = step(0.0, v) * max(max(step(c.y, 0.1), step(0.9, c.y)),
      max(max(box(c, vec2(0.12, 0.1), vec2(0.26, 0.78)), box(c, vec2(0.12, 0.66), vec2(0.88, 0.78))),
      max(box(c, vec2(0.74, 0.3), vec2(0.88, 0.78)), max(box(c, vec2(0.4, 0.3), vec2(0.88, 0.42)), box(c, vec2(0.4, 0.3), vec2(0.54, 0.56))))));
    float done = step(turn, uP);
    float glow = pow(max(0.0, cos(a - uTime * 1.3)), 10.0);
    I = key * (0.3 + 0.45 * done + 1.9 * glow) + step(0.0, v) * glow * 0.25 + 0.035 * smoothstep(1.0, 0.0, r);
    col = mix(uColor, vec3(1.0), 0.6 * glow);
  } else if (uKind == 1) {
    // A ring of signs, each its own blocks (a 3 by 5 grid from its number), between two thin lines; lit round as uP runs.
    float v = (r - 0.84) / 0.13;
    float cell = floor(turn * uN);
    vec2 c = vec2(fract(turn * uN), v);
    vec2 g = floor(vec2((c.x - 0.2) / 0.2, (c.y - 0.15) / 0.14));
    float in1 = box(c, vec2(0.2, 0.15), vec2(0.8, 0.85));
    float sgn = in1 * step(0.45, gH(g + cell * 7.3 + uSeed)) * box(fract(vec2((c.x - 0.2) / 0.2, (c.y - 0.15) / 0.14)), vec2(0.08), vec2(0.92));
    float lines = step(0.0, v) * step(v, 1.0) * max(step(v, 0.05), step(0.95, v));
    float lit = smoothstep(0.0, 0.08, uP - turn * 0.9);
    float glow = pow(max(0.0, cos(a + uTime * 0.5)), 6.0);
    I = (sgn * 1.1 + lines * 0.7) * lit * (0.75 + 0.5 * glow) + 0.03 * lit * smoothstep(1.0, 0.0, r);
  } else if (uKind == 2) {
    // A patch of sunlight with a torn edge: a bright rim with spikes, its inside paler, shimmering.
    float n = gF(vec2(a * 3.0 + uSeed, uTime * 0.9));
    float spikes = pow(gN(vec2(a * 9.0 - uSeed, uTime * 1.6)), 3.0);
    float R = 0.7 + 0.12 * n + 0.26 * spikes;
    float rim = exp(-pow((r - (0.7 + 0.12 * n)) / 0.045, 2.0));
    float inside = (1.0 - smoothstep(R - 0.04, R, r)) * (0.42 + 0.2 * gF(p * 4.0 + uTime * 0.4));
    I = inside + rim * 1.3;
    col = mix(uColor, vec3(1.0, 0.98, 0.85), rim * 0.6);
  } else if (uKind == 3) {
    // Rings of electricity opening: jagged, a white thread in each, a smaller one inside; gone as uP ends.
    float j = (gF(vec2(a * 5.0 + uSeed, uTime * 9.0)) - 0.5) * 0.14;
    float R = 0.93 * sqrt(uP);
    float d = r - R + j;
    float d2 = r - R * 0.58 - j * 0.7;
    float thread = exp(-pow(d / 0.012, 2.0)) + 0.6 * exp(-pow(d2 / 0.01, 2.0));
    I = (thread * 2.2 + exp(-pow(d / 0.06, 2.0)) * 0.55 + exp(-r * r * 9.0) * 0.5 * (1.0 - uP)) * (1.0 - uP) * (1.0 - smoothstep(0.9, 1.0, r));
    col = mix(uColor, vec3(1.0), clamp(thread, 0.0, 1.0));
  } else if (uKind == 4) {
    // A whirl with no end: a faint disc of mist, bright arcs running round it, each a head and a thinning tail.
    float mist = gF(vec2(a * 2.0 - uTime * 1.4, r * 3.0) + uSeed) * (1.0 - smoothstep(0.55, 0.95, r)) * smoothstep(0.1, 0.35, r);
    float arcs = 0.0;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float t = fract((a + uTime * (3.4 + fi * 0.9) + fi * 2.1) / TAU);
      float ri = 0.5 + 0.18 * fi;
      arcs += exp(-pow((r - ri) / (0.015 + 0.05 * t * t), 2.0)) * pow(t, 2.5) * smoothstep(1.0, 0.97, t);
    }
    I = mist * 0.3 + arcs * 2.2;
    col = mix(uColor, vec3(1.0), clamp(arcs, 0.0, 1.0));
  } else if (uKind == 5) {
    // The ground split open: a dark hole and cracks running out from it, jagged.
    float o = min(1.0, uP * 7.0); // open in a moment, then it stays
    float w = fract(turn * 7.0 + (gF(vec2(r * 5.0, uSeed)) - 0.5) * 0.5 + uSeed) - 0.5;
    float len = 0.45 + 0.5 * gH(vec2(floor(turn * 7.0 + uSeed), uSeed));
    float crack = smoothstep(0.05, 0.0, abs(w) * r * 2.4) * (1.0 - smoothstep(len * o - 0.1, len * o, r));
    float hole = 1.0 - smoothstep(0.24 * o, 0.4 * o + 0.03 * gN(vec2(a * 4.0, uSeed)), r);
    gl_FragColor = vec4(uColor, clamp(max(crack, hole) * uK, 0.0, 1.0));
    return;
  } else if (uKind == 9) {
    // A ring that binds (Frigg's Soumission, after the user's pick of a LoL hook 09/12): a thin, sharp rim of light, a
    // fainter one inside it, and inside them the ground darkened, see-through, a few bands of light turning slowly in it.
    float rim = smoothstep(0.016, 0.006, abs(r - 0.94));
    float halo = exp(-pow((r - 0.94) / 0.035, 2.0)) * 0.45;
    float inner = smoothstep(0.01, 0.003, abs(r - 0.86)) * 0.55;
    float bands = 0.0;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      // each band turning on its own, the middle one the other way, about a turn every 4 to 6 s (the user 10/12: « que
      // les traits à l'intérieur du cercle restent en rotation, sinon ça fait vraiment très statique »)
      float s = fract(turn * 2.0 - uTime * (0.5 - 0.08 * fi) * (i == 1 ? -1.0 : 1.0) + fi * 0.37 + uSeed);
      float ri = 0.5 + 0.12 * fi + 0.04 * sin(turn * TAU * 2.0 + uTime * 0.8 + fi);
      // a bright head, a tail thinning behind it: the way it turns shows
      float head = i == 1 ? 1.0 - s : s;
      bands += exp(-pow((r - ri) / (0.008 + 0.012 * head), 2.0)) * smoothstep(0.0, 0.04, s) * smoothstep(0.42, 0.36, s) * (0.35 + 0.65 * head / 0.42);
    }
    float lit = clamp(rim + halo + inner + bands * 0.75, 0.0, 1.0);
    float dark = 0.62 * smoothstep(0.95, 0.88, r) * (0.8 + 0.2 * gF(p * 3.0 + uTime * 0.15));
    vec3 c = mix(uColor * 0.08, mix(uColor, vec3(1.0), rim * 0.55), lit / max(lit + dark * (1.0 - lit), 1e-3));
    gl_FragColor = vec4(c, clamp((lit + dark * (1.0 - lit)) * uK, 0.0, 1.0));
    return;
  } else if (uKind == 10) {
    // A crescent of light running round a body: a sharp bright head, its body narrowing behind it into a tail.
    float t = fract((a - uTime * 2.4) / TAU);
    float span = 0.42;
    float u = t / span;
    float w = 0.09 * pow(1.0 - min(u, 1.0), 0.7) * smoothstep(0.0, 0.03, u);
    float d = abs(r - 0.8);
    float body = step(u, 1.0) * smoothstep(w + 0.008, w * 0.6, d);
    float edge = step(u, 1.0) * smoothstep(0.012, 0.0, abs(d - w * 0.85)) * (1.0 - u);
    vec3 c = mix(uColor, vec3(1.0), clamp(0.35 + edge, 0.0, 1.0));
    gl_FragColor = vec4(c, clamp((body * (0.55 + 0.45 * (1.0 - u)) + edge) * uK, 0.0, 1.0));
    return;
  } else if (uKind == 11) {
    // A shock opening from a blow on the ground (Athéna's spear, the user 16/12: « un impact magique cyan »): its rim a
    // sharp line, a second one inside, short ticks of light between them like a dial, quick out then slowing; a faint
    // fill behind the rim, white where it is hit; all gone as uP ends.
    float e = 1.0 - pow(1.0 - uP, 3.0);
    float R = 0.95 * e + 0.03;
    float rim = smoothstep(0.014, 0.004, abs(r - R));
    float inner = smoothstep(0.01, 0.003, abs(r - R * 0.74)) * 0.7;
    float ticks = step(abs(fract(turn * 36.0 + uSeed) - 0.5), 0.09) * step(R * 0.78, r) * step(r, R * 0.9) * 0.8;
    float fill = step(r, R) * (0.08 + 0.5 * exp(-r * r * 30.0) * (1.0 - smoothstep(0.0, 0.35, uP)));
    I = (rim * 2.0 + inner + ticks + fill) * (1.0 - smoothstep(0.55, 1.0, uP));
    col = mix(uColor, vec3(1.0), clamp(rim * 0.25 + fill * (1.0 - uP) * 0.6, 0.0, 1.0));
  } else if (uKind == 13) {
    // A soft round light lying on the ground, no ring (the Prêtresse's beams on the one healed)
    I = exp(-r * r * 4.0) * (1.0 - smoothstep(0.7, 1.0, r));
  } else if (uKind == 12) {
    // A small cross of healing, its arms rounded at the ends, a white heart, in a soft halo.
    vec2 q = abs(p);
    float arm = max(step(q.x, 0.17) * step(q.y, 0.56), step(q.y, 0.17) * step(q.x, 0.56));
    float core = max(step(q.x, 0.07) * step(q.y, 0.44), step(q.y, 0.07) * step(q.x, 0.44));
    I = arm * 1.1 + core * 0.6 + 0.5 * exp(-r * r * 4.0) * (1.0 - smoothstep(0.7, 1.0, r));
    col = mix(uColor, vec3(1.0), core * 0.7);
  } else if (uKind == 8) {
    // A thin line round a spot on the ground, drawn in the earth: where something went under.
    float line = exp(-pow((r - 0.86 + 0.03 * gN(vec2(a * 3.0, uSeed))) / 0.035, 2.0));
    gl_FragColor = vec4(uColor, clamp(line * uK, 0.0, 1.0));
    return;
  } else if (uKind == 7) {
    // A small sign of light at a unit's feet: a sword (uP 0, Odin's war) or a shield (uP 1, Athéna's guard).
    float g;
    if (uP < 0.5) {
      // A sword, point up: a blade narrowing to its point, a cross-guard, a grip and a round pommel.
      float blade = step(abs(p.x), 0.085 * min(1.0, (0.78 - p.y) / 0.22)) * step(-0.28, p.y) * step(p.y, 0.78);
      float guard = step(abs(p.x), 0.3) * step(abs(p.y + 0.3), 0.055);
      float grip = step(abs(p.x), 0.05) * step(-0.62, p.y) * step(p.y, -0.3);
      g = max(max(blade, guard), max(grip, step(length(p - vec2(0.0, -0.68)), 0.09)));
    } else {
      float w = p.y > 0.0 ? 0.5 : 0.5 * sqrt(max(0.0, 1.0 - pow(p.y / 0.68, 2.0)));
      float w2 = p.y > 0.0 ? 0.38 : 0.38 * sqrt(max(0.0, 1.0 - pow(p.y / 0.54, 2.0)));
      float inner = step(abs(p.x), w2) * step(p.y, 0.43) * step(-0.54, p.y);
      g = step(abs(p.x), w) * step(p.y, 0.55) * step(-0.68, p.y) - inner + inner * step(abs(p.x), 0.05);
    }
    I = g * (0.85 + 0.25 * sin(uTime * 2.0)) + 0.1 * exp(-r * r * 5.0);
  } else {
    // A small disc of light where a ray lands: a bright heart, two rings widening as uP runs.
    float R = 0.35 + 0.6 * uP;
    I = exp(-r * r * 14.0) * 1.6 * (1.0 - uP) + exp(-pow((r - R) / 0.03, 2.0)) * 1.4 + exp(-pow((r - R * 0.55) / 0.02, 2.0)) * 0.9 + 0.2 * (1.0 - smoothstep(0.0, R, r));
    I *= (1.0 - smoothstep(0.9, 1.0, r));
  }
  gl_FragColor = vec4(col * I * uK, 1.0);
}`;

/** Stands a mark laid on the ground (its quad turned flat) back up, facing +z. */
const STAND = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);

type Mark = { mesh: Mesh<PlaneGeometry, ShaderMaterial>; k: number; seen: boolean; age: number; life: number; fade: number };

export class GroundFx {
  private readonly keyed = new Map<unknown, Mark>();
  private readonly timed: Mark[] = [];
  private readonly geo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

  constructor(private readonly ground: Scene) {
    // One of each blending hidden in the scene for good: the warm-up readies them, and the last mark gone does not free their program.
    for (const kind of ['pool', OPAQUE[0]] as const) this.make(kind, 0).mesh.visible = false;
  }

  private make(kind: GroundKind, color: number): Mark {
    const dark = OPAQUE.includes(kind);
    const mesh = new Mesh(
      this.geo,
      new ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: GROUND,
        uniforms: { uKind: { value: KIND[kind] }, uK: { value: 0 }, uTime: { value: Math.random() * 20 }, uP: { value: 0 }, uSeed: { value: Math.random() * 30 }, uN: { value: 24 }, uColor: { value: new Color(color) } },
        blending: dark ? NormalBlending : AdditiveBlending,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        side: DoubleSide,
      }),
    );
    mesh.renderOrder = dark ? 1 : 3;
    mesh.userData.noPick = true;
    this.ground.add(mesh);
    return { mesh, k: 0, seen: true, age: 0, life: 0, fade: 0.3 };
  }

  /**
   * A mark kept while it is asked for each frame, fading in and out: `size` across (world units), `p` how far along it
   * is (0 to 1, by kind), `alpha` its strength; `tilt` leans it (a whirl round a body); `face`, a camera's turn: stood
   * up facing it (a sign floating over a head) in place of lying on the ground.
   */
  put(key: unknown, kind: GroundKind, at: Vector3, size: number, color: number, p = 0, alpha = 1, tilt = 0, face?: Quaternion): void {
    let m = this.keyed.get(key);
    if (!m) this.keyed.set(key, (m = this.make(kind, color)));
    m.seen = true;
    m.mesh.position.copy(at);
    m.mesh.scale.setScalar(size);
    if (face) m.mesh.quaternion.copy(face).multiply(STAND);
    else m.mesh.rotation.set(tilt, 0, tilt * 0.6);
    const u = m.mesh.material.uniforms;
    u.uP.value = p;
    u.uN.value = Math.max(8, Math.round(size * 2.4));
    m.life = alpha;
  }

  /** A mark played once over `life` seconds (its `p` running 0 to 1), then gone. */
  burst(kind: GroundKind, at: Vector3, size: number, color: number, life: number, alpha = 1): void {
    const m = this.make(kind, color);
    m.mesh.position.copy(at);
    m.mesh.scale.setScalar(size);
    m.mesh.rotation.y = Math.random() * 6.2832;
    m.mesh.material.uniforms.uN.value = Math.max(8, Math.round(size * 2.4));
    m.life = life;
    m.fade = alpha;
    this.timed.push(m);
  }

  step(dt: number): void {
    for (const [key, m] of this.keyed) {
      m.k = Math.min(1, Math.max(0, m.k + (m.seen ? dt : -dt) / m.fade));
      if (m.k <= 0 && !m.seen) {
        this.free(m);
        this.keyed.delete(key);
        continue;
      }
      m.mesh.material.uniforms.uK.value = MathUtils.smoothstep(m.k, 0, 1) * m.life;
      m.mesh.material.uniforms.uTime.value += dt;
      m.seen = false;
    }
    for (let i = this.timed.length - 1; i >= 0; i--) {
      const m = this.timed[i];
      m.age += dt;
      if (m.age >= m.life) {
        this.free(m);
        this.timed.splice(i, 1);
        continue;
      }
      const u = m.mesh.material.uniforms;
      u.uP.value = m.age / m.life;
      u.uK.value = m.fade * MathUtils.smoothstep(m.age, 0, 0.06) * (1 - MathUtils.smoothstep(m.age, m.life * 0.7, m.life));
      u.uTime.value += dt;
    }
  }

  private free(m: Mark): void {
    m.mesh.removeFromParent();
    m.mesh.material.dispose();
  }
}

const SHAFT = /* glsl */ `uniform float uK; uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform float uFine; varying vec2 vUv;
${NOISE}
void main() {
  // Rays: noise stretched up the wall, drifting; a thin bright one now and then. Fading upward and at the foot.
  float n = gN(vec2(vUv.x * uFine, vUv.y * 1.2 - uTime * 0.9));
  float rays = 0.1 + 2.2 * pow(n, 3.0) + 0.9 * pow(gN(vec2(vUv.x * uFine * 2.2, 3.0 - uTime * 0.5)), 8.0);
  float fade = pow(1.0 - vUv.y, 1.3) * smoothstep(0.0, 0.05, vUv.y);
  gl_FragColor = vec4(mix(uA, uB, 0.3 + 0.6 * n) * rays * fade * uK, 1.0);
}`;

type Shaft = { mesh: Mesh<CylinderGeometry, ShaderMaterial>; age: number; life: number; k: number };

/** Shafts of light standing in the air: a wall of vertical rays round a cone or a column, for a while. */
export class Shafts {
  private readonly live: Shaft[] = [];

  constructor(private readonly ground: Scene) {}

  /** From `at` (ground) up `h`: `foot` its radius on the ground, `top` at its head; `a`, `b` its two colours. */
  add(at: Vector3, foot: number, top: number, h: number, life: number, a: number, b: number, k = 0.5): void {
    const mesh = new Mesh(
      new CylinderGeometry(top, foot, h, 40, 1, true).translate(0, h / 2, 0),
      new ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: SHAFT,
        uniforms: { uK: { value: 0 }, uTime: { value: Math.random() * 10 }, uA: { value: new Color(a) }, uB: { value: new Color(b) }, uFine: { value: Math.max(10, foot * 26) } },
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
      }),
    );
    mesh.position.copy(at);
    mesh.renderOrder = 3;
    mesh.userData.noPick = true;
    this.ground.add(mesh);
    this.live.push({ mesh, age: 0, life, k });
  }

  step(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const s = this.live[i];
      s.age += dt;
      if (s.age >= s.life) {
        s.mesh.removeFromParent();
        s.mesh.geometry.dispose();
        s.mesh.material.dispose();
        this.live.splice(i, 1);
        continue;
      }
      const u = s.mesh.material.uniforms;
      u.uK.value = s.k * MathUtils.smoothstep(s.age, 0, Math.min(0.25, s.life * 0.2)) * (1 - MathUtils.smoothstep(s.age, s.life * 0.6, s.life));
      u.uTime.value += dt;
    }
  }
}

type Chip = { at: Vector3; vel: Vector3; age: number; life: number; size: number; shape: Vector3; axis: Vector3; spin: number; turn: number; gravity: number; drag: number; color: number; floor: number };
const MAX_CHIPS = 900;
const CM = new Matrix4();
const CQ = new Quaternion();
const CS = new Vector3();
const CC = new Color();
const UP = new Vector3(0, 1, 0);

/**
 * Grains of matter thrown about: clods of earth, leaves, petals, feathers, ash. Small flat irregular chips lit by the
 * scene, no glow, tumbling, falling, resting a moment where they land. One instanced mesh for all.
 */
export class Chips {
  private readonly live: Chip[] = [];
  private readonly mesh = new InstancedMesh(new IcosahedronGeometry(1, 0), new MeshStandardMaterial({ roughness: 0.85, metalness: 0, flatShading: true }), MAX_CHIPS);

  constructor(ground: Scene) {
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.userData.noPick = true;
    this.mesh.setColorAt(0, CC.set(0xffffff));
    ground.add(this.mesh);
  }

  /** One chip: `flat` its thickness against its width (a leaf 0.12, a clod 0.7), `floor` the height it comes to rest at. */
  spawn(at: Vector3, vel: Vector3, life: number, size: number, color: number, gravity: number, flat: number, floor: number, drag = 0): void {
    if (this.live.length >= MAX_CHIPS) return;
    this.live.push({
      at: at.clone(), vel: vel.clone(), age: 0, life, size, color, gravity, drag, floor,
      shape: new Vector3(1, flat, 0.55 + Math.random() * 0.45),
      axis: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), spin: 3 + Math.random() * 9, turn: Math.random() * 6.2832,
    });
  }

  step(dt: number): void {
    let n = 0;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const c = this.live[i];
      c.age += dt;
      if (c.age >= c.life) {
        this.live.splice(i, 1);
        continue;
      }
      if (c.at.y > c.floor || c.vel.y > 0) {
        c.vel.y -= c.gravity * dt;
        if (c.drag) c.vel.multiplyScalar(Math.max(0, 1 - c.drag * dt));
        c.at.addScaledVector(c.vel, dt);
        c.turn += dt * c.spin;
        if (c.at.y <= c.floor && c.vel.y < 0) c.at.y = c.floor;
      }
      const u = c.age / c.life;
      CS.copy(c.shape).multiplyScalar(c.size * MathUtils.smoothstep(u, 0, 0.08) * (1 - MathUtils.smoothstep(u, 0.75, 1)) + 1e-4);
      this.mesh.setMatrixAt(n, CM.compose(c.at, CQ.setFromAxisAngle(c.axis, c.turn), CS));
      this.mesh.setColorAt(n++, CC.set(c.color));
    }
    this.mesh.count = n;
    sendFirst(n, this.mesh.instanceMatrix, this.mesh.instanceColor);
  }
}

type Owl = { ring?: Mesh<BufferGeometry, MeshBasicMaterial>; bird: Group; mixer?: AnimationMixer; mats: [MeshStandardMaterial, ShaderMaterial]; age: number; a: number; k: number; seen: boolean; at: Vector3; R: number };

/**
 * Athéna's owl (Chouette, the user 06/12: « un modèle 3D libre, ce serait encore mieux… Il faut que le vol de la
 * chouette soit calé sur le cercle d'effet » and « un rendu magique : un peu translucide, halo »): a low-poly owl in
 * flight, its wings beating (models/chouette.glb: « Flying Owl » by Google Data Arts Team, CC BY 3.0, see CREDITS.md;
 * its flight is the file's own, morph targets), flying round the very edge of the zone it watches. A spirit: a
 * small white bird, see-through, lit from within, a soft halo round it. It fades in as the watch
 * starts and out as it ends. With the ground.
 */
export class Owls {
  private readonly live = new Map<unknown, Owl>();
  private static readonly SPAN = 2.3;
  private readonly quad = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  /** Its file, once in: loaded with a Dieux match's models (load), so that the first watch waits for nothing. */
  private static model: GLTF | null = null;
  private static letters: Texture | null = null;

  /**
   * Greek letters laid round the watched zone, just inside its circle (the user 06/12 on run 3: « le cercle pourrait
   * avoir des lettres grecques »): Athéna's names, their heads outward, pale gold, turning very slowly.
   */
  private lettering(R: number): Mesh<BufferGeometry, MeshBasicMaterial> {
    const N = 64;
    if (!Owls.letters) {
      const [c, x] = canvas2d(N * 32, 64);
      x.font = 'bold 46px Georgia, "Times New Roman", serif';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillStyle = '#fff';
      const words = 'ΑΘΗΝΑ·ΓΛΑΥΞ·ΣΟΦΙΑ·ΠΑΛΛΑΣ·ΝΙΚΗ·ΠΑΡΘΕΝΟΣ·';
      for (let i = 0; i < N; i++) x.fillText(words[i % words.length], (i + 0.5) * 32, 34);
      Owls.letters = new KeptTexture(c);
      Owls.letters.wrapS = RepeatWrapping;
    }
    const SEG = 128, r0 = R - 0.78, r1 = R - 0.22;
    const around = Math.max(8, Math.round((6.2832 * (r0 + r1) * 0.5) / 0.56)); // letters round it
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * 6.2832;
      pos.push(Math.cos(a) * r0, 0, Math.sin(a) * r0, Math.cos(a) * r1, 0, Math.sin(a) * r1);
      uv.push((i / SEG) * (around / N), 0, (i / SEG) * (around / N), 1);
      if (i < SEG) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const m = new Mesh(g, new MeshBasicMaterial({ map: Owls.letters, color: 0xffe9b0, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide }));
    m.userData.noPick = true;
    m.renderOrder = 5;
    this.ground.add(m);
    return m;
  }

  constructor(private readonly ground: Scene) {}

  private make(): Owl {
    const bird = new Group();
    // A small emissive floor keeps the white silhouette readable in shadow.
    const body = new MeshStandardMaterial({ flatShading: true, roughness: 0.9, color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.3, transparent: true, opacity: 0, side: DoubleSide });
    const halo = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: NormalBlending, side: DoubleSide,
      uniforms: { uA: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `varying vec2 vUv; uniform float uA;
        void main() { float d = length(vUv - 0.5) * 2.0; float g = pow(max(0.0, 1.0 - d), 2.2); gl_FragColor = vec4(vec3(0.85, 0.92, 1.0), g * uA); }`,
    });
    const glow = new Mesh(this.quad, halo);
    glow.scale.set(Owls.SPAN * 1.5, 1, Owls.SPAN * 1.1);
    glow.position.y = -0.05;
    glow.renderOrder = 6;
    bird.add(glow);
    bird.userData.noPick = glow.userData.noPick = true;
    this.ground.add(bird);
    const owl: Owl = { bird, mats: [body, halo], age: 0, a: Math.random() * 6.2832, k: 0, seen: true, at: new Vector3(), R: 1 };
    const fly = (gltf: GLTF) => {
      // The file's owl is 113 across, its head to +z. Each watch its own copy (its own flight); the geometry is shared.
      const root = gltf.scene.clone();
      root.scale.setScalar(Owls.SPAN / 113);
      root.traverse((o) => {
        o.userData.noPick = true;
        if ((o as Mesh).isMesh) ((o as Mesh).material = body), (o.frustumCulled = false);
      });
      bird.add(root);
      owl.mixer = new AnimationMixer(root);
      owl.mixer.clipAction(gltf.animations[0]).play();
    };
    if (Owls.model) fly(Owls.model);
    else void Owls.load().then(() => bird.parent && fly(Owls.model!), () => {}); // unless its watch ended before the file came
    return owl;
  }

  static async load(): Promise<void> {
    Owls.model ??= await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/chouette.glb`);
  }

  /** The owl of this watch, kept while asked for each frame: the zone's centre on the ground and its reach. */
  put(key: unknown, at: Vector3, R: number): void {
    let o = this.live.get(key);
    if (!o) this.live.set(key, (o = this.make()));
    o.seen = true;
    o.at.copy(at);
    o.R = R;
    o.ring ??= this.lettering(R);
  }

  step(dt: number): void {
    for (const [key, o] of this.live) {
      o.k = Math.min(1, Math.max(0, o.k + (o.seen ? dt * 1.2 : -dt * 1.2)));
      if (o.k <= 0 && !o.seen) {
        o.bird.removeFromParent();
        for (const m of o.mats) m.dispose();
        o.ring?.removeFromParent();
        o.ring?.geometry.dispose();
        o.ring?.material.dispose();
        this.live.delete(key);
        continue;
      }
      o.seen = false;
      o.age += dt;
      // Its round is the zone's own edge, at a walking god's pace whatever the zone's size.
      o.a += (dt * 3.2) / Math.max(1, o.R);
      o.bird.position.set(o.at.x + Math.cos(o.a) * o.R, o.at.y + 2.6 + Math.sin(o.age * 0.9) * 0.15, o.at.z + Math.sin(o.a) * o.R);
      o.bird.rotation.set(0, Math.atan2(-Math.sin(o.a), Math.cos(o.a)), 0);
      o.bird.rotateZ(0.22); // banked into its turn
      o.mixer?.update(dt);
      const k = MathUtils.smoothstep(o.k, 0, 1);
      o.mats[0].opacity = 0.66 * k;
      if (o.ring) {
        o.ring.position.set(o.at.x, o.at.y + 0.07, o.at.z);
        o.ring.rotation.y += dt * 0.04;
        o.ring.material.opacity = 0.7 * k;
      }
      o.mats[1].uniforms.uA.value = (0.16 + Math.sin(o.age * 2.3) * 0.03) * k;
    }
  }
}


/** A helmet's crest seen from the side: a fan of bristles standing on a short base, in the XY plane, its foot at the origin. */
function crest(): BufferGeometry {
  const pts: number[] = [], idx: number[] = [];
  const n = 14;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI * (0.04 + 0.92 * (i / n));
    const out = i % 2 ? 1 : 0.86; // bristles: the rim toothed
    pts.push(-Math.cos(a) * 0.32, Math.sin(a) * 0.32 + 0.05, 0, -Math.cos(a) * out, Math.sin(a) * out + 0.05, 0);
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pts, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const MAX_CRESTS = 400;

/**
 * The red crests of the Cri de guerre (the user 06/12, on run 2: « j'avais plutôt validé la crinière rouge au dessus
 * des unités »): a helmet's red plume standing over the head of each unit it stirs, lit by the scene, no glow, set
 * afresh each frame; one instanced mesh for all.
 */
export class Crests {
  private readonly mesh = new InstancedMesh(crest(), new MeshStandardMaterial({ color: 0xb01414, roughness: 0.6, emissive: 0x3a0606, side: DoubleSide }), MAX_CRESTS);
  private n = 0;

  constructor(ground: Scene) {
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.userData.noPick = true;
    ground.add(this.mesh);
  }

  /** One crest this frame: its foot at `at` (over a head), `size` its length, turned `yaw`. */
  put(at: Vector3, size: number, yaw: number): void {
    if (this.n >= MAX_CRESTS) return;
    this.mesh.setMatrixAt(this.n++, CM.compose(at, CQ.setFromAxisAngle(UP, yaw), CS.setScalar(size)));
  }

  /** Draws this frame's crests, and starts the next frame's count. */
  step(): void {
    this.mesh.count = this.n;
    sendFirst(this.n, this.mesh.instanceMatrix);
    this.n = 0;
  }
}

const TETHER_VERT = /* glsl */ `uniform vec3 uA; uniform vec3 uB; uniform float uW; uniform float uTime; varying vec2 vUv; varying float vLen;
void main() {
  // A ribbon from uA to uB turned to the camera (position.x -0.5..0.5 along it, position.y across), bent into a slow
  // sinuous wave running along it towards its far end, still at both ends (the user 10/12: « plus vivant et organique »;
  // then « La variation sinusoïde du rayon est trop appuyée »: a slight quiver, near straight).
  vec4 a = viewMatrix * vec4(uA, 1.0), b = viewMatrix * vec4(uB, 1.0);
  vec2 d = b.xy - a.xy;
  float len = max(length(d), 1e-4);
  vec2 across = vec2(-d.y, d.x) / len;
  float u = position.x + 0.5;
  float wave = sin(3.1416 * u) * uW * 0.06 * (sin(u * len * 0.9 - uTime * 5.0) + 0.45 * sin(u * len * 2.3 - uTime * 8.0 + 1.7));
  vec4 mv = mix(a, b, u);
  mv.xy += across * (position.y * uW + wave);
  gl_Position = projectionMatrix * mv;
  vUv = vec2(u, position.y * 2.0);
  vLen = distance(uA, uB);
}`;

const TETHER_FRAG = /* glsl */ `uniform float uK; uniform float uHead; uniform float uTime; uniform vec3 uColor; uniform sampler2D uMist; uniform sampler2D uErode; varying vec2 vUv; varying float vLen;
// A painted band of mist (u along it, tiling; v across it, black at its edges) and a painted map of curls to erode it
// with (both public/textures/fx-brume-*.png): LoL's way, painted shapes streamed along a ribbon, not mathematical noise.
float mist(float L, float speed, float y, float spread) { return texture2D(uMist, vec2(L * 0.09 - uTime * speed, 0.5 + 0.5 * y / spread)).r; }
float erode(float L, float speed, float y) { return texture2D(uErode, vec2(L * 0.11 - uTime * speed, 0.5 + 0.35 * y)).r; }
void main() {
  // A stream of glowing mist (the user 11/12, Thresh's hook: « ça fait pas très nuage, c'est pas très organique »), in
  // layers from its heart out, each its own painted band at its own pace: a vivid violet heart lit in its middle, a full
  // violet body, its edges torn into rags by the erosion map (a thin lit rim on its rags), a wide, faint haze. Thickest at the
  // staff, drawn out to a point at the one it holds; faded at both ends. CORE: the heart alone, added to the light; else
  // the rest, laid over the ground (it reads on pale sand).
  float u = vUv.x;
  if (u > uHead) discard;
  float v = u / max(uHead, 1e-3);
  float L = u * vLen; // in the world: the painted shapes keep their size whatever its length
  float w = smoothstep(0.0, 0.12, v) * pow(1.0 - v, 0.4);
  float y = vUv.y / max(w, 1e-3);
  if (abs(y) > 1.0) discard;
  float ends = smoothstep(0.0, 0.08, v) * smoothstep(1.0, 0.82, v);
  float comet = mix(1.0, 0.5, v);
  // (the user 11/12: « le rendu n'est pas très dynamique parce que le rayon se déplace lentement »: it streams to the
  // target two to three times as fast as before, its heart the fastest, its haze the slowest; and surges of light run
  // from the staff to the target, one every few tiles, drawn out along it)
  float ph = fract((L - uTime * 12.0) / 5.0);
  float surge = smoothstep(0.0, 0.1, ph) * smoothstep(0.5, 0.1, ph);
#ifdef CORE
  // the heart: vivid violet, a real rise of light in its middle (Thresh's cyan heart), brighter where a surge runs
  float hm = mist(L, 0.75, y, 0.5);
  float heart = exp(-y * y * 6.0) * smoothstep(0.1, 0.8, hm) * ends * comet * (0.75 + 0.6 * surge);
#ifdef GREEN
  // (Osiris's blow, the user 16/12: his fluorescent green, its heart white-hot)
  vec3 c = vec3(0.2, 1.0, 0.6) * heart * 0.8 + vec3(0.9, 1.0, 0.95) * pow(heart, 3.0) * 0.9;
#elif defined(BLUE)
  // (the Isdaris shield recharge, backlog 411: a soft white-blue)
  vec3 c = vec3(0.3, 0.7, 1.0) * heart * 0.8 + vec3(0.92, 0.97, 1.0) * pow(heart, 3.0) * 0.85;
#else
  vec3 c = vec3(0.55, 0.18, 1.0) * heart * 0.8 + vec3(0.95, 0.8, 1.0) * pow(heart, 3.0) * 0.75;
#endif
  gl_FragColor = vec4(c * uK, 1.0);
#else
  float e = erode(L, 0.45, y);
  // the body: full, soft across, its density painted (the band, low along it so its masses read), never a line
  float bm = mist(L, 0.5, y, 0.8);
  float body = exp(-y * y * 2.2) * smoothstep(0.08, 0.75, bm);
  // its edges: the same band, mirrored, at another pace (the doubling), torn into rags by the erosion map farther out,
  // a thin lit rim on its rags
  float th = 0.2 + 0.6 * abs(y);
  float edgeM = mist(-L, -0.35, y, 1.0);
  float soft = 1.0 - smoothstep(0.3, 1.0, abs(y));
  float edge = edgeM * smoothstep(th, th + 0.2, e) * soft;
  float rim = (smoothstep(th, th + 0.05, e) - smoothstep(th + 0.05, th + 0.12, e)) * soft * edgeM;
  // deep, saturated violets that stand out on pale sand (the v6 came out milky pink on it), one hue throughout
#ifdef GREEN
  vec3 deep = vec3(0.02, 0.36, 0.22), violet = vec3(0.1, 0.72, 0.45), bright = vec3(0.6, 1.0, 0.8);
#elif defined(BLUE)
  vec3 deep = vec3(0.05, 0.25, 0.55), violet = vec3(0.3, 0.62, 0.95), bright = vec3(0.78, 0.92, 1.0);
#else
  vec3 deep = vec3(0.24, 0.04, 0.55), violet = vec3(0.46, 0.12, 0.88), bright = vec3(0.72, 0.42, 1.0);
#endif
  vec3 c = mix(deep, violet, body);
  c = mix(c, bright, clamp(rim * 1.4 + 0.4 * surge * body, 0.0, 1.0) * 0.55);
  // a wide, faint haze of deep violet round it all, slow (the halo that makes it stand out on the sand)
  float haze = exp(-y * y * 1.3) * (0.6 + 0.4 * mist(L, 0.25, y, 1.6)) * 0.28;
  float a = max(haze, max(body * 0.85, edge * 0.75));
  a = max(a, rim * 0.5);
  a *= ends * comet;
  if (a < 0.01) discard;
  gl_FragColor = vec4(c, a * uK);
#endif
}`;

type Tether = { meshes: Mesh<PlaneGeometry, ShaderMaterial>[]; u: Record<string, { value: unknown }>; variant: string; age: number; k: number; alpha: number; seen: boolean; fade: number; hold: number };

/**
 * Tethers: a stream of glowing mist from one body to another (Frigg's Soumission, the user 09/12 after a LoL hook, held
 * while it lasts, 10/12, made of smoke 11/12). Two layers on one ribbon: its haze in plain blending, to read on pale sand,
 * its heart added to the light. Kept while it is asked for each frame: it runs out to its far end when first asked for,
 * fades in and out with `alpha`, and fades out once no longer asked for.
 */
export class Tethers {
  private readonly keyed = new Map<unknown, Tether>();
  /** Tethers done with, hidden and kept by variant for the next: their programs are not thrown away and rebuilt each time (the shield recharge's, once a second: Fable review 22/12). */
  private readonly spare = new Map<string, Tether[]>();
  private readonly geo = new PlaneGeometry(1, 1, 64, 1);

  private readonly textures = new Map<string, Texture>();

  constructor(private readonly scene: Scene) {}

  /** A painted texture (public/textures), loaded the first time, tiling along the beam, its values as painted (data). */
  private painted(name: string): Texture {
    let t = this.textures.get(name);
    if (!t) {
      t = new TextureLoader().load(`${import.meta.env.BASE_URL}textures/${name}`);
      t.wrapS = RepeatWrapping;
      this.textures.set(name, t);
    }
    return t;
  }

  /** This frame (and the next `hold` seconds, asked for once): from `from` to `to`, `width` across, at strength `alpha` (0 to 1, eased to over `fade` s); `green`: Osiris's green in place of Frigg's violet. */
  put(key: unknown, from: Vector3, to: Vector3, color: number, width: number, alpha: number, green: boolean | 'blue' = false, fade = 0.4, hold = 0): void {
    let t = this.keyed.get(key);
    const variant = green === 'blue' ? 'blue' : green ? 'green' : 'violet';
    if (!t && (t = this.spare.get(variant)?.pop())) {
      Object.assign(t, { age: 0, k: 0, alpha, seen: true, fade, hold });
      t.u.uW.value = width;
      (t.u.uColor.value as Color).set(color);
      t.u.uTime.value = Math.random() * 10;
      t.u.uHead.value = 0;
      t.u.uK.value = 0;
      for (const m of t.meshes) m.visible = true;
      this.keyed.set(key, t);
    }
    if (!t) {
      const u = { uA: { value: new Vector3() }, uB: { value: new Vector3() }, uW: { value: width }, uK: { value: 0 }, uHead: { value: 0 }, uTime: { value: Math.random() * 10 }, uColor: { value: new Color(color) }, uMist: { value: this.painted('fx-brume-bande.png') }, uErode: { value: this.painted('fx-brume-erosion.png') } };
      const meshes = [false, true].map((core, i) => {
        const mesh = new Mesh(
          this.geo,
          new ShaderMaterial({
            vertexShader: TETHER_VERT,
            fragmentShader: TETHER_FRAG,
            defines: { ...(core ? { CORE: '' } : {}), ...(green === 'blue' ? { BLUE: '' } : green ? { GREEN: '' } : {}) },
            uniforms: u,
            transparent: true,
            blending: core ? AdditiveBlending : NormalBlending,
            depthWrite: false,
            toneMapped: false,
            side: DoubleSide,
          }),
        );
        mesh.frustumCulled = false;
        mesh.renderOrder = 4 + i;
        mesh.userData.noPick = true;
        this.scene.add(mesh);
        return mesh;
      });
      this.keyed.set(key, (t = { meshes, u, variant, age: 0, k: 0, alpha, seen: true, fade, hold }));
    }
    // its ends set as soon as asked for: drawn before, it would stand from the world's origin (a stray upright stroke)
    (t.u.uA.value as Vector3).copy(from);
    (t.u.uB.value as Vector3).copy(to);
    t.alpha = alpha;
    t.seen = true;
  }

  step(dt: number): void {
    for (const [key, t] of this.keyed) {
      const want = t.seen ? t.alpha : 0;
      t.k += Math.sign(want - t.k) * Math.min(Math.abs(want - t.k), dt / t.fade);
      t.age += dt;
      if (!t.seen && t.k <= 0) {
        for (const m of t.meshes) m.visible = false;
        let pool = this.spare.get(t.variant);
        if (!pool) this.spare.set(t.variant, (pool = []));
        pool.push(t);
        this.keyed.delete(key);
        continue;
      }
      t.u.uHead.value = Math.min(1, t.age / 0.22);
      (t.u.uTime.value as number) += dt;
      t.u.uK.value = MathUtils.smoothstep(t.k, 0, 1);
      t.seen = (t.hold -= dt) > 0;
    }
  }
}

const FAN_VERT = /* glsl */ `uniform vec3 uRide; attribute vec2 aPolar; varying vec2 vPolar; varying vec3 vW;
void main() { vPolar = aPolar; vW = position + uRide * (1.0 - aPolar.x); gl_Position = projectionMatrix * modelViewMatrix * vec4(vW, 1.0); }`;

const FAN_FRAG = /* glsl */ `uniform float uT; uniform sampler2D uSmoke; varying vec2 vPolar; varying vec3 vW;
void main() {
  // r: 0 at the gun's muzzle, 1 on the arc; s: the angle off the aim, -1 and 1 at the sweep's ends (35°)
  float r = vPolar.x, s = abs(vPolar.y);
  float sw = clamp(uT / 0.22, 0.0, 1.0); // the two blades, the shot split in two, pivoting out from the aim
  if (s > sw + 0.03) discard;
  // the smoke the sheet cuts (the user 13/12, his photo of a laser fan in smoke: « moins glowy »): painted filaments
  // (public/textures/fx-fumee-filaments.png), two layers drifting apart; between them the sheet is all but invisible
  float smoke = max(texture2D(uSmoke, vW.xz * 0.14 + vec2(0.0, uT * 0.06)).r, 0.8 * texture2D(uSmoke, vW.zx * 0.21 + vec2(0.37 + uT * 0.05, 0.61)).r);
  // fourteen thin sharp rays fanning out of the muzzle, a pixel wide wherever they are, beaded where they cross smoke
  float k = vPolar.y * 7.0;
  float d = abs(fract(k + 0.5) - 0.5);
  float ray = clamp(1.0 - d / (1.2 * fwidth(k)), 0.0, 1.0) * (0.45 + 0.9 * smoke) * step(s, sw);
  // the fan's two outer edges, the blades: thick, intense strokes, a few pixels wide, no wide halo (the user 13/12:
  // « augmenter l'intensité et la grosseur du rayon, puis des rayons latéraux »)
  float fe = fwidth(s);
  float edge = 1.0 - smoothstep(1.8 * fe, 3.2 * fe, abs(s - sw));
  // it ends softly at the arc; it goes all at once when it ends (Fans.step), no sweep from the gun out (the user 13/12:
  // « Il faut que l'éventail disparaisse d'un coup, sans balayage du tireur jusqu'à la cible »)
  float body = 1.0 - smoothstep(0.97, 1.0, r);
  float sheet = min(1.0, smoke * 1.1) * step(s, sw);
  vec3 col = vec3(0.12, 0.85, 0.9) * (sheet + ray * 0.85) + vec3(0.8, 1.0, 1.0) * edge * 1.25;
  float a = clamp(sheet * 0.6 + ray * 0.75 + edge, 0.0, 1.0) * body;
  if (a < 0.01) discard;
  gl_FragColor = vec4(col * body, a); // light added, and the share of the ground it hides in alpha
}`;

/**
 * The Laser lourd's sweep, the user's track B « Lame en éventail » (13/12: « la piste B est la plus cohérente avec le
 * nom du sort »): the shot splits into two thin bright blades pivoting out from it, each its 35°, from the gun's muzzle
 * (the user 13/12: « L'éventail doit provenir du laser initial… l'éventail doit provenir de l'arme et pas du pied de
 * l'unité qui tire »): fourteen thin sharp cyan rays fanning out of the muzzle, and between them a sheet of light seen
 * only where it cuts painted filaments of smoke (the user 13/12, from a photo of a laser fan in smoke: « moins glowy »,
 * « privilégier la peinture sur le shader »); it goes all at once, after 0.6 s.
 */
/** How long the fan stays, whole, before it goes all at once (s). */
export const FAN_LIFE = 0.6;

export class Fans {
  private readonly live: { mesh: Mesh; t: { value: number }; at: Vector3; end?: () => void; ride?: () => Vector3 }[] = [];
  private static tex?: Texture;

  /** The painted smoke filaments, loaded the first time, tiling both ways. */
  private static smoke(): Texture {
    if (!Fans.tex) {
      Fans.tex = new TextureLoader().load(`${import.meta.env.BASE_URL}textures/fx-fumee-filaments.png`);
      Fans.tex.wrapS = Fans.tex.wrapT = RepeatWrapping;
    }
    return Fans.tex;
  }

  constructor(private readonly scene: Scene) {}

  /** A fan from `apex` (the muzzle) to `arc(a)`, the arc's point at angle a (radians off the aim); its sides `left`, `right` (radians, each at most the sweep's) and `sweep` the full half-angle; `end` called the frame it goes; `ride` how far its apex has moved since, its arc left where it is. */
  spawn(apex: Vector3, arc: (a: number) => Vector3, left: number, right: number, sweep: number, end?: () => void, ride?: () => Vector3): void {
    const RS = 14, AS = 20;
    const pos: number[] = [], polar: number[] = [], index: number[] = [];
    const a0 = -left, a1 = right;
    for (let j = 0; j <= AS; j++) {
      const a = a0 + ((a1 - a0) * j) / AS;
      const end = arc(a);
      for (let i = 0; i <= RS; i++) {
        const r = i / RS;
        const p = apex.clone().lerp(end, r);
        pos.push(p.x, p.y, p.z);
        polar.push(r, a / sweep);
      }
    }
    for (let j = 0; j < AS; j++) for (let i = 0; i < RS; i++) {
      const k = j * (RS + 1) + i;
      index.push(k, k + 1, k + RS + 1, k + 1, k + RS + 2, k + RS + 1);
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
    geo.setAttribute('aPolar', new Float32BufferAttribute(polar, 2));
    geo.setIndex(index);
    const t = { value: 0 };
    const at = ride?.() ?? new Vector3();
    const mesh = new Mesh(geo, new ShaderMaterial({ vertexShader: FAN_VERT, fragmentShader: FAN_FRAG, uniforms: { uT: t, uRide: { value: at }, uSmoke: { value: Fans.smoke() } }, transparent: true, depthWrite: false, side: DoubleSide, blending: NormalBlending, premultipliedAlpha: true, toneMapped: false }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    mesh.userData.noPick = true;
    this.scene.add(mesh);
    this.live.push({ mesh, t, at, end, ride });
  }

  step(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const f = this.live[i]!;
      if (f.ride) f.at.copy(f.ride());
      if ((f.t.value += dt) < FAN_LIFE) continue;
      f.end?.();
      f.mesh.removeFromParent();
      f.mesh.geometry.dispose();
      (f.mesh.material as ShaderMaterial).dispose();
      this.live.splice(i, 1);
    }
  }
}
