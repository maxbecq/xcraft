import { AdditiveBlending, DoubleSide, MathUtils, Mesh, NormalBlending, PlaneGeometry, type Scene, ShaderMaterial, SphereGeometry, Vector3 } from 'three';

/**
 * Hadès's Rayon de mort redrawn after the user's reference (19/12: « Je pense au rayon noir-violet vertical de la
 * vidéo », « Je pense au rayon de la mort d'Hadès », xcraft-revues/effets/sorts/rayon-mort-1912/): a narrow column of
 * even width, its heart dark (night blue to black), its edges melting into a half-clear indigo-violet haze like smoke,
 * a bright blue-cyan filament wavering and flickering down its middle like electricity; where it strikes, a black-violet
 * whirl on the ground, then a bluish shock sphere spreading. Each beam two quads turned round its axis to face the
 * camera (the dark body covers what is behind it, the filament adds its light), the whirl a quad on the ground, the
 * sphere a thin shell. Added to the ground scene, as the gods' other marks (godfx.ts). Render only.
 */

const BEAM_VERT = /* glsl */ `uniform vec3 uA; uniform vec3 uB; uniform float uW;
varying vec2 vUv;
varying float vLen;
void main() {
  // the quad's x across (-1..1), y along (0 at uA, 1 at uB); turned round the axis to face the camera
  vec3 axis = uB - uA;
  vec3 p = uA + axis * position.y;
  vec3 toEye = normalize(cameraPosition - p);
  vec3 side = normalize(cross(axis, toEye));
  p += side * position.x * uW;
  vUv = vec2(position.x, position.y);
  vLen = length(axis);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const NOISE = /* glsl */ `
float dH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float dN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(dH(i), dH(i + vec2(1, 0)), f.x), mix(dH(i + vec2(0, 1)), dH(i + vec2(1, 1)), f.x), f.y); }
float dF(vec2 p) { return 0.55 * dN(p) + 0.3 * dN(p * 2.2 + 5.3) + 0.15 * dN(p * 4.7 + 9.1); }
`;

/** The dark body and its smoky haze: night blue to black at the heart, indigo-violet smoke at the edges, rolling along it. */
const BODY_FRAG = /* glsl */ `uniform float uK; uniform float uT; uniform float uFront; uniform float uSeed;
varying vec2 vUv;
varying float vLen;
${NOISE}
void main() {
  // drawn from uA as far as its front has come
  if (vUv.y > uFront) discard;
  float a = abs(vUv.x);
  float along = vUv.y * vLen;
  // the haze's edge eaten by smoke rolling down the column
  float smoke = dF(vec2(vUv.x * 2.6 + uSeed, along * 1.4 - uT * 3.2));
  float edge = 1.0 - smoothstep(0.35, 1.0, a + 0.35 * (smoke - 0.5));
  float core = 1.0 - smoothstep(0.12, 0.42, a);
  vec3 c = mix(vec3(0.24, 0.1, 0.42), vec3(0.06, 0.05, 0.2), core);
  c = mix(c, vec3(0.005, 0.005, 0.02), core * 0.8);
  float alpha = (core * 0.92 + edge * (0.35 + 0.35 * smoke) * (1.0 - core)) * uK;
  // its two ends soft
  alpha *= smoothstep(0.0, 0.04, vUv.y) * smoothstep(0.0, 0.03, uFront - vUv.y + 0.01);
  if (alpha <= 0.003) discard;
  gl_FragColor = vec4(c, alpha);
}`;

/** The filament: a thin blue-cyan line wavering down the middle, flickering, a faint glow round it; two thinner threads at the edges of the core. */
const FILAMENT_FRAG = /* glsl */ `uniform float uK; uniform float uT; uniform float uFront; uniform float uSeed;
varying vec2 vUv;
varying float vLen;
${NOISE}
void main() {
  if (vUv.y > uFront) discard;
  float along = vUv.y * vLen;
  float x0 = 0.13 * sin(along * 2.3 - uT * 17.0 + uSeed) + 0.16 * (dN(vec2(along * 3.0 - uT * 26.0, uSeed)) - 0.5);
  float d = vUv.x - x0;
  float flick = 0.55 + 0.45 * dN(vec2(uT * 38.0, along * 0.7 + uSeed));
  float line = exp(-d * d * 900.0) * 1.3 + exp(-d * d * 70.0) * 0.28;
  // the core's edges lit a little, as the reference's
  float rims = exp(-pow(abs(vUv.x) - 0.3, 2.0) * 600.0) * 0.18 * (0.5 + 0.5 * dN(vec2(along * 2.0 - uT * 9.0, 3.0)));
  vec3 c = mix(vec3(0.15, 0.45, 1.0), vec3(0.75, 0.95, 1.0), exp(-d * d * 2500.0));
  float k = (line * flick + rims) * uK * smoothstep(0.0, 0.04, vUv.y) * smoothstep(0.0, 0.03, uFront - vUv.y + 0.01);
  if (k <= 0.003) discard;
  gl_FragColor = vec4(c * k, 1.0);
}`;

const FLAT_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** The whirl on the ground: black-violet arms turning in to its middle, a violet fringe, covering the ground. */
const WHIRL_FRAG = /* glsl */ `uniform float uK; uniform float uT; uniform float uP; uniform float uSeed;
varying vec2 vUv;
${NOISE}
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  float ang = atan(vUv.y, vUv.x);
  float arms = 0.5 + 0.5 * sin(ang * 3.0 + r * 9.0 - uT * 7.0 + uSeed);
  float smoke = dF(vec2(ang * 1.6 + uT * 1.5, r * 4.0 - uT * 2.0 + uSeed));
  float body = smoothstep(1.0, 0.45, r + 0.3 * (smoke - 0.5)) * (0.45 + 0.55 * arms);
  vec3 c = mix(vec3(0.3, 0.12, 0.5), vec3(0.02, 0.01, 0.05), smoothstep(0.75, 0.2, r) * arms);
  float alpha = body * uK * (0.55 + 0.4 * smoke);
  if (alpha <= 0.003) discard;
  gl_FragColor = vec4(c, alpha);
}`;

/** The shock sphere: a thin bluish shell, lit at its rim, spreading and thinning out. */
const SHELL_VERT = /* glsl */ `varying float vRim; void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vec3 n = normalize(mat3(modelMatrix) * normal);
  vRim = 1.0 - abs(dot(n, normalize(cameraPosition - w.xyz)));
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const SHELL_FRAG = /* glsl */ `uniform float uK; varying float vRim;
void main() {
  float k = pow(vRim, 3.0) * uK;
  if (k <= 0.003) discard;
  gl_FragColor = vec4(vec3(0.35, 0.6, 1.0) * k, 1.0);
}`;

type Beam = { body: Mesh; line: Mesh; age: number; life: number; reach: number };
type Mark = { mesh: Mesh; age: number; life: number; size: number; kind: 'whirl' | 'shell' };

const QUAD = new PlaneGeometry(2, 1, 1, 1).translate(0, 0.5, 0);
const FLAT = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const SHELL = new SphereGeometry(1, 32, 16);

export class DeathBeams {
  private readonly beams: Beam[] = [];
  private readonly marks: Mark[] = [];

  constructor(private readonly ground: Scene) {}

  /** A beam from `a` to `b`, `width` across its haze, drawn from `a` over `reach` s, lingering `life` s. */
  beam(a: Vector3, b: Vector3, width: number, life: number, reach: number): void {
    const uni = { uA: { value: a.clone() }, uB: { value: b.clone() }, uW: { value: width / 2 }, uK: { value: 0 }, uT: { value: Math.random() * 10 }, uFront: { value: 0 }, uSeed: { value: Math.random() * 30 } };
    const make = (frag: string, additive: boolean) => {
      const m = new Mesh(
        QUAD,
        new ShaderMaterial({ vertexShader: BEAM_VERT, fragmentShader: frag, uniforms: uni, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false, blending: additive ? AdditiveBlending : NormalBlending }),
      );
      m.frustumCulled = false;
      m.renderOrder = additive ? 4 : 3;
      m.userData.noPick = true;
      this.ground.add(m);
      return m;
    };
    this.beams.push({ body: make(BODY_FRAG, false), line: make(FILAMENT_FRAG, true), age: 0, life, reach });
  }

  /** Where it strikes: the black-violet whirl on the ground at `foot`, `size` across. */
  whirl(foot: Vector3, size: number, life: number): void {
    const m = new Mesh(FLAT, new ShaderMaterial({ vertexShader: FLAT_VERT, fragmentShader: WHIRL_FRAG, uniforms: { uK: { value: 0 }, uT: { value: 0 }, uP: { value: 0 }, uSeed: { value: Math.random() * 6 } }, transparent: true, depthWrite: false, toneMapped: false }));
    m.position.copy(foot);
    m.scale.setScalar(size);
    m.renderOrder = 2;
    m.userData.noPick = true;
    this.ground.add(m);
    this.marks.push({ mesh: m, age: 0, life, size, kind: 'whirl' });
  }

  /** Then the bluish shock sphere round `at`, spreading to `size` across. */
  shell(at: Vector3, size: number, life: number): void {
    const m = new Mesh(SHELL, new ShaderMaterial({ vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG, uniforms: { uK: { value: 0 } }, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false }));
    m.position.copy(at);
    m.scale.setScalar(0.01);
    m.renderOrder = 4;
    m.userData.noPick = true;
    this.ground.add(m);
    this.marks.push({ mesh: m, age: 0, life, size, kind: 'shell' });
  }

  step(dt: number): void {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.age += dt;
      const u = (b.body.material as ShaderMaterial).uniforms;
      if (b.age >= b.life) {
        for (const m of [b.body, b.line]) m.removeFromParent(), (m.material as ShaderMaterial).dispose();
        this.beams.splice(i, 1);
        continue;
      }
      u.uT.value += dt;
      u.uFront.value = Math.min(1.02, b.age / b.reach);
      // in at once, narrowing a little and thinning out over its last third
      const out = MathUtils.smoothstep(b.age, b.life * 0.6, b.life);
      u.uK.value = MathUtils.smoothstep(b.age, 0, 0.05) * (1 - out);
      u.uW.value *= 1 - dt * 0.4 * out;
    }
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i];
      m.age += dt;
      const u = (m.mesh.material as ShaderMaterial).uniforms;
      if (m.age >= m.life) {
        m.mesh.removeFromParent();
        (m.mesh.material as ShaderMaterial).dispose();
        this.marks.splice(i, 1);
        continue;
      }
      const p = m.age / m.life;
      if (m.kind === 'whirl') {
        u.uT.value += dt;
        u.uK.value = MathUtils.smoothstep(p, 0, 0.12) * (1 - MathUtils.smoothstep(p, 0.6, 1));
        m.mesh.scale.setScalar(m.size * (0.6 + 0.4 * MathUtils.smoothstep(p, 0, 0.3)));
      } else {
        m.mesh.scale.setScalar(m.size * 0.5 * (0.15 + 0.85 * Math.sqrt(p)));
        u.uK.value = 0.9 * (1 - p) ** 1.6 * MathUtils.smoothstep(p, 0, 0.08);
      }
    }
  }
}
