import { CustomBlending, DoubleSide, DstColorFactor, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type Scene, ShaderMaterial, Vector3 } from 'three';
import { BEAM_VERT, NOISE, QUAD } from './deathbeam';

/**
 * The Canon orbital (backlog 719, the user 29/12 on three boards: « plutôt A : un rayon unique, mais moins
 * "flamboyant" »). Aimed: the very zone it will strike in a dark see-through disc, a sharp cyan rim, bands of light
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
  float ends = smoothstep(0.0, 0.35, vUv.y) * smoothstep(-0.02, 0.1, h) * smoothstep(0.0, 0.03, uFront - vUv.y + 0.03 * step(0.999, uFront));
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
    float dark = in1 * (0.66 + 0.22 * mist + 0.12 * smoothstep(0.4 * uR, uR, r));
    float rim = smoothstep(uR, uR - 0.02, r) * smoothstep(uR - 0.06, uR - 0.035, r);
    float glow = in1 * exp(-(uR - r) * 6.5);
    vec3 l = vec3(0.0, 0.6, 0.8) * rim * (0.8 + 0.4 * uProg) + vec3(0.0, 0.13, 0.24) * glow * (0.35 + 0.5 * uProg);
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
    // a low wave of blue running out over the sand, uneven, spent before the edge
    float front = uR * 0.96 * (1.0 - exp(-uHit * 9.0)) * (0.86 + 0.28 * torn);
    float wave = exp(-pow((r - front) / (0.07 + 0.16 * dN(vec2(ang * 5.0, uHit * 9.0 + uSeed))), 2.0)) * exp(-uHit * 6.5) * step(r, uR);
    c += vec3(0.0, 0.3, 0.5) * wave * (0.35 + 0.9 * dN(vec2(ang * 11.0 + uSeed, r * 4.0 - uHit * 20.0)));
    alpha = max(alpha, min(black, 0.9) + wave * 0.6);
    // under its light the sand loses its red: lit blue, not pink
    alpha += (1.0 - alpha) * 0.72 * min(uLit, 1.0) * exp(-pow(r / uR, 2.0) * 0.9) * smoothstep(uFar, uFar * 0.6, r);
  }
  c += (vec3(0.2, 0.6, 1.0) * exp(-r * r * 30.0) * 0.8 + vec3(0.0, 0.1, 0.45) * exp(-r * r * 3.0) * 0.5 + vec3(0.0, 0.08, 0.18) * exp(-pow(r / uR, 2.0) * 0.9) * smoothstep(uFar, uFar * 0.6, r)) * uLit;
  if (alpha + max(c.r, c.b) <= 0.004) discard;
  gl_FragColor = vec4(c, min(alpha, 0.95));
}`;

/** The sand blown up as it strikes, seen from the front: torn opaque jets out of the beam's foot, falling back; lit blue
 * from their root while it is hot. Drawn on the beam's own upright quad (deathbeam.ts BEAM_VERT). */
const SPRAY_FRAG = /* glsl */ `uniform float uHit; uniform float uR; uniform float uSeed; uniform float uW;
varying vec2 vUv;
varying float vLen;
${NOISE}
void main() {
  if (uHit < 0.0) discard;
  // the sand's fall, undone: where this bit of it was thrown from
  vec2 p = vec2(vUv.x * uW, (1.0 - vUv.y) * vLen + 1.1 * uR * uHit * uHit) / uR;
  float r = length(p), ang = atan(p.x, p.y);
  // jets of uneven reach, the middle ones the highest
  float reach = (0.8 + 0.75 * dN(vec2(ang * 3.4 + uSeed, uSeed)) + 0.35 * dN(vec2(ang * 11.0, uSeed + 5.0))) * (0.6 + 0.4 * cos(ang));
  float front = reach * (1.0 - exp(-uHit * 8.0));
  float along = r / max(front, 0.001);
  float grain = 0.6 * dF(vec2(ang * 7.0 + uSeed, r * 3.2 - uHit * 5.0)) + 0.4 * dF(p * 13.0 + uSeed);
  // thick at the root, torn to nothing at the tips, then eaten away from the root up
  float body = 1.15 - along * 0.95 - smoothstep(0.18, 0.95, uHit) * (1.25 - 0.5 * along);
  float a = smoothstep(0.0, 0.16, body - (1.0 - grain) * 0.62) * smoothstep(0.0, 0.07, (1.0 - vUv.y) * vLen / uR + 0.02) * smoothstep(1.0, 0.8, abs(vUv.x));
  if (a < 0.01) discard;
  vec3 c = mix(vec3(0.055, 0.032, 0.016), vec3(0.34, 0.19, 0.068), smoothstep(0.3, 0.75, grain + 0.18 * along));
  c += vec3(0.02, 0.2, 0.5) * exp(-r * 3.2) * exp(-uHit * 6.0) * (0.4 + grain);
  gl_FragColor = vec4(c * a, a);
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

// the strike's own blast: torn tongues of blue plasma bursting out of the foot, faster and sooner gone than the sand; upright, and laid on the ground all round (FLAT)
const FLARE_FRAG = (flat: boolean): string => /* glsl */ `${flat ? '#define FLAT' : ''}
uniform float uHit; uniform float uR; uniform float uSeed; uniform float uW;
#ifdef FLAT
uniform vec3 uB;
varying vec2 vP;
#else
varying vec2 vUv;
varying float vLen;
#endif
${NOISE}
void main() {
  if (uHit < 0.0) discard;
#ifdef FLAT
  vec2 p = vP / uR;
  // drawn over the beam's foot, it leaves the beam itself whole
  vec2 back = normalize(uB.xz - cameraPosition.xz);
  float edge = smoothstep(1.0, 0.9, length(p)) * (1.0 - smoothstep(0.22, 0.08, abs(dot(p, vec2(back.y, -back.x)))) * smoothstep(0.0, 0.05, dot(p, back)));
#else
  vec2 p = vec2(vUv.x * uW, (1.0 - vUv.y) * vLen + 0.5 * uR * uHit * uHit) / uR;
  float edge = smoothstep(1.0, 0.86, abs(vUv.x));
#endif
  float r = length(p), ang = atan(p.x, p.y);
  // each tongue wavers on its way out
  float bent = ang + 0.22 * (dN(p * 3.0 + vec2(uSeed, -uHit * 4.0)) - 0.5);
  float teeth = dN(vec2(bent * 5.5 + uSeed * 1.7, uSeed + 11.0));
  float fine = dN(vec2(bent * 21.0 - uSeed, uSeed + 3.0));
  float reach = (0.78 + 0.6 * smoothstep(0.15, 0.85, teeth) + 0.4 * fine)
#ifdef FLAT
    * 0.5;
#else
    * (0.5 + 0.5 * cos(ang)) * (0.78 + 0.36 * dN(vec2(ang * 1.4 - uSeed, 2.0)));
#endif
  float along = r / max(reach * (1.0 - exp(-uHit * 17.0)), 0.001);
  float grain = 0.45 * dF(vec2(bent * 9.0 + uSeed, r * 2.6 - uHit * 6.0)) + 0.55 * dF(p * 6.0 - vec2(uSeed, uHit * 5.0));
  // hot at the root, cooling to the tips, then torn open from within
  float heat = 1.38 - along - smoothstep(0.2, 0.8, uHit) * (1.35 - 0.4 * along) - (1.0 - grain) * 0.8 + 1.5 * exp(-r * r * 22.0 - uHit * 11.0);
  float a = smoothstep(0.0, 0.22, heat);
#ifdef FLAT
  heat *= 0.7;
#else
  a *= smoothstep(0.0, 0.14, (1.0 - vUv.y) * vLen / uR - 0.22 * abs(p.x) * grain);
#endif
  // the splinters it throws off, past the tips
  float bit = smoothstep(0.78, 0.92, dN(vec2(ang * 55.0, r * 11.0 - uHit * 14.0) + uSeed)) * smoothstep(0.7, 0.9, along) * smoothstep(1.4, 1.0, along) * smoothstep(0.55, 0.3, uHit);
  heat = max(heat, bit * 0.6);
  a = max(a, bit) * edge;
  if (a < 0.01) discard;
  vec3 c = mix(vec3(0.0, 0.02, 0.12), vec3(0.0, 0.16, 0.85), smoothstep(0.0, 0.2, heat));
  c = mix(c, vec3(0.02, 0.62, 1.25), smoothstep(0.2, 0.5, heat));
  c = mix(c, vec3(0.45, 1.0, 1.2), smoothstep(0.45, 0.8, heat));
  c = mix(c, vec3(1.0, 1.4, 1.4), smoothstep(1.0, 1.5, heat));
  gl_FragColor = vec4(c * a, a);
}`;
// its light on all that stands round it, bodies included
const CAST_FRAG = /* glsl */ `uniform float uHit;
varying vec2 vUv;
void main() {
  if (uHit < 0.0) discard;
  float k = pow(max(1.0 - length(vec2(vUv.x, vUv.y * 2.0 - 1.0)), 0.0), 1.6) * exp(-uHit * 5.0);
  gl_FragColor = vec4(vec3(0.0, 0.55, 1.2) * k, 1.0);
}`;

type Strike = { key: unknown; at: Vector3; meshes: Mesh[]; ground: Mesh; u: Record<string, { value: number }>; beam: Record<string, { value: number }>; thread: Record<string, { value: number }>; age: number; hit: number; left: number; kept: boolean };

export class Orbitals {
  private readonly live: Strike[] = [];

  constructor(private readonly scene: Scene, private readonly height: (x: number, z: number) => number) {}

  private make(key: unknown, at: Vector3, R: number): Strike {
    const F = FORCE;
    const seed = Math.random() * 30;
    const far = R * REACH;
    // laid on the relief, point by point
    const geo = new PlaneGeometry(far * 2, far * 2, 44, 44).rotateX(-Math.PI / 2);
    const p = geo.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setY(i, this.height(at.x + p.getX(i), at.z + p.getZ(i)) - at.y + 0.04);
    const u = { uAim: { value: 0 }, uProg: { value: 0 }, uSpin: { value: 0 }, uHit: { value: -1 }, uLit: { value: 0 }, uBurn: { value: 1 }, uR: { value: R }, uFar: { value: far }, uSeed: { value: seed }, uT: { value: 0 } };
    const line = (heart: number, sheath: number, halo: number, flank: number, bend: number) => ({
      uA: { value: at.clone().setY(at.y + SKY) }, uB: { value: at.clone() }, uW: { value: halo * 2.4 }, uK: { value: 0 }, uT: u.uT, uFront: { value: 1 }, uSeed: { value: seed },
      uHeart: { value: heart }, uSheath: { value: sheath }, uHalo: { value: halo }, uFlank: { value: flank }, uBend: { value: bend }, uThin: { value: 1 }, uCyan: { value: 0 },
    });
    const beam = line(F.heart, F.sheath, F.halo, F.flank, 0.16);
    const thread = line(0.016, 0.055, 0.13, 0.2, 0.3);
    thread.uCyan.value = 0.8;
    // one draw each: the dark in the alpha, the light in the colour (premultiplied)
    const mat = (vertexShader: string, fragmentShader: string, uniforms: object) => new ShaderMaterial({ vertexShader, fragmentShader, uniforms: uniforms as ShaderMaterial['uniforms'], transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
    const spray = { uA: { value: at.clone().setY(at.y + R * 1.5) }, uB: beam.uB, uW: { value: R }, uHit: u.uHit, uR: u.uR, uSeed: u.uSeed };
    const flare = { ...spray, uA: { value: at.clone().setY(at.y + R * 1.6) } };
    const cast = mat(BEAM_VERT, CAST_FRAG, { uA: { value: at.clone().setY(at.y + R * 1.4) }, uB: { value: at.clone().setY(at.y - R * 1.4) }, uW: { value: R * 1.4 }, uHit: u.uHit });
    cast.depthTest = false;
    const light = mat(GROUND_VERT, LIGHT_FRAG, u);
    for (const m of [light, cast]) [m.blendSrc, m.blendDst] = [DstColorFactor, OneFactor];
    const ground = new Mesh(geo, mat(GROUND_VERT, GROUND_FRAG, u));
    const meshes = [new Mesh(geo, light), ground, new Mesh(QUAD, mat(BEAM_VERT, BEAM_FRAG, thread)), new Mesh(QUAD, mat(BEAM_VERT, BEAM_FRAG, beam)), new Mesh(QUAD, mat(BEAM_VERT, SPRAY_FRAG, spray)), new Mesh(QUAD, mat(BEAM_VERT, FLARE_FRAG(false), flare)), new Mesh(QUAD, cast), new Mesh(geo, mat(GROUND_VERT, FLARE_FRAG(true), { ...u, uB: beam.uB }))];
    meshes.forEach((m, i) => {
      if (i < 2 || i === 7) m.position.copy(at);
      m.frustumCulled = false;
      m.renderOrder = [-1, 0, 5, 7, 6, 6.5, 4, 7.5][i]; // over the smoke (render/blast.ts, 5) the sand blown up, the blue blast, the beam, and at its foot the blast on the ground
      m.userData.noPick = true;
      this.scene.add(m);
    });
    const s: Strike = { key, at: at.clone(), meshes, ground, u, beam: beam as never, thread: thread as never, age: 0, hit: -1, left: Infinity, kept: true };
    this.live.push(s);
    return s;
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
      s.meshes[4].visible = t < 0.9;
      s.meshes[5].visible = s.meshes[6].visible = s.meshes[7].visible = t < 0.8;
      if (t >= BURN[1]) this.drop(i);
    }
  }

  private drop(i: number): void {
    const [s] = this.live.splice(i, 1);
    for (const m of s.meshes) this.scene.remove(m), (m.material as ShaderMaterial).dispose();
    s.ground.geometry.dispose();
  }
}

/** On trial (backlog 719, localStorage xcraft.essai.canon = 1); without it, the former effect. */
export const orbitalTrial = (): boolean => {
  try {
    return localStorage.getItem('xcraft.essai.canon') === '1';
  } catch {
    return false;
  }
};
