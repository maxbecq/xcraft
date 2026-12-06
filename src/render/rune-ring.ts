/**
 * The selection ring of a Dieux player (the user, 06/12): the circle of runes of the building pose (game/pose-runes.ts)
 * in place of the dial, in the ring's own colour (ours, an ally's, a foe's). Selected, it draws itself round from one
 * point, its runes lighting one after the other, then stays, turning slowly. One pass on the dial's own ring mesh, with
 * the dial's uniforms (render/units.ts sync drives both alike) and `uAge`, the seconds since the selection. Its lines
 * and runes keep about a pixel's width zoomed out and on a phone. Low graphics (`poseLite`): the rings alone.
 */
import { AdditiveBlending, type Color, ShaderMaterial } from 'three';
import { poseLite, RUNE_GLSL } from '../game/pose-runes';

/** The runes' band (tiles) round a ring of radius r: a little wider round a wide building, never too fine on a unit. */
export const runeBand = (r: number) => Math.min(0.45, Math.max(0.22, 0.18 + 0.06 * r));
/** Runes round a ring of radius r: about one a band's width along the band's middle, seven at least. */
export const runeCells = (r: number) => Math.max(7, Math.round((2 * Math.PI * (r + 0.11 + runeBand(r) / 2)) / runeBand(r)));

const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uR, uOuter, uRot, uDial, uCore, uHalo, uCrown, uAge, uCells, uBand;
varying vec2 vUv;
${RUNE_GLSL}
// A line at radius \`at\`, \`w\` tiles half-wide but never under most of a pixel \`px\`.
float line(float d, float at, float w, float px) { float hw = max(w, 0.6 * px); return 1.0 - smoothstep(hw - 0.5 * px, hw + 0.5 * px, abs(d - at)); }
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uOuter;
  float d = length(p);
  float px = max(fwidth(d), 1e-4);
  float a = atan(p.y, p.x);
  float rIn = uR + 0.03;
  float rOut = rIn + uBand + 0.16;
  // The runes kept clear of both rings, by a few pixels at least: touching them they read as bars between the rings
  // from afar (the user, 06/12). Their height is what is left; too few pixels for one, they fade out.
  float gap = max(0.08, 3.0 * px);
  float r0 = rIn + gap;
  float h = max(rOut - gap - r0, 1e-3);
  // Drawn round from one point in its first half-second, its front a bright arc.
  float turn = fract((a + 3.14159) / 6.28318);
  float reveal = clamp(uAge / 0.45, 0.0, 1.0);
  float drawn = smoothstep(reveal, reveal - 0.04, turn) + step(1.0, reveal);
  float band = smoothstep(rIn - px, rIn, d) * smoothstep(rOut + px, rOut, d);
  float front = (1.0 - step(1.0, reveal)) * smoothstep(0.05, 0.0, abs(turn - reveal)) * band;
  float rings = line(d, rOut, 0.026, px) + 0.65 * line(d, rIn, 0.016, px);
  // Light pooled in the band as it opens (the dial's halo).
  float k = uCore * rings * drawn + 0.8 * front + uHalo * 0.6 * band;
#ifndef LITE
  float u = (a + uRot) / 6.28318 * uCells;
  float id = mod(floor(u), uCells);
  vec2 g = vec2((fract(u) - 0.5) * 6.28318 * (r0 + 0.5 * h) / uCells, d - r0) / h;
  float w = max(0.06, 0.6 * px / h);
  float rune = (1.0 - smoothstep(w - 0.5 * px / h, w + 0.5 * px / h, runeGlyph(g, id))) * step(abs(g.x), 0.45) * step(0.0, g.y) * step(g.y, 1.0) * smoothstep(4.0 * px, 7.0 * px, h);
  // Each lights in its turn as the circle closes, flares, then glows on gently.
  float on = clamp((uAge - 0.2 - 0.35 * id / uCells) / 0.12, 0.0, 1.0);
  float lit = on * (0.55 + 1.2 * exp(-max(0.0, uAge - 0.35 - 0.35 * id / uCells) * 3.0)) * (0.85 + 0.15 * sin(uAge * 2.0 + id * 1.7));
  k += 1.6 * uDial * rune * lit;
#endif
  // Over a selected one under the mouse: a faint line further out (the dial's crown).
  k += uCrown * 0.5 * line(d, rOut + 0.14, 0.012, px);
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

/** The rune ring round a ring of radius r, in its role's colour, for the dial's mesh (planar UVs over ±outer). */
export function runeDialMaterial(color: Color, r: number, outer: number): ShaderMaterial {
  const u = (value: unknown) => ({ value });
  return new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines: poseLite.value ? { LITE: '' } : {},
    uniforms: {
      uColor: u(color), uR: u(r), uOuter: u(outer), uRot: u(0), uRot2: u(0), uDial: u(0), uCore: u(0), uHalo: u(0), uCrown: u(0),
      uAge: u(0), uCells: u(runeCells(r)), uBand: u(runeBand(r)),
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}
