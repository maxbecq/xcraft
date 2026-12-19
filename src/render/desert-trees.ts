import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, DoubleSide, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { YAW } from '../camera';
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
  // a few long fissures winding up the wood, a hair of molten orange in a dark groove
  for (let i = 0; i < 4; i++) {
    let x = rnd() * W, y = H;
    const pts: [number, number][] = [[x, y]];
    while (y > 0) {
      y -= 14 + rnd() * 26;
      x += (rnd() - 0.5) * 34;
      pts.push([x, y]);
    }
    for (const [ctx, colour, w] of [[g, '#141211', 4], [g, '#f07020', 1.6], [k, '#ffffff', 1.8]] as [CanvasRenderingContext2D, string, number][]) {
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

/** A tube along `pts`, `r0` thick at its start down to `r1`, `around` sides; uv.v along its length. */
export function tube(pts: Vector3[], r0: number, r1: number, around = 9, steps = 12): BufferGeometry {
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
      const n = normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(binormals[i], Math.sin(a));
      const p = c.clone().addScaledVector(n, r);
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

let crystal: MeshLambertMaterial | undefined;
/**
 * Glass: blended (the painted alpha lets the ground through), not written to the depth so the blades of a crown
 * overlap without cutting each other out; alpha-tested still for the shadow's shape. Lit from within: a little all
 * along, the amber heart most; dead blades grey and unlit.
 */
function crystalMaterial(): MeshLambertMaterial {
  if (crystal) return crystal;
  const m = new MeshLambertMaterial({ map: bladeTexture(), alphaTest: 0.25, transparent: true, depthWrite: false, side: DoubleSide, vertexColors: true });
  m.name = 'crystal_palm_blades';
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float aGlow;\nvarying float vGlow;\nvarying float vHeart;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vGlow = aGlow;
      vHeart = uv.y;`,
    );
    shader.fragmentShader = `varying float vGlow;\nvarying float vHeart;\n${shader.fragmentShader}`
      .replace('#include <map_fragment>', `#include <map_fragment>\n      diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, vGlow);`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n      normal *= faceDirection;`)
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
      reflectedLight.directDiffuse *= mix(1.0, 0.38, vGlow);
      reflectedLight.indirectDiffuse *= mix(1.0, 0.6, vGlow);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
      totalEmissiveRadiance += vGlow * (diffuseColor.rgb * 0.18 + vec3(1.0, 0.32, 0.03) * 0.7 * pow(vHeart, 1.1) + vec3(1.0, 0.6, 0.35) * 0.3 * pow(1.0 - vHeart, 3.0));`,
      );
  };
  m.customProgramCacheKey = () => 'crystal_palm_blades';
  crystal = m;
  return m;
}

/** A soft warm glow (radial, white: the material colours it), for the crossed cards round each heart. */
function glowTexture(): CanvasTexture {
  const S = 64;
  const [cv, g] = canvas2d(S);
  const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, S, S);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  return t;
}

const DEAD = new Color(0xc4bcbc);
/** Where the (fixed) camera looks from, as an angle round y in the palm's own frame (decor.ts sets palms nearly unturned). */
const TO_CAMERA = Math.atan2(Math.cos(YAW), Math.sin(YAW));
const WHITE = new Color(1, 1, 1);

/**
 * The crown at `c`, as the board's: a bowl of slender blades opening upward from the amber heart, from upright to
 * nearly level, their tips curling outward; dead grey ones hanging under it.
 */
function crown(b: Blades, halo: number[], c: Vector3, size: number): void {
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
  // the glow: three cards crossed round the heart
  const h = size * 0.22;
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3;
    const u = new Vector3(Math.cos(a) * h, 0, Math.sin(a) * h), v = new Vector3(0, h, 0);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const q = c.clone().addScaledVector(u, x).addScaledVector(v, y);
      halo.push(q.x, q.y, q.z, (x + 1) / 2, (y + 1) / 2);
    }
  }
}

/**
 * A palm, `k` its size (1: about 1.7 high), at `at`: a thick dark trunk swaying a little up to the fork, two or three
 * boughs sweeping out from it and curving back upright, a crown at each tip.
 */
function palm(parts: BufferGeometry[], b: Blades, halo: number[], boughs: number, at: Vector3, k: number): void {
  const sway = rnd() * Math.PI * 2;
  const s = new Vector3(Math.cos(sway), 0, Math.sin(sway));
  const fork = at.clone().addScaledVector(s, -0.03 * k).add(new Vector3(0, 0.72 * k, 0));
  parts.push(tube([at.clone().add(new Vector3(0, -0.15, 0)), at.clone().addScaledVector(s, 0.07 * k).add(new Vector3(0, 0.35 * k, 0)), fork.clone().add(new Vector3(0, 0.06 * k, 0))], 0.11 * k, 0.08 * k, 10, 8));
  const turn = rnd() * Math.PI * 2;
  for (let i = 0; i < boughs; i++) {
    // three ways: the middle one carries on upward
    const middle = boughs === 3 && i === 2;
    const a = turn + (middle ? Math.PI / 2 : i * Math.PI) + (rnd() - 0.5) * 0.4;
    const out = new Vector3(Math.cos(a), 0, Math.sin(a));
    const L = (middle ? 0.5 : 0.62 + rnd() * 0.1) * k;
    const o = middle ? 0.15 : boughs === 3 ? 0.7 : 0.6; // how far out it sweeps, for its length
    const at2 = (x: number, y: number) => fork.clone().addScaledVector(out, x * o * L).add(new Vector3(0, y * L, 0));
    const tip = at2(1, 0.9);
    parts.push(tube([fork.clone(), at2(0.5, 0.25), at2(0.85, 0.6), tip], 0.085 * k, 0.05 * k, 9, 8));
    crown(b, halo, tip, 0.44 * k);
  }
}

/** A kind of palm clump, as the board's pairs: the big palm of `boughs`, and a smaller one of two beside it when `pair`. */
function clump(boughs: number, pair: boolean, variant: number): { trunk: BufferGeometry; blades: BufferGeometry; halo: BufferGeometry } {
  seed = 101 + variant * 977;
  const parts: BufferGeometry[] = [];
  const b: Blades = { pos: [], nor: [], uv: [], col: [], glow: [], idx: [] };
  const halo: number[] = [];
  palm(parts, b, halo, boughs, new Vector3(), 1.15);
  if (pair) {
    const a = rnd() * Math.PI * 2;
    palm(parts, b, halo, 2, new Vector3(Math.cos(a) * 0.75, 0, Math.sin(a) * 0.75), 0.9);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(b.pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(b.nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(b.uv), 2));
  g.setAttribute('color', new BufferAttribute(new Float32Array(b.col), 3));
  g.setAttribute('aGlow', new BufferAttribute(new Float32Array(b.glow), 1));
  g.setIndex(b.idx);
  g.computeBoundingSphere();
  const hp: number[] = [], huv: number[] = [], hi: number[] = [];
  for (let i = 0; i < halo.length / 5; i++) {
    hp.push(halo[i * 5], halo[i * 5 + 1], halo[i * 5 + 2]);
    huv.push(halo[i * 5 + 3], halo[i * 5 + 4]);
    if (i % 4 === 0) hi.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  const h = new BufferGeometry();
  h.setAttribute('position', new BufferAttribute(new Float32Array(hp), 3));
  h.setAttribute('uv', new BufferAttribute(new Float32Array(huv), 2));
  h.setIndex(hi);
  h.computeBoundingSphere();
  return { trunk: mergeGeometries(parts), blades: g, halo: h };
}

/** How many kinds of palm clump decor.ts picks among: a pair (two crowns and two), a pair (three and two), one of three alone. */
export const PALM_KINDS = 3;
let made: Mesh[][] | undefined;
/** The palms' meshes, kind by kind: trunk, blades, halo (only the first two cast a shadow). */
export function palmMeshes(): Mesh[][] {
  if (made) return made;
  const { map, cracks } = barkTextures();
  const bark = new MeshStandardMaterial({ map, emissiveMap: cracks, emissive: new Color(0xff6a1a), emissiveIntensity: 1.6, roughness: 0.75, metalness: 0.05 });
  bark.name = 'crystal_palm_bark';
  const glow = new MeshBasicMaterial({ map: glowTexture(), color: 0xff6410, transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
  glow.name = 'crystal_palm_halo';
  made = ([[2, true], [3, true], [3, false]] as [number, boolean][]).map(([n, pair], i) => {
    const p = clump(n, pair, i);
    const trunk = new Mesh(p.trunk, bark), blades = new Mesh(p.blades, crystalMaterial()), halo = new Mesh(p.halo, glow);
    trunk.castShadow = blades.castShadow = true;
    return [trunk, blades, halo];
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
