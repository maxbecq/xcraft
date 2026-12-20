// The last step of tools/blender/z_cut.sh: a cut Z building keeps one normal map, the baked one, on its body only (its
// glows are flat lit colour), and the image of its first bake is dropped. Written back with meshopt.
// Usage: node tools/blender/z_cut.mjs in.glb out.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const [src, dst] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const root = doc.getRoot();
for (const m of root.listMaterials()) if (!m.getBaseColorTexture()) m.setNormalTexture(null);
for (const t of root.listTextures()) if (t.listParents().every((p) => p === root)) t.dispose();
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(dst, doc);
