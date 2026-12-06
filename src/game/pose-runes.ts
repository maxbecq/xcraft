/**
 * A Dieux building ordered (backlog 194): in place of the white frames, a circle of runes draws itself round on the
 * ground where it will rise, its runes lighting one after the other, while a column of light climbs out of it and
 * fades; then the circle stays, faint and turning slowly, and fainter still under the site while it is built (the user,
 * 06/12: all white, one ring fewer, no gap between the order and the building). All drawn
 * in two shaders, no texture: the circle on one quad, the column on one open cylinder, two draws for a second and a
 * half, then one. Low graphics (`poseLite`): the rings alone, no runes and no column.
 */
import { AdditiveBlending, CylinderGeometry, DoubleSide, Mesh, PlaneGeometry, ShaderMaterial } from 'three';

/** Set once by main.ts from the graphics level. */
export const poseLite = { value: false };

/** How long the column lives, and when the circle has settled to its staying light (seconds). */
export const RUNES_RISE_S = 1.5;
const SETTLE_S = 1.4;
/** The circle's quad, a little wider than the circle so its glow is not cut. */
const PAD = 1.25;

const PLANE = new PlaneGeometry(2 * PAD, 2 * PAD).rotateX(-Math.PI / 2);
const TUBE = new CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, 0.5, 0);

/** All white (the user, 06/12): the rings, the runes and the column. */
const WHITE = 'vec3(1.0)';

/** A rune's strokes (shared with the Dieux selection ring, render/rune-ring.ts): `runeGlyph(g, id)` is the distance from
 * g (the rune's cell, 0 to 1 up its height) to the strokes of rune `id`, a stem with branches chosen by its id. */
export const RUNE_GLSL = `float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float hash(float n) { return fract(sin(n * 91.37) * 43758.5453); }
float runeGlyph(vec2 g, float id) {
  float d = seg(g, vec2(0.0, 0.1), vec2(0.0, 0.9));
  float h = hash(id + 1.0);
  if (h > 0.5) d = min(d, seg(g, vec2(0.0, 0.62), vec2(0.28, 0.88)));
  if (fract(h * 7.0) > 0.5) d = min(d, seg(g, vec2(0.0, 0.62), vec2(-0.28, 0.88)));
  if (fract(h * 13.0) > 0.55) d = min(d, seg(g, vec2(0.0, 0.42), vec2(0.28, 0.16)));
  if (fract(h * 29.0) > 0.6) d = min(d, seg(g, vec2(-0.24, 0.5), vec2(0.24, 0.5)));
  return d;
}
`;

const DISC_VERT = `varying vec2 vP;
void main() {
  vP = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const DISC_FRAG = `uniform float uTime;
uniform float uOpacity;
uniform float uSpin;
uniform float uCells;
varying vec2 vP;
float ring(float r, float at, float w) { return smoothstep(w, 0.0, abs(r - at)); }
${RUNE_GLSL}void main() {
  float r = length(vP);
  if (r > ${PAD.toFixed(2)}) discard;
  float a = atan(vP.y, vP.x);
  // Drawn round from one point in its first half-second, its front a bright arc.
  float turn = fract((a + 3.14159) / 6.28318);
  float reveal = clamp(uTime / 0.45, 0.0, 1.0);
  float drawn = smoothstep(reveal, reveal - 0.04, turn) + step(1.0, reveal);
  float front = (1.0 - step(1.0, reveal)) * smoothstep(0.05, 0.0, abs(turn - reveal)) * smoothstep(0.55, 1.0, r) * smoothstep(1.06, 1.0, r);
  float rings = 0.75 * ring(r, 1.0, 0.028) + 0.5 * ring(r, 0.64, 0.016);
  // Light pooled inside, strongest as the column leaves.
  float bloom = exp(-uTime * 2.2) * smoothstep(0.0, 0.1, uTime);
  float fill = (0.04 + 0.22 * bloom) * smoothstep(0.64, 0.0, r);
  vec3 col = ${WHITE} * (rings * drawn + front * 0.8 + fill);
#ifndef LITE
  // The runes: one a cell in the band between the two outer rings, each a stem with branches chosen by its cell.
  float aa = a + uSpin;
  float k = aa / 6.28318 * uCells;
  float cell = floor(k);
  float id = mod(cell, uCells);
  float bandW = 6.28318 * 0.82 / uCells;
  vec2 g = vec2((fract(k) - 0.5) * bandW, r - 0.68) / 0.28;
  float rune = smoothstep(0.06, 0.03, runeGlyph(g, id)) * step(abs(g.x), 0.45);
  // Each lights in its turn as the circle closes, flares, then glows on gently.
  float on = clamp((uTime - 0.2 - 0.35 * id / uCells) / 0.12, 0.0, 1.0);
  float lit = on * (0.55 + 1.2 * exp(-max(0.0, uTime - 0.35 - 0.35 * id / uCells) * 3.0)) * (0.85 + 0.15 * sin(uTime * 2.0 + id * 1.7));
  col += ${WHITE} * 0.8 * rune * lit;
#endif
  // Additive: what it adds is its colour times uOpacity.
  if (max(col.r, max(col.g, col.b)) * uOpacity < 0.004) discard;
  gl_FragColor = vec4(col, uOpacity);
}`;

const TUBE_VERT = `varying vec2 vUv;
varying float vEdge;
void main() {
  vUv = uv;
  vec3 n = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vEdge = 1.0 - abs(dot(n, normalize(-mv.xyz)));
  gl_Position = projectionMatrix * mv;
}`;

const TUBE_FRAG = `uniform float uTime;
uniform float uRise;
uniform float uOpacity;
varying vec2 vUv;
varying float vEdge;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  float v = vUv.y;
  // Streaks and sparks of light running up, the tube's sides soft (no glass rim), fading with height and cut softly at
  // the rising top.
  float streak = smoothstep(0.5, 0.95, noise(vec2(vUv.x * 18.0, v * 1.6 - uTime * 2.4)));
  vec2 c = vec2(vUv.x * 26.0, v * 7.0 - uTime * 4.5);
  vec2 cell = floor(c);
  vec2 sp = fract(c) - vec2(0.25 + 0.5 * hash(cell), 0.5);
  float spark = step(0.72, hash(cell + 7.0)) * smoothstep(0.16, 0.0, length(sp * vec2(1.0, 1.6)));
  float side = 0.35 + 0.65 * smoothstep(0.15, 0.75, vEdge) * (1.0 - smoothstep(0.85, 1.0, vEdge));
  float top = smoothstep(uRise, uRise - 0.25, v);
  float fall = pow(1.0 - v, 1.2) * top * uOpacity;
  float a = (side * (0.06 + 1.1 * streak) + 1.6 * spark) * fall;
  if (a < 0.003) discard;
  gl_FragColor = vec4(${WHITE}, min(1.0, a));
}`;

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** A circle of runes and its column, for a footprint `size` tiles wide. */
export class RuneCircle {
  readonly disc: Mesh<PlaneGeometry, ShaderMaterial>;
  column?: Mesh<CylinderGeometry, ShaderMaterial>;
  private readonly radius: number;
  private readonly height: number;

  constructor(size: number) {
    // A fixed margin past the footprint's half (the user, 06/12): clear of the Branche's socle as of the Asgaard's.
    this.radius = size * 0.62 + 0.55;
    this.height = 1.6 + size * 0.75;
    const lite = poseLite.value;
    const blend = { transparent: true, depthWrite: false, blending: AdditiveBlending };
    this.disc = new Mesh(
      PLANE,
      new ShaderMaterial({
        ...blend,
        vertexShader: DISC_VERT,
        fragmentShader: DISC_FRAG,
        defines: lite ? { LITE: '' } : {},
        uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uSpin: { value: 0 }, uCells: { value: Math.max(7, Math.round(size * 2.6)) } },
      }),
    );
    this.disc.scale.setScalar(this.radius);
    this.disc.renderOrder = 2;
    if (lite) return;
    this.column = new Mesh(
      TUBE,
      new ShaderMaterial({ ...blend, side: DoubleSide, vertexShader: TUBE_VERT, fragmentShader: TUBE_FRAG, uniforms: { uTime: { value: 0 }, uRise: { value: 0 }, uOpacity: { value: 0 } } }),
    );
    this.column.scale.set(size * 0.4, this.height, size * 0.4);
    this.column.renderOrder = 3;
  }

  /** `t` seconds since the order, `stay` the circle's light once settled, `out` 1 while it stays, down to 0 as it goes. */
  step(t: number, stay: number, out: number): void {
    const u = this.disc.material.uniforms;
    u.uTime.value = t;
    // Spins in fast and slows to a slow turn; opens from a little smaller.
    u.uSpin.value = 0.12 * t + 1.4 * (1 - Math.exp(-t * 3));
    this.disc.scale.setScalar(this.radius * (0.86 + 0.14 * smooth(t / 0.5)));
    const peak = 0.85;
    const settle = smooth((t - 0.5) / (SETTLE_S - 0.5));
    u.uOpacity.value = smooth(t / 0.2) * (peak + (stay - peak) * settle) * out;
    if (!this.column) return;
    const c = this.column.material.uniforms;
    c.uTime.value = t;
    c.uRise.value = 0.25 + 1.1 * smooth((t - 0.1) / 0.6);
    c.uOpacity.value = smooth((t - 0.05) / 0.25) * (1 - smooth((t - 0.6) / (RUNES_RISE_S - 0.6))) * out;
  }

  dispose(): void {
    this.disc.removeFromParent();
    this.disc.material.dispose();
    this.dropColumn();
  }

  dropColumn(): void {
    if (!this.column) return;
    this.column.removeFromParent();
    this.column.material.dispose();
    this.column = undefined;
  }
}
