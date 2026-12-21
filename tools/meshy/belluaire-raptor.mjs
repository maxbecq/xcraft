/*
 * The Belluaire's raptor drawn bigger next to its rider (point 403, the user 22/12: « il faut agrandir l'allosaure pour
 * qu'il soit proportionné au belluaire »): the rider and his lance are shrunk by S about his hips, the raptor left as
 * it is, so CHARACTERS.belluaire.height (the whole model's) then grows the raptor S× round a rider of the same size.
 * - Vertices: moved toward the hips by their weight on the rider's and the lance's joints.
 * - Joints: the rider's (under rider_Hips) and the lance's at their new places, turned as before; their bind matrices,
 *   rest translations and animated translations follow (rider_Hips itself, on the saddle, stays).
 * - The lance's halo shrinks with it.
 * Prints the model's height before and after, to set its CHARACTERS height (× S × after / before).
 * Usage: node tools/meshy/belluaire-raptor.mjs in.glb out.glb S
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Matrix4, Vector3 } from 'three';

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [src, dst, s] = process.argv.slice(2);
const S = Number(s);
const doc = await io.read(src);
const root = doc.getRoot();
const skin = root.listSkins()[0];
const joints = skin.listJoints();
const named = (n) => root.listNodes().find((o) => o.getName() === n);
const hips = named('rider_Hips');
const lance = named('lance');
const below = (n, out = []) => (n.listChildren().forEach((c) => (out.push(c), below(c, out))), out);
const riderNodes = new Set(below(hips)); // rider_Hips' descendants
const moved = new Set([...riderNodes, hips, lance, ...below(lance)]); // what shrinks toward the hips
const shrinkJ = joints.map((j) => moved.has(j));

const ibmAcc = skin.getInverseBindMatrices();
const world = joints.map((_, i) => new Matrix4().fromArray(ibmAcc.getElement(i, [])).invert());
const A = new Vector3().setFromMatrixPosition(world[joints.indexOf(hips)]);
const toward = (p) => p.clone().sub(A).divideScalar(S).add(A);

// vertices
const prim = root.listMeshes().find((m) => m.getName() === 'geometry_0').listPrimitives()[0];
const pos = prim.getAttribute('POSITION');
const J = prim.getAttribute('JOINTS_0');
const W = prim.getAttribute('WEIGHTS_0');
const height = () => {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < pos.getCount(); i++) {
    const y = pos.getElement(i, [])[1];
    lo = Math.min(lo, y);
    hi = Math.max(hi, y);
  }
  return hi - lo;
};
const before = height();
for (let i = 0; i < pos.getCount(); i++) {
  const j = J.getElement(i, []);
  const w = W.getElement(i, []);
  const k = j.reduce((sum, jj, q) => sum + (shrinkJ[jj] ? w[q] : 0), 0);
  if (!k) continue;
  const v = new Vector3().fromArray(pos.getElement(i, []));
  pos.setElement(i, v.lerp(toward(v), k).toArray());
}
const after = height();

// joints: same turn, new place
world.forEach((m, i) => {
  if (!shrinkJ[i]) return;
  const p = toward(new Vector3().setFromMatrixPosition(m));
  m.setPosition(p);
  ibmAcc.setElement(i, m.clone().invert().toArray());
});
for (const n of riderNodes) n.setTranslation(n.getTranslation().map((x) => x / S));
// the lance and the hips hang from the spine both: shrunk toward the hips in the spine's own frame, at rest and in every key
const h = new Vector3().fromArray(hips.getTranslation());
const towardH = (t) => t.sub(h).divideScalar(S).add(h);
lance.setTranslation(towardH(new Vector3().fromArray(lance.getTranslation())).toArray());
for (const n of below(lance)) if (!joints.includes(n)) n.setScale(n.getScale().map((x) => x / S)).setTranslation(n.getTranslation().map((x) => x / S));

// animations
for (const a of root.listAnimations())
  for (const c of a.listChannels()) {
    const n = c.getTargetNode();
    if (c.getTargetPath() !== 'translation' || !(riderNodes.has(n) || n === lance)) continue;
    const out = c.getSampler().getOutput();
    // a sampler may be shared: only once
    if (out.getExtras().shrunk) continue;
    out.setExtras({ ...out.getExtras(), shrunk: true });
    for (let i = 0; i < out.getCount(); i++) {
      const t = new Vector3().fromArray(out.getElement(i, []));
      out.setElement(i, (n === lance ? towardH(t) : t.divideScalar(S)).toArray());
    }
  }
for (const a of root.listAnimations()) for (const c of a.listChannels()) c.getSampler().getOutput().setExtras({});

console.log('S', S, 'height before', before.toFixed(4), 'after', after.toFixed(4), 'CHARACTERS factor', (S * after / before).toFixed(4));
await io.write(dst, doc);
console.log('written', dst);
