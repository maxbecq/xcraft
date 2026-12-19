import { BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, DoubleSide, Mesh, MeshLambertMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { YAW } from '../camera';
import { canvas2d } from './canvas';
import { tube } from './desert-trees';

/**
 * The desert's alien tree, refined (board F2, the user 19/12: « F2 », xcraft-revues/biomes/arbres-desert/existant-f2):
 * the old tree's two leaning trunks, smooth now, branching and branching again, every twig ending in a pair of fern
 * crosiers, olive stalks curling into glowing mint spirals. Built here as the crystal palms are (desert-trees.ts):
 * tubes for the wood, painted alpha cards for the crosiers, turned to the fixed camera. Render only.
 */

let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** Smooth grey-taupe bark, long faint grain and a few hairline cracks. */
function barkTexture(): CanvasTexture {
  const W = 128, H = 256;
  const [cv, g] = canvas2d(W, H);
  g.fillStyle = '#6e6159';
  g.fillRect(0, 0, W, H);
  seed = 7;
  for (let i = 0; i < 500; i++) {
    const v = 95 + rnd() * 45;
    g.fillStyle = `rgba(${v + 10},${v},${v - 8},0.25)`;
    g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 3, 10 + rnd() * 40);
  }
  g.strokeStyle = 'rgba(70,58,50,0.55)';
  g.lineWidth = 1;
  for (let i = 0; i < 14; i++) {
    let x = rnd() * W, y = rnd() * H;
    g.beginPath();
    g.moveTo(x, y);
    for (let j = 0; j < 4; j++) g.lineTo((x += (rnd() - 0.5) * 10), (y += 6 + rnd() * 14));
    g.stroke();
  }
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** The crosier's path on its 128² card: a stalk up the middle curling right into a spiral (canvas y down). */
function crosierPath(): [number, number, number][] {
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= 10; i++) pts.push([58 + Math.sin(i * 0.3) * 3, 126 - i * 5.2, 0]);
  const R = 25, cx = 58 + R + Math.sin(3) * 3, cy = 74;
  for (let i = 1; i <= 40; i++) {
    const t = i / 40;
    const a = Math.PI + t * 2.4 * Math.PI;
    const r = R * (1 - 0.85 * t);
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, t]);
  }
  return pts;
}

/** The crosier card: `map` olive stalk going mint along the curl, a soft mint glow round it; `glow` the curl alone. */
function crosierTextures(): { map: CanvasTexture; glow: CanvasTexture } {
  const S = 128;
  const pts = crosierPath();
  const draw = (g: CanvasRenderingContext2D, colour: (k: number, t: number) => string, width: (k: number) => number) => {
    g.lineCap = 'round';
    for (let k = 1; k < pts.length; k++) {
      g.strokeStyle = colour(k, pts[k][2]);
      g.lineWidth = width(k);
      g.beginPath();
      g.moveTo(pts[k - 1][0], pts[k - 1][1]);
      g.lineTo(pts[k][0], pts[k][1]);
      g.stroke();
    }
  };
  const w = (k: number) => 10 - (k / pts.length) * 6.5;
  const [cv, g] = canvas2d(S);
  // the halo first, under the plant
  g.shadowColor = 'rgba(110,255,225,0.7)';
  g.shadowBlur = 10;
  draw(g, (k) => (k > 10 ? 'rgba(90,230,205,0.35)' : 'rgba(0,0,0,0)'), (k) => w(k) + 2);
  g.shadowBlur = 0;
  draw(
    g,
    (k, t) => {
      if (k <= 10) return `rgb(${84 + k * 3},${100 + k * 4},${44 + k * 2})`;
      const m = Math.min(1, t * 2.2);
      return `rgb(${Math.round(110 - 85 * m)},${Math.round(140 + 15 * m)},${Math.round(60 + 85 * m)})`;
    },
    w,
  );
  // a pale highlight down the curl
  draw(g, (k) => (k > 12 ? 'rgba(200,255,240,0.55)' : 'rgba(0,0,0,0)'), (k) => w(k) * 0.3);
  const [cg, k] = canvas2d(S);
  k.fillStyle = '#000';
  k.fillRect(0, 0, S, S);
  k.shadowColor = '#fff';
  k.shadowBlur = 5;
  draw(k, (i, t) => (i > 10 ? `rgba(255,255,255,${Math.min(0.9, 0.3 + t * 1.2)})` : 'rgba(0,0,0,0)'), (i) => w(i));
  const tex = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new CanvasTexture(c);
    if (srgb) t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  return { map: tex(cv, true), glow: tex(cg, false) };
}

/** Where the fixed camera looks from, round y in the tree's own frame (decor.ts sets these trees nearly unturned). */
const TO_CAMERA = new Vector3(Math.sin(YAW), 0, Math.cos(YAW));

interface Cards { pos: number[]; uv: number[]; idx: number[] }
/** A crosier `h` tall standing on `at` along `up`, its card facing the camera; `flip` curls it left. */
function crosier(c: Cards, at: Vector3, up: Vector3, h: number, flip: boolean): void {
  const side = new Vector3().crossVectors(up, TO_CAMERA);
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
  side.normalize().multiplyScalar(h / 2);
  const top = at.clone().addScaledVector(up, h);
  const base = c.pos.length / 3;
  for (const [p, s, v] of [[at, -1, 0], [at, 1, 0], [top, 1, 1], [top, -1, 1]] as [Vector3, number, number][]) {
    const q = p.clone().addScaledVector(side, s);
    c.pos.push(q.x, q.y, q.z);
    c.uv.push(flip ? (1 - s) / 2 : (s + 1) / 2, v);
  }
  c.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** A bough from `p0` along `dir`, `len` long, `r` thick at its foot; branching `depth` times more, crosiers at the twigs' ends. */
function grow(parts: BufferGeometry[], c: Cards, p0: Vector3, dir: Vector3, len: number, r: number, depth: number): void {
  const bend = new Vector3(rnd() - 0.5, 0, rnd() - 0.5).multiplyScalar(len * 0.3);
  const end = p0.clone().addScaledVector(dir, len);
  const pts = [p0.clone(), p0.clone().addScaledVector(dir, len / 2).add(bend), end];
  const r1 = r * (depth ? 0.62 : 0.45);
  parts.push(tube(pts, r, r1, depth > 1 ? 9 : 6, depth > 1 ? 8 : 4));
  const curve = new CatmullRomCurve3(pts);
  const tip = curve.getTangentAt(1).normalize();
  if (!depth) {
    // a pair, curling apart as a Y
    const h = 0.22 + rnd() * 0.04;
    for (const s of [-1, 1]) {
      const up = tip.clone().addScaledVector(new Vector3().crossVectors(tip, TO_CAMERA).normalize(), s * 0.45).normalize();
      crosier(c, end.clone().addScaledVector(up, -0.01), up, h, s < 0);
    }
    return;
  }
  // splayed to the left and right as the camera sees them (it is fixed), a little to and fro: the board's vase
  let side = rnd() < 0.5 ? -1 : 1;
  const away = (d: Vector3, angle: number) => {
    side = -side;
    const perp = new Vector3().crossVectors(d, TO_CAMERA).normalize().multiplyScalar(side);
    perp.addScaledVector(TO_CAMERA, (rnd() - 0.5) * 0.8).normalize();
    const n = d.clone().addScaledVector(perp, Math.tan(angle)).normalize();
    n.y += 0.3;
    return n.normalize();
  };
  // two from its end, splaying
  // from a little inside its end, so the joint shows no open rim
  const fork = curve.getPointAt(0.94);
  for (let i = 0; i < 2; i++) grow(parts, c, fork, away(tip, 0.5 + rnd() * 0.3), len * (0.5 + rnd() * 0.1), r1, depth - 1);
  // and a short one from a trunk's side, up its upper half
  const sides = depth > 1 ? [0.55 + rnd() * 0.15] : [];
  for (const t of sides) {
    const at = curve.getPointAt(t);
    grow(parts, c, at, away(curve.getTangentAt(t), 0.8 + rnd() * 0.3), len * 0.38, r * (1 - t * 0.38) * 0.55, depth - 1);
  }
}

/** A tree of `variant`: the old tree's pair of trunks, the front one taller, both leaning a little and curving up. */
function tree(variant: number): { wood: BufferGeometry; crosiers: BufferGeometry } {
  seed = 211 + variant * 1543;
  const parts: BufferGeometry[] = [];
  const c: Cards = { pos: [], uv: [], idx: [] };
  for (const [x, z, k] of [[0.15, 0.1, 1], [-0.32, -0.18, 0.8]] as [number, number, number][]) {
    const lean = rnd() * Math.PI * 2;
    const foot = new Vector3(x, -0.12, z);
    const dir = new Vector3(Math.cos(lean) * 0.16, 1, Math.sin(lean) * 0.16).normalize();
    grow(parts, c, foot, dir, 0.88 * k, 0.09 * k, 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(c.pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(c.pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(c.uv), 2));
  g.setIndex(c.idx);
  g.computeBoundingSphere();
  return { wood: mergeGeometries(parts), crosiers: g };
}

/** How many kinds of fern tree decor.ts picks among. */
export const FERN_KINDS = 3;
let made: Mesh[][] | undefined;
/** The fern trees' meshes, kind by kind: wood (casting a shadow), crosiers (not: their glow would). */
export function fernMeshes(): Mesh[][] {
  if (made) return made;
  const bark = new MeshStandardMaterial({ map: barkTexture(), roughness: 0.85, metalness: 0 });
  bark.name = 'fern_tree_bark';
  const { map, glow } = crosierTextures();
  const leaf = new MeshLambertMaterial({ map, emissiveMap: glow, emissive: new Color(0x30d8c0), emissiveIntensity: 0.35, transparent: true, alphaTest: 0.04, depthWrite: false, side: DoubleSide });
  leaf.name = 'fern_tree_crosiers';
  made = Array.from({ length: FERN_KINDS }, (_, i) => {
    const t = tree(i);
    const wood = new Mesh(t.wood, bark);
    wood.castShadow = true;
    wood.userData.noSelfShadow = true; // the shadow map's coarse texels blotch thin boughs: they shade by their normals alone
    return [wood, new Mesh(t.crosiers, leaf)];
  });
  return made;
}
