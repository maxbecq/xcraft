// The fallen columns' game file from colonnes.py's: six pieces, one lit stone, one texture with no light in it (they are turned any way).
// The dead trees' one from arbres.py's: one painted sheet (atlas_arbres.py), two unlit draws for them all; they are never turned.
// node tools/blender/sanctuaire/paquet_decors.mjs <folder: colonnes.json, colonnes.png> <folder: the trees' .glb, arbres.json, arbres.png>
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMaterialsUnlit } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer';

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene();
doc.createExtension(EXTTextureWebP).setRequired(true);
const webp = execFileSync('cwebp', ['-quiet', '-q', '86', '-sharp_yuv', '-m', '6', join(process.argv[2], 'colonnes.png'), '-o', '-'], { maxBuffer: 1 << 26 });
const stone = doc.createMaterial('pierre').setBaseColorTexture(doc.createTexture('colonnes').setImage(new Uint8Array(webp)).setMimeType('image/webp')).setRoughnessFactor(1).setMetallicFactor(0);
for (const [name, p] of Object.entries(JSON.parse(readFileSync(join(process.argv[2], 'colonnes.json'), 'utf8')))) {
  const seen = new Map(), index = [], pick = [];
  for (let i = 0; i < p.shade.length; i++) {
    const key = [...p.position.slice(3 * i, 3 * i + 3), ...p.normal.slice(3 * i, 3 * i + 3), ...p.uv.slice(2 * i, 2 * i + 2), p.shade[i]].map((v) => v.toFixed(4)).join();
    if (!seen.has(key)) { seen.set(key, pick.length); pick.push(i); }
    index.push(seen.get(key));
  }
  const at = (type, a, n) => doc.createAccessor().setType(type).setArray(new Float32Array(pick.flatMap((i) => a.slice(n * i, n * i + n)))).setBuffer(buffer);
  const prim = doc.createPrimitive().setMaterial(stone).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(index)).setBuffer(buffer))
    .setAttribute('POSITION', at('VEC3', p.position, 3)).setAttribute('NORMAL', at('VEC3', p.normal, 3))
    .setAttribute('TEXCOORD_0', at('VEC2', p.uv, 2)).setAttribute('COLOR_0', at('VEC3', p.shade.flatMap((s) => [s, s, s]), 3));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
}
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write('public/models/sanctuaire-fragments.glb', doc);

const sheet = new Document(), bin = sheet.createBuffer(), all = sheet.createScene(), unlit = sheet.createExtension(KHRMaterialsUnlit);
sheet.createExtension(EXTTextureWebP).setRequired(true);
const painted = execFileSync('cwebp', ['-quiet', '-q', '86', '-exact', '-sharp_yuv', '-m', '6', join(process.argv[3], 'arbres.png'), '-o', '-'], { maxBuffer: 1 << 26 });
const paint = sheet.createTexture('arbres').setImage(new Uint8Array(painted)).setMimeType('image/webp');
const coat = Object.fromEntries([['bois', 'MASK'], ['terre', 'BLEND']].map(([name, mode]) => [name, sheet.createMaterial(name).setBaseColorTexture(paint).setAlphaMode(mode).setDoubleSided(true).setExtension('KHR_materials_unlit', unlit.createUnlit())]));
const plain = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const [tree, [node, x, y, w, h]] of Object.entries(JSON.parse(readFileSync(join(process.argv[3], 'arbres.json'), 'utf8')))) {
  const mesh = sheet.createMesh(node), from = await plain.read(join(process.argv[3], `${tree}.glb`));
  for (const part of ['bois', 'terre']) {
    const p = from.getRoot().listNodes().find((n) => n.getName() === part).getMesh().listPrimitives()[0];
    const uv = p.getAttribute('TEXCOORD_0').getArray().map((v, i) => (i % 2 ? y + h * Math.min(1, Math.max(0, v)) : x + w * Math.min(1, Math.max(0, v))));
    const at = (type, a) => sheet.createAccessor().setType(type).setArray(a).setBuffer(bin);
    mesh.addPrimitive(sheet.createPrimitive().setMaterial(coat[part]).setIndices(at('SCALAR', new Uint16Array(p.getIndices().getArray()))).setAttribute('POSITION', at('VEC3', new Float32Array(p.getAttribute('POSITION').getArray()))).setAttribute('TEXCOORD_0', at('VEC2', new Float32Array(uv))));
  }
  all.addChild(sheet.createNode(node).setMesh(mesh));
}
sheet.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write('public/models/sanctuaire-arbres-morts.glb', sheet);
