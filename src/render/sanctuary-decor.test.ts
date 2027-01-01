import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { describe, expect, it } from 'vitest';

// Node's file system, reached at run time (the project carries no Node types).
const fs = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fs)) as { readFileSync(path: string): Uint8Array<ArrayBuffer> };

/** Each piece of a file: its triangles and its lowest point, in tiles. */
async function pieces(file: string) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const root = (await io.readBinary(readFileSync(`public/models/${file}.glb`))).getRoot();
  const list = root.listNodes().filter((n) => n.getMesh()).map((node) => {
    let triangles = 0, low = Infinity;
    const m = node.getWorldMatrix();
    for (const p of node.getMesh()!.listPrimitives()) {
      triangles += p.getIndices()!.getCount() / 3;
      const at = p.getAttribute('POSITION')!;
      for (let i = 0; i < at.getCount(); i++) { const [x, y, z] = at.getElement(i, [0, 0, 0]); low = Math.min(low, m[1] * x + m[5] * y + m[9] * z + m[13]); }
    }
    return { name: node.getName(), triangles, low };
  });
  return { root, list };
}

describe("the Sanctuaire's dead trees and fallen columns (690)", () => {
  it('the columns lie on the slabs, never in them: one lit stone for the six', async () => {
    const { root, list } = await pieces('sanctuaire-fragments');
    expect(list.map((p) => p.name).sort()).toEqual(['san_chapiteau', 'san_fut', 'san_fut_brise', 'san_socle', 'san_tambour', 'san_tambours']);
    for (const p of list) { expect(Math.abs(p.low), p.name).toBeLessThan(0.001); expect(p.triangles, p.name).toBeLessThanOrEqual(300); }
    expect(root.listMaterials().map((m) => [m.getAlphaMode(), !!m.getExtension('KHR_materials_unlit')])).toEqual([['OPAQUE', false]]);
  });
  it('the trees: two unlit draws and one sheet for the five', async () => {
    const { root, list } = await pieces('sanctuaire-arbres-morts');
    expect(list.map((p) => p.name).sort()).toEqual(['san_arbre3', 'san_arbre4', 'san_arbre5', 'san_arbre6', 'san_arbre7']);
    for (const p of list) expect(p.triangles, p.name).toBeLessThan(900);
    expect(root.listTextures()).toHaveLength(1);
    expect(root.listMaterials().map((m) => [m.getName(), m.getAlphaMode(), !!m.getExtension('KHR_materials_unlit')]).sort()).toEqual([['bois', 'MASK', true], ['terre', 'BLEND', true]]);
  });
});
