// Usage: node tools/meshy/uvbones.mjs IN.glb OUT.json — the UV triangles of a glb's meshes (meshopt decoded), each
// vertex's main bone and position, for the texture tools that need to know which part an atlas pixel paints
// (tools/meshy/serf_beige.py).
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
const [src, out] = process.argv.slice(2);
const b = readFileSync(src);
const n = b.readUInt32LE(12);
const j = JSON.parse(b.subarray(20, 20 + n).toString());
const bin = b.subarray(28 + n);
await MeshoptDecoder.ready;
const bufs = j.buffers.map((x) => (x.extensions?.EXT_meshopt_compression ? new Uint8Array(x.byteLength) : bin));
const views = j.bufferViews.map((v) => {
  const m = v.extensions?.EXT_meshopt_compression;
  if (m) {
    const dst = new Uint8Array(m.count * m.byteStride);
    MeshoptDecoder.decodeGltfBuffer(dst, m.count, m.byteStride, bin.subarray(m.byteOffset, m.byteOffset + m.byteLength), m.mode, m.filter);
    return { data: dst, stride: m.byteStride };
  }
  return { data: new Uint8Array(bin.buffer, bin.byteOffset + (v.byteOffset ?? 0), v.byteLength), stride: v.byteStride };
});
const T = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function acc(i) {
  const a = j.accessors[i];
  const v = views[a.bufferView];
  const C = T[a.componentType];
  const k = N[a.type];
  const stride = v.stride || C.BYTES_PER_ELEMENT * k;
  const res = [];
  const dv = new DataView(v.data.buffer, v.data.byteOffset, v.data.byteLength);
  for (let e = 0; e < a.count; e++) {
    const row = [];
    for (let c = 0; c < k; c++) {
      const o = e * stride + (a.byteOffset ?? 0) + c * C.BYTES_PER_ELEMENT;
      let x = C === Float32Array ? dv.getFloat32(o, true) : C === Uint8Array ? dv.getUint8(o) : C === Uint16Array ? dv.getUint16(o, true) : C === Int16Array ? dv.getInt16(o, true) : C === Int8Array ? dv.getInt8(o) : dv.getUint32(o, true);
      if (a.normalized) x = C === Uint8Array ? x / 255 : C === Uint16Array ? x / 65535 : C === Int16Array ? Math.max(x / 32767, -1) : C === Int8Array ? Math.max(x / 127, -1) : x;
      row.push(x);
    }
    res.push(row);
  }
  return res;
}
const res = [];
for (const [mi, mesh] of j.meshes.entries())
  for (const p of mesh.primitives) {
    const at = p.attributes;
    const uv = acc(at.TEXCOORD_0), pos = acc(at.POSITION), idx = p.indices !== undefined ? acc(p.indices).map((r) => r[0]) : [...uv.keys()];
    const joints = at.JOINTS_0 !== undefined ? acc(at.JOINTS_0) : null, weights = at.WEIGHTS_0 !== undefined ? acc(at.WEIGHTS_0) : null;
    const skin = j.nodes.find((nd) => nd.mesh === mi && nd.skin !== undefined);
    const names = skin ? j.skins[skin.skin].joints.map((ji) => j.nodes[ji].name) : [];
    const bone = joints ? joints.map((jr, e) => names[jr[weights[e].indexOf(Math.max(...weights[e]))]]) : null;
    res.push({ mesh: mesh.name, uv, pos, idx, bone });
  }
writeFileSync(out, JSON.stringify(res));
console.log(res.map((r) => [r.mesh, r.uv.length, r.idx.length / 3, r.bone ? [...new Set(r.bone)].join(',') : '']));
