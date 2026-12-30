import { AddEquation, type BufferGeometry, Color, CustomBlending, DstColorFactor, MathUtils, Mesh, MirroredRepeatWrapping, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type Scene, ShaderMaterial, TextureLoader, Vector3 } from 'three';

/**
 * Three of the Z weapons' shots, each drawn whole in a shader on one strip turned to the camera:
 *  - the Lance-flammes' jet (the user 23/12: « inspire-toi des animations de feu réaliste imaginées pour l'élémentaire de
 *    feu ou la destruction des bâtiments »): the burning buildings' painted flames and their colours (render/blast.ts),
 *    laid along the jet and running down it;
 *  - the Arc électrique's bolt (the user 23/12: « Il faut que ça ressemble à un vrai arc électrique, avec des petites
 *    dérivations par endroit »): one broken line, so with no joints, its forks dying out;
 *  - the Laser's beam, cyan.
 * They cover the ground a little instead of only adding to it: added to the sand, blue and cyan came out white.
 */

const VERT = /* glsl */ `
uniform vec3 uA, uB;
uniform float uW, uPad, uRise;
varying vec2 vP; // tiles along the shot from its start, tiles across it
varying float vL;
void main() {
  vec3 line = uB - uA;
  float L = max(length(line), 1e-3);
  vec3 dir = line / L;
  vec3 eye = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec3 side = cross(dir, eye);
  side /= max(length(side), 1e-3);
  float x = -uPad + position.y * (L + 2.0 * uPad);
  float u = max(0.0, x / L);
  vec3 p = uA + dir * x + side * position.x * uW;
  p.y += uRise * u * u;
  vP = vec2(x, position.x * uW);
  vL = L;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const NOISE = /* glsl */ `
float h1(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
// straight from one random height to the next, -1 to 1: a broken line
float zig(float x) { float i = floor(x); return mix(h1(i), h1(i + 1.0), x - i) * 2.0 - 1.0; }
`;

const FLAME = /* glsl */ `
uniform sampler2D uFlame;
uniform float uT, uSeed, uK, uFront;
varying vec2 vP;
varying float vL;
// a normal fire's colours, from its dark rim to its heart (render/blast.ts RAMPS)
vec3 ramp(float k) {
  vec3 c = mix(vec3(0.45, 0.04, 0.01), vec3(1.0, 0.28, 0.03), smoothstep(0.0, 0.35, k));
  c = mix(c, vec3(1.0, 0.62, 0.14), smoothstep(0.3, 0.7, k));
  return mix(c, vec3(1.0, 0.9, 0.7), smoothstep(0.85, 1.0, k));
}
void main() {
  float u = vP.x / vL;
  if (vP.x < -0.08) discard; // from just inside the nozzle: no gap before it
  // tight and dense all the way, opening only at its end (the user 23/12: « Jet plus concentré. »)
  float open_ = smoothstep(0.7, 1.05, u);
  float w = 0.08 + 0.09 * smoothstep(0.0, 0.5, u) + 0.25 * open_;
  float t = uT + uSeed * 17.0;
  float x = vP.y / w;
  // painted licks, tips forward, running down the jet at two paces
  float n2 = texture2D(uFlame, vec2(x * 0.16 - uSeed * 2.0 + 0.3, vP.x * 0.42 - t * 1.9)).r;
  x += (n2 - 0.4) * (1.0 * smoothstep(0.03, 0.3, u) + 0.4 * open_);
  float n1 = texture2D(uFlame, vec2(x * 0.13 + uSeed, vP.x * 0.27 - t * 1.25)).r;
  float shape = 1.0 - abs(x);
  float v = shape * 0.85 + n1 * 0.95 + n2 * 0.45 - 0.56 - 0.12 * open_;
  v -= 1.3 * smoothstep(0.97, 1.25, u);                 // its end torn into licks
  v -= 2.0 * smoothstep(uFront - 0.25, uFront + 0.05, u); // running out as it opens
  v -= (1.0 - uK) * (0.5 + 1.2 * (1.0 - u));             // cut at the nozzle first as it stops
  v *= smoothstep(-1.0, 0.1, shape);
  // its edges melt away lick by lick, the brightest strokes holding longest
  float a = smoothstep(-0.12, 0.75, v + (n1 - 0.45) * 0.8);
  a *= 0.92 * smoothstep(-0.7, 0.1, shape);
  // a clear heart its whole length, yellow then orange round it, red at the tips
  float y = vP.y / w + (n2 - 0.4) * 0.7;
  float heart = exp(-y * y * 7.0) * (1.0 - 0.8 * smoothstep(0.35, 1.0, u)) * (0.45 + 0.9 * n1 + 0.7 * pow(max(0.0, 1.0 - u), 3.0));
  float k = clamp(v * 0.24 + n1 * 0.5 + n2 * 0.2 - 0.02 - 0.3 * min(1.0, abs(y)) + heart * 0.52, 0.0, 1.0);
  vec3 c = ramp(k) * (0.95 + 0.08 * k) * a;
  // a warm halo hugging it, through which the ground still shows
  float d = max(0.0, abs(vP.y) - w * 0.6);
  float halo = exp(-d / 0.12) * 0.65 * (0.6 + 0.8 * n1);
  halo *= smoothstep(-0.08, 0.3, vP.x) * smoothstep(1.2, 0.85, u) * smoothstep(uFront + 0.05, uFront - 0.25, u) * uK * smoothstep(0.75, 0.4, abs(vP.y));
  c += vec3(1.0, 0.2, 0.01) * halo * (1.0 - a);
  a += halo * (1.0 - a);
  if (a < 0.004) discard;
  gl_FragColor = vec4(c, a);
#ifdef TONE_MAPPING
  // low quality, no output pass: its curve here, on the colour itself and not on the colour times its cover
  gl_FragColor.rgb = linearToOutputTexel(vec4(toneMapping(c / a), 1.0)).rgb * a;
#else
  #include <colorspace_fragment>
#endif
}`;

const ARC = /* glsl */ `
uniform float uT, uSeed, uK, uSize;
varying vec2 vP;
varying float vL;
${NOISE}
// the bolt's line, held at both ends: its broad bends drift, its small breaks are struck anew
float line(float x, float s) {
  float hold = smoothstep(0.0, 0.35 * uSize, x) * smoothstep(0.0, 0.3 * uSize, vL - x);
  float q = x / uSize;
  return uSize * hold * (0.17 * zig(q * 1.5 + uSeed * 31.0 + uT * 1.6) + 0.075 * zig(q * 4.1 + s * 7.0) + 0.028 * zig(q * 11.0 + s * 13.0));
}
// how far a point is from the k-th fork's line, or from the bolt's (k < 0): the nearest of the short stretches about it
float path(float x, float k, float s, float at, float turn) {
  return k < 0.0 ? line(x, s) : line(at, s) + turn * (x - at) + uSize * 0.06 * zig((x - at) / uSize * 7.0 + s * 5.0 + k * 9.0) * smoothstep(0.0, 0.1 * uSize, x - at);
}
float away(vec2 p, float k, float s, float at, float turn, float lo, float hi) {
  float best = 1e3, step_ = 0.03 * uSize;
  float x0 = clamp(p.x - 4.0 * step_, lo, hi);
  vec2 a = vec2(x0, path(x0, k, s, at, turn));
  for (int i = 1; i <= 8; i++) {
    float x = clamp(p.x + (float(i) - 4.0) * step_, lo, hi);
    vec2 b = vec2(x, path(x, k, s, at, turn));
    vec2 ab = b - a, ap = p - a;
    best = min(best, length(ap - ab * clamp(dot(ap, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0)));
    a = b;
  }
  return best;
}
void main() {
  float px = fwidth(vP.y);
  float s = floor(uT * 18.0) + uSeed * 50.0; // struck again some eighteen times a second
  float u = clamp(vP.x / vL, 0.0, 1.0);
  float d = away(vP, -1.0, s, 0.0, 0.0, 0.0, vL);
  // thick then thin, bright then less, along it and from strike to strike
  float live = 0.65 + 0.35 * zig(vP.x / uSize * 3.0 + s * 3.0);
  float beat = 0.72 + 0.28 * h1(s + 4.0);
  float w = uSize * (0.036 - 0.018 * u) * (0.45 + 0.85 * live);
  float body = exp(-pow(d / max(w, 0.8 * px), 2.0)) * (0.55 + 0.45 * live) * beat;
  float heart = exp(-pow(d / max(w * 0.45, 0.5 * px), 2.0)) * (0.3 + 0.7 * live) * beat;
  float mist = exp(-d / (uSize * 0.085)) * (0.5 + 0.2 * live) * beat;
  for (int i = 0; i < 6; i++) {
    float k = float(i), r = h1(k * 3.7 + floor(uT * 9.0 + k * 0.37) + uSeed * 20.0);
    float at = vL * (0.06 + 0.15 * (k + 0.8 * r));
    float len = uSize * (0.22 + 0.5 * h1(r * 91.0 + k));
    float hi = min(at + len, vL);
    if (vP.x < at - 0.12 || vP.x > hi + 0.12 || r < 0.25) continue;
    float turn = (h1(r * 57.0 + k) < 0.5 ? -1.0 : 1.0) * (0.45 + 0.8 * h1(r * 23.0));
    float e = away(vP, k, s, at, turn, at, hi);
    float left = pow(1.0 - clamp((vP.x - at) / len, 0.0, 1.0), 1.3); // dying out toward its tip
    float fw = uSize * 0.015 * (0.35 + 0.65 * left);
    body = max(body, 0.85 * left * exp(-pow(e / max(fw, 0.7 * px), 2.0)));
    heart = max(heart, 0.45 * left * left * exp(-pow(e / max(fw * 0.5, 0.5 * px), 2.0)));
    mist = max(mist, 0.35 * left * exp(-e / (uSize * 0.05)));
  }
  mist *= smoothstep(0.0, 0.12, 1.0 - abs(vP.y) / (uSize * 0.55));
  vec3 c = vec3(0.01, 0.2, 1.0) * mist * 0.75 + vec3(0.06, 0.42, 1.0) * body + vec3(0.75, 0.85, 0.75) * heart;
  float a = clamp(max(mist * 0.8, body), 0.0, 1.0);
  if (a * uK < 0.004) discard;
  gl_FragColor = vec4(c, a) * uK;
  #include <colorspace_fragment>
}`;

const BEAM = /* glsl */ `
uniform float uT, uK, uSeed;
uniform vec3 uColor;
varying vec2 vP;
varying float vL;
${NOISE}
void main() {
  float px = fwidth(vP.y), d = abs(vP.y);
  // its ends rounded off, and energy running down it
  d = length(vec2(d, max(0.0, max(-vP.x, vP.x - vL))));
  float run = 0.85 + 0.15 * zig(vP.x * 5.0 - uT * 60.0 + uSeed * 9.0);
  float w = max(0.05 * (0.35 + 0.65 * uK) * run, 0.9 * px);
  float body = 1.0 - smoothstep(w * 0.55, w, d);
  float heart = exp(-pow(d / max(w * 0.3, 0.45 * px), 2.0));
  float glow = exp(-d / 0.05) * smoothstep(0.24, 0.1, d);
  vec3 c = uColor * (body + 0.7 * glow) + vec3(0.45, 0.08, 0.1) * heart;
  float a = clamp(max(body * 0.95, glow * 0.6), 0.0, 1.0);
  if (a * uK < 0.004) discard;
  gl_FragColor = vec4(c, a) * uK;
  #include <colorspace_fragment>
}`;

/** The jet's light on the ground under it and on its foe: it multiplies what is there, so it never lays a fog over it. */
const LIGHT = /* glsl */ `
uniform float uT, uSeed, uK, uFront, uSize;
varying vec2 vP;
varying float vL;
void main() {
  float u = clamp(vP.x / vL, 0.0, 1.0);
  float d = length(vec2(vP.y, max(0.0, max(-vP.x, vP.x - vL))));
  float high = uSize * (1.0 - u); // the jet's height over the ground
  float flick = 0.88 + 0.12 * sin(uT * 31.0 + uSeed * 40.0) * sin(uT * 19.0);
  float l = exp(-d * d * 2.6) * smoothstep(1.4, 0.9, d) / (1.0 + 2.5 * high * high) * smoothstep(0.0, 0.5, uFront - 0.6 * u) * uK * flick;
  vec3 lit = vec3(1.0, 0.5, 0.16) * l * 1.1;
#ifdef TONE_MAPPING
  // low quality: what it multiplies is already toned and in sRGB, where the same light would burn it to yellow
  lit = pow(1.0 + lit, vec3(0.35)) - 1.0;
#endif
  gl_FragColor = vec4(lit, 0.0);
}`;

type Kind = 'flame' | 'light' | 'arc' | 'beam';
const FRAGS: Record<Kind, string> = { flame: FLAME, light: LIGHT, arc: ARC, beam: BEAM };
type Strip = Mesh<BufferGeometry, ShaderMaterial>;
type Shot = { kind: 'arc' | 'beam'; mesh: Strip; age: number; life: number; from?: () => Vector3 | undefined };
type Jet = { mesh: Strip; light: Strip; age: number; k: number; seen: boolean };

/** How long a jet takes to reach its end, and to go out once it stops (s). */
const JET_OPENS = 0.16;
const JET_SHUTS = 0.22;

export class ZShots {
  private readonly quad = new PlaneGeometry(2, 1, 1, 14).translate(0, 0.5, 0);
  /** Strips not in use, kept: their materials freed, their program would be compiled again at the next shot. */
  private readonly spare: Record<Kind, Strip[]> = { flame: [], light: [], arc: [], beam: [] };
  private shots: Shot[] = [];
  private readonly jets = new Map<number, Jet>();
  private readonly painted = { value: new TextureLoader().load(`${import.meta.env.BASE_URL}textures/fx-peint-flammes.png`, (t) => void (t.wrapS = t.wrapT = MirroredRepeatWrapping)) };

  constructor(private readonly fx: Scene) {
    this.painted.value.wrapS = this.painted.value.wrapT = MirroredRepeatWrapping;
  }

  private make(kind: Kind): Strip {
    const uniforms = {
      uA: { value: new Vector3() }, uB: { value: new Vector3(0, 0, 1) }, uW: { value: 0.5 }, uPad: { value: 0 }, uRise: { value: 0 },
      uT: { value: 0 }, uSeed: { value: 0 }, uK: { value: 0 }, uFront: { value: 1 }, uSize: { value: 1 }, uColor: { value: new Color() }, uFlame: this.painted,
    };
    const m = new Mesh(this.quad, new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAGS[kind], uniforms, transparent: true, depthTest: false, depthWrite: false, toneMapped: kind === 'flame' || kind === 'light', side: 2, blending: CustomBlending, blendEquation: AddEquation, blendSrc: kind === 'light' ? DstColorFactor : OneFactor, blendDst: kind === 'light' ? OneFactor : OneMinusSrcAlphaFactor }));
    m.frustumCulled = false;
    m.renderOrder = kind === 'light' ? 2.9 : 3;
    m.userData.noPick = true;
    return m;
  }

  private take(kind: Kind): Strip {
    const m = this.spare[kind].pop() ?? this.make(kind);
    m.material.uniforms.uSeed.value = Math.random();
    m.material.uniforms.uT.value = 0;
    this.fx.add(m);
    return m;
  }

  private give(kind: Kind, m: Strip): void {
    m.removeFromParent();
    this.spare[kind].push(m);
  }

  /** One of each, for the warm-up to compile their programs (render/prewarm.ts). */
  samples(): Mesh[] {
    return (['flame', 'light', 'arc', 'beam'] as const).map((k) => {
      const m = this.make(k); // its strength, uK, at 0: nothing to see
      Object.assign(m.userData, { keep: true, ownScene: true }); // in the effects' scene, as the shots are: fireaura.ts sample
      this.fx.add(m);
      return m;
    });
  }

  private lay(kind: 'arc' | 'beam', from: Vector3, to: Vector3, life: number, half: number, pad: number, follow?: () => Vector3 | undefined): ShaderMaterial['uniforms'] {
    const mesh = this.take(kind);
    const u = mesh.material.uniforms;
    u.uA.value.copy(from);
    u.uB.value.copy(to);
    u.uW.value = half;
    u.uPad.value = pad;
    u.uK.value = 1;
    this.shots.push({ kind, mesh, age: 0, life, from: follow });
    return u;
  }

  /** The Laser's beam from its mouth to its foe, all there at once, thinning out over `life` s, its start kept at `follow`. */
  beam(from: Vector3, to: Vector3, color: number, life: number, follow?: () => Vector3 | undefined): void {
    this.lay('beam', from, to, life, 0.25, 0.25, follow).uColor.value.set(color);
  }

  /** An electric arc held `life` s, its start kept at `follow`; `size` 1 for the weapon's bolt, less for a crackle. */
  arc(from: Vector3, to: Vector3, life: number, size = 1, follow?: () => Vector3 | undefined): void {
    this.lay('arc', from, to, life, 0.55 * size, 0.2 * size, follow).uSize.value = size;
  }

  /** A Lance-flammes' jet this frame, `on` while it fires, over ground at height `ground`. */
  jet(id: number, from: Vector3, to: Vector3, on: boolean, dt: number, ground: number): void {
    let j = this.jets.get(id);
    if (!j) this.jets.set(id, (j = { mesh: this.take('flame'), light: this.take('light'), age: 0, k: 1, seen: true }));
    j.seen = true;
    j.age += dt;
    j.k = MathUtils.clamp(j.k + (on ? dt : -dt) / JET_SHUTS, 0, 1);
    const u = j.mesh.material.uniforms;
    u.uA.value.copy(from);
    u.uB.value.copy(to);
    u.uW.value = 1;
    u.uRise.value = 0.1; // hot, its end lifts
    u.uPad.value = 0.35;
    u.uT.value = j.age;
    u.uK.value = j.k;
    u.uFront.value = Math.min(1.4, 0.2 + (1.2 * j.age) / JET_OPENS);
    const l = j.light.material.uniforms;
    l.uA.value.copy(from).setY(ground);
    l.uB.value.copy(to).setY(ground + 0.15);
    l.uW.value = l.uPad.value = 1.4;
    l.uSize.value = Math.max(0, from.y - ground);
    [l.uT.value, l.uK.value, l.uFront.value] = [j.age, j.k, u.uFront.value];
  }

  step(dt: number): void {
    this.shots = this.shots.filter((s) => {
      s.age += dt;
      if (s.age >= s.life) return this.give(s.kind, s.mesh), false;
      const u = s.mesh.material.uniforms;
      u.uT.value = s.age;
      const at = s.from?.();
      if (at) u.uA.value.copy(at);
      u.uK.value = s.kind === 'arc' ? 1 - MathUtils.smoothstep(s.age, s.life * 0.7, s.life) : (1 - s.age / s.life) ** 0.7;
      return true;
    });
    for (const [id, j] of this.jets) {
      if (!j.seen) this.give('flame', j.mesh), this.give('light', j.light), this.jets.delete(id);
      j.seen = false;
    }
  }
}
