// Seth's eyes lit from within, their own tapered shape (the user 15/12: « Ne pas lui mettre des boules de lumière devant
// les yeux, il faut qu'à travers le halo on voit la forme effilée de ses yeux. »): an emissive map on his body, black but
// for the cyan almonds of his eyes as painted on his atlas (their texels, from the faces round EYES in units.ts), so they
// glow under the faint halo the game keeps on them.
// Usage: node tools/meshy/setheyes.mjs public/models/seth-meshy.glb seth-yeux-emissive.png
//   (the map: xcraft-revues/dieux/seth/3d-1512/accessoires)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { readFileSync } from 'node:fs';

const [target, map] = process.argv.slice(2);
if (!target || !map) throw new Error('usage: setheyes.mjs <seth-meshy.glb> <eyes.png>');
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(target);
const body = doc.getRoot().listNodes().find((n) => n.getName() === 'char1');
const m = body.getMesh().listPrimitives()[0].getMaterial();
const base = m.getBaseColorTexture(), info = m.getBaseColorTextureInfo();
const tex = doc.createTexture('seth_yeux').setImage(readFileSync(map)).setMimeType('image/png');
m.setEmissiveTexture(tex).setEmissiveFactor([1, 1, 1]);
m.getEmissiveTextureInfo().setTexCoord(info.getTexCoord());
if (base) m.getEmissiveTextureInfo().setMagFilter(info.getMagFilter()).setMinFilter(info.getMinFilter());
await io.write(target, doc);
console.log(`eyes' emissive map on ${m.getName()} -> ${target}`);
