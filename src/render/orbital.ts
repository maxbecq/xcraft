import { CustomBlending, DoubleSide, DstColorFactor, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, RingGeometry, type Scene, ShaderMaterial, Vector3 } from 'three';
import { BEAM_VERT, NOISE, QUAD } from './deathbeam';

/**
 * The Canon orbital (backlog 719, the user 29/12 on three boards: « plutôt A : un rayon unique, mais moins
 * "flamboyant" »). Aimed: the very zone it will strike under a faint veil, a sharp cyan rim, bands of light
 * turning in it ever faster, a thread of light down from the sky. Fired: a single narrow beam from above the screen, a
 * thin white heart, blue matter streaming down it, its light on the ground; no white burst over the bodies. Then the
 * sand burnt, its cyan cracks cooling. Rendering only.
 */

/** Across (tiles, from the axis) its white heart, blue sheath and halo; its dark flanks; its grains of sand. The « sobre » strength, chosen by the user on a still (29/12). */
export const FORCE = { heart: 0.05, sheath: 0.17, halo: 0.5, flank: 0.55, grains: 34 };

/** How high the beam starts (tiles): above the screen's top at every usual zoom, as the Relais's own ray. */
const SKY = 40;
/** The beam's drop onto its target, over the last moments of the aim (s): it lands as the damage does. */
const DROP = 0.1;
/** How long it holds, then thins away (s). */
const HOLD = 0.5;
const FADE = 0.4;
/** The burnt sand: fading from, gone at (s). */
const BURN = [6, 9];
/** The ground its light reaches, in the zone's radius. */
const REACH = 2.2;

const BEAM_FRAG = /* glsl */ `uniform float uK; uniform float uT; uniform float uFront; uniform float uSeed; uniform float uW;
uniform float uHeart; uniform float uSheath; uniform float uHalo; uniform float uFlank; uniform float uBend; uniform float uThin; uniform float uCyan;
varying vec2 vUv;
varying float vLen;
${NOISE}
void main() {
  if (vUv.y > uFront) discard;
  float h = (1.0 - vUv.y) * vLen; // over the ground; its matter runs down: h + speed × time
  float sway = 0.55 * (dN(vec2(h * 0.35 + uT * 3.0, uSeed)) - 0.5) + 0.3 * (dN(vec2(h * 1.1 + uT * 8.0, uSeed + 7.0)) - 0.5) + 0.15 * (dN(vec2(h * 3.1 + uT * 17.0, uSeed + 13.0)) - 0.5);
  float swell = (0.78 + 0.34 * dN(vec2(h * 0.8 + uT * 9.0, uSeed + 4.0)) + 0.14 * dN(vec2(h * 2.9 + uT * 21.0, uSeed + 8.0))) * uThin;
  float foot = 1.0 + 0.7 * exp(-h * 3.5); // spreading a little where it bites the ground
  float x = (vUv.x * uW - sway * uBend * smoothstep(0.0, 1.2, h)) / (swell * foot);
  float a = abs(x);
  float flow = 0.6 * dF(vec2(x * 5.0 + uSeed, h * 0.55 + uT * 13.0)) + 0.4 * dF(vec2(x * 11.0 + uSeed + 4.0, h * 1.4 + uT * 25.0));
  float tear = dF(vec2(x * 2.4 + uSeed, h * 0.9 + uT * 10.0));
  float breaks = smoothstep(0.12, 0.4, dN(vec2(h * 1.1 + uT * 14.0, uSeed + 9.0)));
  float heart = exp(-pow(a / uHeart, 2.0)) * (0.6 + 0.4 * breaks);
  float sheath = exp(-pow(a / uSheath, 2.0)) * (0.15 + 1.5 * flow * flow);
  float halo = exp(-pow(a / uHalo, 2.0));
  // thin or dying, it turns to plain cyan: a faint white or deep blue over orange sand reads lilac
  vec3 c = vec3(mix(0.72, 0.1, uCyan), 0.93, 1.0) * heart * 1.05 + mix(vec3(0.0, 0.24, 0.92), vec3(0.0, 0.5, 0.7), uCyan) * sheath * 1.15 + vec3(0.0, 0.12, 0.18) * halo * 0.3 * (0.4 + 1.2 * flow);
  // night blue flanks, torn, so its blue holds on light sand
  float bed = exp(-pow(max(a - uSheath * (0.8 + 2.0 * (tear - 0.3)), 0.0) / (uSheath * 0.95), 2.0)) * uFlank * (0.85 + 0.7 * flow);
  float ends = smoothstep(0.0, 0.35, vUv.y) * smoothstep(-0.02, 0.1 + 0.7 * max(abs(vUv.x * uW) - uHeart * 2.0, 0.0), h) * smoothstep(0.0, 0.03, uFront - vUv.y + 0.03 * step(0.999, uFront));
  float k = uK * ends;
  // its halo takes the sand's red out before it adds its blue: no pink
  float alpha = min(bed + heart * 0.7 + halo * 0.34 * (0.4 + 1.2 * tear), 0.94) * min(k * (1.7 + uCyan), 1.0);
  c = (c + vec3(0.004, 0.018, 0.07) * bed) * k;
  if (alpha + max(c.r, c.b) <= 0.004) discard;
  gl_FragColor = vec4(c, alpha);
}`;

const GROUND_VERT = /* glsl */ `varying vec2 vP;
void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** The zone on the ground, premultiplied: what it darkens in its alpha, what it lights in its colour. */
const GROUND_FRAG = /* glsl */ `uniform float uAim; uniform float uProg; uniform float uSpin; uniform float uHit; uniform float uLit; uniform float uBurn;
uniform float uR; uniform float uFar; uniform float uSeed; uniform float uT;
varying vec2 vP;
${NOISE}
vec2 cell(vec2 p) { return vec2(dH(p), dH(p + 17.3)); }
// how far from the nearest crack: the borders of irregular plates
float cracks(vec2 p) {
  vec2 n = floor(p), f = fract(p);
  vec2 mg = vec2(0.0), mr = vec2(0.0);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)), r = g + cell(n + g) - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  md = 8.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = mg + vec2(float(i), float(j)), r = g + cell(n + g) - f;
    if (dot(mr - r, mr - r) > 0.00001) md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
  }
  return md;
}
void main() {
  float r = length(vP), ang = atan(vP.y, vP.x);
  vec3 c = vec3(0.0);
  float alpha = 0.0;
  if (uAim > 0.0) {
    float in1 = smoothstep(uR, uR - 0.05, r);
    float mist = dF(vec2(ang * 1.2 + uSpin * 0.6, r * 1.6 - uT * 0.5) + uSeed);
    // a faint veil (the user, 29/12: « le cercle d'attente sombre au sol manque de discrétion »)
    float dark = 0.25 * in1 * (0.66 + 0.22 * mist + 0.12 * smoothstep(0.4 * uR, uR, r));
    float rim = smoothstep(uR, uR - 0.02, r) * smoothstep(uR - 0.06, uR - 0.035, r);
    float glow = in1 * exp(-(uR - r) * 6.5);
    vec3 l = vec3(0.0, 0.6, 0.8) * rim * (0.8 + 0.4 * uProg) + vec3(0.0, 0.0325, 0.06) * glow * (0.35 + 0.5 * uProg);
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      float at = uR * (0.84 - 0.2 * fi) + 0.05 * sin(ang * 2.0 + fi * 2.0 + uSpin * 0.4);
      float run = fract((ang - uSpin * (1.0 + 0.22 * fi)) / 6.28318 + fi * 0.37);
      float tail = pow(run, 3.5) * smoothstep(1.0, 0.985, run);
      float wide = mix(0.012, 0.045, run);
      l += vec3(0.0, 0.4, 0.66) * exp(-pow((r - at) / wide, 2.0)) * tail * (0.55 + 0.6 * uProg);
      l += vec3(0.0, 0.06, 0.25) * exp(-pow((r - at) / 0.13, 2.0)) * tail * 0.5;
    }
    c += l * uAim;
    c += vec3(0.0, 0.018, 0.034) * dark * uAim;
    alpha = dark * uAim;
  }
  if (uHit >= 0.0) {
    float torn = dF(vec2(cos(ang), sin(ang)) * 2.3 + uSeed);
    float grain = dF(vP * 3.1 + uSeed);
    // burnt out from its foot to the zone's edge in a quarter of a second
    float open = 1.0 - exp(-uHit * 11.0);
    float edge = uR * open * (0.74 + 0.26 * torn);
    float burnt = smoothstep(edge, edge - 0.55 * uR * (0.35 + 0.65 * grain), r) * uBurn;
    float net = cracks(vP * 1.55 + uSeed + 0.18 * vec2(dN(vP * 5.0), dN(vP * 5.0 + 9.0)));
    float some = smoothstep(0.15, 0.55, dF(vP * 1.3 + uSeed + 3.0) + 0.45 * (1.0 - r / uR));
    float inside = smoothstep(edge * 0.96, edge * 0.5, r) * some;
    float line = smoothstep(0.045, 0.008, net) * inside;
    float cool = exp(-uHit * 0.85 * (0.7 + 0.9 * r / uR)); // cooling from the edge in
    float black = burnt * (0.74 + 0.3 * grain) + line * 0.25 * uBurn;
    c += (mix(vec3(0.0, 0.05, 0.4), vec3(0.08, 0.6, 0.95), cool) * line * 1.1 + vec3(0.0, 0.07, 0.28) * exp(-net * 11.0) * inside * 0.6) * cool * (0.8 + 0.25 * dN(vec2(uT * 2.5, net * 6.0 + r * 3.0)));
    alpha = max(alpha, min(black, 0.9));
    // under its light the sand loses its red: lit blue, not pink
    alpha += (1.0 - alpha) * 0.72 * min(uLit, 1.0) * exp(-pow(r / uR, 2.0) * 0.9) * smoothstep(uFar, uFar * 0.6, r);
  }
  c += (vec3(0.2, 0.6, 1.0) * exp(-r * r * 30.0) * 0.8 + vec3(0.0, 0.1, 0.45) * exp(-r * r * 3.0) * 0.5 + vec3(0.0, 0.08, 0.18) * exp(-pow(r / uR, 2.0) * 0.9) * smoothstep(uFar, uFar * 0.6, r)) * uLit;
  if (alpha + max(c.r, c.b) <= 0.004) discard;
  gl_FragColor = vec4(c, min(alpha, 0.95));
}`;

/** The light it casts: the ground times 1 + this, its texture kept; mostly blue, of which sand has little. */
const LIGHT_FRAG = /* glsl */ `uniform float uLit; uniform float uR; uniform float uFar;
varying vec2 vP;
void main() {
  float r = length(vP) / uFar;
  float k = pow(max(1.0 - r, 0.0), 2.5) * uLit;
  if (k <= 0.003) discard;
  gl_FragColor = vec4(vec3(0.0, 1.2, 4.0) * k, 1.0);
}`;

/** Its shock wave (the user, 29/12: « comme l'onde de choc au sol d'une explosion atomique »): how far it runs and how
 * high it stands, in the zone's radius; how fast it slows (1/s); fading from, gone at (s). */
export const WAVE = { reach: 1.32, high: 0.11, slow: 3.9, fade: [0.5, 1.5] };
/** Where its front is `t` s after the strike, in the zone's radius. */
export const waveFront = (t: number): number => WAVE.reach * (1 - Math.exp(-t * WAVE.slow));

// a low rolling wall racing out over the ground: a true swell of the mesh, steep ahead, long behind
const WAVE_HEAD = /* glsl */ `uniform float uHit; uniform float uFront; uniform float uFade; uniform float uR; uniform float uSeed;
${NOISE}
// 0 at the front, 1 a wave's length behind it, under 0 ahead
float behind(vec2 p) {
  vec2 d = normalize(p + 0.0001);
  float torn = 0.05 * (dN(d * 3.0 + uSeed) - 0.5) + 0.05 * (dN(d * 8.0 + uSeed + uHit * 2.0) - 0.5);
  return (uFront * (1.0 + torn) - length(p) / uR) / (0.14 + 0.26 * min(uFront, 1.0));
}`;
const WAVE_VERT = /* glsl */ `${WAVE_HEAD}
varying vec2 vP;
varying float vUp;
void main() {
  vP = position.xz;
  float x = behind(vP);
  vUp = x < 0.18 ? smoothstep(-0.12, 0.18, x) : exp(-pow((x - 0.18) * 2.1, 2.0));
  float lump = 0.55 + 0.75 * dF(normalize(vP + 0.0001) * 6.0 + uSeed - uHit * 1.5);
  vec3 p = position;
  p.y += vUp * lump * ${WAVE.high.toFixed(3)} * uR * min(uFront, 1.0) * (0.35 + 0.65 * uFade);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const WAVE_FRAG = /* glsl */ `${WAVE_HEAD}
varying vec2 vP;
varying float vUp;
void main() {
  float x = behind(vP);
  if (uHit < 0.0 || x < -0.15) discard;
  float r = length(vP) / uR;
  vec2 d = normalize(vP + 0.0001);
  // a thin hot edge biting the air; the sand it lifts, rolling behind in billows it lights blue; then streaks blown out from the foot
  vec2 q = vec2(uSeed) + d * (r * 8.0 - uHit * 4.0) + d.yx * vec2(3.0, -3.0);
  float roll = dF(q * 1.3 + dF(q * 2.1 + uHit * 2.0) * 1.4);
  float streak = dF(d * 26.0 + vec2(uSeed + 5.0, r * 1.4 - uHit * 2.0));
  float lip = smoothstep(-0.05, 0.0, x) * smoothstep(0.17, 0.01, x) * (0.75 + 0.5 * dN(d * 15.0 + uSeed + uHit * 4.0));
  float wall = smoothstep(-0.02, 0.12 + 0.5 * (1.0 - uFade), x) * smoothstep(0.95, 0.25, x) * smoothstep(0.16, 0.46, roll + 0.3 * vUp);
  float tail = smoothstep(0.1, 0.5, x) * smoothstep(2.8, 0.4, x) * smoothstep(0.42, 0.85, streak);
  float flash = exp(-uHit * 13.0) * smoothstep(0.0, 0.1, x);
  float hot = min(uFade * 2.6 - 2.1, 0.42); // the blue goes first, from behind, the sand settles after
  float a = max(max(lip * smoothstep(-0.25, 0.1, hot), wall), max(tail * 0.6, flash)) * smoothstep(0.0, 0.45, uFade * 1.45 - 0.55 + 0.55 * roll);
  if (a < 0.01) discard;
  vec3 sand = mix(vec3(0.1, 0.05, 0.02), vec3(0.47, 0.265, 0.105), smoothstep(0.28, 0.72, roll + 0.25 * (vUp - 0.5)));
  float heat = 1.1 * lip * (1.25 - 0.55 * min(uFront, 1.2)) + wall * (0.1 + 0.95 * roll) * exp(-max(x, 0.0) * 0.9) + 1.4 * flash;
  vec3 c = mix(vec3(0.0, 0.05, 0.22), vec3(0.0, 0.2, 0.7), smoothstep(0.08, 0.35, heat));
  c = mix(c, vec3(0.02, 0.55, 1.05), smoothstep(0.32, 0.65, heat));
  c = mix(c, vec3(0.7, 1.15, 1.25), smoothstep(0.75, 1.15, heat));
  // dark where one turns into the other: blue mixed with sand reads lilac
  float lit = max(flash, smoothstep(-0.16, 0.16, hot - x + 0.9 * (roll - 0.5) + 0.5 * (streak - 0.5)));
  c = mix(sand + vec3(0.0, 0.03, 0.1) * uFade * exp(-uHit * 2.0), c, lit) * (1.0 - 2.0 * lit * (1.0 - lit));
  gl_FragColor = vec4(c * a, a * 0.94);
}`;
// its light on all that stands round it, bodies included
const CAST_FRAG = /* glsl */ `uniform float uHit;
varying vec2 vUv;
void main() {
  if (uHit < 0.0) discard;
  float k = pow(max(1.0 - length(vec2(vUv.x, vUv.y * 2.0 - 1.0)), 0.0), 1.6) * exp(-uHit * 5.0);
  gl_FragColor = vec4(vec3(0.0, 0.55, 1.2) * k, 1.0);
}`;

type Strike = { key: unknown; at: Vector3; meshes: Mesh[]; u: Record<string, { value: number }>; wave: Record<string, { value: number }>; beam: Record<string, { value: number }>; thread: Record<string, { value: number }>; age: number; hit: number; left: number; kept: boolean };

export class Orbitals {
  private readonly live: Strike[] = [];

  constructor(private readonly scene: Scene, private readonly height: (x: number, z: number) => number, private readonly bumps: (x: number, z: number) => number = () => 0) {}

  private make(key: unknown, at: Vector3, R: number): Strike {
    const F = FORCE;
    const seed = Math.random() * 30;
    const far = R * REACH;
    // laid on the relief and the ground's small bumps, point by point: under one, its rim was cut (moon, ice)
    const geo = new PlaneGeometry(far * 2, far * 2, 44, 44).rotateX(-Math.PI / 2);
    const p = geo.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setY(i, this.height(at.x + p.getX(i), at.z + p.getZ(i)) + this.bumps(at.x + p.getX(i), at.z + p.getZ(i)) - at.y + 0.04);
    const ring = new RingGeometry(0.02, R * WAVE.reach * 1.15, 96, 48).rotateX(-Math.PI / 2);
    const q = ring.getAttribute('position');
    for (let i = 0; i < q.count; i++) q.setY(i, this.height(at.x + q.getX(i), at.z + q.getZ(i)) - at.y + 0.05);
    const u = { uAim: { value: 0 }, uProg: { value: 0 }, uSpin: { value: 0 }, uHit: { value: -1 }, uLit: { value: 0 }, uBurn: { value: 1 }, uR: { value: R }, uFar: { value: far }, uSeed: { value: seed }, uT: { value: 0 } };
    const line = (heart: number, sheath: number, halo: number, flank: number, bend: number) => ({
      uA: { value: at.clone().setY(at.y + SKY) }, uB: { value: at.clone() }, uW: { value: halo * 2.4 }, uK: { value: 0 }, uT: u.uT, uFront: { value: 1 }, uSeed: { value: seed },
      uHeart: { value: heart }, uSheath: { value: sheath }, uHalo: { value: halo }, uFlank: { value: flank }, uBend: { value: bend }, uThin: { value: 1 }, uCyan: { value: 0 },
    });
    const wave = { uHit: u.uHit, uR: u.uR, uSeed: u.uSeed, uFront: { value: 0 }, uFade: { value: 1 } };
    const beam = line(F.heart, F.sheath, F.halo, F.flank, 0.16);
    const thread = line(0.016, 0.055, 0.13, 0.2, 0.3);
    thread.uCyan.value = 0.8;
    // one draw each: the dark in the alpha, the light in the colour (premultiplied)
    const mat = (vertexShader: string, fragmentShader: string, uniforms: object) => new ShaderMaterial({ vertexShader, fragmentShader, uniforms: uniforms as ShaderMaterial['uniforms'], transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
    const cast = mat(BEAM_VERT, CAST_FRAG, { uA: { value: at.clone().setY(at.y + R * 1.4) }, uB: { value: at.clone().setY(at.y - R * 1.4) }, uW: { value: R * 1.4 }, uHit: u.uHit });
    cast.depthTest = false;
    const light = mat(GROUND_VERT, LIGHT_FRAG, u);
    const zone = mat(GROUND_VERT, GROUND_FRAG, u);
    Object.assign(zone, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    for (const m of [light, cast]) [m.blendSrc, m.blendDst] = [DstColorFactor, OneFactor];
    const meshes = [new Mesh(geo, light), new Mesh(geo, zone), new Mesh(QUAD, mat(BEAM_VERT, BEAM_FRAG, thread)), new Mesh(QUAD, mat(BEAM_VERT, BEAM_FRAG, beam)), new Mesh(QUAD, cast), new Mesh(ring, mat(WAVE_VERT, WAVE_FRAG, wave))];
    meshes.forEach((m, i) => {
      if (i < 2 || i === 5) m.position.copy(at);
      m.frustumCulled = false;
      m.renderOrder = [-1, 0, 5, 7, 4, 4.5][i]; // over its shock wave the dust it rolls (render/blast.ts, 5), then the beam
      m.userData.noPick = true;
      this.scene.add(m);
    });
    const s: Strike = { key, at: at.clone(), meshes, u, wave, beam: beam as never, thread: thread as never, age: 0, hit: -1, left: Infinity, kept: true };
    this.live.push(s);
    return s;
  }

  /** A shot's meshes, off the scene, for the warm-up to compile their programs (render/prewarm.ts). */
  samples(): Mesh[] {
    const { meshes } = this.make(null, new Vector3(), 1);
    this.live.pop();
    for (const m of meshes) {
      this.scene.remove(m);
      m.geometry = QUAD; // the relief's own is not needed
      m.userData.keep = true;
    }
    return meshes;
  }

  /** A shot on its way this frame: `left` s before it lands of the `whole` wait, over the zone of radius `R` round `at`. */
  aim(key: unknown, at: Vector3, R: number, left: number, whole: number): void {
    const s = this.live.find((o) => o.key === key) ?? this.make(key, at, R);
    s.kept = true;
    s.left = left;
    s.u.uProg.value = Math.min(1, Math.max(0, 1 - left / whole));
  }

  /** It lands. */
  land(at: Vector3, R: number): void {
    const s = this.live.find((o) => o.hit < 0 && Math.hypot(o.at.x - at.x, o.at.z - at.z) < 0.05) ?? this.make(null, at, R);
    s.key = null;
    s.hit = 0;
  }

  step(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const s = this.live[i];
      const { u, beam, thread } = s;
      s.age += dt;
      u.uT.value += dt;
      if (s.hit < 0) {
        const p = u.uProg.value;
        // its order gone with no shot seen (landed out of sight): it fades where it is
        u.uAim.value = Math.min(1, Math.max(0, u.uAim.value + (s.kept ? dt / 0.35 : -dt / 0.2)));
        u.uSpin.value += dt * (1.1 + 5 * p * p);
        thread.uK.value = u.uAim.value * (0.55 + 0.45 * p);
        beam.uK.value = s.left < DROP ? 1 : 0;
        beam.uFront.value = Math.min(1, Math.max(0, 1 - s.left / DROP));
        if (!s.kept && u.uAim.value <= 0) this.drop(i);
        s.kept = false;
        continue;
      }
      const t = s.hit;
      s.hit += dt;
      const out = Math.min(1, Math.max(0, (t - HOLD) / FADE));
      u.uHit.value = t;
      u.uAim.value = 0;
      thread.uK.value = 0;
      beam.uFront.value = 1;
      // a hard start, a breath, then thinning to a thread and gone
      beam.uK.value = Math.min(1, (1 - out) * 2.2);
      beam.uCyan.value = out;
      beam.uThin.value = (1 + 0.35 * Math.exp(-t * 16)) * (1 - 0.7 * out);
      u.uLit.value = (1 - out) ** 2 * (0.9 + 0.1 * Math.sin(u.uT.value * 41)) * (1 + 0.5 * Math.exp(-t * 14));
      u.uBurn.value = 1 - Math.min(1, Math.max(0, (t - BURN[0]) / (BURN[1] - BURN[0])));
      s.meshes[0].visible = s.meshes[3].visible = out < 1;
      s.meshes[2].visible = false;
      s.wave.uFront.value = waveFront(t);
      s.wave.uFade.value = 1 - Math.min(1, Math.max(0, (t - WAVE.fade[0]) / (WAVE.fade[1] - WAVE.fade[0])));
      s.meshes[4].visible = t < 0.8;
      s.meshes[5].visible = t < WAVE.fade[1];
      if (t >= BURN[1]) this.drop(i);
    }
  }

  private drop(i: number): void {
    const [s] = this.live.splice(i, 1);
    for (const m of s.meshes) this.scene.remove(m), (m.material as ShaderMaterial).dispose();
    for (const i of [1, 5]) s.meshes[i].geometry.dispose();
  }
}
