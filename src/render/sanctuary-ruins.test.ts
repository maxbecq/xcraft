import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { describe, expect, it } from 'vitest';
import { RUIN_TALL, RUINS, type Ruin } from './sanctuary-ruins';

// Node's file system, reached at run time (the project carries no Node types).
const fs = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fs)) as { readFileSync(path: string): Uint8Array<ArrayBuffer> };

/** Each ruin's reach from its middle (tiles: west, east, north, south) and its height, as sanctuary.ts may count on. */
const REACH: Record<Ruin, [number, number, number, number, number]> = {
  basilique: [2.9, 2.9, 3.4, 3.6, 3],
  racines: [4.6, 5.8, 3.4, 4.1, 4.5],
  porte: [3.1, 4.5, 3.2, 4.2, 4.5],
};

describe("the Sanctuaire's ruins (690)", () => {
  for (const kind of Object.keys(RUINS) as Ruin[]) it(`${kind}: two unlit draws, light, within its ground`, async () => {
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const root = (await io.readBinary(readFileSync(`public/models/${RUINS[kind]}.glb`))).getRoot();
    // the light is in the paint: a lit material would light it twice
    expect(root.listMaterials().map((m) => [m.getName(), m.getAlphaMode(), !!m.getExtension('KHR_materials_unlit')]).sort()).toEqual([['pierre', kind === 'basilique' ? 'OPAQUE' : 'MASK', true], ['terre', 'BLEND', true]]);
    let triangles = 0;
    const box = [0, 0, 0, 0, 0];
    for (const node of root.listNodes()) for (const p of node.getMesh()?.listPrimitives() ?? []) {
      triangles += p.getIndices()!.getCount() / 3;
      // past its paint the earth must be clamped: repeated, it shows the other side's grass in the middle of the paving
      const uv = p.getAttribute('TEXCOORD_0')!, [lo, hi] = [uv.getMinNormalized([0, 0]), uv.getMaxNormalized([0, 0])];
      if (Math.min(...lo) < 0 || Math.max(...hi) > 1) expect(p.getMaterial()!.getBaseColorTextureInfo()!.getWrapS()).toBe(33071);
      if (p.getMaterial()!.getName() !== 'pierre') continue;
      const at = p.getAttribute('POSITION')!, m = node.getWorldMatrix();
      for (let i = 0; i < at.getCount(); i++) {
        const [x, y, z] = at.getElement(i, [0, 0, 0]);
        const [X, Y, Z] = [0, 1, 2].map((k) => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]);
        [-X, X, -Z, Z, Y].forEach((v, k) => (box[k] = Math.max(box[k], v)));
      }
    }
    expect(triangles).toBeLessThan(2200);
    expect(box[4]).toBeCloseTo(RUIN_TALL[kind], 1);
    box.forEach((v, k) => expect(v).toBeLessThanOrEqual(REACH[kind][k]));
  });
});
