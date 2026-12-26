// Straightens a hunched rigged character: in the clips named, the spine turned back by so many degrees about the body's
// left-right axis, shared by its three bones, and the head turned forward again by part of it.
// Usage: node tools/meshy/dresser.mjs in.glb out.glb '{"aim":[14,9],"crouch":null}'   (clip: [spine, head]; null: taken out)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { Quaternion, Vector3 } from 'three';

const [src, dst, how] = process.argv.slice(2);
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(src), root = doc.getRoot(), nodes = root.listNodes();
const node = (n) => nodes.find((o) => o.getName() === n), parent = (o) => nodes.find((p) => p.listChildren().includes(o));
const X = new Vector3(1, 0, 0);
for (const [name, turns] of Object.entries(JSON.parse(how))) {
  const clip = root.listAnimations().find((a) => a.getName() === name), local = new Map(), out = new Map();
  if (!clip) throw new Error(`no clip ${name}`);
  if (!turns) {
    for (const s of clip.listSamplers()) s.dispose();
    for (const c of clip.listChannels()) c.dispose();
    clip.dispose();
    continue;
  }
  const [back, head] = turns;
  for (const c of clip.listChannels()) if (c.getTargetPath() === 'rotation') { out.set(c.getTargetNode(), c.getSampler().getOutput()); local.set(c.getTargetNode(), new Quaternion(...c.getSampler().getOutput().getElement(0, []))); }
  const world = (o) => (o ? world(parent(o)).multiply(local.get(o) ?? new Quaternion(...o.getRotation())) : new Quaternion());
  const turn = (bone, deg) => {
    const o = node(bone); if (!o || !out.has(o)) throw new Error(`${name}: ${bone} not animated`);
    const p = world(parent(o)), by = p.clone().invert().multiply(new Quaternion().setFromAxisAngle(X, (deg * Math.PI) / 180)).multiply(p), a = out.get(o);
    for (let i = 0; i < a.getCount(); i++) a.setElement(i, by.clone().multiply(new Quaternion(...a.getElement(i, []))).toArray());
    local.set(o, new Quaternion(...a.getElement(0, [])));
  };
  for (const b of ['Spine02', 'Spine01', 'Spine']) turn(b, -back / 3);
  turn('Head', head);
}
await new NodeIO().registerExtensions(ALL_EXTENSIONS).write(dst, doc);
