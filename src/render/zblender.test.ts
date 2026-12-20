import { expect, it } from 'vitest';
import { DEFS } from '../data';
// Node's file system, reached at run time (the project carries no Node types): the files as served.
const fs = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fs)) as { readFileSync(path: string): Uint8Array };

type Gltf = {
  nodes: { name?: string; mesh?: number; translation?: number[]; scale?: number[] }[];
  meshes: { primitives: { indices?: number; attributes: { POSITION: number } }[] }[];
  accessors: { count: number; min?: number[]; max?: number[]; normalized?: boolean; componentType: number }[];
};

/** A shipped model's JSON chunk, after the 20-byte header. */
function gltf(name: string): Gltf {
  const bytes = readFileSync(`public/models/${name}-meshy.glb`);
  const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + size)));
}

// The Z buildings rebuilt by hand in Blender (tools/blender/z_<type>.py game=, 19-20/12): each one draw for its baked
// body and one per glow, a bounded triangle count (the Meshy and Rodin models they replace held about 3000), and the
// building within its footprint.
it('the Z Blender buildings stay cheap and within their footprint', () => {
  for (const [name, cap] of [['centresocles', 14000], ['armement', 20000], ['optimisation', 26000], ['centrek', 36000], ['vacarme', 15000]] as const) {
    const j = gltf(name);
    let draws = 0;
    let tris = 0;
    let reach = 0;
    for (const n of j.nodes) {
      if (n.mesh === undefined) continue;
      const t = n.translation ?? [0, 0, 0];
      const s = n.scale ?? [1, 1, 1]; // meshopt's quantised positions come back to size by their node's scale
      for (const p of j.meshes[n.mesh].primitives) {
        draws++;
        tris += j.accessors[p.indices ?? p.attributes.POSITION].count / 3;
        const a = j.accessors[p.attributes.POSITION];
        const k = a.normalized ? (a.componentType === 5122 ? 32767 : a.componentType === 5120 ? 127 : 1) : 1;
        for (const d of [0, 2]) reach = Math.max(reach, Math.abs((a.min![d] / k) * s[d] + t[d]), Math.abs((a.max![d] / k) * s[d] + t[d]));
      }
    }
    expect(draws, name).toBeLessThanOrEqual(4);
    expect(tris, name).toBeLessThanOrEqual(cap);
    expect(reach, name).toBeLessThanOrEqual((('size' in DEFS[name] ? DEFS[name].size : 1) / 2 + 0.1));
  }
  // the horns turned by zfx.ts spinHorns, their own node
  expect(gltf('vacarme').nodes.some((n) => n.name === 'vacarmeHorns')).toBe(true);
});
