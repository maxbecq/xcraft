/*
 * The Belluaire's raptor legs and saddle mended (the user 22/12: « fait réparer la patte », « la selle est mal
 * positionnée, les jambes du Belluaire passent à travers », « il faut accélérer l'animation de foulée »), on the model
 * as it is; only its walk clip retouched (shorter steps, the swinging foot folded up, the planted one on the ground):
 * - Each leg's skin on its own side: saurian.py weighted every vertex to its two nearest bones, so the claws and shin of
 *   one foot also followed the other leg's bones; spread apart in the run, that foot stretched thin as a thread and its
 *   claws came off it. A vertex's weight on the far leg's bone goes to the same bone of its own leg.
 * - The rider's legs out of the saddle cloth: shrunk toward his hips (belluaire-raptor.mjs), they sank into the cloth
 *   that hangs over the raptor's flanks. Each leg is moved out over it.
 * Usage: node tools/meshy/belluaire-legs.mjs in.glb out.glb, in.glb as belluaire-raptor.mjs left it (git 65c5d69e);
 * not to be run twice on its own output.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three';

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [src, dst] = process.argv.slice(2);
const doc = await io.read(src);
const root = doc.getRoot();
const skin = root.listSkins()[0];
let joints = skin.listJoints();
const names = joints.map((j) => j.getName());
const ibm = skin.getInverseBindMatrices();
const head = (n) => new Vector3().setFromMatrixPosition(new Matrix4().fromArray(ibm.getElement(names.indexOf(n), [])).invert());
const prim = root.listMeshes().find((m) => m.getName() === 'geometry_0').listPrimitives()[0];
const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0');
const n = P.getCount();
const at = (i) => new Vector3().fromArray(P.getElement(i, []));

// --- each leg's skin on its own side
const mid = (head('l_up').x + head('r_up').x) / 2;
const side = head('l_up').x < mid ? -1 : 1; // the left leg's side of the midline
const SWAP_UP = 0.5, SWAP_MID = 0.03; // up to halfway up the thigh, the belly's middle (3 cm either side) left alone
const swap = { l_up: 'r_up', l_low: 'r_low', r_up: 'l_up', r_low: 'l_low' };
let swapped = 0;
const kneeY = (head('l_low').y + head('r_low').y) / 2;
// the shins, feet and lower thighs; higher up and in the middle of the belly the cloth keeps its weights
const swapY = kneeY + SWAP_UP * (head('l_up').y - kneeY);
for (let i = 0; i < n; i++) {
  if (at(i).y > swapY || (at(i).y > kneeY && Math.abs(at(i).x - mid) < SWAP_MID)) continue;
  const left = Math.sign(at(i).x - mid) === side;
  const j = J.getElement(i, []), w = W.getElement(i, []);
  let changed = false;
  for (let q = 0; q < 4; q++) {
    const nm = names[j[q]];
    if (!w[q] || !swap[nm] || nm.startsWith('l') === left) continue;
    const to = names.indexOf(swap[nm]);
    const same = j.findIndex((jj, r) => r !== q && jj === to && w[r] > 0);
    if (same >= 0) (w[same] += w[q]), (w[q] = 0);
    else j[q] = to;
    changed = true;
  }
  if (changed) J.setElement(i, j), W.setElement(i, w), swapped++;
}

// --- the thighs and the small arms apart: saurian.py hung the arms' bones in front of the forward thigh and weighted
// each vertex to its two nearest bones, so skin of that thigh went partly with an arm (left behind as a spike when the
// leg swung forward) and an arm's claws partly with a thigh (dragged down to the ground). A vertex shared between an arm
// and a leg goes wholly to the limb it is joined to through the mesh: the one whose own vertices (those on its bones
// alone) its edges reach first.
const arms = new Set(['al', 'ar'].map((nm) => names.indexOf(nm)));
const legBones = new Set(['l_up', 'r_up', 'l_low', 'r_low'].map((nm) => names.indexOf(nm)));
// Meshy left the hands' claws as loose little pieces, some of them wholly on a thigh's bone, the nearest: each loose
// piece (under ISLAND vertices) nearer an arm's bone than a thigh's goes wholly to that arm.
const ISLAND = 80;
const pure = (k) => { const out = []; for (let i = 0; i < n; i++) { const j = J.getElement(i, []), w = W.getElement(i, []); const q = j.indexOf(k); if (q >= 0 && w[q] > 0.95) out.push(at(i)); } return out; };
const segment = (k) => { const a = head(names[k]), far = pure(k).reduce((f, p) => (p.distanceTo(a) > f.distanceTo(a) ? p : f), a.clone()); return [a, far]; };
const distTo = ([a, b], p) => { const ab = b.clone().sub(a), t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq())); return p.distanceTo(a.clone().addScaledVector(ab, t)); };
const armSeg = new Map([...arms].map((k) => [k, segment(k)]));
const thighSeg = new Map(['l', 'r'].map((L) => [names.indexOf(`${L}_up`), [head(`${L}_up`), head(`${L}_low`)]]));
let handed = 0;
{
  const par = [...Array(n).keys()], f = (x) => (par[x] === x ? x : (par[x] = f(par[x])));
  const idx = prim.getIndices().getArray();
  for (let t = 0; t < idx.length; t += 3) (par[f(idx[t])] = f(idx[t + 1])), (par[f(idx[t + 1])] = f(idx[t + 2]));
  const pieces = new Map();
  for (let i = 0; i < n; i++) { const r = f(i); if (!pieces.has(r)) pieces.set(r, []); pieces.get(r).push(i); }
  for (const vs of pieces.values()) {
    if (vs.length > ISLAND || !vs.some((i) => { const j = J.getElement(i, []), w = W.getElement(i, []); return j.some((jj, q) => w[q] > 0 && legBones.has(jj)); })) continue;
    const c = vs.reduce((s, i) => s.add(at(i)), new Vector3()).divideScalar(vs.length);
    const [arm, da] = [...armSeg].map(([k, sg]) => [k, distTo(sg, c)]).sort((a, b) => a[1] - b[1])[0];
    // the thigh it hangs on (its own side's, once the weights above are each on their own side)
    const on = new Set(vs.flatMap((i) => { const j = J.getElement(i, []), w = W.getElement(i, []); return j.filter((jj, q) => w[q] > 0 && legBones.has(jj)).map((jj) => names.indexOf(`${names[jj][0]}_up`)); }));
    const dl = Math.min(...[...on].map((k) => distTo(thighSeg.get(k), c)));
    if (da >= dl) continue;
    for (const i of vs) {
      const j = J.getElement(i, []), w = W.getElement(i, []);
      let q0 = j.indexOf(arm);
      for (let q = 0; q < 4; q++) if (w[q] && legBones.has(j[q])) { if (q0 < 0) (j[q] = arm), (q0 = q); else (w[q0] += w[q]), (w[q] = 0); }
      J.setElement(i, j), W.setElement(i, w);
    }
    handed++;
  }
}
const kind = (i) => {
  const j = J.getElement(i, []), w = W.getElement(i, []);
  const arm = j.some((jj, q) => w[q] > 0 && arms.has(jj)), leg = j.some((jj, q) => w[q] > 0 && legBones.has(jj));
  return arm && leg ? 'both' : arm ? 'arm' : leg ? 'leg' : '';
};
const nbr = Array.from({ length: n }, () => []);
{
  const idx = prim.getIndices().getArray();
  for (let f = 0; f < idx.length; f += 3) for (let e = 0; e < 3; e++) { const u = idx[f + e], v = idx[f + ((e + 1) % 3)]; nbr[u].push(v), nbr[v].push(u); }
}
const label = new Array(n).fill('');
let front = [];
for (let i = 0; i < n; i++) { const k = kind(i); if (k === 'arm' || k === 'leg') (label[i] = k), front.push(i); }
while (front.length) {
  const next = [];
  for (const u of front) for (const v of nbr[u]) if (!label[v] && kind(v) === 'both') (label[v] = label[u]), next.push(v);
  front = next;
}
// a loose piece made only of shared vertices (a claw Meshy left apart) goes to the limb that weighs most on it
for (let i = 0; i < n; i++) {
  if (kind(i) !== 'both' || label[i]) continue;
  const j = J.getElement(i, []), w = W.getElement(i, []);
  const on = (set) => j.reduce((t, jj, q) => t + (set.has(jj) ? w[q] : 0), 0);
  label[i] = on(arms) > on(legBones) ? 'arm' : 'leg';
}
let freed = 0;
for (let i = 0; i < n; i++) {
  if (kind(i) !== 'both') continue;
  const j = J.getElement(i, []), w = W.getElement(i, []);
  const keep = j.findIndex((jj, q) => w[q] > 0 && (label[i] === 'arm' ? arms : legBones).has(jj));
  for (let q = 0; q < 4; q++) if (q !== keep && w[q] > 0 && (arms.has(j[q]) || legBones.has(j[q]))) (w[keep] += w[q]), (w[q] = 0);
  W.setElement(i, w), freed++;
}

// where an arm's hand lies on the thigh, Meshy welded them: the faces joining the two are cut away (a few slivers hidden
// in the contact at rest), so the leg swings off without drawing a thread from the hand
let cut = 0;
{
  const side = (i) => { const k = kind(i); return k === 'both' ? label[i] : k; };
  const old = prim.getIndices().getArray(), keep = [];
  for (let f = 0; f < old.length; f += 3) {
    const s3 = [old[f], old[f + 1], old[f + 2]].map(side);
    if (s3.includes('arm') && s3.includes('leg')) { cut++; continue; }
    keep.push(old[f], old[f + 1], old[f + 2]);
  }
  prim.getIndices().setArray(new (old.constructor)(keep));
}

// --- the rider's legs out of the cloth: each leg moved outward (along x), its shin by OUT and its thigh halfway, so
// that it hangs over the cloth, not through it. OUT judged on Blender stills of the model at rest and in its run
// (0.03 clears the cloth, 0.06 splays the legs; the model is about 1.58 high in these units).
const OUT = 0.035;
const shin = new Set(names.map((nm, k) => (/^rider_(Left|Right)(Leg|Foot|ToeBase)$/.test(nm) ? k : -1)).filter((k) => k >= 0));
const thigh = new Set(names.map((nm, k) => (/^rider_(Left|Right)UpLeg$/.test(nm) ? k : -1)).filter((k) => k >= 0));
const weightOn = (i, set) => { const j = J.getElement(i, []), w = W.getElement(i, []); return j.reduce((s, jj, q) => s + (set.has(jj) ? w[q] : 0), 0); };
const hips = head('rider_Hips');
let moved = 0;
for (let i = 0; i < n; i++) {
  const k = weightOn(i, shin) + 0.5 * weightOn(i, thigh);
  if (!k) continue;
  const p = at(i), s = Math.sign(p.x - hips.x);
  P.setElement(i, p.setX(p.x + s * OUT * k).toArray());
  moved++;
}
const pushed = `${moved} vertices, out by ${OUT}`;
// --- shorter strides, played faster (the user 22/12: « il faut accélérer l'animation de foulée »): each thigh's swing
// in the walk clip narrowed by SWING about its rest, so one loop covers less ground and the game plays it faster for the
// same speed with the planted foot still keeping pace (render/units.ts SAURIAN_STRIDE, measured on the film bench).
// 0.7, then 0.5 (the user again 22/12), then back to 0.7 once the feet below were evened out (the user: « si le pied
// glisse, il faut ralentir l'animation »), then 0.8 (the user: « ralentir encore un peu le pas »).
const SWING = 0.8;
const walk = root.listAnimations().find((a) => a.getName() === 'walk');
for (const ch of walk.listChannels()) {
  const nd = ch.getTargetNode();
  if (ch.getTargetPath() !== 'rotation' || !/^[lr]_up$/.test(nd.getName())) continue;
  const rest = new Quaternion().fromArray(nd.getRotation()), inv = rest.clone().invert(), out = ch.getSampler().getOutput();
  for (let k = 0; k < out.getCount(); k++) {
    const d = inv.clone().multiply(new Quaternion().fromArray(out.getElement(k, []))); // the swing from rest
    out.setElement(k, rest.clone().multiply(new Quaternion().slerp(d, SWING)).toArray());
  }
}
// --- the planted foot on the ground: the clip swings each straight leg from the hip, which sinks its foot up to 3 %
// of the model's height under the ground mid-stride. At each of the walk clip's keys the whole raptor (its root) is
// raised or lowered so that its lowest foot rests on the ground, as at rest.
const nodes = root.listNodes();
const parentOf = new Map();
for (const nd of nodes) for (const c of nd.listChildren()) parentOf.set(c, nd);
const sample = (ch, t) => {
  const smp = ch.getSampler(), inp = smp.getInput(), out = smp.getOutput(), m = inp.getCount();
  let k = 0;
  while (k < m - 1 && inp.getScalar(k + 1) <= t) k++;
  const a = out.getElement(k, []);
  if (k >= m - 1 || smp.getInterpolation() === 'STEP') return a;
  const t0 = inp.getScalar(k), t1 = inp.getScalar(k + 1), f = (t - t0) / (t1 - t0), b = out.getElement(k + 1, []);
  if (ch.getTargetPath() === 'rotation') return new Quaternion().fromArray(a).slerp(new Quaternion().fromArray(b), f).toArray();
  return a.map((x, q) => x + (b[q] - x) * f);
};
const worlds = (anim, t) => {
  const trs = new Map(nodes.map((nd) => [nd, { t: nd.getTranslation(), r: nd.getRotation(), s: nd.getScale() }]));
  if (anim) for (const ch of anim.listChannels()) { const v = sample(ch, t), e = trs.get(ch.getTargetNode()); e[{ translation: 't', rotation: 'r', scale: 's' }[ch.getTargetPath()]] = v; }
  const w = new Map();
  const get = (nd) => {
    if (w.has(nd)) return w.get(nd);
    const e = trs.get(nd), l = new Matrix4().compose(new Vector3(...e.t), new Quaternion(...e.r), new Vector3(...e.s));
    const p = parentOf.get(nd), m = p ? get(p).clone().multiply(l) : l;
    w.set(nd, m);
    return m;
  };
  nodes.forEach(get);
  return w;
};
// each foot's vertices (mostly on its shin's bone), and its lowest point and middle at a pose
const feet = ['l_low', 'r_low'].map((nm) => {
  const k = names.indexOf(nm), vs = [];
  for (let i = 0; i < n; i++) { const j = J.getElement(i, []), w = W.getElement(i, []); if (w[j.indexOf(k)] > 0.5 && at(i).y < kneeY) vs.push(i); }
  return vs;
});
const footAt = (w, vs) => {
  const jm = joints.map((j, k) => w.get(j).clone().multiply(new Matrix4().fromArray(ibm.getElement(k, []))));
  let lo = Infinity, z = 0;
  const v = new Vector3(), acc = new Vector3();
  for (const i of vs) {
    const j = J.getElement(i, []), wt = W.getElement(i, []);
    acc.set(0, 0, 0);
    for (let q = 0; q < 4; q++) if (wt[q]) acc.addScaledVector(v.fromArray(P.getElement(i, [])).applyMatrix4(jm[j[q]]), wt[q]);
    lo = Math.min(lo, acc.y);
    z += acc.z / vs.length;
  }
  return { lo, z };
};
const ground = Math.min(...feet.map((vs) => footAt(worlds(null, 0), vs).lo));
const rootNode = nodes.find((nd) => nd.getName() === 'root');
const rootCh = walk.listChannels().find((c) => c.getTargetNode() === rootNode && c.getTargetPath() === 'translation');
const times = rootCh.getSampler().getInput(), rootOut = rootCh.getSampler().getOutput(), K = times.getCount();
const T = times.getScalar(K - 1);
const at_ = (k) => feet.map((vs) => footAt(worlds(walk, times.getScalar(k)), vs));
// the foot swinging forward folded up by FOLD at mid-swing: in the clip it left the ground late and dragged along it at
// the start of each swing while the other foot was already under the body
const FOLD = -0.6; // radians; negative: the clip's widest key is the shin's forward reach
{
  const before = Array.from({ length: K }, (_, k) => at_(k));
  ['l_low', 'r_low'].forEach((nm, f) => {
    const nd = nodes.find((x) => x.getName() === nm);
    const ch = walk.listChannels().find((c) => c.getTargetNode() === nd && c.getTargetPath() === 'rotation'), out = ch.getSampler().getOutput();
    // the clip's own folding axis, from its widest key
    const r0 = new Quaternion().fromArray(nd.getRotation()).invert();
    let wide = null;
    for (let k = 0; k < K; k++) { const d = r0.clone().multiply(new Quaternion().fromArray(out.getElement(k, []))); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w); if (!wide || d.w < wide.w) wide = d; }
    const axis = new Vector3(wide.x, wide.y, wide.z).normalize();
    // the swing: the keys where this foot moves forward, the last key being the first again
    const fwd = Array.from({ length: K - 1 }, (_, k) => before[(k + 1) % (K - 1)][f].z > before[k][f].z);
    const start = fwd.findIndex((v, k) => v && !fwd[(k + K - 2) % (K - 1)]);
    let len = 0;
    while (len < K - 1 && fwd[(start + len) % (K - 1)]) len++;
    for (let i = 0; i <= len; i++) {
      const k = (start + i) % (K - 1), q = new Quaternion().fromArray(out.getElement(k, []));
      q.multiply(new Quaternion().setFromAxisAngle(axis, FOLD * Math.sin((Math.PI * i) / len)));
      out.setElement(k, q.toArray());
      if (k === 0) out.setElement(K - 1, q.toArray());
    }
  });
}
// --- toes of their own (the vigie 22/12: on landing, the toes stood upright and the raptor came down on the back of
// its foot, the metatarsus flat like a skate). saurian.py gave each leg two bones, the shin carrying the whole foot:
// each foot gets a toe bone at its ball, its toes on it. Through the walk the metatarsus leans forward no more than
// LEAN from its rest, the toes laid flat on the ground while the foot is down (the claws staying where they bite) and
// curled down by CURL in the air, the heel lifting behind as a running bird's.
const node = (nm) => nodes.find((nd) => nd.getName() === nm);
const LEAN = 0.6, CURL = 0.6, TOES_UP = 0.05; // radians; TOES_UP: the toes just raised as they meet the ground
const toes = [];
{
  const arr = Array.from(ibm.getArray());
  ['l', 'r'].forEach((L, f) => {
    const low = node(`${L}_low`), kLow = names.indexOf(`${L}_low`);
    const ibmLow = new Matrix4().fromArray(ibm.getElement(kLow, []));
    const vs = feet[f], g0 = Math.min(...vs.map((i) => at(i).y));
    const onLow = (i) => { const j = J.getElement(i, []), w = W.getElement(i, []); const q = j.indexOf(kLow); return q >= 0 ? w[q] : 0; };
    const met = [];
    for (let i = 0; i < n; i++) if (onLow(i) > 0.3 && at(i).y > g0 + 0.06 && at(i).y < g0 + 0.2) met.push(at(i).z);
    met.sort((a, b) => a - b);
    const ball = new Vector3(vs.reduce((t, i) => t + at(i).x, 0) / vs.length, g0 + 0.03, met[met.length >> 1] + 0.03);
    // placed in the shin's frame so that, like every bone of this skin, its rest place times its bind matrix is the
    // mesh's own placing
    const local = ibmLow.clone().multiply(new Matrix4().makeTranslation(ball.x, ball.y, ball.z)), t = new Vector3(), r = new Quaternion(), sc = new Vector3();
    local.decompose(t, r, sc);
    const toe = doc.createNode(`${L}_toe`).setTranslation(t.toArray()).setRotation(r.toArray()).setScale(sc.toArray());
    low.addChild(toe);
    skin.addJoint(toe);
    const kToe = names.push(`${L}_toe`) - 1;
    arr.push(...new Matrix4().makeTranslation(-ball.x, -ball.y, -ball.z).elements);
    // the toes: the foot's vertices ahead of the ball and low, fading in over 4 cm
    let moved = 0;
    for (let i = 0; i < n; i++) {
      const p = at(i), wl = onLow(i);
      if (!wl || p.y > ball.y + 0.05) continue;
      const t = Math.max(0, Math.min(1, (p.z - (ball.z - 0.02)) / 0.04));
      if (!t) continue;
      const j = J.getElement(i, []), w = W.getElement(i, []), q = j.indexOf(kLow), free = w.findIndex((x) => x === 0);
      if (t === 1 || free < 0) { if (t < 0.5) continue; j[q] = kToe; }
      else { j[free] = kToe; w[free] = wl * t; w[q] = wl * (1 - t); }
      J.setElement(i, j), W.setElement(i, w), moved++;
    }
    toes.push({ low, toe, moved });
  });
  ibm.setArray(new Float32Array(arr));
  joints = skin.listJoints();
  for (const { low, toe } of toes) nodes.push(toe), parentOf.set(toe, low);
}
{
  const X = new Vector3(1, 0, 0), rot = (m) => { const q = new Quaternion(); m.decompose(new Vector3(), q, new Vector3()); return q; };
  const w0 = worlds(null, 0);
  const outs = toes.map(({ toe }) => {
    const out = doc.createAccessor().setType('VEC4').setArray(new Float32Array(K * 4)).setBuffer(root.listBuffers()[0]);
    const smp = doc.createAnimationSampler().setInput(times).setOutput(out).setInterpolation('LINEAR');
    walk.addSampler(smp).addChannel(doc.createAnimationChannel().setTargetNode(toe).setTargetPath('rotation').setSampler(smp));
    return out;
  });
  const lows = toes.map(({ low }) => walk.listChannels().find((c) => c.getTargetNode() === low && c.getTargetPath() === 'rotation').getSampler().getOutput());
  for (let k = 0; k < K; k++) {
    const t = times.getScalar(k);
    // the metatarsus held back to LEAN: its downward line turned about the body's side axis
    toes.forEach(({ low }, f) => {
      const w = worlds(walk, t), down = new Vector3(0, -1, 0).applyQuaternion(rot(w.get(low)).multiply(rot(w0.get(low)).invert()));
      const lean = Math.atan2(down.z, -down.y);
      if (lean <= LEAN) return;
      const parent = rot(w.get(parentOf.get(low))), mine = rot(w.get(low));
      const fixed = parent.invert().multiply(new Quaternion().setFromAxisAngle(X, lean - LEAN).multiply(mine));
      lows[f].setElement(k, fixed.toArray());
    });
    // the toes flat while low, curled in the air
    const w = worlds(walk, t), lowest = Math.min(...at_(k).map((p) => p.lo));
    toes.forEach(({ low, toe }, f) => {
      const ballY = new Vector3().setFromMatrixPosition(w.get(low).clone().multiply(new Matrix4().makeTranslation(...toe.getTranslation())));
      const h = ballY.y - lowest, s = Math.max(0, Math.min(1, (h - 0.02) / 0.06)), e = s * s * (3 - 2 * s);
      const turn = new Quaternion().setFromAxisAngle(X, CURL * e - TOES_UP); // about the body's side, in the world
      outs[f].setElement(k, rot(w.get(low)).invert().multiply(turn).multiply(rot(w0.get(low))).multiply(new Quaternion().fromArray(toe.getRotation())).toArray());
    });
  }
}
console.log('toes:', toes.map(({ toe, moved }) => `${toe.getName()} ${moved} vertices`).join(', '));
const poses = Array.from({ length: K }, (_, k) => at_(k));
const toParent = new Matrix4().copy(worlds(null, 0).get(parentOf.get(rootNode))).invert();
const lifts = [];
for (let k = 0; k < K; k++) {
  const dz = ground - Math.min(...poses[k].map((p) => p.lo));
  const d = new Vector3(0, dz, 0).applyMatrix3(new Matrix3().setFromMatrix4(toParent));
  rootOut.setElement(k, new Vector3().fromArray(rootOut.getElement(k, [])).add(d).toArray());
  lifts.push(dz.toFixed(3));
}
console.log('walk: root moved by', lifts.join(' '), 'at its', K, 'keys');
// --- the sway (the user 22/12: « que l'allosaure se balance un peu »): the body rolled over toward its planted leg,
// SWAY radians at the middle of each stance, about the ground under its root so that its feet hardly move (the bounce
// solve below puts the planted ones back exactly)
const SWAY = 0.03; // 0.06 at first, halved (the user 22/12: « moins de balancement latéral »)
const rotOf = (m) => { const q = new Quaternion(); m.decompose(new Vector3(), q, new Vector3()); return q; };
const stanceMid = (() => {
  const pre = Array.from({ length: K }, (_, k) => at_(k)), on = (k) => pre[k % (K - 1)][0].lo - ground <= 0.01;
  const first = Array.from({ length: K - 1 }, (_, k) => k).find((k) => on(k) && !on(k + K - 2));
  let len = 0;
  while (len < K - 1 && on(first + len)) len++;
  return first + (len - 1) / 2; // the left foot's, in keys
})();
const leftSide = Math.sign(head('l_up').x - head('r_up').x);
const swayAt = (k) => Math.cos((2 * Math.PI * (k - stanceMid)) / (K - 1)); // 1: over the left foot, -1: over the right
{
  const ch = walk.listChannels().find((c) => c.getTargetNode() === rootNode && c.getTargetPath() === 'rotation');
  const out = doc.createAccessor().setType('VEC4').setArray(new Float32Array(K * 4)).setBuffer(root.listBuffers()[0]);
  const smp = doc.createAnimationSampler().setInput(times).setOutput(out).setInterpolation('LINEAR');
  const pr = rotOf(worlds(null, 0).get(parentOf.get(rootNode))), m3 = new Matrix3().setFromMatrix4(toParent);
  const Z = new Vector3(0, 0, 1);
  for (let k = 0; k < K; k++) {
    const t = times.getScalar(k), turn = new Quaternion().setFromAxisAngle(Z, -leftSide * SWAY * swayAt(k));
    const local = new Quaternion().fromArray(sample(ch, t));
    out.setElement(k, pr.clone().invert().multiply(turn).multiply(pr).multiply(local).toArray());
    const o = new Vector3().setFromMatrixPosition(worlds(walk, t).get(rootNode)), pivot = new Vector3(o.x, ground, o.z);
    const d = o.clone().sub(pivot).applyQuaternion(turn).add(pivot).sub(o).applyMatrix3(m3);
    rootOut.setElement(k, new Vector3().fromArray(rootOut.getElement(k, [])).add(d).toArray());
  }
  walk.addSampler(smp);
  walk.removeSampler(ch.getSampler());
  ch.setSampler(smp);
}
// --- less bounce (the user 22/12: « faire en sorte qu'il sautille moins »): the body's rise and fall through each step
// cut to BOB of what the ground fix left, the planted foot kept where it was by bending its thigh and shin (a two-bone
// solve about the body's side axis, the foot's height and its place along the walk held), its toes kept as they were
// REACH: each stance's slide stretched about its middle, the clip's own mostly lingering at its ends
const BOB = 0.25, REACH = 1.45; // BOB 0.4 at first (the user 22/12: « moins de sautillements »)
const rootY = (k) => new Vector3().setFromMatrixPosition(worlds(walk, times.getScalar(k)).get(rootNode)).y;
const heights = Array.from({ length: K }, (_, k) => rootY(k));
{
  const X = new Vector3(1, 0, 0), rot = (m) => { const q = new Quaternion(); m.decompose(new Vector3(), q, new Vector3()); return q; };
  const out = (nd) => walk.listChannels().find((c) => c.getTargetNode() === nd && c.getTargetPath() === 'rotation').getSampler().getOutput();
  const legs = ['l', 'r'].map((s) => {
    const up = node(`${s}_up`), low = node(`${s}_low`), toe = node(`${s}_toe`);
    return { up, low, upO: out(up), lowO: out(low), toeO: out(toe) };
  });
  const mean = heights.reduce((a, b) => a + b) / K, m3 = new Matrix3().setFromMatrix4(toParent);
  // each planted foot slid back at an even pace through its stance (the clip's was uneven, so no stride kept its
  // claws still in the game): its place along the walk at each key, from its first and last planted keys
  const pre = Array.from({ length: K }, (_, k) => at_(k)), along = [0, 1].map((f) => {
    const on = (k) => pre[k % (K - 1)][f].lo - ground <= 0.01, z = new Map();
    const first = Array.from({ length: K - 1 }, (_, k) => k).find((k) => on(k) && !on(k + K - 2));
    let len = 0;
    while (len < K - 1 && on(first + len)) len++;
    const z0 = pre[first][f].z, z1 = pre[(first + len - 1) % (K - 1)][f].z, mid = (z0 + z1) / 2;
    for (let i = 0; i < len; i++) z.set((first + i) % (K - 1), mid + REACH * (z1 - z0) * (i / (len - 1) - 0.5));
    if (z.has(0)) z.set(K - 1, z.get(0));
    return z;
  });
  for (let k = 0; k < K; k++) {
    const t = times.getScalar(k), before = pre[k], w0 = worlds(walk, t);
    const dy = mean + BOB * (heights[k] - mean) - heights[k];
    rootOut.setElement(k, new Vector3().fromArray(rootOut.getElement(k, [])).add(new Vector3(0, dy, 0).applyMatrix3(m3)).toArray());
    legs.forEach((L, f) => {
      if (!along[f].has(k)) return; // in the air: it rides with the body
      const goal = { lo: ground, z: along[f].get(k) };
      const bu = new Quaternion().fromArray(L.upO.getElement(k, [])), bl = new Quaternion().fromArray(L.lowO.getElement(k, []));
      const bt = new Quaternion().fromArray(L.toeO.getElement(k, [])), lowRot = rot(w0.get(L.low));
      const au = X.clone().applyQuaternion(rot(w0.get(L.up)).invert()), al = X.clone().applyQuaternion(rot(w0.get(L.low)).invert());
      const pose = (a, b) => {
        L.upO.setElement(k, bu.clone().multiply(new Quaternion().setFromAxisAngle(au, a)).toArray());
        L.lowO.setElement(k, bl.clone().multiply(new Quaternion().setFromAxisAngle(al, b)).toArray());
        const w = worlds(walk, t); // the toes turned back to where they lay
        L.toeO.setElement(k, rot(w.get(L.low)).invert().multiply(lowRot).multiply(bt).toArray());
        const p = footAt(worlds(walk, t), feet[f]);
        return [p.lo - goal.lo, p.z - goal.z];
      };
      let a = 0, b = 0;
      for (let it = 0; it < 8; it++) {
        const r = pose(a, b), e = 1e-3, ra = pose(a + e, b), rb = pose(a, b + e);
        const j00 = (ra[0] - r[0]) / e, j10 = (ra[1] - r[1]) / e, j01 = (rb[0] - r[0]) / e, j11 = (rb[1] - r[1]) / e, det = j00 * j11 - j01 * j10;
        if (Math.abs(det) < 1e-9) break;
        a -= (j11 * r[0] - j01 * r[1]) / det;
        b -= (-j10 * r[0] + j00 * r[1]) / det;
      }
      pose(a, b);
    });
  }
}
const after = Array.from({ length: K }, (_, k) => rootY(k));
const span = (h) => (Math.max(...h) - Math.min(...h)).toFixed(3);
const sink = Math.min(...Array.from({ length: K }, (_, k) => Math.min(...at_(k).map((p) => p.lo)))) - ground;
console.log('walk: body rises and falls', span(heights), 'before,', span(after), 'after; lowest foot', sink.toFixed(3), 'from the ground');
// --- the rider's legs riding with the step (the user 22/12: « que le cavalier bouge ses jambes très légèrement pour
// accompagner le pas, comme un vrai cavalier »): his shins swing back a little as the body comes down and forward as it
// rises, his thighs a third as much, and the leg on the side the body leans to a little further back
const SHIN = 0.12;
{
  const X = new Vector3(1, 0, 0), lo = Math.min(...after), hi = Math.max(...after);
  for (const [up, leg, sideSign] of [['rider_LeftUpLeg', 'rider_LeftLeg', 1], ['rider_RightUpLeg', 'rider_RightLeg', -1]]) {
    for (const [nm, amount] of [[up, SHIN / 3], [leg, SHIN]]) {
      const nd = node(nm), ch = walk.listChannels().find((c) => c.getTargetNode() === nd && c.getTargetPath() === 'rotation');
      const out = doc.createAccessor().setType('VEC4').setArray(new Float32Array(K * 4)).setBuffer(root.listBuffers()[0]);
      const smp = doc.createAnimationSampler().setInput(times).setOutput(out).setInterpolation('LINEAR');
      for (let k = 0; k < K; k++) {
        const t = times.getScalar(k), w = worlds(walk, t), rise = (2 * (after[k] - lo)) / (hi - lo || 1) - 1;
        const a = amount * (rise - 0.3 * sideSign * leftSide * swayAt(k));
        const axis = X.clone().applyQuaternion(rotOf(w.get(nd)).invert());
        out.setElement(k, new Quaternion().fromArray(sample(ch, t)).multiply(new Quaternion().setFromAxisAngle(axis, a)).toArray());
      }
      walk.addSampler(smp);
      walk.removeSampler(ch.getSampler());
      ch.setSampler(smp);
    }
  }
}
console.log('legs: weights moved to their own side on', swapped, 'vertices; thighs and arms apart on', freed, 'vertices,', handed, 'loose claws to the arms,', cut, 'faces cut between them; rider legs', pushed);
await io.write(dst, doc);
console.log('written', dst);
