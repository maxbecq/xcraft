import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, DoubleSide, ExtrudeGeometry, Group, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Shape, type Texture, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvas2d } from './canvas';
import { KeptTexture } from './kept';
import { picture } from './textures';

/**
 * The violet gardens' scenery (Biome.decorAdd on `violet`, mock-up 4 validated 19/12), drawn here rather than in
 * doodads.glb, the foliage as painted alpha cards like the Yggdrasill's (leaves.ts): `planter`, a hexagonal stone
 * planter full of glowing violet-white shrubs; `planterlong`, a long one; `glowtree`, a small tree with a dark trunk and
 * a wide crown of glowing leaves. Each lays a soft violet glow on the ground round it, and stands on an island of
 * the ground's own paving (GARDEN_PAVING, drawn by mixedground.ts). Every part's material is marked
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
  const t = new KeptTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * The planters' fronds (mock-up 1): two long pinnate palms side by side, pale lilac-white (left) and violet (right),
 * each up the whole height of its cell from its stalk (bottom) to its point (top), darker at the stalk.
 */
function frondAtlas(): CanvasTexture {
  const W = 512, H = 512, C = W / 2;
  const [cv, g] = canvas2d(W, H);
  seed = 23;
  const kinds = [[[104, 92, 146], [196, 184, 228], [240, 234, 255]], [[60, 32, 110], [128, 82, 200], [196, 164, 244]]];
  kinds.forEach(([lo, md, hi], cell) => {
    const cx = cell * C + C / 2;
    const col = (t: number) => (t < 0.5 ? lo.map((v, i) => v + (md[i] - v) * t * 2) : md.map((v, i) => v + (hi[i] - v) * (t - 0.5) * 2)).map(Math.round);
    // leaflets in pairs along the rib, longest a third of the way up, the last ones a point
    for (let k = 0; k < 7; k++) {
      const t = 0.08 + (k / 7) * 0.88;
      const y = H * (1 - t);
      const len = C * 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.25 + 0.05)) * (0.85 + rnd() * 0.2);
      const [r, gg, b] = col(0.25 + t * 0.75);
      for (const side of [-1, 1]) {
        g.save();
        g.translate(cx, y);
        g.rotate(side * (Math.PI / 2 - 0.45 - t * 0.35));
        g.beginPath();
        g.moveTo(0, 0);
        g.bezierCurveTo(-len * 0.26, -len * 0.3, -len * 0.12, -len * 0.7, 0, -len);
        g.bezierCurveTo(len * 0.12, -len * 0.7, len * 0.26, -len * 0.3, 0, 0);
        g.fillStyle = `rgb(${r},${gg},${b})`;
        g.fill();
        g.strokeStyle = 'rgba(40,20,60,0.35)';
        g.lineWidth = 1;
        g.stroke();
        g.restore();
      }
    }
    g.strokeStyle = `rgba(${md[0]},${md[1]},${md[2]},0.9)`;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(cx, H);
    g.lineTo(cx, H * 0.05);
    g.stroke();
  });
  const t = new KeptTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A long frond from `root`, out along `a`, `len` long, arching up then down, as a bent strip of the atlas's `cell`. */
function frond(out: BufferGeometry[], root: Vector3, a: number, len: number, rise: number, cell: number): void {
  const steps = 6, w = len * 0.55;
  const [dx, dz] = [Math.cos(a), Math.sin(a)];
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // up and out, the tip drooping past the rim
    const [o, y] = [len * t * 0.8, rise * Math.sin(Math.PI * t * 0.7) - len * 0.2 * t * t];
    const half = w * 0.5 * (i === steps ? 0.3 : 1);
    for (const side of [-1, 1]) {
      pos.push(root.x + dx * o - dz * half * side, root.y + y + half * 0.25, root.z + dz * o + dx * half * side);
      uv.push(cell * 0.5 + (side < 0 ? 0 : 0.5), t);
    }
    if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  out.push(geo.toNonIndexed());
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
  const t = new KeptTexture(cv);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** The atlas cells of the trees' leaves. */
const TREE = [0, 1, 2];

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

interface Materials { stone: MeshStandardMaterial; panel: MeshStandardMaterial; fronds: MeshLambertMaterial; soil: MeshStandardMaterial; bark: MeshStandardMaterial; leaves: MeshLambertMaterial; glow: MeshBasicMaterial }
let made: Materials | undefined;
let atlasF: CanvasTexture | undefined;
function materials(): Materials {
  if (made) return made;
  const atlas = leafAtlas();
  made = {
    // The boulders' stone (decor.ts), lifted: the planters are paler.
    stone: new MeshStandardMaterial({ map: stonePicture(), color: new Color(1.7, 1.7, 1.78), roughness: 0.9 }),
    soil: new MeshStandardMaterial({ color: 0x241f2a, roughness: 1 }),
    panel: new MeshStandardMaterial({ map: stonePicture(), color: new Color(1.15, 1.15, 1.22), roughness: 0.95 }), // the faces' sunk panels, in their own shade
    fronds: new MeshLambertMaterial({ map: (atlasF ??= frondAtlas()), emissiveMap: atlasF, emissive: new Color(0xffffff), emissiveIntensity: 0.28, alphaTest: 0.4, side: DoubleSide }),
    bark: new MeshStandardMaterial({ color: 0x8a7c88, roughness: 0.95 }),
    // Lit from within: the painted colour is the glow as well, so the shaded side stays violet, not grey.
    leaves: new MeshLambertMaterial({ map: atlas, emissiveMap: atlas, emissive: new Color(0xffffff), emissiveIntensity: 0.28, alphaTest: 0.4, side: DoubleSide }),
    glow: new MeshBasicMaterial({ map: glowTexture(), color: 0x8a4cff, transparent: true, opacity: 0.2, blending: AdditiveBlending, depthWrite: false }),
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

function stonePicture(): Texture {
  const t = picture('violet-roche', true);
  t.repeat.set(1.6, 1.6); // ExtrudeGeometry's uv run in world units
  return t;
}

/** The planter's stone rim (a hollow hexagonal wall) and its soil. */
function planter(g: Group, r: number, long: number, h: number): void {
  const m = materials();
  const wall = hexShape(r, long);
  wall.holes.push(hexShape(r, long, 0.055));
  const rim = new ExtrudeGeometry(wall, { depth: h, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2 });
  rim.rotateX(-Math.PI / 2);
  const soil = new ExtrudeGeometry(hexShape(r, long, 0.05), { depth: h * 0.8, bevelEnabled: false });
  soil.rotateX(-Math.PI / 2);
  // A cap a little wider than the wall along its top, as on mock-up 1.
  const capShape = hexShape(r + 0.014, long);
  capShape.holes.push(hexShape(r, long, 0.07));
  const cap = new ExtrudeGeometry(capShape, { depth: 0.035, bevelEnabled: false });
  cap.rotateX(-Math.PI / 2);
  cap.translate(0, h - 0.02, 0);
  // On each face a sunk panel: a darker rectangle a hair proud of it, framed by the face's own stone.
  const panels: BufferGeometry[] = [];
  const pts = hexShape(r + 0.016, long).getPoints().slice(0, 6);
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % 6];
    const [ax, az, bx, bz] = [p.x, -p.y, q.x, -q.y]; // the shape's y is the ground's -z (rotateX above)
    const [w0, w1] = [0.14, 0.86];
    const [y0, y1] = [h * 0.22, h * 0.72];
    const c = [[w0, y0], [w1, y0], [w1, y1], [w0, y1]].map(([t, y]) => [ax + (bx - ax) * t, y, az + (bz - az) * t]);
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(c.flat()), 3));
    geo.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 0.5, 0, 0.5]), 2));
    // facing out from the middle
    const out = (ax + bx) * (bz - az) - (az + bz) * (bx - ax) < 0;
    geo.setIndex(out ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
    geo.computeVertexNormals();
    panels.push(geo.toNonIndexed());
  });
  g.add(new Mesh(rim, m.stone), new Mesh(cap, m.stone), new Mesh(mergeGeometries(panels), m.panel), new Mesh(soil, m.soil));
  glow(g, (r + long) * 3.4, r * 3.4);
}

/** Long fronds filling a planter (mock-up 1): out from its middle in every direction, arching over its rim. */
function bush(parts: BufferGeometry[], r: number, long: number, y: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.5;
    const root = new Vector3((rnd() * 2 - 1) * (long * 0.9 + r * 0.3), y, (rnd() - 0.5) * r * 0.6);
    const len = (r * 1.5 + Math.abs(Math.cos(a)) * long * 0.5) * (0.85 + rnd() * 0.35);
    frond(parts, root, a, len, 0.45 + rnd() * 0.2, rnd() < 0.65 ? 0 : 1);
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

/** The planters' stone boxes: off for now, the shrubs growing straight from the ground (the user, 19/12); kept for later. */
const PLANTERS = false;

/** The pieces gardenPiece draws. */
export const GARDEN = ['planter', 'planterlong', 'glowtree'];

/** How far round each piece its island of paving reaches, in tiles (mixedground.ts gardenPaving). */
export const GARDEN_PAVING: Record<string, number> = { planter: 1.25, planterlong: 1.7, glowtree: 1.1, vio_urne: 1.3, vio_urnette: 1.0 };

/** The piece `type`, or null for any other name. */
export function gardenPiece(type: string): Group | null {
  if (!GARDEN.includes(type)) return null;
  seed = 31 + GARDEN.indexOf(type) * 977;
  const m = materials();
  const g = new Group();
  const leaves: BufferGeometry[] = [];
  const fronds: BufferGeometry[] = [];
  const wood: BufferGeometry[] = [];
  if (type === 'planter') {
    if (PLANTERS) planter(g, 0.42, 0, 0.2);
    else glow(g, 0.42 * 3.4, 0.42 * 3.4);
    bush(fronds, 0.42, 0, PLANTERS ? 0.16 : 0.02, 22);
  } else if (type === 'planterlong') {
    if (PLANTERS) planter(g, 0.38, 0.6, 0.2);
    else glow(g, (0.38 + 0.6) * 3.4, 0.38 * 3.4);
    bush(fronds, 0.38, 0.6, PLANTERS ? 0.16 : 0.02, 40);
  } else {
    tree(leaves, wood);
    glow(g, 2.6, 2.6);
  }
  if (leaves.length) g.add(new Mesh(mergeGeometries(leaves), m.leaves));
  if (fronds.length) g.add(new Mesh(mergeGeometries(fronds), m.fronds));
  if (wood.length) g.add(new Mesh(mergeGeometries(wood), m.bark));
  g.traverse((o) => {
    if (o instanceof Mesh) o.material.userData.garden = true;
  });
  g.updateMatrixWorld(true);
  return g;
}
