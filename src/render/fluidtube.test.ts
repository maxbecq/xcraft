import { expect, it } from 'vitest';

// reached at run time: the project carries no Node types
const fs = 'node:fs';

// The game merges a dress's plain parts: positions packed to small numbers lost the tube its collars, and merged materials its halo (754).
it.each(['caserne', 'forge', 'grenier', 'mine', 'metallurgie', 'hautsfourneaux', 'tour', 'fortin', 'creaturium', 'alchimisterie', 'grandealchimisterie', 'conseil', 'grandconseil'])('%s: its tube of fluid ships with its two materials, its uv sets and plain positions', async (type) => {
  const { readFileSync } = await import(/* @vite-ignore */ fs);
  const file = readFileSync(`public/models/${type}-dress.glb`);
  const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString());
  const part = (name: string) => gltf.meshes.flatMap((m: any) => m.primitives).filter((p: any) => gltf.materials[p.material].name === name);
  const [tube, ...tubes] = part('team_tuyau');
  const [halo, ...halos] = part('team_tuyau_air');
  expect([tubes.length, halos.length]).toEqual([0, 0]); // one draw each
  expect(Object.keys(tube.attributes)).toEqual(expect.arrayContaining(['NORMAL', 'TEXCOORD_0', 'TEXCOORD_1']));
  expect(Object.keys(halo.attributes)).toEqual(expect.arrayContaining(['NORMAL', 'TEXCOORD_0', 'TEXCOORD_1', 'TEXCOORD_2']));
  for (const m of gltf.meshes) for (const p of m.primitives) expect(gltf.accessors[p.attributes.POSITION].componentType).toBe(5126);
});
