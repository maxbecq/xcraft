// Closes a character's two hands into fists and hangs a node in each, `poingR` and `poingL`: at the middle of what the
// fist holds, its +Y the way that thing comes out by the thumb, its +Z the way the fingers go at the knuckles. The game
// (render/units.ts fistOn) lays the fists on a two-handed gun's grips. The rigs have no finger bones: the fingers are bent
// in the mesh, at rest, their long facets cut first.
// Usage: node tools/meshy/poings.mjs in.glb out.glb [radius of the grip 0.035] [knuckles, share of the hand 0.45] [facets' length 0.055]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { Matrix4, Quaternion, Vector3 } from 'three';

const [src, dst, R = 0.035, knuckle = 0.45, cut = 0.055] = process.argv.slice(2).map((a, i) => (i < 2 ? a : Number(a)));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src), root = doc.getRoot(), body = root.listNodes().find((n) => n.getSkin()), skin = body.getSkin(), joints = skin.listJoints();
const prim = body.getMesh().listPrimitives()[0], NAMES = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'];
const A = Object.fromEntries(NAMES.map((n) => { const a = prim.getAttribute(n); return [n, Array.from({ length: a.getCount() }, (_, i) => a.getElement(i, []))]; }));
let index = [...prim.getIndices().getArray()];
const pos = A.POSITION.map((p) => new Vector3(...p));
const joint = (n) => joints.findIndex((j) => j.getName() === n);
const share = (i, names) => A.JOINTS_0[i].reduce((s, j, k) => s + (names.includes(joints[j].getName()) ? A.WEIGHTS_0[i][k] : 0), 0);
const lerp = (a, b) => a.map((x, k) => (x + b[k]) / 2);

for (const side of ['Right', 'Left']) {
  const name = `${side}Hand`, j = joint(name), ibm = new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(j, [])), wrist = new Vector3().setFromMatrixPosition(ibm.clone().invert());
  const core = pos.map((_, i) => i).filter((i) => share(i, [name]) > 0.5);
  const down = core.reduce((s, i) => s.add(pos[i]), new Vector3()).divideScalar(core.length).sub(wrist).normalize();
  const reach = Math.max(...core.map((i) => pos[i].clone().sub(wrist).dot(down)));
  const palm = new Vector3(Math.sign(-wrist.x), 0, 0); palm.addScaledVector(down, -palm.dot(down)).normalize();
  const across = down.clone().cross(palm).normalize(); if (across.z < 0) across.negate();
  const K = wrist.clone().addScaledVector(down, knuckle * reach);
  const finger = (i) => share(i, [name]) > 0.3 && pos[i].clone().sub(K).dot(down) > -0.1 * reach;
  for (let turn = 0; turn < 4; turn++) {
    const mids = new Map(), next = [];
    const mid = (a, b) => {
      const k = a < b ? `${a},${b}` : `${b},${a}`; if (mids.has(k)) return mids.get(k);
      const i = pos.length, own = share(a, [name]) >= share(b, [name]) ? a : b;
      pos.push(pos[a].clone().add(pos[b]).multiplyScalar(0.5));
      A.NORMAL.push(lerp(A.NORMAL[a], A.NORMAL[b])); A.TEXCOORD_0.push(lerp(A.TEXCOORD_0[a], A.TEXCOORD_0[b])); A.JOINTS_0.push(A.JOINTS_0[own]); A.WEIGHTS_0.push(A.WEIGHTS_0[own]);
      mids.set(k, i); return i;
    };
    for (let t = 0; t < index.length; t += 3) {
      const f = index.slice(t, t + 3), len = (c) => pos[f[c]].distanceTo(pos[f[(c + 1) % 3]]);
      const c = [0, 1, 2].filter((c) => finger(f[c]) && finger(f[(c + 1) % 3]) && len(c) > cut).sort((x, y) => len(y) - len(x))[0];
      if (c === undefined) next.push(...f); else { const [p, q, r] = [f[c], f[(c + 1) % 3], f[(c + 2) % 3]], m = mid(p, q); next.push(p, m, r, m, q, r); }
    }
    if (next.length === index.length) break; index = next;
  }
  let n = 0;
  pos.forEach((p, i) => {
    const q = p.clone().sub(K), a = q.dot(down); if (a <= 0 || share(i, [name]) < 0.3) return;
    const phi = Math.min(a / R, 2.9), rho = R - q.dot(palm);
    p.copy(K).addScaledVector(across, q.dot(across)).addScaledVector(palm, R - Math.cos(phi) * rho).addScaledVector(down, Math.sin(phi) * rho);
    A.JOINTS_0[i] = [j, 0, 0, 0]; A.WEIGHTS_0[i] = [1, 0, 0, 0]; n++;
  });
  const at = K.addScaledVector(palm, R).applyMatrix4(ibm), y = across.clone().transformDirection(ibm), z = down.clone().transformDirection(ibm);
  const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(y.clone().cross(z), y, z)), node = `poing${side[0]}`;
  for (const o of root.listNodes()) if (o.getName() === node) o.dispose();
  joints[j].addChild(doc.createNode(node).setTranslation(at.toArray()).setRotation(q.toArray()));
  console.log(node, 'bent', n, 'reach', reach.toFixed(3));
}
// flat normals worked out again by renormal.mjs
const buffer = root.listBuffers()[0], put = (n, type, arr) => prim.setAttribute(n, doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer));
put('POSITION', 'VEC3', new Float32Array(pos.flatMap((p) => p.toArray()))); put('NORMAL', 'VEC3', new Float32Array(A.NORMAL.flat())); put('TEXCOORD_0', 'VEC2', new Float32Array(A.TEXCOORD_0.flat()));
put('JOINTS_0', 'VEC4', new Uint16Array(A.JOINTS_0.flat())); put('WEIGHTS_0', 'VEC4', new Float32Array(A.WEIGHTS_0.flat()));
prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(index)).setBuffer(buffer));
console.log('triangles', index.length / 3);
await io.write(dst, doc);
