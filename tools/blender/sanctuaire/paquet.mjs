// The ruins' game files from ruines.py's and temples.py's: the paint as the unlit colour (its light is painted), the earth blended by the
// paint's alpha, WebP that keeps the colour under that alpha (the stones read it there), meshopt.
// node tools/blender/sanctuaire/paquet.mjs <folder of their .glb: what is missing there is left as it is>
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMaterialsUnlit } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer';

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
for (const [from, to] of [['basilique', 'basilique'], ['racines', 'temple-racines'], ['porte', 'temple-porte']]) {
  if (!existsSync(join(process.argv[2], `${from}.glb`))) continue;
  const doc = await io.read(join(process.argv[2], `${from}.glb`));
  const webp = execFileSync('cwebp', ['-quiet', '-q', '88', '-exact', '-sharp_yuv', '-m', '6', join(process.argv[2], `${from}-jeu.png`), '-o', '-'], { maxBuffer: 1 << 26 });
  for (const t of doc.getRoot().listTextures()) t.dispose();
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const paint = doc.createTexture('peinture').setImage(new Uint8Array(webp)).setMimeType('image/webp');
  const unlit = doc.createExtension(KHRMaterialsUnlit);
  for (const e of doc.getRoot().listExtensionsUsed()) if (e.extensionName === 'KHR_materials_emissive_strength') e.dispose();
  for (const m of doc.getRoot().listMaterials()) {
    m.setBaseColorTexture(paint).setBaseColorFactor([1, 1, 1, 1]).setEmissiveFactor([0, 0, 0]).setDoubleSided(true)
      .setAlphaMode(m.getName() === 'terre' ? 'BLEND' : from === 'basilique' ? 'OPAQUE' : 'MASK') // (the temples' chipped outlines are cut by the paint)
      .setExtension('KHR_materials_unlit', unlit.createUnlit());
    m.getBaseColorTextureInfo().setWrapS(33071).setWrapT(33071); // clamped: the earth runs past its paint
  }
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const out = `public/models/sanctuaire-${to}.glb`;
  await io.write(out, doc);
  console.log(out);
}
