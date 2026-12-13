import { AdditiveBlending, type Color, ShaderMaterial } from 'three';

// The selection ring's dial (ticks, halo, crowns) and its opening's timing, drawn by render/units.ts.

/** The selection ring's bright line (tiles): 60 % of the first one's 0.09 (the user's choice of 2026-11-28). */
export const RING_LINE = 0.054;
/** Over a unit or building under the mouse but not selected: its ring's line alone, faint (no halo, the user's choice
 * of 2026-11-28). */
const HOVER_CORE = 0.4;
/** How far outside the ring's own radius the ticks start (tiles), at every size (they straddled the widened Conseil's
 * ring when the dial sat a fixed 0.42 out, the user's report of 2026-11-28). */
export const TICK_GAP = 0.2;
/** The dial's ticks, in tiles at every size: their spacing along the rim, a long one every fifth, and their lengths. */
export const TICK_SPACING = 0.2;
export const TICK_LONG = 0.2;
const TICK_SHORT = 0.11;
/** Where the hover's outer crown runs (tiles outside the ticks' end) and its ticks' spacing. */
export const CROWN_OUT = 0.12;
const CROWN_SPACING = 0.22;
/** How fast a dial's rim goes round (tiles a second), whatever its size: a wide one no longer races. */
export const RIM_SPEED = 1;
/** The dial once the selection's opening is over: held, fainter (the user's choice of 2026-11-29). */
const DIAL_HELD = 0.5;
/** How long the hover's crowns take to come in (no pop at the opening's end, the user's request of 2026-11-29) and to go
 * out once the mouse leaves (ms). */
const CROWN_IN_MS = 200;
const CROWN_FADE_MS = 250;
/** The halo round a ring of radius r: from the ring's line out to the ticks' end, so it spans the tick band at every
 * size (it was a fixed r + 0.3, the user's report of 2026-11-28). */
export const haloBand = (r: number): [number, number] => [r + RING_LINE, r + TICK_GAP + TICK_LONG];
/** Sides of a ring round radius r: enough that a wide one stays round (48 on any unit, about 24 a tile beyond). */
export const ringSides = (r: number) => Math.max(48, Math.ceil(r * 24));
/** How long a selection's opening lasts (ms): its dial and halo fading out. */
const OPEN_MS = 1200;
/** A ring's life between frames (render/units.ts sync). */
export interface RingState {
  picked?: boolean;
  hover?: boolean;
  /** When it was selected: its opening (dial, halo, flash) runs from then, whatever the mouse does. */
  since?: number;
  /** The hover's crowns over a selected one: whether they are wanted, how lit (0 to 1), as of when. */
  replaying?: boolean;
  crown?: number;
  crownAt?: number;
}
/**
 * A ring's opacities this frame (dial, halo, core, crowns), its state moved on. Selected: the opening plays on its own
 * clock, which the mouse never touches, and the dial stays after it, fainter. Under the mouse once that is over (still
 * there since the click, or back), the hover's crowns light on top, held while it stays (the user's report of 2026-11-28: a press's jitter cleared the hover, the release set it
 * again, and that re-entry restarted the clock without halo or flash, so the halo went out). Not selected: under the
 * mouse its line alone, faint; an order's target lights it a moment (`lit`).
 */
/** ringLook's answer, one object filled again each call (read it before the next): nothing made per ring per frame. */
const LOOK = { dial: 0, halo: 0, core: 0, crown: 0 };
const setLook = (dial: number, halo: number, core: number, crown = 0) => ((LOOK.dial = dial), (LOOK.halo = halo), (LOOK.core = core), (LOOK.crown = crown), LOOK);
export function ringLook(u: RingState, picked: boolean, hover: boolean, lit: number, now: number, building: boolean): Readonly<typeof LOOK> {
  if (picked && !u.picked) (u.since = now), (u.crown = 0);
  // Under the mouse once the opening is over, even if it never left after the click (the user's report of
  // 2026-11-29); a press's jitter falls inside the opening, whose clock the mouse never touches.
  u.replaying = picked && hover && now - (u.since ?? now) >= OPEN_MS;
  const dt = Math.min(50, now - (u.crownAt ?? now)); // a frame's worth at most: a ring hidden a while does not jump
  u.crown = u.replaying ? Math.min(1, (u.crown ?? 0) + dt / CROWN_IN_MS) : Math.max(0, (u.crown ?? 0) - dt / CROWN_FADE_MS);
  u.crownAt = now;
  u.picked = picked;
  u.hover = hover;
  if (!picked) return setLook(0, 0.4 * lit, Math.max(hover ? HOVER_CORE : 0, lit));
  const age = now - (u.since ?? now);
  const fresh = Math.max(0, 1 - age / OPEN_MS);
  // The ring is there at full strength in the very frame of the click (a fade-in read as lag), then gives a short
  // flash of light: bright round a building, soft round a unit.
  const [flashWidth, flashPower] = building ? [170, 1] : [110, 0.4];
  const flash = flashPower * Math.max(0, 1 - Math.abs(age - flashWidth) / flashWidth) ** 1.5;
  // The halo goes with the opening; the dial stays, fainter, and the ring itself settles a little dimmer.
  return setLook(Math.max(0.6 * fresh, DIAL_HELD), 0.22 * fresh + 0.45 * flash, 0.55 + 0.4 * fresh + 0.6 * flash, u.crown);
}
/** Ticks closer than this many screen pixels along the rim fade out (they would shimmer), gone at the first. */
const TICK_FADE: [number, number] = [2, 4];
/** The dial's thickening (the user's request of 2026-11-29: almost gone zoomed out or on a phone): from none at this
 * many CSS pixels a tile and above (zoomed in on a large screen, the fine dial kept) to all of it at this many and
 * below (zoomed right out, or a phone). */
const THICK_AT: [number, number] = [60, 20];
/** Thickened, its lines and ticks are at least this half-wide (CSS pixels, plus the thickening's share of the second),
 * its ticks this long (CSS pixels, plus their share), short ones this much of it; a short tick drops out where they
 * stand closer than this many of their own widths apart, the long ones (one in five) stay. */
const THICK_HALF: [number, number] = [0.5, 0.8];
const THICK_LONG: [number, number] = [4, 4];
const THICK_SHORT = 0.6;
const THICK_GAP: [number, number] = [2.5, 4];
/** How far thickened (0 to 1) a dial shown at `cssPerTile` CSS pixels a tile is (the shader's `thick`). */
export const dialThickening = (cssPerTile: number) => {
  const t = Math.min(1, Math.max(0, (THICK_AT[0] - cssPerTile) / (THICK_AT[0] - THICK_AT[1])));
  return t * t * (3 - 2 * t);
};
/** Every dial's renderer pixels per CSS pixel (set as it draws): its thickening is reckoned in CSS pixels. */
export const DIAL_RATIO = { value: 1 };
/**
 * Screen pixels a tile spans along the ground direction v, from the pixel's footprint on the ground (dx, dy: the tiles
 * one pixel right and one down covers). The view's tilt squeezes depth: one footprint for every direction (the length
 * of fwidth) made each pixel about twice too wide, so on a phone the ticks faded out entirely (the user's report of
 * 2026-11-29). The dial's shader does the same sum (DIAL_SHADER `along`); this copy is its test's.
 */
export const pixelsAlong = (dx: [number, number], dy: [number, number], v: [number, number]) =>
  Math.hypot(dy[1] * v[0] - dy[0] * v[1], dx[0] * v[1] - dx[1] * v[0]) / Math.abs(dx[0] * dy[1] - dy[0] * dx[1]);
/** How much of the ticks shows when they stand `gap` screen pixels apart along the rim. */
export const tickFade = (gap: number) => {
  const t = Math.min(1, Math.max(0, (gap - TICK_FADE[0]) / (TICK_FADE[1] - TICK_FADE[0])));
  return t * t * (3 - 2 * t);
};
/**
 * The selection's dial, all of it in one pass round a selected one (no draw added per unit): the ring's line, the
 * halo, fine ticks turning (a pixel or two wide at every size and zoom, as many as the rim needs, the rim going round
 * at one speed) and, over a selected one under the mouse, two crowns turning against each other (the user's
 * choices of 2026-11-29). Drawn from the ring geometry's planar UVs; `uR` is the ring's radius.
 */
const DIAL_SHADER = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uR, uOuter, uN, uNc, uRot, uRot2, uDial, uCore, uHalo, uCrown, uRatio;
    varying vec2 vUv;
    const float TAU = 6.2831853;
    // One screen pixel in tiles along the ground direction v (pixelsAlong): along the rim for the ticks' width and
    // spacing, across it for the lines' and ticks' lengths.
    float along(vec2 dx, vec2 dy, vec2 v) {
      return abs(dx.x * dy.y - dy.x * dx.y) / max(length(vec2(dy.y * v.x - dy.x * v.y, dx.x * v.y - dx.y * v.x)), 1e-6);
    }
    // How much of a line \`hw\` tiles half-wide covers at distance \`d\`, smoothed over one pixel \`px\`.
    float cover(float d, float hw, float px) { return 1.0 - smoothstep(hw - 0.5 * px, hw + 0.5 * px, d); }
    // From radius r0 out to r1, edges smoothed over a pixel.
    float span(float d, float r0, float r1, float px) { return smoothstep(r0 - 0.5 * px, r0 + 0.5 * px, d) * (1.0 - smoothstep(r1 - 0.5 * px, r1 + 0.5 * px, d)); }
    // n ticks round the circle turned by rot, a long one every \`every\`, from r0 out. Thickened (\`th\`: CSS pixels
    // half-wide \`hw\`, long \`len\`, \`ct\`/\`cr\` a CSS pixel in tiles along and across the rim), the short ones drop out
    // where they would crowd and the long ones stay; never under a few pixels apart, so they never shimmer.
    float ticks(float a, float d, float n, float rot, float every, float r0, float lenLong, float lenShort, float pt, float pr, float hw, float len, float ct, float cr) {
      float u = (a + rot) / TAU * n;
      float k = floor(u + 0.5);
      bool big = mod(k, every) < 0.5;
      float x = abs(u - k) * TAU * d / n;
      float w = (big ? 1.0 : 0.7) * max(pt, hw * ct);
      float l = big ? max(lenLong, len * cr) : max(lenShort, ${THICK_SHORT.toFixed(2)} * len * cr);
      float on = cover(x, w, pt) * span(d, r0, r0 + l, pr);
      float gap = TAU * d / n / pt;
      float room = big ? 1.0 : smoothstep(${THICK_GAP[0].toFixed(1)}, ${THICK_GAP[1].toFixed(1)}, TAU * d / n / (2.0 * w));
      return on * (big ? 1.0 : 0.65) * room * smoothstep(${TICK_FADE[0].toFixed(1)}, ${TICK_FADE[1].toFixed(1)}, big ? gap * every : gap);
    }
    void main() {
      vec2 p = (vUv * 2.0 - 1.0) * uOuter;
      float d = length(p);
      vec2 dx = dFdx(p), dy = dFdy(p);
      vec2 n = p / max(d, 1e-4);
      float pt = max(along(dx, dy, vec2(-n.y, n.x)), 1e-4); // one screen pixel along the rim, in tiles
      float pr = max(along(dx, dy, n), 1e-4); // and across it
      // Thickened as the dial shows smaller (dialThickening): screen x is never squeezed by the tilt.
      float ratio = max(uRatio, 0.1);
      float thick = 1.0 - smoothstep(${THICK_AT[1].toFixed(1)}, ${THICK_AT[0].toFixed(1)}, 1.0 / (max(length(dx), 1e-6) * ratio));
      float hw = ${THICK_HALF[0].toFixed(2)} + ${THICK_HALF[1].toFixed(2)} * thick;
      float len = ${THICK_LONG[0].toFixed(1)} + ${THICK_LONG[1].toFixed(1)} * thick;
      float ct = pt * ratio, cr = pr * ratio; // a CSS pixel in tiles, along and across the rim
      float a = atan(p.y, p.x);
      float r0 = uR + ${TICK_GAP.toFixed(3)};
      float core = cover(abs(d - uR - ${(RING_LINE / 2).toFixed(4)}), max(max(${(RING_LINE / 2).toFixed(4)}, 0.6 * pr), thick * hw * cr), pr);
      float halo = smoothstep(uR, uR + ${(RING_LINE + 0.03).toFixed(3)}, d) * (1.0 - smoothstep(r0 + ${(TICK_LONG * 0.6).toFixed(3)}, r0 + ${(TICK_LONG * 1.2).toFixed(3)}, d));
      float k = uCore * core + uHalo * halo + uDial * ticks(a, d, uN, uRot, 5.0, r0, ${TICK_LONG.toFixed(3)}, ${TICK_SHORT.toFixed(3)}, pt, pr, thick * hw, thick * len, ct, cr);
      if (uCrown > 0.0) {
        float rc = r0 + ${(TICK_LONG + CROWN_OUT).toFixed(3)};
        float crown = 0.4 * cover(abs(d - rc), max(0.5 * pr, thick * hw * cr), pr) + ticks(a, d, uNc, uRot2, 4.0, rc, 0.2, 0.12, pt, pr, thick * hw, thick * len, ct, cr);
        k += uCrown * 0.8 * crown; // no inner dashes (the user's request of 2026-11-29)
      }
      gl_FragColor = vec4(uColor, k);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};
/** Ticks round a circle of radius `at`, `spacing` tiles apart along it, a multiple of `every` (at least four of those). */
const tickCount = (at: number, spacing: number, every: number) => Math.max(every * 4, Math.round((2 * Math.PI * at) / spacing / every) * every);
/** The selection dial round a ring of radius r, in its owner's colour: its mesh's material (own uniforms). */
export function dialMaterial(color: Color, r: number, outer: number): ShaderMaterial {
  const r0 = r + TICK_GAP;
  const rc = r0 + TICK_LONG + CROWN_OUT;
  const u = (value: unknown) => ({ value });
  return new ShaderMaterial({
    ...DIAL_SHADER,
    uniforms: {
      uColor: u(color), uR: u(r), uOuter: u(outer), uN: u(tickCount(r0, TICK_SPACING, 5)), uNc: u(tickCount(rc, CROWN_SPACING, 4)),
      uRot: u(0), uRot2: u(0), uDial: u(0), uCore: u(0), uHalo: u(0), uCrown: u(0), uRatio: DIAL_RATIO,
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}
