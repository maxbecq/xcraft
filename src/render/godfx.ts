import { AdditiveBlending, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, MathUtils, Matrix4, Mesh, MeshStandardMaterial, NormalBlending, PlaneGeometry, Quaternion, type Scene, SphereGeometry, ShaderMaterial, Vector3 } from 'three';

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
const KIND = { meander: 0, hiero: 1, sun: 2, ering: 3, vortex: 4, crack: 5, disc: 6, glyph: 7, rim: 8 } as const;
export type GroundKind = keyof typeof KIND;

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

type Mark = { mesh: Mesh<PlaneGeometry, ShaderMaterial>; k: number; seen: boolean; age: number; life: number; fade: number };

export class GroundFx {
  private readonly keyed = new Map<unknown, Mark>();
  private readonly timed: Mark[] = [];
  private readonly geo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

  constructor(private readonly ground: Scene) {}

  private make(kind: GroundKind, color: number): Mark {
    const dark = kind === 'crack' || kind === 'rim';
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
   * is (0 to 1, by kind), `alpha` its strength; `tilt` leans it (a whirl round a body).
   */
  put(key: unknown, kind: GroundKind, at: Vector3, size: number, color: number, p = 0, alpha = 1, tilt = 0): void {
    let m = this.keyed.get(key);
    if (!m) this.keyed.set(key, (m = this.make(kind, color)));
    m.seen = true;
    m.mesh.position.copy(at);
    m.mesh.scale.setScalar(size);
    m.mesh.rotation.set(tilt, 0, tilt * 0.6);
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
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/** One wing of the owl: a broad rounded blade from the shoulder (the origin) out along +x, fingers at its tip. */
function wing(): BufferGeometry {
  const pts = [0, 0, 0.16, 0.5, 0, 0.24, 0.95, 0, 0.12, 1, 0, -0.02, 0.8, 0, -0.1, 0.62, 0, -0.2, 0.42, 0, -0.16, 0.22, 0, -0.24, 0, 0, -0.14];
  const idx: number[] = [];
  for (let i = 1; i < 8; i++) idx.push(0, i, i + 1);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pts, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

type Owl = { bird: Group; wings: Mesh[]; from: Vector3 | null; age: number; a: number; k: number; seen: boolean; at: Vector3; R: number };

/**
 * Athéna's owl (Chouette, the user 06/12 on its mock-up A: « celle là »): a white and gold owl circling high over the
 * zone it watches, wings beating then gliding, its shadow on the ground. It flies out from Athéna, and shrinks away
 * when the watch ends. A few simple lit shapes, with the ground.
 */
export class Owls {
  private readonly live = new Map<unknown, Owl>();
  private readonly body = new SphereGeometry(1, 10, 8);
  private readonly beak = new ConeGeometry(0.05, 0.12, 5).rotateX(Math.PI / 2);
  private readonly wingGeo = wing();
  private readonly white = new MeshStandardMaterial({ color: 0xb5ab95, roughness: 0.8, side: DoubleSide });
  private readonly gold = new MeshStandardMaterial({ color: 0x8a6420, roughness: 0.5, metalness: 0.3, side: DoubleSide });
  private readonly dark = new MeshStandardMaterial({ color: 0x1a1410, roughness: 0.4 });

  constructor(private readonly ground: Scene) {}

  private make(): Owl {
    const bird = new Group();
    const part = (geo: BufferGeometry, mat: MeshStandardMaterial, x: number, y: number, z: number, sx: number, sy: number, sz: number, to: Group = bird) => {
      const m = new Mesh(geo, mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.castShadow = true;
      m.userData.noPick = true;
      to.add(m);
      return m;
    };
    // It faces +z. A stout body, a big round head, a face disc, two dark eyes, a gold beak, a fanned tail.
    part(this.body, this.white, 0, 0, 0, 0.2, 0.17, 0.3);
    part(this.body, this.white, 0, 0.05, 0.27, 0.19, 0.17, 0.17);
    part(this.body, this.gold, 0, 0.05, 0.36, 0.15, 0.13, 0.09);
    for (const k of [-1, 1]) part(this.body, this.dark, 0.07 * k, 0.08, 0.43, 0.035, 0.035, 0.02);
    part(this.beak, this.gold, 0, 0.02, 0.45, 1, 1, 1);
    part(this.wingGeo, this.gold, 0, 0, -0.42, 0.3, 1, 0.9).rotation.y = -Math.PI / 2;
    const wings = [-1, 1].map((k) => part(this.wingGeo, this.white, 0.12 * k, 0.06, 0.02, 0.95 * k, 1, 1.25));
    this.ground.add(bird);
    return { bird, wings, from: null, age: 0, a: Math.random() * 6.2832, k: 0, seen: true, at: new Vector3(), R: 1 };
  }

  /** The owl of this watch, kept while asked for each frame: the zone's centre on the ground, its reach, and where it flies out from. */
  put(key: unknown, at: Vector3, R: number, from: Vector3 | null): void {
    let o = this.live.get(key);
    if (!o) {
      this.live.set(key, (o = this.make()));
      o.from = from?.clone() ?? null;
    }
    o.seen = true;
    o.at.copy(at);
    o.R = R;
  }

  step(dt: number): void {
    for (const [key, o] of this.live) {
      o.k = Math.min(1, Math.max(0, o.k + (o.seen ? dt * 3 : -dt * 2)));
      if (o.k <= 0 && !o.seen) {
        o.bird.removeFromParent();
        this.live.delete(key);
        continue;
      }
      o.seen = false;
      o.age += dt;
      o.a += dt * 0.75;
      // Its round: wide over the zone, rising and dipping a little.
      const round = new Vector3(o.at.x + Math.cos(o.a) * o.R * 0.55, o.at.y + 2.9 + Math.sin(o.age * 0.9) * 0.3, o.at.z + Math.sin(o.a) * o.R * 0.55);
      const out = o.from ? MathUtils.smoothstep(o.age, 0, 1.4) : 1;
      const p = o.from ? o.from.clone().lerp(round, out) : round;
      const ahead = out < 1 && o.from ? round.clone().sub(o.from) : new Vector3(-Math.sin(o.a), 0, Math.cos(o.a));
      o.bird.position.copy(p);
      o.bird.rotation.set(0, Math.atan2(ahead.x, ahead.z), 0);
      o.bird.rotateZ(out < 1 ? 0 : 0.3); // banked into its turn
      o.bird.scale.setScalar(1.5 * MathUtils.smoothstep(o.k, 0, 1));
      // A few beats, then a glide.
      const beat = out < 1 || o.age % 3.2 < 1.5 ? Math.sin(o.age * 11) * 0.65 : 0.12 + Math.sin(o.age * 2) * 0.05;
      o.wings[0].rotation.z = -beat;
      o.wings[1].rotation.z = beat;
    }
  }
}

type Bud = { root: Group; sepals: Group[]; petals: Group[]; age: number; size: number };

/**
 * A great bud opening on the ground (Gaïa's Téléportation, the user 06/12 on its mock-up: « OK testons ça »): green
 * outer leaves parting, then paler inner ones unfolding slowly from upright to flat, held open a moment, then sinking
 * away. All green (the user on run 2: « pas des pétales roses. Une plante verte et qui s'ouvre plus progressivement »).
 */
export class Buds {
  private readonly live: Bud[] = [];
  private readonly leaf = new SphereGeometry(1, 10, 8).scale(0.3, 0.5, 0.05).translate(0, 0.5, 0);
  private readonly green = new MeshStandardMaterial({ color: 0x3f7a2a, roughness: 0.8, side: DoubleSide });
  private readonly pale = new MeshStandardMaterial({ color: 0x6aa63a, roughness: 0.7, emissive: 0x0c1a06, side: DoubleSide });

  constructor(private readonly ground: Scene) {}

  /** A bud at `at` (ground), `size` its height closed (world units). */
  add(at: Vector3, size: number): void {
    const root = new Group();
    root.position.copy(at);
    const ring = (n: number, mat: MeshStandardMaterial, h: number, turn: number) =>
      Array.from({ length: n }, (_, i) => {
        const hinge = new Group();
        hinge.rotation.y = (i / n) * 6.2832 + turn;
        const tip = new Group();
        const m = new Mesh(this.leaf, mat);
        m.scale.set(h * 1.25, h, h);
        m.position.z = 0.12 * size;
        m.castShadow = true;
        m.userData.noPick = true;
        tip.add(m);
        hinge.add(tip);
        root.add(hinge);
        return tip;
      });
    const sepals = ring(6, this.green, size * 0.75, 0);
    const petals = ring(7, this.pale, size, 0.4);
    this.ground.add(root);
    this.live.push({ root, sepals, petals, age: 0, size });
  }

  step(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const b = this.live[i];
      b.age += dt;
      if (b.age >= 5) {
        b.root.removeFromParent();
        this.live.splice(i, 1);
        continue;
      }
      // Up out of the ground closed (0.8 s), the outer leaves part, the inner ones unfold (to 2.9 s), held, then it sinks.
      const rise = MathUtils.smoothstep(b.age, 0, 0.8);
      const away = MathUtils.smoothstep(b.age, 4, 5);
      b.root.scale.setScalar(Math.max(0.001, rise * (1 - away)));
      for (const s of b.sepals) s.rotation.x = 0.1 + 1.35 * MathUtils.smoothstep(b.age, 0.7, 2.1);
      for (const p of b.petals) p.rotation.x = 0.06 + 1.15 * MathUtils.smoothstep(b.age, 1, 2.9);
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
    this.mesh.instanceMatrix.needsUpdate = true;
    this.n = 0;
  }
}
