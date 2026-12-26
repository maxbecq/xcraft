// Steadies a rigged character's walk: the hips' rise and fall scaled down, the legs solved again (thigh, shin) so that the
// ankles keep their paths and the feet their angles; `stride` scales the ankles' way along the walk, for feet that skate.
// Usage: node tools/meshy/marche.mjs in.glb out.glb [share of the rise kept 0.4] [stride 1] [clip walk]
// Prints, before and after, the hips' rise (cm of the rig) and how far a planted ankle travels per second of the clip.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { Matrix4, Quaternion, Vector3 } from 'three';

const [src, dst, keep = 0.4, stride = 1, name = 'walk'] = process.argv.slice(2).map((a, i) => (i === 2 || i === 3 ? Number(a) : a));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(src), root = doc.getRoot(), nodes = root.listNodes();
const node = (n) => nodes.find((o) => o.getName() === n), parent = new Map(nodes.flatMap((p) => p.listChildren().map((c) => [c, p])));
const clip = root.listAnimations().find((a) => a.getName() === name), track = new Map();
for (const c of clip.listChannels()) track.set(`${c.getTargetNode().getName()}.${c.getTargetPath()}`, c.getSampler());
const hips = track.get('Hips.translation'), times = [...hips.getInput().getArray()], n = times.length;
const value = (o, path, i) => {
  const s = track.get(`${o.getName()}.${path}`);
  if (!s) return path === 'rotation' ? o.getRotation() : path === 'scale' ? o.getScale() : o.getTranslation();
  const out = s.getOutput(); return out.getElement(out.getCount() === n ? i : 0, []);
};
const local = (o, i) => new Matrix4().compose(new Vector3(...value(o, 'translation', i)), new Quaternion(...value(o, 'rotation', i)), new Vector3(...value(o, 'scale', i)));
const world = (o, i) => (o ? world(parent.get(o), i).multiply(local(o, i)) : new Matrix4());
const at = (b, i) => new Vector3().setFromMatrixPosition(world(node(b), i)), turn = (b, i) => { const q = new Quaternion(); world(node(b), i).decompose(new Vector3(), q, new Vector3()); return q; };
const SIDES = ['Left', 'Right'];
const measure = (label) => {
  const y = times.map((_, i) => at('Hips', i).y), v = [];
  for (const s of SIDES) {
    const toe = times.map((_, i) => at(`${s}ToeBase`, i)), low = Math.min(...toe.map((p) => p.y));
    for (let i = 0; i < n - 1; i++) if (toe[i].y < low + 0.012 && toe[i + 1].y < low + 0.012) v.push((toe[i].z - toe[i + 1].z) / (times[i + 1] - times[i]));
  }
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  console.log(label, 'hips', ((Math.max(...y) - Math.min(...y)) * 100).toFixed(2), 'cm; planted toes', mean.toFixed(3), 'm/s, from', Math.min(...v).toFixed(3), 'to', Math.max(...v).toFixed(3), `(${v.length} steps)`);
};
measure('before');
const aim = times.map((_, i) => Object.fromEntries(SIDES.map((s) => [s, { ankle: at(`${s}Foot`, i), knee: at(`${s}Leg`, i), hip: at(`${s}UpLeg`, i), foot: turn(`${s}Foot`, i) }])));
for (const s of SIDES) {
  const mid = aim.reduce((t, a) => t + a[s].ankle.z, 0) / n;
  for (const a of aim) a[s].ankle.z = mid + (a[s].ankle.z - mid) * stride;
}
const rise = times.map((_, i) => hips.getOutput().getElement(i, [])[1]), mean = rise.reduce((a, b) => a + b, 0) / n;
const unit = at('Hips', 0).y / rise[0]; // the rig's scale: its hips stand on the armature's origin
// The highest the hips may ride, every leg still a little bent.
let ride = mean;
times.forEach((_, i) => {
  for (const s of SIDES) {
    const { ankle, hip, knee } = aim[i][s], long = (hip.distanceTo(knee) + knee.distanceTo(at(`${s}Foot`, i))) * 0.994, flat = Math.hypot(hip.x - ankle.x, hip.z - ankle.z);
    const top = ankle.y + Math.sqrt(Math.max(0, long * long - flat * flat)) - (hip.y - rise[i] * unit); // for the hips
    ride = Math.min(ride, top / unit - (rise[i] - mean) * keep);
  }
});
console.log('hips ride', ((ride - mean) * unit * 100).toFixed(2), 'cm lower');
const own = (path, b) => { const s = track.get(`${b}.${path}`), o = s.getOutput(); if (o.listParents().filter((p) => p.propertyType === 'AnimationSampler').length > 1) s.setOutput(o.clone()); return s.getOutput(); };
const H = own('translation', 'Hips');
times.forEach((_, i) => { const p = H.getElement(i, []); p[1] = ride + (rise[i] - mean) * keep; H.setElement(i, p); });
const setTurn = (b, i, q) => own('rotation', b).setElement(i, turn(parent.get(node(b)).getName(), i).invert().multiply(q).normalize().toArray());
const bend = (b, tip, i, to) => { const o = at(b, i); setTurn(b, i, new Quaternion().setFromUnitVectors(at(tip, i).sub(o).normalize(), to.clone().sub(o).normalize()).multiply(turn(b, i))); };
times.forEach((_, i) => {
  for (const s of SIDES) {
    const { ankle, knee, hip, foot } = aim[i][s], h = at(`${s}UpLeg`, i), a = h.distanceTo(at(`${s}Leg`, i)), b = at(`${s}Leg`, i).distanceTo(at(`${s}Foot`, i));
    const d = Math.min(h.distanceTo(ankle), (a + b) * 0.9995), way = ankle.clone().sub(h).normalize(), out = knee.clone().sub(hip); out.z += 0.05; out.addScaledVector(way, -out.dot(way)).normalize(); // the knee goes the way it went, forward if in doubt
    const along = (a * a + d * d - b * b) / (2 * d);
    bend(`${s}UpLeg`, `${s}Leg`, i, h.clone().addScaledVector(way, along).addScaledVector(out, Math.sqrt(Math.max(0, a * a - along * along))));
    bend(`${s}Leg`, `${s}Foot`, i, ankle);
    setTurn(`${s}Foot`, i, foot);
  }
});
// one turn after the other the short way round
for (const s of SIDES) for (const b of ['UpLeg', 'Leg', 'Foot']) {
  const o = own('rotation', s + b);
  for (let i = 1; i < n; i++) { const p = o.getElement(i - 1, []), q = o.getElement(i, []); if (p.reduce((t, x, k) => t + x * q[k], 0) < 0) o.setElement(i, q.map((x) => -x)); }
}
measure('after ');
await io.write(dst, doc);
