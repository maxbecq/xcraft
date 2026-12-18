// Seth's sceptre crowned with the was-head of board A (the user 15/12: « modifier le sceptre en ajoutant la tête […] la
// plus fidèle possible […] avec Sculta, mais sans modifier le reste du sceptre, ce qui permet de préserver l'animation
// d'attaque »). The head, modelled apart in Sculta (tools/meshy/sethouas-head.sculta: board px x 0.01, z up the staff,
// +x the snout), goes on top of the old forked sceptre as a second primitive of its 'sceptre' node: the shaft, its bone
// and every key stay byte for byte as they were. Its band at the shaft's top end, its snout towards his front at rest
// (idle's first frame), its size the board's (950 px for his 3.23). Painted, not lit: each flat facet one texel of a
// small palette (palette.png: gold light/mid/dark, cyan light/dark), chosen by its facing to a light fixed on the staff.
// Usage: SCALE=1 TILT=0 node tools/meshy/sethouas-head.mjs public/models/seth-meshy.glb head.glb palette.png
import fs from 'fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Matrix4, Quaternion, Vector3 } from 'three';

const [target, headPath, palPath] = process.argv.slice(2);
if (!palPath) throw new Error('usage: sethouas-head.mjs <seth-meshy.glb> <head.glb> <palette.png>');
// the old sceptre, mesh-local (glTF frame): its shaft (fork to top), its fork's tip, its top end
const U = new Vector3(0.123, 0.839, -0.529).normalize(), TIP = new Vector3(-0.09, -0.978, 0.608), TOP = +(process.env.TOP ?? 2.30); // 2.30 + sethouas-grip.mjs's EXT once lengthened
const PX = 3.23 / 950 * 1.439 * 100; // one Sculta unit (100 board px) in the mesh's units (1.439 per old unit)

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(target), head = await io.read(headPath);
const root = doc.getRoot();
const sp = root.listNodes().find((n) => n.getName() === 'sceptre');
if (!sp?.getMesh()) throw new Error(`${target}: no 'sceptre' node with a mesh`);
if (sp.getMesh().listPrimitives().length > 1) throw new Error(`${target}: its sceptre already has a head`);
const parentOf = new Map();
for (const n of root.listNodes()) for (const c of n.listChildren()) parentOf.set(c, n);

// his front at rest, in the sceptre's frame, square to its shaft: the snout's way
const idle = root.listAnimations().find((a) => a.getName() === 'idle');
const localAt = (node) => {
  const t = new Vector3(...node.getTranslation()), r = new Quaternion(...node.getRotation()), s = new Vector3(...node.getScale());
  for (const ch of idle.listChannels()) if (ch.getTargetNode() === node) {
    const v = ch.getSampler().getOutput().getElement(0, []);
    if (ch.getTargetPath() === 'translation') t.fromArray(v); else if (ch.getTargetPath() === 'rotation') r.fromArray(v);
  }
  return new Matrix4().compose(t, r, s);
};
const worldAt = (n) => (parentOf.get(n) ? worldAt(parentOf.get(n)).multiply(localAt(n)) : localAt(n));
const toLocal = worldAt(sp).invert().setPosition(0, 0, 0);
// away from his forearm (its elbow, from the shaft's top): the head leans TILT degrees that way, SCALE of the board's size
const SCALE = +(process.env.SCALE ?? 1), TILT = +(process.env.TILT ?? 0);
const top = TIP.clone().addScaledVector(U, TOP);
const elbow = new Vector3().setFromMatrixPosition(worldAt(root.listNodes().find((n) => n.getName() === 'RightForeArm'))).applyMatrix4(worldAt(sp).invert());
const away = top.clone().sub(elbow).projectOnPlane(U).normalize();
const UP = U.clone().applyAxisAngle(U.clone().cross(away).normalize(), TILT * Math.PI / 180);
const S = new Vector3(0, 0, 1).applyMatrix4(toLocal).projectOnPlane(UP).normalize(), A = UP.clone().cross(S);
console.log('elbow from the top', elbow.distanceTo(top).toFixed(3), 'away', away.toArray().map((v) => v.toFixed(3)));
// Sculta's glTF is y-up (x, z, -y of its z-up scene): its x the snout, y up the staff, -z across
const M = new Matrix4().makeBasis(S, UP, A.clone().negate()).scale(new Vector3(PX * SCALE, PX * SCALE, PX * SCALE)).setPosition(top);
const L = UP.clone().multiplyScalar(0.6).addScaledVector(S, 0.5).addScaledVector(A, -0.4).normalize();

const CELL = { gold: [[0, 0], [1, 0], [2, 0]], cyan: [[0, 1], [1, 1]] }; // palette.png: 4 x 4 cells of 4 px
const pos = [], nor = [], uv = [];
const hp = new Map();
for (const n of head.getRoot().listNodes()) for (const c of n.listChildren()) hp.set(c, n);
const hworld = (n) => { const m = new Matrix4().fromArray(n.getMatrix()); return hp.get(n) ? hworld(hp.get(n)).multiply(m) : m; };
for (const n of head.getRoot().listNodes()) {
  if (!n.getMesh()) continue;
  const W = M.clone().multiply(hworld(n));
  for (const p of n.getMesh().listPrimitives()) {
    const tone = p.getMaterial().getName() === 'cyan' ? 'cyan' : 'gold';
    const P = p.getAttribute('POSITION'), I = p.getIndices();
    const idx = I ? I.getArray() : [...Array(P.getCount()).keys()];
    for (let f = 0; f < idx.length; f += 3) {
      const v = [0, 1, 2].map((k) => new Vector3(...P.getElement(idx[f + k], [])).applyMatrix4(W));
      const nn = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize();
      const d = nn.dot(L);
      const [cx, cy] = CELL[tone][tone === 'cyan' ? (d > 0 ? 0 : 1) : d > 0.45 ? 0 : d > -0.1 ? 1 : 2];
      for (const q of v) { pos.push(q.x, q.y, q.z); nor.push(nn.x, nn.y, nn.z); uv.push((cx * 4 + 2) / 16, (cy * 4 + 2) / 16); }
    }
  }
}
const buf = root.listBuffers()[0];
const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
const old = sp.getMesh().listPrimitives()[0].getMaterial();
const tex = doc.createTexture('sceptre-head').setImage(fs.readFileSync(palPath)).setMimeType('image/png');
const mat = doc.createMaterial('sceptre').setBaseColorTexture(tex).setMetallicFactor(old.getMetallicFactor()).setRoughnessFactor(old.getRoughnessFactor());
mat.getBaseColorTextureInfo().setMagFilter(9728).setMinFilter(9728); // NEAREST: one texel per facet
const prim = doc.createPrimitive().setMaterial(mat)
  .setAttribute('POSITION', acc('VEC3', new Float32Array(pos)))
  .setAttribute('NORMAL', acc('VEC3', new Float32Array(nor)))
  .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(uv)));
sp.getMesh().addPrimitive(prim);
await io.write(target, doc);
console.log(`${headPath} -> ${target}: ${pos.length / 9} faces on the sceptre's top, snout ${S.toArray().map((v) => v.toFixed(3))}`);
