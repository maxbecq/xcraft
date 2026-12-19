import { BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, DoubleSide, Mesh, MeshLambertMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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
  g.fillStyle = '#2e2a28';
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
    for (const [ctx, colour, w] of [[g, '#120d0b', 6], [g, '#e8641c', 2.2], [k, '#ffffff', 2.6]] as [CanvasRenderingContext2D, string, number][]) {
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
function tube(pts: Vector3[], r0: number, r1: number, around = 9, steps = 12): BufferGeometry {
  const curve = new CatmullRomCurve3(pts);
  const frames = curve.computeFrenetFrames(steps, false);
  const len = curve.getLength();
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const c = curve.getPointAt(t);
    const r = r0 + (r1 - r0) * Math.pow(t, 0.8);
    for (let j = 0; j <= around; j++) {
      const a = (j / around) * Math.PI * 2;
      const n = frames.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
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
 * One crystal blade as the board paints it: a long lance, its heart (the base, v = 1) molten gold, rose further out,
 * one face of the crystal darker than the other, a pale ridge, a bright rim along its edges and at its tip. Coloured
 * here, not in the vertex colour, which only darkens the dead ones.
 */
function bladeTexture(): CanvasTexture {
  const W = 128, H = 512;
  const [cv, g] = canvas2d(W, H);
  const shape = (inset: number) => {
    g.beginPath();
    g.moveTo(W / 2, H * 0.015 + inset * 2);
    g.bezierCurveTo(W * 1.02 - inset, H * 0.22, W * 0.92 - inset, H * 0.72, W * 0.6 - inset * 0.3, H);
    g.lineTo(W * 0.42 + inset * 0.3, H);
    g.bezierCurveTo(W * 0.08 + inset, H * 0.72, W * -0.02 + inset, H * 0.22, W / 2, H * 0.015 + inset * 2);
  };
  shape(0);
  g.fillStyle = '#ffd890';
  g.fill();
  shape(4);
  const along = g.createLinearGradient(0, H, 0, 0);
  along.addColorStop(0, '#ff9a1e');
  along.addColorStop(0.3, '#f5823c');
  along.addColorStop(0.65, '#e07a7e');
  along.addColorStop(1, '#e9a0a4');
  g.fillStyle = along;
  g.fill();
  g.save();
  shape(4);
  g.clip();
  g.fillStyle = 'rgba(150,60,80,0.22)';
  g.fillRect(0, 0, W / 2, H);
  const ridge = g.createLinearGradient(W * 0.4, 0, W * 0.6, 0);
  ridge.addColorStop(0, 'rgba(255,255,255,0)');
  ridge.addColorStop(0.5, 'rgba(255,245,225,0.55)');
  ridge.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = ridge;
  g.fillRect(W * 0.4, 0, W * 0.2, H);
  g.restore();
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

interface Blades { pos: number[]; nor: number[]; uv: number[]; col: number[]; glow: number[]; idx: number[] }
/** A blade bent down along its length (`droop`), its face turned to the sky; `lit` 1 a living blade, 0 a dead one. */
function blade(b: Blades, c: Vector3, dir: Vector3, droop: number, len: number, w: number, tint: Color, lit: number): void {
  const steps = 4;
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
/** Lambert as the Yggdrasill's leaves; the painted colour shines out of the blade (its heart most), dead blades unlit. */
function crystalMaterial(): MeshLambertMaterial {
  if (crystal) return crystal;
  const m = new MeshLambertMaterial({ map: bladeTexture(), alphaTest: 0.5, side: DoubleSide, vertexColors: true });
  m.name = 'crystal_palm_blades';
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float aGlow;\nvarying float vGlow;\nvarying float vHeart;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vGlow = aGlow;
      vHeart = uv.y;`,
    );
    shader.fragmentShader = `varying float vGlow;\nvarying float vHeart;\n${shader.fragmentShader}`
      // the dead blades grey crystal, not the living ones' amber
      .replace('#include <map_fragment>', `#include <map_fragment>\n      diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, vGlow);`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n      normal *= faceDirection;`)
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
      reflectedLight.directDiffuse *= mix(1.0, 0.7, vGlow);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
      totalEmissiveRadiance += vGlow * (diffuseColor.rgb * 0.12 + vec3(1.0, 0.72, 0.28) * 1.4 * pow(vHeart, 9.0));`,
      );
  };
  m.customProgramCacheKey = () => 'crystal_palm_blades';
  crystal = m;
  return m;
}

const DEAD = new Color(0x9a9694);
const WHITE = new Color(1, 1, 1);

/** The fan at `c`, opening round `axis` (up and out from the trunk): wide blades sprayed out, four dead ones hanging. */
function fan(b: Blades, c: Vector3, axis: Vector3, size: number): void {
  const ref = Math.abs(axis.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  const u = new Vector3().crossVectors(axis, ref).normalize();
  const v = new Vector3().crossVectors(axis, u).normalize();
  const n = 34;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.25;
    const tilt = 0.25 + rnd() * 0.9;
    const r = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
    const dir = axis.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(r, Math.sin(tilt)).normalize();
    blade(b, c, dir, 0.1 + tilt * 0.3, size * (0.85 + rnd() * 0.25), size * 0.3, WHITE, 1);
  }
  for (let i = 0; i < 4; i++) {
    const a = rnd() * Math.PI * 2;
    const dir = new Vector3(Math.cos(a) * 0.7, -0.35, Math.sin(a) * 0.7).normalize();
    blade(b, c.clone().addScaledVector(axis, -0.03), dir, 0.9, size * 0.7, size * 0.16, DEAD, 0);
  }
}

/** A palm of `boughs` (2 or 3) at `at`, `k` its size (1: about 1.8 high): the trunk leans a little, forks, each bough curving up and out to its fan. */
function palm(parts: BufferGeometry[], b: Blades, boughs: number, at: Vector3, k: number): void {
  const lean = new Vector3(rnd() - 0.5, 0, rnd() - 0.5).normalize().multiplyScalar(0.1 * k);
  const fork = at.clone().add(new Vector3(lean.x, 0.7 * k, lean.z));
  parts.push(tube([at.clone().add(new Vector3(0, -0.15, 0)), at.clone().add(new Vector3(lean.x * 0.3, 0.32 * k, lean.z * 0.3)), fork.clone().add(new Vector3(0, 0.06 * k, 0))], 0.11 * k, 0.075 * k));
  const turn = rnd() * Math.PI * 2;
  for (let i = 0; i < boughs; i++) {
    const a = turn + (i / boughs) * Math.PI * 2 + (rnd() - 0.5) * 0.5;
    const out = new Vector3(Math.cos(a), 0, Math.sin(a));
    const reach = (0.3 + rnd() * 0.14) * k, rise = (0.45 + rnd() * 0.2) * k;
    const mid = fork.clone().addScaledVector(out, reach * 0.4).add(new Vector3(0, rise * 0.6, 0));
    const tip = fork.clone().addScaledVector(out, reach).add(new Vector3(0, rise, 0));
    parts.push(tube([fork.clone(), mid, tip], 0.065 * k, 0.035 * k, 8, 8));
    fan(b, tip, out.clone().multiplyScalar(0.3).add(new Vector3(0, 1, 0)).normalize(), 0.64 * k);
  }
}

/** A kind of palm clump, as the board's pairs: the big palm of `boughs`, and a smaller one beside it when `pair`. */
function clump(boughs: number, pair: boolean, variant: number): { trunk: BufferGeometry; blades: BufferGeometry } {
  seed = 101 + variant * 977;
  const parts: BufferGeometry[] = [];
  const b: Blades = { pos: [], nor: [], uv: [], col: [], glow: [], idx: [] };
  palm(parts, b, boughs, new Vector3(), 1);
  if (pair) {
    const a = rnd() * Math.PI * 2;
    palm(parts, b, 2, new Vector3(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55), 0.72);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(b.pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(b.nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(b.uv), 2));
  g.setAttribute('color', new BufferAttribute(new Float32Array(b.col), 3));
  g.setAttribute('aGlow', new BufferAttribute(new Float32Array(b.glow), 1));
  g.setIndex(b.idx);
  g.computeBoundingSphere();
  return { trunk: mergeGeometries(parts), blades: g };
}

/** How many kinds of palm clump decor.ts picks among: a pair (two boughs and a small one), a pair (three and a small one), one alone. */
export const PALM_KINDS = 3;
let made: Mesh[][] | undefined;
/** The palms' meshes, kind by kind: [trunk, blades]. */
export function palmMeshes(): Mesh[][] {
  if (made) return made;
  const { map, cracks } = barkTextures();
  const bark = new MeshStandardMaterial({ map, emissiveMap: cracks, emissive: new Color(0xff6a1a), emissiveIntensity: 1.6, roughness: 0.75, metalness: 0.05 });
  bark.name = 'crystal_palm_bark';
  made = ([[2, true], [3, true], [2, false]] as [number, boolean][]).map(([n, pair], i) => {
    const p = clump(n, pair, i);
    return [new Mesh(p.trunk, bark), new Mesh(p.blades, crystalMaterial())];
  });
  return made;
}

/** The trial key (localStorage `xcraft-arbre` = c2): every alien tree a palm, to set beside the board. */
export function allPalms(): boolean {
  try {
    return localStorage.getItem('xcraft-arbre') === 'c2';
  } catch {
    return false;
  }
}
