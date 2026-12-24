// node tools/blender/alleger.mjs in.glb out.glb : a still model's normals kept as bytes and its picture coordinates as 16 bits (KHR_mesh_quantization, read by three as it is), a third lighter.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMeshQuantization } from '@gltf-transform/extensions';
const [, , src, out] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
doc.createExtension(KHRMeshQuantization).setRequired(true);
for (const mesh of doc.getRoot().listMeshes())
  for (const p of mesh.listPrimitives()) {
    const n = p.getAttribute('NORMAL'), uv = p.getAttribute('TEXCOORD_0');
    if (n?.getComponentType() === 5126) n.setArray(Int8Array.from(n.getArray(), (v) => Math.round(v * 127))).setNormalized(true);
    if (uv?.getComponentType() === 5126 && uv.getArray().every((v) => v >= 0 && v <= 1)) uv.setArray(Uint16Array.from(uv.getArray(), (v) => Math.round(v * 65535))).setNormalized(true);
  }
await io.write(out, doc);
