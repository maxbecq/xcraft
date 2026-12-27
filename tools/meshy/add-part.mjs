// Adds a one-mesh glb (its own material and texture, kept apart from the model's `meshy`) to a model of the game: the
// Porte d'Asgaard's torn-rock base (point 605, board B). The model's own mesh is left as it is.
// Usage: node tools/meshy/add-part.mjs model.glb part.glb out.glb [quality, 88]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';

const [model, part, out, quality = '88'] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(model), from = await io.read(part);
const node = from.getRoot().listNodes().find((n) => n.getMesh());
const prim = node.getMesh().listPrimitives()[0], mat = prim.getMaterial(), name = mat.getName();
if (doc.getRoot().listMaterials().some((m) => m.getName() === name)) throw new Error(`${model} already has ${name}`);
const [buffer] = doc.getRoot().listBuffers();
const copy = (a) => doc.createAccessor().setType(a.getType()).setArray(a.getArray().slice()).setNormalized(a.getNormalized()).setBuffer(buffer);
const webp = execFileSync('magick', ['-', '-quality', quality, 'webp:-'], { input: mat.getBaseColorTexture().getImage(), maxBuffer: 1 << 28 });
const texture = doc.createTexture(name).setImage(new Uint8Array(webp)).setMimeType('image/webp');
const material = doc.createMaterial(name).setBaseColorTexture(texture).setMetallicFactor(0).setRoughnessFactor(mat.getRoughnessFactor());
const added = doc.createPrimitive().setMaterial(material).setIndices(copy(prim.getIndices()));
for (const s of ['POSITION', 'NORMAL', 'TEXCOORD_0']) added.setAttribute(s, copy(prim.getAttribute(s)));
doc.getRoot().listScenes()[0].addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(added)));
await io.write(out, doc);
