import { AdditiveBlending, DoubleSide, MathUtils, Mesh, NormalBlending, PlaneGeometry, type Scene, ShaderMaterial, SphereGeometry, Vector3 } from 'three';

/**
 * Hadès's Rayon de mort after the user's reference (19/12, xcraft-revues/effets/sorts/rayon-mort-1912/: « remplacer
 * notre rayon par celui de la vidéo, en reprenant sa texture et ses couleurs »), from his staff to his foe as before:
 * a flat ribbon always facing the camera, a very thin white heart, electric blue round it, a blue-violet haze going
 * clear fast, no hard edge, a grain streaming along it, its width and glow alive. Where it strikes, a bluish shock
 * shell (the colours' burst and the sparks are Effects.deathBeam's). Added to the ground scene, as the gods' other
 * marks (godfx.ts). Render only.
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

/** Its haze: a deep blue-violet veil round the beam, soft to clear at its edges, flowing along (normal blending, so it
 * reads on light ground too, as the reference's dark halo does on its dark one). */
const BODY_FRAG = /* glsl */ `uniform float uK; uniform float uT; uniform float uFront; uniform float uSeed;
varying vec2 vUv;
varying float vLen;
${NOISE}
void main() {
  if (vUv.y > uFront) discard;
  float along = vUv.y * vLen;
  float a = abs(vUv.x) * (1.0 + 0.12 * sin(along * 1.7 - uT * 9.0 + uSeed));
  float flow = dF(vec2(vUv.x * 1.5 + uSeed, along * 0.9 - uT * 7.0));
  float veil = exp(-a * a * 4.0) * (0.8 + 0.4 * flow);
  // night blue under its light, so that light reads electric blue on any ground; blue-violet out at its edges
  vec3 c = mix(vec3(0.1, 0.06, 0.32), vec3(0.01, 0.03, 0.16), exp(-a * a * 12.0));
  float alpha = min(1.0, veil * 0.95) * uK * smoothstep(0.0, 0.03, vUv.y) * smoothstep(0.0, 0.02, uFront - vUv.y + 0.005);
  if (alpha <= 0.003) discard;
  gl_FragColor = vec4(c, alpha);
}`;

/** Its light, as measured across the reference's (rayon-mort-1912/images): a very thin white heart, electric blue round
 * it, a deeper blue going out fast; a grain streaming along it from Hadès to his foe, its width and glow alive. */
const FILAMENT_FRAG = /* glsl */ `uniform float uK; uniform float uT; uniform float uFront; uniform float uSeed;
varying vec2 vUv;
varying float vLen;
${NOISE}
void main() {
  if (vUv.y > uFront) discard;
  float along = vUv.y * vLen;
  float swell = 1.0 + 0.18 * sin(along * 2.1 - uT * 14.0 + uSeed) + 0.12 * (dN(vec2(along * 1.3 - uT * 11.0, uSeed)) - 0.5);
  float x = vUv.x / swell;
  // the grain flowing down it: long streaks, stretched along, running fast toward the foe
  float flow = dF(vec2(x * 7.0 + uSeed, along * 1.1 - uT * 16.0));
  float flick = 0.8 + 0.2 * dN(vec2(uT * 30.0, uSeed));
  vec3 c = vec3(0.7, 0.9, 1.0) * exp(-x * x * 2500.0) * 1.2
         + vec3(0.05, 0.42, 1.0) * exp(-x * x * 90.0) * (0.7 + 0.6 * flow)
         + vec3(0.0, 0.14, 0.6) * exp(-x * x * 18.0) * (0.3 + 0.4 * flow);
  float k = uK * flick * smoothstep(0.0, 0.03, vUv.y) * smoothstep(0.0, 0.02, uFront - vUv.y + 0.005);
  c *= k;
  if (max(c.r, max(c.g, c.b)) <= 0.003) discard;
  gl_FragColor = vec4(c, 1.0);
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

/** A comet's dark-green body under its light (normal blending, so its green reads on light ground): between its tail
 * and its head, fuller at the head. */
const COMET_BODY = /* glsl */ `uniform float uK; uniform float uT; uniform float uFront; uniform float uBack; uniform float uSeed;
varying vec2 vUv;
varying float vLen;
${NOISE}
void main() {
  float y = vUv.y;
  if (y > uFront || y < uBack) discard;
  float span = max(uFront - uBack, 0.001);
  float h = (y - uBack) / span; // 0 at its tail, 1 at its head
  float a = abs(vUv.x) / (0.35 + 0.65 * h);
  float fray = dF(vec2(vUv.x * 4.0 + uSeed, y * vLen * 2.5 - uT * 6.0));
  float body = exp(-a * a * 4.0) * smoothstep(0.0, 0.35, h + 0.25 * (fray - 0.5));
  float alpha = body * 0.7 * uK;
  if (alpha <= 0.003) discard;
  gl_FragColor = vec4(mix(vec3(0.0, 0.22, 0.12), vec3(0.0, 0.4, 0.2), h), alpha);
}`;

/** Its light: emerald to vivid mint, a bright head, its tail fraying into grains toward Gaïa. */
const COMET_LIGHT = /* glsl */ `uniform float uK; uniform float uT; uniform float uFront; uniform float uBack; uniform float uSeed;
varying vec2 vUv;
varying float vLen;
${NOISE}
void main() {
  float y = vUv.y;
  if (y > uFront || y < uBack) discard;
  float span = max(uFront - uBack, 0.001);
  float h = (y - uBack) / span;
  float a = abs(vUv.x) / (0.3 + 0.7 * h);
  float along = y * vLen;
  float grain = dH(floor(vec2(vUv.x * 18.0, along * 14.0 - uT * 20.0)) + uSeed);
  // solid near its head, in grains further back
  float solid = smoothstep(0.25, 0.8, h);
  float fray = mix(step(0.78 - 0.5 * h, grain), 1.0, solid);
  float head = exp(-pow((uFront - y) * vLen, 2.0) * 6.0);
  vec3 c = vec3(0.05, 0.9, 0.35) * exp(-a * a * 4.5) * (0.6 + 0.9 * h)
         + vec3(0.3, 1.0, 0.55) * exp(-a * a * 30.0) * (0.25 + 0.7 * h)
         + vec3(0.6, 1.0, 0.75) * head * exp(-a * a * 8.0) * 1.1;
  c *= fray * uK;
  if (max(c.r, max(c.g, c.b)) <= 0.003) discard;
  gl_FragColor = vec4(c, 1.0);
}`;

type Comet = { body: Mesh; light: Mesh; age: number; flight: number; life: number };

type Beam = { body: Mesh; line: Mesh; age: number; life: number; reach: number; from?: () => Vector3 | undefined };
type Mark = { mesh: Mesh; age: number; life: number; size: number };

const QUAD = new PlaneGeometry(2, 1, 1, 1).translate(0, 0.5, 0);
const SHELL = new SphereGeometry(1, 32, 16);

export class DeathBeams {
  private readonly beams: Beam[] = [];
  private readonly marks: Mark[] = [];
  private readonly comets: Comet[] = [];

  constructor(private readonly ground: Scene) {}

  /** A beam from `a` to `b`, `width` across its haze, drawn from `a` over `reach` s, lingering `life` s. */
  beam(a: Vector3, b: Vector3, width: number, life: number, reach: number, from?: () => Vector3 | undefined): void {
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
    this.beams.push({ body: make(BODY_FRAG, false), line: make(FILAMENT_FRAG, true), age: 0, life, reach, from });
  }

  /** A comet from `a` to `b` (Gaïa's Transfusion), `width` across: its head gets there in `flight` s, its tail following
   * from `a` on and gone by `life` s. */
  comet(a: Vector3, b: Vector3, width: number, flight: number, life: number): void {
    const uni = { uA: { value: a.clone() }, uB: { value: b.clone() }, uW: { value: width / 2 }, uK: { value: 1 }, uT: { value: 0 }, uFront: { value: 0 }, uBack: { value: 0 }, uSeed: { value: Math.random() * 30 } };
    const make = (frag: string, additive: boolean) => {
      const m = new Mesh(QUAD, new ShaderMaterial({ vertexShader: BEAM_VERT, fragmentShader: frag, uniforms: uni, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false, blending: additive ? AdditiveBlending : NormalBlending }));
      m.frustumCulled = false;
      m.renderOrder = additive ? 4 : 3;
      m.userData.noPick = true;
      this.ground.add(m);
      return m;
    };
    this.comets.push({ body: make(COMET_BODY, false), light: make(COMET_LIGHT, true), age: 0, flight, life });
  }

  /** The bluish shock sphere round `at`, spreading to `size` across. */
  shell(at: Vector3, size: number, life: number): void {
    const m = new Mesh(SHELL, new ShaderMaterial({ vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG, uniforms: { uK: { value: 0 } }, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false }));
    m.position.copy(at);
    m.scale.setScalar(0.01);
    m.renderOrder = 4;
    m.userData.noPick = true;
    this.ground.add(m);
    this.marks.push({ mesh: m, age: 0, life, size });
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
      // its start held on the staff's head as Hadès moves
      const at = b.from?.();
      if (at) u.uA.value.copy(at);
      u.uFront.value = Math.min(1.02, b.age / b.reach);
      // in at once, narrowing a little and thinning out over its last third
      const out = MathUtils.smoothstep(b.age, b.life * 0.6, b.life);
      u.uK.value = MathUtils.smoothstep(b.age, 0, 0.05) * (1 - out);
      u.uW.value *= 1 - dt * 1.2 * out;
    }
    for (let i = this.comets.length - 1; i >= 0; i--) {
      const c = this.comets[i];
      c.age += dt;
      if (c.age >= c.life) {
        for (const m of [c.body, c.light]) m.removeFromParent(), (m.material as ShaderMaterial).dispose();
        this.comets.splice(i, 1);
        continue;
      }
      const u = (c.body.material as ShaderMaterial).uniforms;
      u.uT.value += dt;
      u.uFront.value = Math.min(1, c.age / c.flight);
      // its tail leaves Gaïa a beat after it, then catches up with its head where it has struck
      u.uBack.value = MathUtils.smoothstep(c.age, c.flight * 0.45, c.life);
      u.uK.value = 1 - MathUtils.smoothstep(c.age, c.life * 0.75, c.life);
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
      m.mesh.scale.setScalar(m.size * 0.5 * (0.15 + 0.85 * Math.sqrt(p)));
      u.uK.value = 0.9 * (1 - p) ** 1.6 * MathUtils.smoothstep(p, 0, 0.08);
    }
  }
}
