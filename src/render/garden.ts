import { type BufferGeometry, Color, Float32BufferAttribute, CylinderGeometry, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Small seeded random, so every planter and tree comes out the same each game. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** A clump of foliage: low-poly balls round a centre, flattened a little, non-indexed so they merge. */
function clump(n: number, radius: number, size: number, cy: number, seed: number): BufferGeometry {
  const r = seeded(seed);
  const balls: BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * radius;
    const b = new IcosahedronGeometry(size * (0.5 + r() * 0.6), 1);
    b.scale(1, 0.75, 1);
    b.translate(Math.cos(a) * d, cy + (r() - 0.3) * size * 1.4, Math.sin(a) * d);
    balls.push(b);
  }
  const g = mergeGeometries(balls)!;
  // Deep violet low in the clump, near white on top, as the leaves catch the light.
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  const pos = g.getAttribute('position');
  const c = new Float32Array(pos.count * 3);
  const deep = new Color(0x5a2ea6);
  const tip = new Color(0xe4d4ff);
  const k = new Color();
  for (let i = 0; i < pos.count; i++) {
    k.lerpColors(deep, tip, Math.pow((pos.getY(i) - min.y) / (max.y - min.y || 1), 0.8));
    c.set([k.r, k.g, k.b], i * 3);
  }
  g.setAttribute('color', new Float32BufferAttribute(c, 3));
  return g;
}

const stone = () => new MeshStandardMaterial({ color: 0x8e9096, roughness: 0.92, flatShading: true });
/** Pale violet-white leaves, glowing from within (the bloom picks up the brightest). */
const leaves = (glow: number) => new MeshStandardMaterial({ vertexColors: true, emissive: new Color(0x8a4ee0), emissiveIntensity: glow, roughness: 0.8 });

/** A planter of grey stone, hexagonal, of width `w`, its soil dark. */
function planter(w: number, h: number): Mesh[] {
  const box = new CylinderGeometry(w * 0.92, w, h, 6);
  box.translate(0, h / 2, 0);
  const soil = new CylinderGeometry(w * 0.8, w * 0.8, 0.02, 6);
  soil.translate(0, h - 0.03, 0);
  return [new Mesh(box, stone()), new Mesh(soil, new MeshStandardMaterial({ color: 0x2c2830, roughness: 1 }))];
}

/** The pieces gardenPiece draws. */
export const GARDEN = ['planter', 'glowtree'];

/**
 * The violet gardens' scenery (Biome.decorAdd on `violet`), drawn here rather than in doodads.glb: `planter`, a hexagonal
 * stone planter full of glowing shrubs; `glowtree`, a small tree with a glowing crown in a larger planter. Null for any
 * other name. Each part's material is marked `garden`, so decor.ts neither tints nor weathers it.
 */
export function gardenPiece(type: string): Group | null {
  const g = new Group();
  if (type === 'planter') {
    g.add(...planter(0.5, 0.3), new Mesh(clump(26, 0.36, 0.15, 0.42, 7), leaves(0.22)));
  } else if (type === 'glowtree') {
    const trunk = new CylinderGeometry(0.06, 0.11, 0.9, 6);
    trunk.translate(0, 0.32 + 0.45, 0);
    g.add(...planter(0.5, 0.32), new Mesh(trunk, new MeshStandardMaterial({ color: 0x4a4250, roughness: 0.9, flatShading: true })), new Mesh(clump(40, 0.6, 0.24, 1.45, 11), leaves(0.26)), new Mesh(clump(14, 0.38, 0.13, 0.42, 13), leaves(0.22)));
  } else return null;
  g.traverse((o) => {
    if (o instanceof Mesh) o.material.userData.garden = true;
  });
  g.updateMatrixWorld(true);
  return g;
}
