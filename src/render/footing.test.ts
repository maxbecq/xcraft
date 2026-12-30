import { describe, expect, it, vi } from 'vitest';
import { Box3, type BufferGeometry, DataTexture, Euler, type Material, Matrix4, Quaternion, Texture, Vector3 } from 'three';
import { YAW } from '../camera';
import { createMatch } from '../sim/setup';
import { heightAt, LEVEL_HEIGHT, STEP } from '../map';
import { setBiome, terrainSteps, withBorder } from '../terrain';
import { MAPS } from '../maps';
import { walkedTiles } from '../gateways';
import { BIOMES, Batch } from './biome';
import { Footing, rootSpots, TREE_ASPECT } from './footing';
import { Sanctuary } from './sanctuary';

// No DOM here: a canvas whose 2D context takes every drawing call and does nothing, empty pictures, no model.
vi.mock('./canvas', () => {
  const noop = (): unknown => new Proxy(() => undefined, { get: (_, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : noop()), set: () => true });
  return { canvas2d: (w: number, h = w) => [{ width: w, height: h }, noop()] };
});
vi.mock('./textures', async (real) => ({ ...(await real<object>()), picture: () => new Texture() }));
vi.mock('./gltf', () => ({ GLTFLoader: class { setMeshoptDecoder() { return this; } loadAsync() { return new Promise(() => {}); } } }));

/** The furthest a piece's foot may stand out past a drawn rim, in tiles. */
const MOST = 0.1;

// Backlog 725 (the user, 30/12: « colonnes éboulées dans le vide, arbre qui a ses racines dans le vide »).
describe("the sanctuary's scenery stands on the ground as drawn", () => {
  const ids = Object.keys(MAPS).filter((id) => MAPS[id].biome === 'sanctuaire');
  it('has maps to look at', () => expect(ids.length).toBeGreaterThanOrEqual(3));
  for (const [id, band] of ids.flatMap((id): [string, number][] => [[id, 0], [id, MAPS[id].border?.width ?? 0]]).filter(([, band], i) => band || i % 2 === 0)) {
    it(band ? `${id}, its border` : id, () => {
      const n = MAPS[id].players[0];
      const { map: played } = createMatch(Array(n).fill('humains'), Array.from({ length: n }, (_, i) => i % 2), id, 'sanctuaire');
      setBiome(BIOMES.sanctuaire);
      const map = band ? withBorder(played) : played;
      terrainSteps(played).next(); // its first step only: the map whose rims are drawn
      const pieces: { geo: BufferGeometry; at: Matrix4; mat: Material }[] = [];
      const add = vi.spyOn(Batch.prototype, 'add').mockImplementation((geo: BufferGeometry, mat: Material, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => {
        pieces.push({ geo, at: new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'YXZ')), new Vector3(1, 1, 1)), mat });
      });
      const into = vi.spyOn(Batch.prototype, 'into').mockImplementation((g) => g);
      new Sanctuary(map, new DataTexture(new Uint8Array(4), 1, 1), -BIOMES.sanctuaire.chasm.depth * LEVEL_HEIGHT, band, played);
      add.mockRestore();
      into.mockRestore();
      const footing = new Footing(map, walkedTiles(map));
      const chasm = (x: number, z: number) => !!map.chasm?.[Math.floor(z) * map.width + Math.floor(x)];
      const solid = ['BoxGeometry', 'CylinderGeometry', 'DodecahedronGeometry', 'IcosahedronGeometry'];
      // cards and patches are judged by their pictures (below), roots run down the walls
      const blocks = pieces.filter(({ geo }) => solid.includes(geo.type)).map(({ geo, at }) => {
        const p = geo.getAttribute('position');
        const points = Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i).applyMatrix4(at));
        return { type: geo.type, points, box: new Box3().setFromPoints(points), mid: new Vector3().setFromMatrixPosition(at) };
      });
      const shafts = blocks.filter(({ box }) => box.max.y - box.min.y > 0.15);
      const round = (x: number, z: number, r: number) => [-1, -0.5, 0, 0.5, 1].flatMap((i) => [-1, -0.5, 0, 0.5, 1].map((j) => footing.drawn(x + i * r, z + j * r)));
      const near = Array.from({ length: 24 }, (_, k) => [Math.cos((k * Math.PI) / 12) * MOST, Math.sin((k * Math.PI) / 12) * MOST]);
      const out: string[] = [];
      let looked = 0;
      for (const { type, points, box, mid } of blocks) {
        const low = box.min.y;
        // a lotus floats on its raised basin's water, a third of a tile over the ground
        if (band && type === 'CylinderGeometry' && box.max.x - box.min.x < 0.25) continue;
        // the basins' own masonry, falls and ruins stand in the water or on its wall
        if ([[0, 0], ...[STEP.E, STEP.W, STEP.S, STEP.N]].some(([i, j]) => chasm(mid.x + i * 0.3, mid.z + j * 0.3))) continue;
        // only what lies on the ground round it: not a roof on its walls, a cap on its shaft
        if (low > Math.max(...round(mid.x, mid.z, 1.5)) + 0.3) continue;
        if (shafts.some((s) => s.box.min.y < low - 0.1 && s.box.max.y > low - 0.15 && mid.x > s.box.min.x && mid.x < s.box.max.x && mid.z > s.box.min.z && mid.z < s.box.max.z)) continue;
        looked++;
        const past = points.some((v) => v.y < low + 0.12 && !footing.carries(v.x, v.z, low)
          && !near.some(([i, j]) => footing.carries(v.x + i, v.z + j, low))
          // at a wall's foot, in its rock: the ground all round no lower
          && Math.min(...round(v.x, v.z, 0.6).filter(Number.isFinite)) < low - 0.35);
        if (past) out.push(`${type} at ${mid.x.toFixed(1)},${mid.z.toFixed(1)}, foot ${low.toFixed(2)}`);
      }
      let [trees, patches] = [0, 0];
      const middle = new Vector3();
      for (const { geo, at, mat } of pieces) {
        const p = geo.getAttribute('position');
        middle.setFromMatrixPosition(at);
        // an old tree: every one of its painted roots
        if (geo.type === 'PlaneGeometry' && mat.alphaTest === 0.5 && Math.abs(at.elements[0] - Math.cos(YAW)) < 1e-6 && p.count === 4) {
          geo.computeBoundingBox();
          const { min, max } = geo.boundingBox!;
          const tall = max.y - min.y;
          const kind = TREE_ASPECT.findIndex((a) => Math.abs((max.x - min.x) / tall - a) < 1e-3);
          if (kind < 0) continue;
          trees++;
          if (rootSpots(kind, p.getX(0) < 0 ? 1 : -1, tall).some(([i, j]) => !footing.carries(middle.x + i, middle.z + j, middle.y))) out.push(`tree at ${middle.x.toFixed(1)},${middle.z.toFixed(1)}`);
          // nor its trunk, leaning back, in the cliff behind it
          if (Array.from({ length: 19 }, (_, i) => new Vector3(0, (i + 1) * 0.05 * tall, 0).applyMatrix4(at)).some((v) => heightAt(map, v.x, v.z) > v.y + 0.15)) out.push(`trunk at ${middle.x.toFixed(1)},${middle.z.toFixed(1)}`);
        }
        // a patch of grass or moss: none of it out over the void
        if (mat.polygonOffset && mat.transparent) {
          patches++;
          const spots = geo.type === 'PlaneGeometry' ? [-0.49, -0.25, 0, 0.25, 0.49].flatMap((i) => [-0.49, -0.25, 0, 0.25, 0.49].map((j) => new Vector3(i, j, 0).multiplyScalar(2 * p.getX(1)).applyMatrix4(at)))
            : Array.from({ length: p.count / 3 }, (_, i) => new Vector3().addScaledVector(new Vector3().fromBufferAttribute(p, i * 3), 1 / 3).addScaledVector(new Vector3().fromBufferAttribute(p, i * 3 + 1), 1 / 3).addScaledVector(new Vector3().fromBufferAttribute(p, i * 3 + 2), 1 / 3).applyMatrix4(at));
          const inside = (v: Vector3) => v.x > 0 && v.z > 0 && v.x < map.width && v.z < map.height;
          if (spots.some((v) => inside(v) && !footing.carries(v.x, v.z, middle.y))) out.push(`patch at ${middle.x.toFixed(1)},${middle.z.toFixed(1)}`);
        }
      }
      expect(trees).toBeGreaterThan(5);
      expect(patches).toBeGreaterThan(100);
      expect(looked).toBeGreaterThan(500);
      expect(out).toEqual([]);
    }, 60000);
  }
});
