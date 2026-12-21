// Hangs a `fistgrip` node under a character's RightHand at the axis of its closed fist (tools/meshy/fist.py prints it,
// in glTF axes): its +Z along the haft's way. The game puts the researched weapon there (models.ts arm). Blender's
// exporter misplaced an empty parented to the bone (bones are tail-relative there), hence this step.
// Also drops meshopt and quantisation from a model, to read it in Blender: `--plain` with no point.
// Usage: node tools/meshy/fistgrip.mjs in.glb out.glb px py pz ax ay az
//        node tools/meshy/fistgrip.mjs in.glb out.glb --plain   (in.glb dequantised first: gltf-transform dequantize)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { Matrix4, Quaternion, Vector3 } from 'three';

const [src, dst, ...rest] = process.argv.slice(2);
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src);
if (rest[0] === '--plain') {
  for (const e of doc.getRoot().listExtensionsUsed()) if (/meshopt|quantization/i.test(e.extensionName)) e.dispose();
} else {
  const [px, py, pz, ax, ay, az] = rest.map(Number);
  const hand = doc.getRoot().listNodes().find((n) => n.getName() === 'RightHand');
  // against the hand as the mesh is bound to it, not the bone's rest pose (the two differ on Meshy's rigs): through
  // RightHand's inverse bind matrix, from the skinned mesh's vertex space (Blender's world, in glTF axes; the mesh
  // node's own 0.01 is ignored by skinning)
  const body = doc.getRoot().listNodes().find((n) => n.getSkin()?.listJoints().includes(hand));
  const skin = body.getSkin();
  const ibm = new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(skin.listJoints().indexOf(hand), []));
  const toBone = ibm;
  const p = new Vector3(px, py, pz).applyMatrix4(toBone);
  const d = new Vector3(ax, ay, az).transformDirection(toBone);
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), d);
  for (const n of doc.getRoot().listNodes()) if (n.getName() === 'fistgrip') n.dispose();
  hand.addChild(doc.createNode('fistgrip').setTranslation(p.toArray()).setRotation(q.toArray()));
}
await io.write(dst, doc);
