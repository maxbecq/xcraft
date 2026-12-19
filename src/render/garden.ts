import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, DoubleSide, ExtrudeGeometry, Group, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Shape, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvas2d } from './canvas';

/**
 * The violet gardens' scenery (Biome.decorAdd on `violet`, mock-up 4 validated 19/12), drawn here rather than in
 * doodads.glb, the foliage as painted alpha cards like the Yggdrasill's (leaves.ts): `planter`, a hexagonal stone
 * planter full of glowing violet-white shrubs; `planterlong`, a long one; `glowtree`, a small tree with a dark trunk and
 * a wide crown of glowing leaves. Each lays a soft violet glow on the ground round it. Every part's material is marked
 * `garden`, so decor.ts neither tints nor weathers it. Render only.
 */

let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/**
 * Painted leaf clusters, four in a 2×2 atlas: sprays of pointed leaves, violet ones and pale lilac-white ones, darker
 * low in the cluster, lighter at their points and where the light catches its top. The colour is the glow too.
 */
function leafAtlas(): CanvasTexture {
  const S = 512, C = S / 2;
  const [cv, g] = canvas2d(S);
  seed = 17;
  // Two kinds of leaf, as on the mock-up: saturated violet ones (the trees' cells 0 to 2, a third pale among them) and
  // pale lilac-white ones (cell 3, the planters' shrubs, a few violet among them).
  const violet = [[56, 30, 104], [122, 78, 192], [184, 152, 234]];
  const white = [[110, 98, 150], [196, 184, 228], [236, 228, 252]];
  const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell % 2) * C, oy = Math.floor(cell / 2) * C;
    g.save();
    g.beginPath();
    g.rect(ox, oy, C, C);
    g.clip();
    // Pinnate sprays: a thin stalk out from the middle, leaflets in pairs along it and one at its end.
    const leaves: { x: number; y: number; rot: number; len: number; kind: number[][] }[] = [];
    const sprays = 5;
    for (let i = 0; i < sprays; i++) {
      const a = (i / sprays) * Math.PI * 2 + rnd() * 0.8;
      const kind = rnd() < (cell === 3 ? 0.75 : 0.35) ? white : violet;
      const reach = C * (0.3 + rnd() * 0.1);
      const [dx, dy] = [Math.cos(a), Math.sin(a) * 0.85];
      const [sx, sy] = [ox + C / 2 + dx * C * 0.04, oy + C / 2 + dy * C * 0.04];
      g.strokeStyle = 'rgba(60,40,70,0.8)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(sx + dx * reach, sy + dy * reach);
      g.stroke();
      for (let k = 1; k <= 4; k++) {
        const t = k / 4;
        const cx = sx + dx * reach * t * 0.92, cy = sy + dy * reach * t * 0.92;
        const len = C * (0.15 + 0.04 * (1 - t)) * (0.85 + rnd() * 0.3);
        for (const side of k === 4 ? [0] : [-1, 1]) leaves.push({ x: cx, y: cy, rot: a + side * (0.85 + rnd() * 0.25), len, kind });
      }
    }
    leaves.sort((p, q) => q.y - p.y); // lower ones first: the lit upper leaves lie over them
    for (const l of leaves) {
      const up = Math.min(1, Math.max(0, 1.1 - (l.y - oy) / C + (rnd() - 0.5) * 0.5)); // 1 at the cluster's top
      const [lo, md, hi] = l.kind;
      const base = up < 0.5 ? mix(lo, md, up * 2) : mix(md, hi, (up - 0.5) * 2);
      const tipC = mix(base, hi, 0.5);
      const w = l.len * 0.32;
      g.save();
      g.translate(l.x, l.y);
      g.rotate(l.rot);
      // the leaf from its stalk (x = 0) to its point (x = len), lighter towards the point
      const grad = g.createLinearGradient(0, 0, l.len, 0);
      grad.addColorStop(0, `rgb(${base[0]},${base[1]},${base[2]})`);
      grad.addColorStop(1, `rgb(${tipC[0]},${tipC[1]},${tipC[2]})`);
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(l.len * 0.3, -w, l.len * 0.7, -w * 0.7, l.len, 0);
      g.bezierCurveTo(l.len * 0.7, w * 0.7, l.len * 0.3, w, 0, 0);
      g.fillStyle = grad;
      g.fill();
      g.strokeStyle = 'rgba(30,10,50,0.45)';
      g.lineWidth = 1;
      g.stroke();
      g.strokeStyle = `rgba(40,16,70,${0.25 + (1 - up) * 0.2})`;
      g.beginPath();
      g.moveTo(l.len * 0.08, 0);
      g.lineTo(l.len * 0.85, 0);
      g.stroke();
      g.restore();
    }
    g.restore();
  }
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A round soft glow, white (the material colours it). */
function glowTexture(): CanvasTexture {
  const S = 64;
  const [cv, g] = canvas2d(S);
  const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, S, S);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** The atlas cells of the trees' violet leaves, and of the planters' pale ones. */
const TREE = [0, 1, 2];
const SHRUB = [3, 3, 3, 0];

/** Leaf cards at `c`, half-size `h`, from one of `cells` of the atlas: three crossed upright planes and one lying. */
function cards(out: BufferGeometry[], c: Vector3, h: number, cells = TREE): void {
  const cell = cells[Math.floor(rnd() * cells.length)];
  const [u0, v0] = [(cell % 2) * 0.5, (1 - Math.floor(cell / 2)) * 0.5]; // the canvas's top row is v 0.5 to 1
  const turn = rnd() * Math.PI;
  const planes: PlaneGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const p = new PlaneGeometry(h * 2, h * 1.7);
    p.rotateY(turn + (i * Math.PI) / 3);
    planes.push(p);
  }
  const top = new PlaneGeometry(h * 2.1, h * 2.1);
  top.rotateX(-Math.PI / 2);
  top.rotateY(turn);
  top.translate(0, h * 0.25, 0);
  planes.push(top);
  for (const p of planes) {
    const uv = p.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.5, v0 + uv.getY(i) * 0.5);
    p.translate(c.x, c.y, c.z);
    out.push(p.toNonIndexed());
  }
}

/** A tube along `pts`, from `r0` thick down to `r1` (no uv: the bark is plain). */
function tube(pts: Vector3[], r0: number, r1: number, around = 7, steps = 8): BufferGeometry {
  const curve = new CatmullRomCurve3(pts);
  const frames = curve.computeFrenetFrames(steps, false);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const c = curve.getPointAt(t);
    const r = r0 + (r1 - r0) * t;
    for (let j = 0; j <= around; j++) {
      const a = (j / around) * Math.PI * 2;
      const n = frames.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
      const p = c.clone().addScaledVector(n, r);
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
      uv.push(j / around, t);
    }
  }
  for (let i = 0; i < steps; i++)
    for (let j = 0; j < around; j++) {
      const a = i * (around + 1) + j, b = a + around + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  return g.toNonIndexed();
}

/** A hexagon of radius `r` (less `inset`), its two end corners pushed out `long` along x: a planter's outline. */
function hexShape(r: number, long: number, inset = 0): Shape {
  const s = new Shape();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = Math.cos(a) * (r - inset) + Math.sign(Math.round(Math.cos(a) * 100)) * long;
    const z = Math.sin(a) * (r - inset);
    if (i) s.lineTo(x, z);
    else s.moveTo(x, z);
  }
  return s;
}

interface Materials { stone: MeshStandardMaterial; paving: MeshStandardMaterial; soil: MeshStandardMaterial; bark: MeshStandardMaterial; leaves: MeshLambertMaterial; glow: MeshBasicMaterial }
let made: Materials | undefined;
function materials(): Materials {
  if (made) return made;
  const atlas = leafAtlas();
  made = {
    stone: new MeshStandardMaterial({ color: 0xb0aeb6, roughness: 0.9 }),
    paving: new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    soil: new MeshStandardMaterial({ color: 0x241f2a, roughness: 1 }),
    bark: new MeshStandardMaterial({ color: 0x8a7c88, roughness: 0.95 }),
    // Lit from within: the painted colour is the glow as well, so the shaded side stays violet, not grey.
    leaves: new MeshLambertMaterial({ map: atlas, emissiveMap: atlas, emissive: new Color(0xffffff), emissiveIntensity: 0.28, alphaTest: 0.4, side: DoubleSide }),
    glow: new MeshBasicMaterial({ map: glowTexture(), color: 0x8a4cff, transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false }),
  };
  made.glow.userData.noShadow = true; // decor.ts: a light on the ground casts no shadow
  return made;
}

/** A soft violet glow on the ground, `w` by `d`. */
function glow(g: Group, w: number, d: number): void {
  const halo = new PlaneGeometry(w, d);
  halo.rotateX(-Math.PI / 2);
  halo.translate(0, 0.05, 0);
  g.add(new Mesh(halo, materials().glow));
}

/**
 * The island of old paving the garden stands on (mock-up 1): small hexagonal slabs of dark stone round it, `r` out,
 * fewer towards the edge, the sand showing in the joints; each slab a little lighter or darker.
 */
function paving(g: Group, r: number): void {
  const slabs: BufferGeometry[] = [];
  const size = 0.19; // a slab's radius, about the ground's own paving (mixedground.ts)
  const [dx, dz] = [size * 1.5, size * Math.sqrt(3)];
  for (let i = -11; i <= 11; i++)
    for (let j = -11; j <= 11; j++) {
      const x = i * dx, z = j * dz + (i & 1 ? dz / 2 : 0);
      const d = Math.hypot(x, z) / r;
      if (d > 1 || rnd() < Math.max(0, d - 0.55) * 2) continue;
      const hex = new ExtrudeGeometry(hexShape(size, 0, 0.02), { depth: 0.05, bevelEnabled: false });
      hex.rotateX(-Math.PI / 2);
      hex.translate(x, -0.01, z);
      const v = 0.14 + rnd() * 0.06; // linear: the grey of the mock-ups' paving
      const n = hex.getAttribute('position').count;
      hex.setAttribute('color', new BufferAttribute(new Float32Array(n * 3).map((_, k) => v * (k % 3 === 2 ? 1.06 : 1)), 3));
      slabs.push(hex.toNonIndexed());
    }
  if (slabs.length) g.add(new Mesh(mergeGeometries(slabs), materials().paving));
}

/** The planter's stone rim (a hollow hexagonal wall) and its soil. */
function planter(g: Group, r: number, long: number, h: number): void {
  const m = materials();
  const wall = hexShape(r, long);
  wall.holes.push(hexShape(r, long, 0.1));
  const rim = new ExtrudeGeometry(wall, { depth: h, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 1 });
  rim.rotateX(-Math.PI / 2);
  const soil = new ExtrudeGeometry(hexShape(r, long, 0.09), { depth: h * 0.8, bevelEnabled: false });
  soil.rotateX(-Math.PI / 2);
  g.add(new Mesh(rim, m.stone), new Mesh(soil, m.soil));
  glow(g, (r + long) * 3.4, r * 3.4);
}

/** A mound of leaf cards filling a planter, rising above its rim. */
function bush(parts: BufferGeometry[], r: number, long: number, y: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * (r - 0.14);
    const x = Math.cos(a) * d + (rnd() * 2 - 1) * long;
    const z = Math.sin(a) * d;
    cards(parts, new Vector3(x, y + 0.14 + (1 - d / r) * 0.16 + rnd() * 0.06, z), 0.22 + rnd() * 0.06, SHRUB);
  }
}

/** A small tree on the ground: a dark twisted trunk forking into boughs, an open crown of leaf cards, a few shoots at its foot. */
function tree(parts: BufferGeometry[], wood: BufferGeometry[]): void {
  const fork = new Vector3((rnd() - 0.5) * 0.2, 1.05, (rnd() - 0.5) * 0.2);
  wood.push(tube([new Vector3(0, -0.05, 0), new Vector3(0.1, 0.35, -0.05), new Vector3(-0.05, 0.7, 0.04), fork], 0.14, 0.08));
  // roots flaring at the foot
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rnd();
    wood.push(tube([new Vector3(0, 0.18, 0), new Vector3(Math.cos(a) * 0.12, 0.05, Math.sin(a) * 0.12), new Vector3(Math.cos(a) * 0.24, -0.02, Math.sin(a) * 0.24)], 0.06, 0.02, 5, 4));
  }
  const boughs = 5;
  const turn = rnd() * Math.PI * 2;
  for (let i = 0; i < boughs; i++) {
    const a = turn + (i / boughs) * Math.PI * 2 + (rnd() - 0.5) * 0.6;
    const len = 0.7 + rnd() * 0.3;
    const tip = fork.clone().add(new Vector3(Math.cos(a) * len, 0.25 + rnd() * 0.3, Math.sin(a) * len));
    wood.push(tube([fork.clone(), fork.clone().lerp(tip, 0.5).add(new Vector3(0, 0.1, 0)), tip], 0.065, 0.025, 5, 5));
    for (let k = 0; k < 4; k++) cards(parts, tip.clone().add(new Vector3((rnd() - 0.5) * 0.55, (rnd() - 0.3) * 0.2, (rnd() - 0.5) * 0.55)), 0.3 + rnd() * 0.08);
  }
  for (let k = 0; k < 4; k++) cards(parts, fork.clone().add(new Vector3((rnd() - 0.5) * 0.5, 0.5 + rnd() * 0.25, (rnd() - 0.5) * 0.5)), 0.3);
  // shoots at the foot
  for (let k = 0; k < 4; k++) {
    const a = rnd() * Math.PI * 2;
    cards(parts, new Vector3(Math.cos(a) * 0.25, 0.08, Math.sin(a) * 0.25), 0.12);
  }
}

/** The pieces gardenPiece draws. */
export const GARDEN = ['planter', 'planterlong', 'glowtree'];

/** The piece `type`, or null for any other name. */
export function gardenPiece(type: string): Group | null {
  if (!GARDEN.includes(type)) return null;
  seed = 31 + GARDEN.indexOf(type) * 977;
  const m = materials();
  const g = new Group();
  const leaves: BufferGeometry[] = [];
  const wood: BufferGeometry[] = [];
  if (type === 'planter') {
    paving(g, 1.25);
    planter(g, 0.55, 0, 0.28);
    bush(leaves, 0.55, 0, 0.22, 16);
  } else if (type === 'planterlong') {
    paving(g, 1.8);
    planter(g, 0.5, 0.8, 0.28);
    bush(leaves, 0.5, 0.8, 0.22, 30);
  } else {
    paving(g, 1.1);
    tree(leaves, wood);
    glow(g, 2.6, 2.6);
  }
  g.add(new Mesh(mergeGeometries(leaves), m.leaves));
  if (wood.length) g.add(new Mesh(mergeGeometries(wood), m.bark));
  g.traverse((o) => {
    if (o instanceof Mesh) o.material.userData.garden = true;
  });
  g.updateMatrixWorld(true);
  return g;
}
