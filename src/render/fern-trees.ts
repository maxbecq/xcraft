import { type BufferGeometry, CanvasTexture, CatmullRomCurve3, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { YAW } from '../camera';
import { canvas2d } from './canvas';
import { KeptTexture } from './kept';
import { cardGeometry, type Cards, type Painting, paintedCard, gnarled, paintMaterial, sway, tube } from './desert-trees';

/**
 * The desert's alien tree, refined (board F2, the user 19/12: « F2 », xcraft-revues/biomes/arbres-desert/existant-f2):
 * the old tree's two leaning trunks, smooth now, branching and branching again, every twig ending in a pair of fern
 * crosiers, olive stalks curling into glowing mint spirals. Built here as the crystal palms are (desert-trees.ts):
 * tubes for the wood, the board's own crosiers cut out of it on cards square to the fixed camera. Render only.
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
  const t = new KeptTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Where the fixed camera looks from, round y in the tree's own frame (decor.ts sets these trees nearly unturned). */
const TO_CAMERA = new Vector3(Math.sin(YAW), 0, Math.cos(YAW));

/** Board F2's crosiers cut from it (textures/arbre-f2-crosses.png, 204 by 65): two pairs on a Y and one alone, anchored at their stalks' foot. */
const CROSIERS: Painting[] = [
  { x: 4, y: 4, w: 74, h: 57, ax: 25, ay: 48 },
  { x: 82, y: 4, w: 72, h: 45, ax: 30, ay: 40 },
  { x: 158, y: 4, w: 42, h: 55, ax: 17, ay: 53 },
];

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
    // the board's own crosiers, as painted
    const i = Math.floor(rnd() * 6);
    paintedCard(c, end, CROSIERS[i % 3], 204, 65, i > 2);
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
  const own = gnarled()?.ferns[variant];
  if (own) {
    own.tips.forEach(([tip], i) => paintedCard(c, tip, CROSIERS[(i + variant) % 3], 204, 65, rnd() < 0.5));
    return { wood: own.geometry, crosiers: cardGeometry(c) };
  }
  for (const [x, z, k] of [[0.15, 0.1, 1], [-0.32, -0.18, 0.8]] as [number, number, number][]) {
    const lean = rnd() * Math.PI * 2;
    const foot = new Vector3(x, -0.12, z);
    const dir = new Vector3(Math.cos(lean) * 0.16, 1, Math.sin(lean) * 0.16).normalize();
    grow(parts, c, foot, dir, 0.88 * k, 0.09 * k, 2);
  }
  return { wood: mergeGeometries(parts), crosiers: cardGeometry(c) };
}

/** How many kinds of fern tree decor.ts picks among. */
export const FERN_KINDS = 3;
let made: Mesh[][] | undefined;
/** The fern trees' meshes, kind by kind: wood (casting a shadow), the painted crosiers (not: a card would cast a sliver). */
export function fernMeshes(): Mesh[][] {
  if (made) return made;
  const bark = new MeshStandardMaterial({ map: barkTexture(), roughness: 0.85, metalness: 0 });
  bark.name = 'fern_tree_bark';
  const leaf = paintMaterial('arbre-f2-crosses.png', 'fern_tree_crosiers');
  sway(bark, 0.014);
  sway(leaf, 0.014, 0.006);
  made = Array.from({ length: FERN_KINDS }, (_, i) => {
    const t = tree(i);
    const wood = new Mesh(t.wood, gnarled()?.bark ?? bark);
    wood.castShadow = true;
    wood.userData.noSelfShadow = true; // the shadow map's coarse texels blotch thin boughs: they shade by their normals alone
    return [wood, new Mesh(t.crosiers, leaf)];
  });
  return made;
}
