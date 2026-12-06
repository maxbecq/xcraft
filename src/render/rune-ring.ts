/**
 * The selection ring of a Dieux player (the user, 06/12): the circle of runes of the building pose (game/pose-runes.ts)
 * in place of the dial, in the ring's own colour (ours, an ally's, a foe's). Selected, it draws itself round from one
 * point, its runes lighting one after the other, then stays, turning slowly. One pass on the dial's own ring mesh, with
 * the dial's uniforms (render/units.ts sync drives both alike) and `uAge`, the seconds since the selection. Its lines
 * and runes keep about a pixel's width zoomed out and on a phone. Low graphics (`poseLite`): the ring alone.
 */
import { AdditiveBlending, type Color, ShaderMaterial } from 'three';
import type { Mythology } from '../data';
import { poseLite, RUNE_GLSL } from '../game/pose-runes';

/** The glyphs of each culture's ring (data.ts CULTURE): its runes, Greek letters, hieroglyphs (the user, 06/12). */
const SCRIPT: Record<Mythology, string> = { scandinave: '0', grec: '1', egyptien: '2' };

/** Greek capitals and hieroglyphs in the runes' cell (g.x ±0.45, g.y 0 to 1): the distance to their strokes. */
const GLYPHS_GLSL = /* glsl */ `
float ring2(vec2 p, vec2 c, float r) { return abs(length(p - c) - r); }
float oval(vec2 p, vec2 c, vec2 r) { vec2 q = (p - c) / r; return abs(length(q) - 1.0) * min(r.x, r.y); }
float greekGlyph(vec2 g, float id) {
  float k = floor(hash(id + 3.0) * 10.0);
  float d = 1e3;
  if (k < 1.0) { d = min(seg(g, vec2(-0.28, 0.1), vec2(0.0, 0.9)), seg(g, vec2(0.0, 0.9), vec2(0.28, 0.1))); d = min(d, seg(g, vec2(-0.15, 0.42), vec2(0.15, 0.42))); } // alpha
  else if (k < 2.0) { d = min(seg(g, vec2(-0.3, 0.1), vec2(0.0, 0.9)), seg(g, vec2(0.0, 0.9), vec2(0.3, 0.1))); d = min(d, seg(g, vec2(-0.3, 0.1), vec2(0.3, 0.1))); } // delta
  else if (k < 3.0) { d = min(seg(g, vec2(-0.28, 0.9), vec2(0.28, 0.9)), seg(g, vec2(-0.2, 0.9), vec2(-0.2, 0.1))); d = min(d, seg(g, vec2(0.2, 0.9), vec2(0.2, 0.1))); } // pi
  else if (k < 4.0) { d = min(seg(g, vec2(0.28, 0.9), vec2(-0.28, 0.9)), seg(g, vec2(-0.28, 0.9), vec2(0.06, 0.5))); d = min(d, min(seg(g, vec2(0.06, 0.5), vec2(-0.28, 0.1)), seg(g, vec2(-0.28, 0.1), vec2(0.28, 0.1)))); } // sigma
  else if (k < 5.0) { vec2 q = g - vec2(0.0, 0.55); d = (q.y < -0.15 && abs(q.x) < 0.2) ? 1e3 : ring2(g, vec2(0.0, 0.55), 0.27); d = min(d, min(seg(g, vec2(-0.16, 0.33), vec2(-0.12, 0.1)), seg(g, vec2(0.16, 0.33), vec2(0.12, 0.1)))); d = min(d, min(seg(g, vec2(-0.32, 0.1), vec2(-0.12, 0.1)), seg(g, vec2(0.12, 0.1), vec2(0.32, 0.1)))); } // omega
  else if (k < 6.0) { d = min(seg(g, vec2(0.0, 0.08), vec2(0.0, 0.92)), oval(g, vec2(0.0, 0.5), vec2(0.26, 0.2))); } // phi
  else if (k < 7.0) { d = seg(g, vec2(0.0, 0.1), vec2(0.0, 0.9)); d = min(d, min(seg(g, vec2(-0.28, 0.85), vec2(-0.2, 0.5)), seg(g, vec2(-0.2, 0.5), vec2(0.0, 0.42)))); d = min(d, min(seg(g, vec2(0.0, 0.42), vec2(0.2, 0.5)), seg(g, vec2(0.2, 0.5), vec2(0.28, 0.85)))); } // psi
  else if (k < 8.0) { d = min(seg(g, vec2(-0.28, 0.9), vec2(0.28, 0.9)), seg(g, vec2(-0.18, 0.5), vec2(0.18, 0.5))); d = min(d, seg(g, vec2(-0.28, 0.1), vec2(0.28, 0.1))); } // xi
  else if (k < 9.0) { d = min(oval(g, vec2(0.0, 0.5), vec2(0.25, 0.38)), seg(g, vec2(-0.12, 0.5), vec2(0.12, 0.5))); } // theta
  else { d = min(seg(g, vec2(-0.22, 0.1), vec2(-0.22, 0.9)), seg(g, vec2(0.22, 0.1), vec2(0.22, 0.9))); d = min(d, seg(g, vec2(-0.22, 0.5), vec2(0.22, 0.5))); } // eta
  return d;
}
float hieroGlyph(vec2 g, float id) {
  float k = floor(hash(id + 5.0) * 10.0);
  float d = 1e3;
  if (k < 1.0) { d = min(oval(g, vec2(0.0, 0.73), vec2(0.13, 0.17)), seg(g, vec2(-0.26, 0.53), vec2(0.26, 0.53))); d = min(d, seg(g, vec2(0.0, 0.56), vec2(0.0, 0.1))); } // ankh
  else if (k < 2.0) { d = min(oval(g, vec2(0.0, 0.64), vec2(0.3, 0.13)), max(length(g - vec2(0.0, 0.64)) - 0.06, 0.0)); d = min(d, min(seg(g, vec2(-0.04, 0.51), vec2(-0.08, 0.15)), seg(g, vec2(0.1, 0.52), vec2(0.24, 0.24)))); } // eye
  else if (k < 3.0) { d = min(seg(g, vec2(0.0, 0.1), vec2(0.0, 0.9)), seg(g, vec2(-0.2, 0.1), vec2(0.2, 0.1))); for (int i = 0; i < 3; i++) d = min(d, seg(g, vec2(-0.24, 0.9 - 0.13 * float(i)), vec2(0.24, 0.9 - 0.13 * float(i)))); } // djed
  else if (k < 4.0) { for (int i = 0; i < 2; i++) for (int j = 0; j < 4; j++) { float y = 0.38 + 0.24 * float(i); float x = -0.36 + 0.18 * float(j); d = min(d, seg(g, vec2(x, y), vec2(x + 0.09, y + 0.09))); d = min(d, seg(g, vec2(x + 0.09, y + 0.09), vec2(x + 0.18, y))); } } // water
  else if (k < 5.0) { d = min(ring2(g, vec2(0.0, 0.5), 0.3), max(length(g - vec2(0.0, 0.5)) - 0.06, 0.0)); } // sun
  else if (k < 6.0) { d = min(oval(g, vec2(0.04, 0.58), vec2(0.1, 0.32)), seg(g, vec2(0.0, 0.1), vec2(0.03, 0.27))); } // feather
  else if (k < 7.0) { d = min(ring2(g, vec2(0.0, 0.6), 0.24), seg(g, vec2(-0.26, 0.15), vec2(0.26, 0.15))); d = min(d, min(seg(g, vec2(-0.1, 0.38), vec2(-0.1, 0.15)), seg(g, vec2(0.1, 0.38), vec2(0.1, 0.15)))); } // shen
  else if (k < 8.0) { d = min(seg(g, vec2(0.0, 0.14), vec2(0.0, 0.78)), seg(g, vec2(0.0, 0.78), vec2(0.2, 0.9))); d = min(d, min(seg(g, vec2(0.0, 0.78), vec2(-0.08, 0.86)), min(seg(g, vec2(0.0, 0.14), vec2(-0.1, 0.08)), seg(g, vec2(0.0, 0.14), vec2(0.1, 0.08))))); } // was
  else if (k < 9.0) { d = min(oval(g, vec2(0.0, 0.52), vec2(0.18, 0.28)), seg(g, vec2(0.0, 0.26), vec2(0.0, 0.78))); d = min(d, min(seg(g, vec2(-0.17, 0.42), vec2(-0.32, 0.3)), seg(g, vec2(0.17, 0.42), vec2(0.32, 0.3)))); d = min(d, min(seg(g, vec2(-0.17, 0.62), vec2(-0.32, 0.74)), seg(g, vec2(0.17, 0.62), vec2(0.32, 0.74)))); } // scarab
  else { d = min(ring2(g, vec2(0.0, 0.74), 0.14), seg(g, vec2(0.0, 0.1), vec2(0.0, 0.6))); d = min(d, seg(g, vec2(-0.16, 0.44), vec2(0.16, 0.44))); } // nefer
  return d;
}
float glyph(vec2 g, float id) {
#if SCRIPT == 1
  return greekGlyph(g, id);
#elif SCRIPT == 2
  return hieroGlyph(g, id);
#else
  return runeGlyph(g, id);
#endif
}
`;

/** The runes' band (tiles) round a ring of radius r: a little wider round a wide building, never too fine on a unit. */
export const runeBand = (r: number) => Math.min(0.45, Math.max(0.22, 0.18 + 0.06 * r));
/** Runes round a ring of radius r: about one a band's width along the band's middle, seven at least. */
export const runeCells = (r: number) => Math.max(7, Math.round((2 * Math.PI * (r + 0.11 + runeBand(r) / 2)) / runeBand(r)));

const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uR, uOuter, uRot, uRot2, uDial, uCore, uHalo, uCrown, uAge, uCells, uBand;
varying vec2 vUv;
${RUNE_GLSL}
${GLYPHS_GLSL}
// A line at radius \`at\`, \`w\` tiles half-wide but never under most of a pixel \`px\`.
float line(float d, float at, float w, float px) { float hw = max(w, 0.6 * px); return 1.0 - smoothstep(hw - 0.5 * px, hw + 0.5 * px, abs(d - at)); }
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uOuter;
  float d = length(p);
  float px = max(fwidth(d), 1e-4);
  // The pixel's size on the ground. Seen tilted, the ring's front and back are squeezed
  // across (px there several times the sides'): sized by px, the gap ate the runes there and they faded out, shown on the
  // sides only (the user, 06/12). The footprint's area is the same all round: the gap and the fade go by its side.
  vec2 ex = dFdx(p), ey = dFdy(p);
  float ps = max(sqrt(abs(ex.x * ey.y - ex.y * ey.x)), 1e-4);
  float a = atan(p.y, p.x);
  float rIn = uR + 0.03;
  float rOut = rIn + uBand + 0.16;
  // The runes kept clear of both rings, by a few pixels at least: touching them they read as bars between the rings
  // from afar (the user, 06/12). Their height is what is left; too few pixels for one, they fade out.
  float gap = max(0.08, 3.0 * ps);
  float r0 = rIn + gap;
  float h = max(rOut - gap - r0, 1e-3);
  // Drawn round from one point in its first half-second, its front a bright arc.
  float turn = fract((a + 3.14159) / 6.28318);
  float reveal = clamp(uAge / 0.45, 0.0, 1.0);
  float drawn = smoothstep(reveal, reveal - 0.04, turn) + step(1.0, reveal);
  float band = smoothstep(rIn - px, rIn, d) * smoothstep(rOut + px, rOut, d);
  float front = (1.0 - step(1.0, reveal)) * smoothstep(0.05, 0.0, abs(turn - reveal)) * band;
  // One ring, the inner one, as bright as the outer one was: two rings and the runes were too much (the user, 06/12).
  float rings = line(d, rIn, 0.026, px);
  // Light pooled in the band as it opens (the dial's halo).
  float k = uCore * rings * drawn + 0.8 * front + uHalo * 0.6 * band;
#ifndef LITE
  float u = (a + uRot) / 6.28318 * uCells;
  float id = mod(floor(u), uCells);
  vec2 g = vec2((fract(u) - 0.5) * 6.28318 * (r0 + 0.5 * h) / uCells, d - r0) / h;
  float s1 = glyph(g, id);
  float f1 = min(fwidth(s1), 0.5);
  float w = max(0.06, 0.6 * f1);
  float rune = (1.0 - smoothstep(w - 0.5 * f1, w + 0.5 * f1, s1)) * step(abs(g.x), 0.45) * step(0.0, g.y) * step(g.y, 1.0) * smoothstep(4.0 * ps, 7.0 * ps, h);
  // Each lights in its turn as the circle closes, flares, then glows on gently.
  float on = clamp((uAge - 0.2 - 0.35 * id / uCells) / 0.12, 0.0, 1.0);
  float lit = on * (0.55 + 1.2 * exp(-max(0.0, uAge - 0.35 - 0.35 * id / uCells) * 3.0)) * (0.85 + 0.15 * sin(uAge * 2.0 + id * 1.7));
  k += 1.6 * uDial * rune * lit;
  // Over a selected one under the mouse: a second row of runes outside, dimmer, turning the other way (in place of the
  // dial's crowns, the user, 06/12), with a fine ring between the rows, each a gap clear of it.
  if (uCrown > 0.0) {
    float h2 = 0.7 * h;
    // A fine ring between the two rows (the user, 06/12) at rOut, where the first row's runes end a gap short; the
    // second row a gap beyond it. It comes and goes with that row.
    float c0 = rOut + gap;
    float n2 = max(7.0, floor(6.28318 * (c0 + 0.5 * h2) / h2 + 0.5));
    float u2 = (a + uRot2) / 6.28318 * n2;
    float id2 = mod(floor(u2), n2) + 31.0;
    vec2 g2 = vec2((fract(u2) - 0.5) * 6.28318 * (c0 + 0.5 * h2) / n2, d - c0) / h2;
    float s2 = glyph(g2, id2);
    float f2 = min(fwidth(s2), 0.5);
    float w2 = max(0.06, 0.6 * f2);
    float rune2 = (1.0 - smoothstep(w2 - 0.5 * f2, w2 + 0.5 * f2, s2)) * step(abs(g2.x), 0.45) * step(0.0, g2.y) * step(g2.y, 1.0) * smoothstep(4.0 * ps, 7.0 * ps, h2);
    k += uCrown * (0.55 * rune2 + 0.45 * line(d, rOut, 0.01, px));
  }
#endif
  if (k < 0.004) discard;
  gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.3 * front), k);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** How far out the rune ring's mesh must reach round a ring of radius r (tiles): its second row and ring, at most. */
export const runeReach = (r: number) => r + 0.03 + 1.7 * runeBand(r) + 0.16 + 0.12 + 0.3;
/** The rune ring round a ring of radius r, in its role's colour, for the dial's mesh (planar UVs over ±outer). */
export function runeDialMaterial(color: Color, r: number, outer: number, culture: Mythology = 'scandinave'): ShaderMaterial {
  const u = (value: unknown) => ({ value });
  return new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines: { SCRIPT: SCRIPT[culture], ...(poseLite.value ? { LITE: '' } : {}) },
    uniforms: {
      uColor: u(color), uR: u(r), uOuter: u(outer), uRot: u(0), uRot2: u(0), uDial: u(0), uCore: u(0), uHalo: u(0), uCrown: u(0),
      uAge: u(0), uCells: u(runeCells(r)), uBand: u(runeBand(r)),
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}
