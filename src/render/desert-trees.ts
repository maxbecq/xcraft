import { BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, DoubleSide, type Material, Matrix3, Mesh, MeshBasicMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { isoOffset, YAW } from '../camera';
import { currentBiome } from '../terrain';
import { canvas2d } from './canvas';

/**
 * The desert's crystal palm (piste C2, the user 19/12: « utiliser la technique utilisée pour l'yggdrasil afin de rendre
 * C2 en jeu aussi proche que possible de la maquette »; board xcraft-revues/biomes/arbres-desert/piste-c2): a dark
 * basalt trunk with glowing orange fissures forking into two or three boughs, each ending in a wide fan of amber and
 * rose crystal blades lit from within, a few dead grey blades hanging under it. Built here, not in doodads.glb: the
 * trunk a tapered tube, the blades painted alpha cards as the Yggdrasill's leaves (leaves.ts), alpha-tested so nothing
 * is sorted. Placed by decor.ts among the old alien trees, which stay. Render only.
 */

let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** Basalt: dark grey-brown grain, lengthwise streaks; its fissures in `cracks` (white on black, for the emissive). */
function barkTextures(): { map: CanvasTexture; cracks: CanvasTexture } {
  const W = 256, H = 512;
  const [cv, g] = canvas2d(W, H);
  const [cc, k] = canvas2d(W, H);
  g.fillStyle = '#2a2928';
  g.fillRect(0, 0, W, H);
  seed = 3;
  for (let i = 0; i < 900; i++) {
    const v = 30 + rnd() * 40;
    g.fillStyle = `rgba(${v + 8},${v + 2},${v},0.35)`;
    g.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 5, 8 + rnd() * 40);
  }
  k.fillStyle = '#000';
  k.fillRect(0, 0, W, H);
  // a few fissures winding round the wood as the board's, a hair of molten orange in a dark groove: one turn a
  // tile, so they meet themselves across both seams
  for (let i = 0; i < 2; i++) {
    const x0 = (i / 2 + rnd() * 0.2) * W, turn = 1;
    const pts: [number, number][] = [];
    for (let j = 0; j <= 24; j++) pts.push([x0 + turn * (j / 24) * W + (j % 24 ? (rnd() - 0.5) * 16 : 0), H - (j / 24) * H]);
    for (const [ctx, colour, w] of [[g, '#141211', 3], [g, '#f07020', 1.2], [k, '#ffffff', 1.4]] as [CanvasRenderingContext2D, string, number][]) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = w;
      ctx.lineJoin = 'round';
      for (const dx of [-W, 0, W]) {
        ctx.beginPath();
        pts.forEach(([px, py], j) => (j ? ctx.lineTo(px + dx, py) : ctx.moveTo(px + dx, py)));
        ctx.stroke();
      }
    }
  }
  const tex = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new CanvasTexture(c);
    if (srgb) t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  return { map: tex(cv, true), cracks: tex(cc, false) };
}

/**
 * A tube along `pts`, `r0` thick at its start down to `r1`, `around` sides; uv.v along its length. `knots` swellings
 * here and there and a gentle waviness, for gnarled wood (the palms'); none, smooth (the fern trees').
 */
export function tube(pts: Vector3[], r0: number, r1: number, around = 9, steps = 12, knots = 0): BufferGeometry {
  const lumps = Array.from({ length: knots }, () => [0.1 + rnd() * 0.85, rnd() * Math.PI * 2, 0.18 + rnd() * 0.22]);
  const phase = rnd() * 6;
  const curve = new CatmullRomCurve3(pts);
  // frames carried along the curve without twisting (Frenet's flip where a bough bends back would show as kinks)
  const tangents = Array.from({ length: steps + 1 }, (_, i) => curve.getTangentAt(i / steps).normalize());
  const up = Math.abs(tangents[0].y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const normals = [new Vector3().crossVectors(tangents[0], up).normalize()];
  for (let i = 1; i <= steps; i++) {
    const n = normals[i - 1].clone().addScaledVector(tangents[i], -normals[i - 1].dot(tangents[i])).normalize();
    normals.push(n);
  }
  const binormals = normals.map((n, i) => new Vector3().crossVectors(tangents[i], n));
  const len = curve.getLength();
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const c = curve.getPointAt(t);
    const r = r0 + (r1 - r0) * Math.pow(t, 0.8);
    for (let j = 0; j <= around; j++) {
      const a = (j / around) * Math.PI * 2;
      let bulge = knots ? 1 + 0.07 * Math.sin(a * 3 + t * 11 + phase) : 1;
      for (const [lt, la, amp] of lumps) {
        const da = Math.atan2(Math.sin(a - la), Math.cos(a - la));
        bulge += amp * Math.exp(-(((t - lt) / 0.07) ** 2) - (da / 0.7) ** 2);
      }
      const n = normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(binormals[i], Math.sin(a));
      const p = c.clone().addScaledVector(n, r * bulge);
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
      uv.push(j / around, (t * len) / 1.2);
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < around; j++) {
      const a = i * (around + 1) + j, b = a + around + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  return g;
}

/**
 * One crystal blade as the board paints it: a slender lance of pale rose glass (alpha 0.7, the sand shows through),
 * a clear bright rim along its edges and at its tip, its heart (the base, v = 1) amber. Coloured here, not in the
 * vertex colour, which only greys the dead ones.
 */
function bladeTexture(): CanvasTexture {
  const W = 64, H = 512;
  const [cv, g] = canvas2d(W, H);
  const shape = (inset: number) => {
    g.beginPath();
    g.moveTo(W / 2, H * 0.01 + inset * 3);
    g.bezierCurveTo(W * 0.98 - inset, H * 0.25, W * 0.85 - inset, H * 0.75, W * 0.56 - inset * 0.2, H);
    g.lineTo(W * 0.44 + inset * 0.2, H);
    g.bezierCurveTo(W * 0.15 + inset, H * 0.75, W * 0.02 + inset, H * 0.25, W / 2, H * 0.01 + inset * 3);
  };
  g.globalCompositeOperation = 'copy';
  shape(0);
  const along = g.createLinearGradient(0, H, 0, 0);
  along.addColorStop(0, 'rgba(255,138,30,1)');
  along.addColorStop(0.28, 'rgba(250,132,44,0.95)');
  along.addColorStop(0.55, 'rgba(226,118,112,0.86)');
  along.addColorStop(1, 'rgba(200,128,158,0.84)');
  g.fillStyle = along;
  g.fill();
  g.globalCompositeOperation = 'source-over';
  g.save();
  shape(0);
  g.clip();
  const ridge = g.createLinearGradient(W * 0.38, 0, W * 0.62, 0);
  ridge.addColorStop(0, 'rgba(255,255,255,0)');
  ridge.addColorStop(0.5, 'rgba(255,236,220,0.28)');
  ridge.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = ridge;
  g.fillRect(W * 0.38, 0, W * 0.24, H);
  g.restore();
  // the rim, over the body's edge
  shape(0);
  g.save();
  g.clip();
  // not down to the heart, where the blade is too narrow: there it would be all rim
  const fade = g.createLinearGradient(0, 0, 0, H * 0.8);
  fade.addColorStop(0, 'rgba(255,196,96,1)');
  fade.addColorStop(0.6, 'rgba(255,190,140,0.8)');
  fade.addColorStop(1, 'rgba(255,190,140,0)');
  g.strokeStyle = fade;
  g.lineWidth = 9;
  shape(0);
  g.stroke();
  g.restore();
  const t = new CanvasTexture(cv);
  t.flipY = false; // the canvas's top (the point) at v = 0, the blade's tip
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

interface Blades { pos: number[]; nor: number[]; uv: number[]; col: number[]; glow: number[]; idx: number[] }
/** A blade bent down along its length (`droop`), its face turned to the sky; `lit` 1 a living blade, 0 a dead one. */
function blade(b: Blades, c: Vector3, dir: Vector3, droop: number, len: number, w: number, tint: Color, lit: number): void {
  const steps = 5;
  const side = new Vector3().crossVectors(dir, new Vector3(0, 1, 0));
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
  side.normalize();
  const base = b.pos.length / 3;
  const p = c.clone();
  const d = dir.clone();
  for (let i = 0; i <= steps; i++) {
    const n = new Vector3().crossVectors(side, d).normalize();
    if (n.y < 0) n.negate();
    for (const s of [-1, 1]) {
      const q = p.clone().addScaledVector(side, (s * w) / 2);
      b.pos.push(q.x, q.y, q.z);
      b.nor.push(n.x, n.y, n.z);
      b.uv.push(s < 0 ? 0 : 1, 1 - i / steps);
      b.col.push(tint.r, tint.g, tint.b);
      b.glow.push(lit);
    }
    if (i < steps) {
      p.addScaledVector(d, len / steps);
      d.y -= droop / steps;
      d.normalize();
      b.idx.push(base + i * 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2, base + i * 2 + 3, base + i * 2 + 2);
    }
  }
}

/**
 * The boards' own paint on cards (the user 19/12: « l'usage de techniques de peinture [...] devrait permettre de
 * retrouver exactement le même visuel »): the crowns and crosiers cut out of the boards themselves, against the same
 * frame filmed bare (xcraft-revues/biomes/arbres-desert), shown unlit and untoned as painted. The camera is fixed, so a
 * card square to the view is the painting itself. World units a board pixel: the boards are the film bench's « proche ».
 */
const BOARD_PX = 1 / 300;
const VIEW = isoOffset(1).normalize();
const RIGHT = new Vector3().crossVectors(new Vector3(0, 1, 0), VIEW).normalize();
const SCREEN_UP = new Vector3().crossVectors(VIEW, RIGHT);
export interface Cards { pos: number[]; uv: number[]; idx: number[] }
/** A painting in an atlas: its rectangle there and the point (its anchor) set on the wood, in pixels. */
export interface Painting { x: number; y: number; w: number; h: number; ax: number; ay: number }
/** The painting `s` of an atlas `aw` by `ah` on a card square to the view, its anchor at `at`; `flip` mirrors it. */
export function paintedCard(c: Cards, at: Vector3, s: Painting, aw: number, ah: number, flip: boolean, scale = 1): void {
  const base = c.pos.length / 3;
  const px = BOARD_PX * scale;
  for (const [sx, sy] of [[0, s.h], [s.w, s.h], [s.w, 0], [0, 0]]) {
    const q = at.clone().addScaledVector(RIGHT, (sx - s.ax) * px * (flip ? -1 : 1)).addScaledVector(SCREEN_UP, (s.ay - sy) * px);
    c.pos.push(q.x, q.y, q.z);
    c.uv.push((s.x + sx) / aw, 1 - (s.y + sy) / ah);
  }
  c.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}
/** The cards' geometry. */
export function cardGeometry(c: Cards): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(c.pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(c.uv), 2));
  g.setIndex(c.idx);
  g.computeBoundingSphere();
  return g;
}
/** three's ACES (tonemapping_pars_fragment), its two matrices inverted, as GLSL mat3 literals. */
const glslInverse = (columns: number[]) => `mat3(${new Matrix3().fromArray(columns).invert().elements.map((v) => v.toFixed(6)).join(', ')})`;
const ACES_IN_INV = glslInverse([0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777]);
const ACES_OUT_INV = glslInverse([1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602]);
/**
 * The material of an atlas of paintings, as painted: unlit, and its colour put through the inverse of the frame's
 * filmic tone curve (post.ts: the output pass applies it to the whole frame, so `toneMapped` would not keep it off),
 * and through the inverse of the ink pass's grade (ink.ts), so that what comes out on screen is the board's own pixel.
 */
export function paintMaterial(file: string, name: string): MeshBasicMaterial {
  const map = new TextureLoader().load(`${import.meta.env.BASE_URL}textures/${file}`);
  map.colorSpace = SRGBColorSpace;
  const m = new MeshBasicMaterial({ map, transparent: true, alphaTest: 0.01, depthWrite: false, side: DoubleSide });
  m.name = name;
  const exposure = currentBiome().exposure;
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      {
        // undo ACES: its output matrix, its rational fit (a quadratic per channel), its input matrix and exposure
        vec3 y = clamp(${ACES_OUT_INV} * clamp(diffuseColor.rgb, 0.0, 0.97), 0.0, 0.99);
        vec3 qa = 1.0 - 0.983729 * y, qb = 0.0245786 - 0.4329510 * y, qc = -(0.000090537 + 0.238081 * y);
        vec3 x = (-qb + sqrt(qb * qb - 4.0 * qa * qc)) / (2.0 * qa);
        vec3 c = max(${ACES_IN_INV} * x, 0.0) * (0.6 / ${exposure.toFixed(4)});
        // and undo the ink pass's grade before it (ink.ts: saturation 1.22 round the luma, warmer shadows)
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        c -= vec3(0.035, 0.018, -0.01) * (1.0 - min(l, 1.0));
        l = dot(c, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb = max(mix(vec3(l), c, 1.0 / 1.22), 0.0);
        // under the bloom's threshold (post.ts, 0.9): the board's glow is already painted
        float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        if (lum > 0.85) diffuseColor.rgb *= 0.85 / lum;
      }`,
    );
  };
  m.customProgramCacheKey = () => `paint-${exposure}`;
  return m;
}
const WIND = { value: 0 };
/**
 * A light sway in the breeze, in the vertex shader: each vertex pushed sideways by the square of its height, so the
 * foot stays put and the crown moves most, each tree on its own beat (from where it stands); `flutter` adds the
 * quicker shiver of leaves. Chained before any other hook on the material (the fog's, terrain.ts).
 * shortcut: the shadow map does not sway (no depth material), the shadows stay still under the light motion.
 */
export function sway(m: Material, amp: number, flutter = 0): void {
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (shader, r) => {
    prev.call(m, shader, r);
    shader.uniforms.uWind = WIND;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      {
        vec3 root = vec3(0.0);
        #ifdef USE_INSTANCING
          root = instanceMatrix[3].xyz;
        #endif
        float ph = root.x * 0.73 + root.z * 1.37, h = max(transformed.y, 0.0);
        vec2 w = vec2(sin(uWind * 0.9 + ph) + 0.4 * sin(uWind * 2.3 + ph * 2.0), cos(uWind * 0.7 + ph * 1.3) * 0.6);
        transformed.xz += w * ${amp.toFixed(4)} * h * h;
        transformed.xz += vec2(sin(uWind * 3.1 + ph + transformed.x * 9.0), cos(uWind * 2.7 + ph + transformed.z * 9.0)) * ${flutter.toFixed(4)} * h;
      }`,
    );
  };
  m.customProgramCacheKey = () => `${key()}-sway${amp}-${flutter}`;
  // one clock for every tree, read off the frame's own time (the film bench fixes it frame by frame)
  m.onBeforeRender = () => {
    WIND.value = performance.now() / 1000;
  };
}
/** The two crowns of board C2 (textures/arbre-c2-couronnes.png, 427 by 238), anchored at their amber hearts. */
const CROWNS: Painting[] = [
  { x: 4, y: 4, w: 195, h: 230, ax: 138, ay: 123 },
  { x: 203, y: 4, w: 220, h: 205, ax: 70, ay: 108 },
];

const DEAD = new Color(0xc4bcbc);
/** Where the (fixed) camera looks from, as an angle round y in the palm's own frame (decor.ts sets palms nearly unturned). */
const TO_CAMERA = Math.atan2(Math.cos(YAW), Math.sin(YAW));
const WHITE = new Color(1, 1, 1);

/**
 * The crown at `c`, as the board's: a bowl of slender blades opening upward from the amber heart, from upright to
 * nearly level, their tips curling outward; dead grey ones hanging under it.
 */
function crown(b: Blades, cards: Cards, c: Vector3, size: number, k: number): void {
  const turn = rnd() * Math.PI;
  for (const [n, tilt, len] of [[5, 0.12, 1], [8, 0.5, 1], [11, 0.92, 0.95], [14, 1.35, 0.85]] as [number, number, number][]) {
    for (let i = 0; i < n; i++) {
      const a = turn + ((i + (n % 2 ? 0 : 0.5)) / n) * Math.PI * 2 + (rnd() - 0.5) * 0.1;
      // turned to the camera as the board paints it, a fan and not a star: the blades towards the eye stand up
      const t = (tilt + (rnd() - 0.5) * 0.12) * (1 - 0.75 * Math.max(0, Math.cos(a - TO_CAMERA)));
      const dir = new Vector3(Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t));
      blade(b, c, dir, 0.3 + t * 0.6, size * len * (0.92 + rnd() * 0.16), size * 0.22, WHITE, 1);
    }
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rnd() * 0.8;
    const dir = new Vector3(Math.cos(a) * 0.45, -0.7, Math.sin(a) * 0.45).normalize();
    blade(b, c.clone().add(new Vector3(0, -0.02, 0)), dir, 0.4, size * 0.62, size * 0.16, DEAD, 0);
  }
  // what is seen: the board's own crown
  const i = Math.floor(rnd() * 4);
  paintedCard(cards, c, CROWNS[i % 2], 427, 238, i > 1, k);
}

/**
 * A palm, `k` its size (1: about 1.7 high), at `at`: a thick dark trunk swaying a little up to the fork, two or three
 * boughs sweeping out from it and curving back upright, a crown at each tip.
 */
function palm(parts: BufferGeometry[], b: Blades, cards: Cards, boughs: number, at: Vector3, k: number): void {
  const lean = rnd() * Math.PI * 2;
  const s = new Vector3(Math.cos(lean), 0, Math.sin(lean));
  const fork = at.clone().addScaledVector(s, -0.03 * k).add(new Vector3(0, 0.52 * k, 0));
  parts.push(tube([at.clone().add(new Vector3(0, -0.15, 0)), at.clone().addScaledVector(s, 0.07 * k).add(new Vector3(0, 0.25 * k, 0)), fork.clone().add(new Vector3(0, 0.06 * k, 0))], 0.095 * k, 0.065 * k, 16, 12, 2));
  // the boughs spread across the screen, as on the board, not toward the camera where they would hide each other
  const turn = Math.atan2(RIGHT.z, RIGHT.x) + (rnd() - 0.5) * 0.5;
  for (let i = 0; i < boughs; i++) {
    // three ways: the middle one carries on upward
    const middle = boughs === 3 && i === 2;
    const a = turn + (middle ? Math.PI / 2 : i * Math.PI) + (rnd() - 0.5) * 0.3;
    const out = new Vector3(Math.cos(a), 0, Math.sin(a));
    const L = (middle ? 0.7 : 0.82 + rnd() * 0.1) * k;
    const o = middle ? 0.1 : boughs === 3 ? 0.8 : 0.72; // how far out it sweeps, for its length
    const at2 = (x: number, y: number) => fork.clone().addScaledVector(out, x * o * L).add(new Vector3(0, y * L, 0));
    const tip = at2(1, middle ? 0.9 : 0.72);
    parts.push(tube([fork.clone().add(new Vector3(0, -0.06 * k, 0)), at2(0.45, 0.28), at2(0.8, 0.62), tip], 0.06 * k, 0.035 * k, 14, 10, 1));
    crown(b, cards, tip, 0.44 * k, k);
  }
}

/** A kind of palm clump, as the board's pairs: the big palm of `boughs`, and a smaller one of two beside it when `pair`. */
function clump(boughs: number, pair: boolean, variant: number): { trunk: BufferGeometry; blades: BufferGeometry; crowns: BufferGeometry } {
  seed = 101 + variant * 977;
  const parts: BufferGeometry[] = [];
  const b: Blades = { pos: [], nor: [], uv: [], col: [], glow: [], idx: [] };
  const cards: Cards = { pos: [], uv: [], idx: [] };
  const wood = trunks?.palms[variant];
  if (wood) for (const [tip, k] of wood.tips) crown(b, cards, tip, 0.44 * k, k);
  else palm(parts, b, cards, boughs, new Vector3(), 1.15);
  if (pair && !wood) {
    // beside the big one on screen, a little behind it
    const side = (rnd() < 0.5 ? -1 : 1) * 1.1;
    palm(parts, b, cards, 2, RIGHT.clone().multiplyScalar(side).addScaledVector(VIEW, -0.5).setY(0), 0.9);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(b.pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(b.uv), 2));
  g.setIndex(b.idx);
  g.computeBoundingSphere();
  return { trunk: wood?.geometry ?? mergeGeometries(parts), blades: g, crowns: cardGeometry(cards) };
}

/** A tree's wood modelled in Blender (tools/blender/troncs_desert.py) and its boughs' tips: x, y, z and the tree's size. */
interface Wood { geometry: BufferGeometry; tips: [Vector3, number][] }
/** The gnarled trunks under trial (localStorage `xcraft-troncs`: a, b or c; the user's remark 601), none: the tubes. */
let trunks: { palms: Wood[]; ferns: Wood[]; bark: MeshStandardMaterial } | null = null;
export const gnarled = () => trunks;
export async function loadTrunks(): Promise<void> {
  let which: string | null = null;
  try {
    which = localStorage.getItem('xcraft-troncs');
  } catch {}
  if (trunks || !which || !/^[abc]$/.test(which)) return;
  const base = import.meta.env.BASE_URL;
  const [gltf, map, cracks] = await Promise.all([
    new GLTFLoader().loadAsync(`${base}models/troncs-${which}.glb`),
    new TextureLoader().loadAsync(`${base}textures/troncs-${which}.webp`),
    new TextureLoader().loadAsync(`${base}textures/troncs-${which}-lueur.webp`),
  ]);
  map.colorSpace = SRGBColorSpace;
  map.flipY = cracks.flipY = false;
  map.anisotropy = 4;
  const wood = (name: string): Wood => {
    const o = gltf.scene.getObjectByName(name) as Mesh;
    // modelled as the camera sees it: its x to the screen's right, its z towards the camera
    const tips = (JSON.parse(o.userData.tips) as number[][]).map(([x, y, z, k]): [Vector3, number] => [new Vector3(x, z, -y).applyAxisAngle(new Vector3(0, 1, 0), YAW), k]);
    return { geometry: o.geometry.clone().rotateY(YAW), tips };
  };
  const bark = new MeshStandardMaterial({ map, emissiveMap: cracks, emissive: new Color(0xff6a1a), emissiveIntensity: 0.7, roughness: 0.9, metalness: 0 });
  bark.name = 'gnarled_bark';
  sway(bark, 0.012);
  trunks = { palms: [0, 1, 2].map((i) => wood(`palm${i}`)), ferns: [0, 1, 2].map((i) => wood(`fern${i}`)), bark };
}

/** How many kinds of palm clump decor.ts picks among: a pair (two crowns and two), a pair (three and two), one of three alone. */
export const PALM_KINDS = 3;
let made: Mesh[][] | undefined;
/**
 * The palms' meshes, kind by kind: the trunk, the painted crowns, and the bowls of blades under them, never drawn,
 * only casting the crowns' shadows on the sand as the board's (a card square to the view would cast a sliver).
 */
export function palmMeshes(): Mesh[][] {
  if (made) return made;
  const { map, cracks } = barkTextures();
  const bark = new MeshStandardMaterial({ map, emissiveMap: cracks, emissive: new Color(0xff6a1a), emissiveIntensity: 1.6, roughness: 0.75, metalness: 0.05 });
  bark.name = 'crystal_palm_bark';
  const shade = new MeshBasicMaterial({ map: bladeTexture(), alphaTest: 0.25, colorWrite: false, depthWrite: false, side: DoubleSide });
  shade.name = 'crystal_palm_shadow';
  const paint = paintMaterial('arbre-c2-couronnes.png', 'crystal_palm_crowns');
  sway(bark, 0.012);
  sway(paint, 0.012, 0.012);
  made = ([[2, true], [3, true], [3, false]] as [number, boolean][]).map(([n, pair], i) => {
    const p = clump(n, pair, i);
    const trunk = new Mesh(p.trunk, trunks?.bark ?? bark), blades = new Mesh(p.blades, shade), crowns = new Mesh(p.crowns, paint);
    trunk.castShadow = blades.castShadow = true;
    return [trunk, blades, crowns];
  });
  return made;
}

/** The trial key (localStorage `xcraft-arbre`): c2 every alien tree a palm, f2 every one a fern tree, to set beside the boards. */
export function treeTrial(): string | null {
  try {
    return localStorage.getItem('xcraft-arbre');
  } catch {
    return null;
  }
}
