// Puts clips made apart (tools/meshy/lion_couche.py) into a rigged model in place of its own of the same names,
// leaving its mesh, skin, texture and other clips as they are. The two must share their bones (node names) and their
// bones' rest transforms: checked first, nothing is written if they differ.
// Usage: node tools/meshy/splice-clips.mjs model.glb clips.glb out.glb name [name...]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const [modelPath, clipsPath, out, ...names] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(modelPath);
const src = await io.read(clipsPath);
const nodes = new Map(doc.getRoot().listNodes().map((n) => [n.getName(), n]));

// Same bones at rest: a clip's values are each bone's own local transform, so they only mean the same on the same rig.
let worst = 0;
for (const n of src.getRoot().listNodes()) {
  const m = nodes.get(n.getName());
  if (!m || !n.getName()) continue;
  const d = [...n.getTranslation().map((v, i) => v - m.getTranslation()[i]), ...n.getRotation().map((v, i) => Math.min(Math.abs(v - m.getRotation()[i]), Math.abs(v + m.getRotation()[i])))];
  worst = Math.max(worst, ...d.map(Math.abs));
}
if (worst > 1e-3) throw new Error(`bones at rest differ by ${worst}: not the same rig`);

const buffer = doc.getRoot().listBuffers()[0];
for (const name of names) {
  const from = src.getRoot().listAnimations().find((a) => a.getName() === name);
  if (!from) throw new Error(`no clip ${name} in ${clipsPath}`);
  // The old clip goes with its keys: its accessors are freed once nothing else uses them (else each splice grows the file).
  for (const a of doc.getRoot().listAnimations().filter((a) => a.getName() === name)) {
    const keys = new Set(a.listSamplers().flatMap((s) => [s.getInput(), s.getOutput()]));
    a.listSamplers().forEach((s) => s.dispose());
    a.dispose();
    keys.forEach((k) => k && k.listParents().every((p) => p === doc.getRoot()) && k.dispose());
  }
  const anim = doc.createAnimation(name);
  for (const ch of from.listChannels()) {
    const node = nodes.get(ch.getTargetNode()?.getName());
    if (!node) continue;
    const s = ch.getSampler();
    const copy = (a) => doc.createAccessor().setType(a.getType()).setArray(a.getArray().slice()).setBuffer(buffer);
    const sampler = doc.createAnimationSampler().setInput(copy(s.getInput())).setOutput(copy(s.getOutput())).setInterpolation(s.getInterpolation());
    anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(ch.getTargetPath()).setSampler(sampler));
  }
  console.log(`${name}: ${anim.listChannels().length} channels`);
}
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(out, doc);
console.log(`rest transforms match within ${worst.toExponential(1)}; written ${out}`);
