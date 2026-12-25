/*
 * The Humans' hands closed on what they hold (backlog 612, the user 25/12: « Refermer les mains sur l'arme et la faire
 * tenir correctement »). The rigs have no finger bones: the fingers are bent in the mesh, at rest, round the haft (as
 * tools/meshy/fist.py), and the arms are set again at every key of every clip but the death, so that the fists stay on
 * the weapon. A `fistgrip` node under RightHand carries the weapon's own frame: models.ts arm() puts it there.
 * The Légionnaire's fist is closed already (fist.py): his sword goes into it, teeth to the knuckles, and his crest is made
 * a true arc. The Soigneur's staff stands planted at rest, the Serf's piqueur on its point; their sleeves, weighted in
 * part to the robe, are cut free of it.
 * Usage: node tools/meshy/poigne.mjs <auxiliaire|legionnaire|soigneur|serf> in.glb out.glb, then `gltf-transform meshopt out.glb`.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Matrix4, Quaternion, Vector3 } from 'three';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [unit, src, dst] = process.argv.slice(2);
const doc = await io.read(src), root = doc.getRoot(), node = (n) => root.listNodes().find((o) => o.getName() === n);
const body = root.listNodes().find((n) => n.getSkin()), skin = body.getSkin(), joints = skin.listJoints(), prim = body.getMesh().listPrimitives()[0];
const ibm = (n) => new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(joints.indexOf(node(n)), []));
const world = (n) => new Matrix4().fromArray(node(n).getWorldMatrix()), at = (m) => new Vector3().setFromMatrixPosition(m);
const turn = (m) => new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(m));
const v3 = (...a) => new Vector3(...a), basis = (x, y, z) => new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));

/** Bends the fingers of a hand round a haft of radius R lying across the palm, the knuckles at `knuckle` of the hand's length. */
const P = prim.getAttribute('POSITION'), J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0');
const all = (name) => { const a = prim.getAttribute(name); return Array.from({ length: a.getCount() }, (_, i) => a.getElement(i, [])); };
const norm = all('NORMAL'), uvs = all('TEXCOORD_0'); let index = [...prim.getIndices().getArray()];
const pos = Array.from({ length: P.getCount() }, (_, i) => v3().fromArray(P.getElement(i, [])));
const share = (i, names) => { const [j, w] = JW[i]; return w.reduce((s, x, k) => s + (names.includes(joints[j[k]].getName()) ? x : 0), 0); };
const JW = Array.from({ length: P.getCount() }, (_, i) => [J.getElement(i, []), W.getElement(i, [])]);
/** Every vertex's way along the mesh, its seams closed, from those `seed` picks. */
function along(seed) {
  const ids = new Map(), weld = pos.map((p) => { const k = p.toArray().map((x) => Math.round(x * 5e3)).join(); if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); });
  const next = Array.from({ length: ids.size }, () => new Map()), d = new Float64Array(ids.size).fill(Infinity), open = new Set();
  for (let t = 0; t < index.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const i = index[t + a], j = index[t + b], l = pos[i].distanceTo(pos[j]); next[weld[i]].set(weld[j], l); next[weld[j]].set(weld[i], l); }
  pos.forEach((p, i) => { if (seed(p, i)) { d[weld[i]] = 0; open.add(weld[i]); } });
  while (open.size) { const u = [...open].reduce((a, b) => (d[b] < d[a] ? b : a)); open.delete(u); for (const [w, l] of next[u]) if (d[u] + l < d[w]) { d[w] = d[u] + l; open.add(w); } }
  return weld.map((k) => d[k]);
}
/** Facets with next to no room in the texture showed whatever lay beside them (blue threads in the robe, black nicks): each
 * takes the paint of the facet across its longest edge. */
function mend(thin = 1.6 / 1024) {
  const key = (i) => pos[i].toArray().map((x) => Math.round(x * 5e3)).join(), edges = new Map(), fine = [];
  for (let t = 0; t < index.length; t += 3) {
    const f = index.slice(t, t + 3), [a, b, c] = f.map((i) => uvs[i]), L = Math.max(...[[a, b], [b, c], [c, a]].map(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1])));
    if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / Math.max(L, 1e-9) < thin) fine.push(t); else [0, 1, 2].forEach((k) => edges.set(key(f[k]) + '|' + key(f[(k + 1) % 3]), [f[k], f[(k + 1) % 3]]));
  }
  let n = 0;
  for (let round = 0; round < 4 && fine.length; round++) for (const t of fine.splice(0)) {
    const f = index.slice(t, t + 3), sides = [0, 1, 2].map((k) => [f[k], f[(k + 1) % 3], f[(k + 2) % 3]]).sort((x, y) => pos[y[0]].distanceTo(pos[y[1]]) - pos[x[0]].distanceTo(pos[x[1]]));
    const side = sides.find(([a, b]) => edges.has(key(b) + '|' + key(a))); if (!side) { fine.push(t); continue; }
    const [a, b, c] = side, [nb, na] = edges.get(key(b) + '|' + key(a)), ab = pos[b].clone().sub(pos[a]), s = Math.max(0, Math.min(1, pos[c].clone().sub(pos[a]).dot(ab) / Math.max(ab.lengthSq(), 1e-12)));
    const paint = [uvs[na], uvs[nb], uvs[na].map((x, k) => x + (uvs[nb][k] - x) * s)], at0 = pos.length;
    [a, b, c].forEach((i, k) => { pos.push(pos[i].clone()); norm.push(norm[i]); uvs.push([...paint[k]]); JW.push(JW[i]); });
    index.splice(t, 3, at0, at0 + 1, at0 + 2); [0, 1, 2].forEach((k) => edges.set(key(at0 + k) + '|' + key(at0 + ((k + 1) % 3)), [at0 + k, at0 + ((k + 1) % 3)])); n++;
  }
  console.log('thin facets repainted:', n, 'left', fine.length);
}
/** The tabard, and the cords over it, tight under the belt and freer below, laid on the robe and moved with it: striding, the robe came through them. Each point
 * stands clear of what is under it, seen from the body's axis, and takes its bones. */
let apron = [];
function drape() {
  const same = new Map(); pos.forEach((p, i) => { const k = p.toArray().map((x) => Math.round(x * 5e3)).join(); if (same.has(k)) JW[i] = JW[same.get(k)]; else same.set(k, i); }); // both sides of a seam move as one
  const shellOf = (seed) => { const d = along((_, i) => i === seed); return pos.map((_, i) => Number.isFinite(d[i])); };
  const robe = shellOf(pos.findIndex((_, i) => share(i, ['Head']) > 0.9)), lowest = (ok) => pos.reduce((m, p, i) => (ok(p, i) && (m < 0 || p.y < pos[m].y) ? i : m), -1);
  // long robe facets bend with the legs otherwise than the cloth over them: cut finer in front
  const front = (i) => robe[i] && pos[i].z > 0 && pos[i].y < 0.2 && pos[i].x > -0.2 && pos[i].x < 0.3;
  split((a, b) => front(a) && front(b) && pos[a].distanceTo(pos[b]) > 0.16, (_, i) => (robe[i] = true));
  const tabard = shellOf(lowest((p, i) => !robe[i] && p.y > -0.8)), cords = shellOf(lowest((p, i) => !robe[i] && !tabard[i] && p.y > -0.8 && Math.abs(p.x) < 0.06)), under = robe.slice();
  for (const [cloth, gap] of [[tabard, 0.034], [cords, 0.006]]) {
    const own = (i) => { cloth[i] = true; robe[i] = false; };
    split((a, b) => cloth[a] && cloth[b] && pos[a].distanceTo(pos[b]) > 0.09, (_, i) => own(i));
    const faces = []; for (let t = 0; t < index.length; t += 3) { const f = index.slice(t, t + 3); if (f.every((i) => under[i])) faces.push(f); }
    let out = 0; const moved = pos.map((p, i) => {
      if (!cloth[i]) return; const dir = v3(p.x, 0, p.z), r = dir.length(); dir.normalize(); let best;
      for (const f of faces) {
        const [a, b, c] = f.map((k) => pos[k]); if (Math.min(a.y, b.y, c.y) > p.y || Math.max(a.y, b.y, c.y) < p.y) continue;
        const e1 = b.clone().sub(a), e2 = c.clone().sub(a), h = dir.clone().cross(e2), det = e1.dot(h); if (Math.abs(det) < 1e-9) continue;
        const o = v3(0, p.y, 0).sub(a), u = o.dot(h) / det, q = o.cross(e1), v = dir.dot(q) / det, t = e2.dot(q) / det;
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6 && t > 0 && t < r + 0.12 && (!best || t > best.t)) best = { t, f, w: [1 - u - v, u, v] };
      }
      if (!best) return; const outer = v3(...norm[i]).dot(dir) > 0, far = Math.max(r, best.t + gap * Math.max(0.12, Math.min(1, (0.2 - p.y) / 0.35)) * (outer ? 1.5 : 1)); out = Math.max(out, far - r);
      const m = new Map(); best.f.forEach((k, n) => JW[k][0].forEach((j, c) => m.set(j, (m.get(j) ?? 0) + JW[k][1][c] * Math.max(0, best.w[n]))));
      const top = [...m].filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((x, [, w]) => x + w, 0); while (top.length < 4) top.push([0, 0]);
      return [dir.multiplyScalar(far).setY(p.y), [top.map(([j]) => j), top.map(([, w]) => w / sum)]];
    });
    moved.forEach((m, i) => { if (m) { pos[i].copy(m[0]); JW[i] = m[1]; } }); cloth.forEach((on, i) => { if (on) under[i] = true; });
    if (cloth === tabard) apron = tabard.slice();
    console.log('draped', moved.filter(Boolean).length, 'of', cloth.filter(Boolean).length, 'out by', out.toFixed(3));
  }
}
/** The robe's skirt given its own room in the texture, cut until now in strips a few texels wide: laid out by its angle
 * round the body, outside along the bottom edge, inside along the right one; all the rest drawn in to 93 % (peindre.py
 * paints both bands to the same layout). */
function skirtChart(top = 0.17, foot = -0.88) {
  const LEG = ['Hips', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg'], seed = pos.findIndex((p, i) => share(i, ['Head']) > 0.9), shell = along((_, i) => i === seed); let n = 0;
  for (const uv of uvs) { uv[0] *= 0.93; uv[1] *= 0.93; }
  const old = index.slice();
  for (let t = 0; t < old.length; t += 3) {
    const f = old.slice(t, t + 3); if (!f.every((i) => pos[i].y < top && Number.isFinite(shell[i]) && share(i, LEG) > 0.5)) continue;
    const [a, b, c] = f.map((i) => pos[i]), nn = b.clone().sub(a).cross(c.clone().sub(a)).normalize(), mid = a.clone().add(b).add(c).setY(0), inside = nn.dot(mid.normalize()) < -0.5;
    const turns = f.map((i) => Math.atan2(pos[i].x, pos[i].z)); if (Math.max(...turns) - Math.min(...turns) > Math.PI) turns.forEach((x, k) => { if (x < 0) turns[k] = x + 2 * Math.PI; });
    f.forEach((i, k) => {
      const round = (turns[k] + Math.PI + 0.3) / (2 * Math.PI + 0.9), down = (1914 + (128 * (top - pos[i].y)) / (top - foot)) / 2048;
      index[t + k] = pos.length; pos.push(pos[i].clone()); norm.push(norm[i]); JW.push(JW[i]); uvs.push(inside ? [down, 0.92 * round] : [0.92 * round, down]);
    }); n++;
  }
  // the tabard flat, in the corner the two bands leave
  for (let t = 0; t < index.length; t += 3) if (index.slice(t, t + 3).every((i) => apron[i])) for (let k = 0; k < 3; k++) {
    const i = index[t + k]; index[t + k] = pos.length; pos.push(pos[i].clone()); norm.push(norm[i]); JW.push(JW[i]);
    uvs.push([(1916 + 124 * Math.max(0, Math.min(1, (pos[i].x + 0.12) / 0.34))) / 2048, (1916 + 124 * Math.max(0, Math.min(1, (0.22 - pos[i].y) / 0.96))) / 2048]);
  }
  console.log('skirt facets laid out:', n);
}
/** Halfway between two vertices' bones. */
function blend([ja, wa], [jb, wb]) {
  const m = new Map(); ja.forEach((j, k) => m.set(j, (m.get(j) ?? 0) + wa[k])); jb.forEach((j, k) => m.set(j, (m.get(j) ?? 0) + wb[k]));
  const top = [...m].filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4), sum = top.reduce((x, [, w]) => x + w, 0); while (top.length < 4) top.push([0, 0]);
  return [top.map(([j]) => j), top.map(([, w]) => w / sum)];
}
/** Cuts every edge `long` picks in two, again until none is left; `set` places the new vertex. Its number added. */
function split(long, set = () => {}) {
  let added = 0;
  for (let turn = 0; turn < 5; turn++) {
    const mids = new Map(), next = [], mid = (a, b) => {
      const k = [a, b].sort((x, y) => x - y).join(); if (mids.has(k)) return mids.get(k);
      const i = pos.length; pos.push(pos[a].clone().add(pos[b]).multiplyScalar(0.5)); added++;
      norm.push(v3(...norm[a]).add(v3(...norm[b])).normalize().toArray()); uvs.push(uvs[a].map((x, c) => (x + uvs[b][c]) / 2)); JW.push(blend(JW[a], JW[b])); mids.set(k, i); set(pos[i], i); return i;
    };
    for (let t = 0; t < index.length; t += 3) {
      const f = index.slice(t, t + 3), e = [0, 1, 2].filter((c) => long(f[c], f[(c + 1) % 3])).sort((x, y) => pos[f[y]].distanceTo(pos[f[(y + 1) % 3]]) - pos[f[x]].distanceTo(pos[f[(x + 1) % 3]]))[0];
      if (e === undefined) next.push(...f); else { const [a, b, c] = [f[e], f[(e + 1) % 3], f[(e + 2) % 3]], m = mid(a, b); next.push(a, m, c, m, b, c); }
    }
    if (next.length === index.length) break; index = next;
  }
  return added;
}
function fist(side, { knuckle = 0.5, R = 0.035, drop = 0.4, curl = 2.7, bend = true, tight = 1, cut = 0, girth = 0 } = {}) {
  const hand = side + 'Hand', wrist = at(ibm(hand).invert()), core = pos.map((_, i) => i).filter((i) => share(i, [hand]) > 0.5);
  const down = core.reduce((s, i) => s.add(pos[i]), v3()).divideScalar(core.length).sub(wrist).normalize();
  const reach = Math.max(...core.map((i) => pos[i].clone().sub(wrist).dot(down)));
  const palm = v3(Math.sign(-wrist.x), 0, 0); palm.addScaledVector(down, -palm.dot(down)).normalize();
  const across = down.clone().cross(palm).normalize(); if (across.z < 0) across.negate();
  // `cut`: the fingers' long facets cut to that length first, to bend round; `tight`: spread fingers drawn together; `girth`: what is farther than that share of the hand from the fingertips, along the skin, is the cuff.
  if (cut) { const hold = (i) => share(i, [hand]) > 0.3 && pos[i].distanceTo(wrist) < 1.3 * reach && pos[i].clone().sub(wrist).dot(down) > (knuckle - 0.12) * reach; console.log(side, 'fingers cut:', split((a, b) => hold(a) && hold(b) && pos[a].distanceTo(pos[b]) > cut)); }
  const skin = girth && along((p) => p.clone().sub(wrist).dot(down) > 0.8 * reach && p.distanceTo(wrist) < 1.3 * reach);
  const K = wrist.clone().addScaledVector(down, knuckle * reach); let n = 0;
  pos.forEach((p, i) => {
    const q = p.clone().sub(K), a = q.dot(down);
    if (!bend || a <= 0 || p.distanceTo(wrist) > 1.3 * reach || (skin && skin[i] > girth * reach) || share(i, [hand, side + 'ForeArm']) < 0.05) return;
    const phi = Math.min(a / R, curl), rho = R - q.dot(palm), s = q.dot(across) * (1 - (1 - tight) * Math.min(1, a / (2 * R)));
    p.copy(K).addScaledVector(across, s).addScaledVector(palm, R - Math.cos(phi) * rho).addScaledVector(down, Math.sin(phi) * rho);
    JW[i] = [[joints.indexOf(node(hand)), 0, 0, 0], [1, 0, 0, 0]]; n++;
  });
  const m = ibm(hand), dir = (d) => d.clone().transformDirection(m);
  console.log(side, 'fist: bent', n, 'reach', reach.toFixed(3));
  // in the hand bone's frame: the haft's middle in the fist, its way out by the thumb, the fingers' way at the knuckles
  return { hand, side, grip: K.addScaledVector(palm, R).addScaledVector(down, drop * R).applyMatrix4(m), out: dir(across), down: dir(down) };
}
function writeMesh() {
  const buffer = root.listBuffers()[0], acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
  prim.setAttribute('POSITION', acc('VEC3', new Float32Array(pos.flatMap((p) => p.toArray())))).setAttribute('NORMAL', acc('VEC3', new Float32Array(norm.flat())));
  prim.setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(uvs.flat()))).setIndices(acc('SCALAR', new Uint32Array(index)));
  prim.setAttribute('JOINTS_0', acc('VEC4', new Uint16Array(JW.flatMap(([j]) => j)))).setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(JW.flatMap(([, w]) => w))));
}

// the pose the file rests in: the game measures the body's height in it
const rest = root.listNodes().map((n) => [n, n.getTranslation(), n.getRotation(), n.getScale()]);
const clips = Object.fromEntries(root.listAnimations().map((a) => [a.getName(), a]));
/** Sets the skeleton as a clip holds it at time t. */
function pose(clip, t) {
  for (const ch of clip.listChannels()) {
    const s = ch.getSampler(), T = s.getInput(), V = s.getOutput(), n = T.getCount(), path = ch.getTargetPath(), o = ch.getTargetNode();
    let k = 0; while (k < n - 1 && T.getScalar(k + 1) <= t) k++;
    const a = V.getElement(k, []), b = V.getElement(Math.min(k + 1, n - 1), []), t0 = T.getScalar(k), t1 = T.getScalar(Math.min(k + 1, n - 1));
    const f = s.getInterpolation() === 'STEP' || t1 <= t0 ? 0 : Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
    if (path === 'rotation') o.setRotation(new Quaternion().fromArray(a).slerp(new Quaternion().fromArray(b), f).normalize().toArray());
    else o[path === 'scale' ? 'setScale' : 'setTranslation'](a.map((x, i) => x + (b[i] - x) * f));
  }
}
/** Turns a joint to a world rotation, its place kept. */
const face = (name, q) => { const o = node(name), p = turn(new Matrix4().fromArray(o.getParentNode().getWorldMatrix())); o.setRotation(p.invert().multiply(q).normalize().toArray()); };
/** Brings a hand's wrist to a point with the hand turned as told: upper arm and forearm, the elbow kept on its side (or toward `pole`). */
function reachTo(side, wrist, q, pole) {
  const [A, F, H] = [side + 'Arm', side + 'ForeArm', side + 'Hand'], s = at(world(A)), e = at(world(F)), w = at(world(H)), a = s.distanceTo(e), b = e.distanceTo(w);
  const d = wrist.clone().sub(s), far = d.length(), L = Math.min(far, 0.995 * (a + b)); d.normalize();
  const up = (pole ? pole.clone() : e.clone().sub(s)); up.addScaledVector(d, -up.dot(d)).normalize();
  const x = (a * a - b * b + L * L) / (2 * L), elbow = s.clone().addScaledVector(d, x).addScaledVector(up, Math.sqrt(Math.max(0, a * a - x * x)));
  const to = s.clone().addScaledVector(d, L), swing = (n, from, dir) => face(n, new Quaternion().setFromUnitVectors(from.normalize(), dir.normalize()).multiply(turn(world(n))));
  swing(A, e.clone().sub(s), elbow.clone().sub(s));
  swing(F, at(world(H)).sub(at(world(F))), to.clone().sub(elbow));
  // half of the wrist's twist taken by the forearm, about its own length
  const fore = to.clone().sub(elbow).normalize(), r = q.clone().multiply(turn(world(H)).invert()), tw = 2 * Math.atan2(v3(r.x, r.y, r.z).dot(fore), r.w), t = Math.atan2(Math.sin(tw), Math.cos(tw));
  face(F, new Quaternion().setFromAxisAngle(fore, t / 2).multiply(turn(world(F))));
  face(H, q);
  return { far: far / (a + b), twist: Math.abs(t) };
}
/** The hand's turn that lays its fist's haft along `way`, its fingers going on from the forearm as far as `lean` (radians) lets them. */
function grasp(f, way, fore, lean = 0.5) {
  const b = way.clone().normalize(), p = fore.clone().addScaledVector(b, -fore.dot(b)).normalize(), off = Math.max(-lean, Math.min(lean, Math.asin(Math.max(-1, Math.min(1, fore.clone().normalize().dot(b))))));
  const down = p.clone().multiplyScalar(Math.cos(off)).addScaledVector(b, Math.sin(off)), out = b.clone().multiplyScalar(Math.cos(off)).addScaledVector(p, -Math.sin(off));
  const local = basis(f.out, f.down, f.out.clone().cross(f.down)), wanted = basis(out, down, out.clone().cross(down));
  return wanted.multiply(local.invert());
}
const FPS = 24;
/** Runs `set(t, clipName)` over a clip and writes these joints' turns as it leaves them. */
function rekey(name, bones, set) {
  const clip = clips[name], end = Math.max(...clip.listSamplers().map((s) => s.getInput().getMax([])[0])), n = Math.max(2, Math.round(end * FPS) + 1), buffer = root.listBuffers()[0];
  const T = Array.from({ length: n }, (_, i) => (end * i) / (n - 1)), keys = bones.map(() => []);
  for (const t of T) { pose(clip, t); set(t); bones.forEach((b, i) => { const q = new Quaternion().fromArray(node(b).getRotation()), l = keys[i].slice(-4); if (l.length && l[0] * q.x + l[1] * q.y + l[2] * q.z + l[3] * q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); keys[i].push(...q.toArray()); }); }
  const time = doc.createAccessor().setType('SCALAR').setArray(new Float32Array(T)).setBuffer(buffer);
  bones.forEach((b, i) => {
    const out = doc.createAccessor().setType('VEC4').setArray(new Float32Array(keys[i])).setBuffer(buffer), s = doc.createAnimationSampler().setInput(time).setOutput(out).setInterpolation('LINEAR');
    for (const c of clip.listChannels()) if (c.getTargetNode() === node(b) && c.getTargetPath() === 'rotation') { clip.removeChannel(c); c.dispose(); }
    clip.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(node(b)).setTargetPath('rotation').setSampler(s));
  });
}
const ARMS = ['LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand'];
const place = (q, p) => new Matrix4().compose(p, q, v3(1, 1, 1));
/** Hangs the weapon's frame (model metres, the weapon's origin and turn) in the right hand, posed as now. */
function hang(weapon) {
  const m = world('RightHand').invert().multiply(weapon), p = v3(), q = new Quaternion(), s = v3(); m.decompose(p, q, s);
  node('fistgrip')?.dispose();
  node('RightHand').addChild(doc.createNode('fistgrip').setTranslation(p.toArray()).setRotation(q.toArray()));
}

/** A sleeve cut free of the robe or apron it was weighted to (and the robe of the arm): each goes with whichever, hand or hem, it is nearest to along the mesh. */
function sever(side) {
  const ARM = [side + 'Arm', side + 'ForeArm', side + 'Hand'], LEG = ['Hips', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg'];
  const hand = along((p, i) => share(i, [side + 'Hand']) > 0.95), hem = along((p, i) => p.y < -0.25 && share(i, LEG) > 0.9), elbow = at(ibm(side + 'ForeArm').invert()).y; let n = 0;
  pos.forEach((p, i) => {
    const arm = share(i, ARM), leg = share(i, LEG), a = hand[i], b = hem[i]; if (arm < 0.02 || leg < 0.02 || p.y > elbow || a === b) return;
    const [j, w] = JW[i], out = a < b ? LEG : ARM, k = w.map((x, c) => (out.includes(joints[j[c]].getName()) ? 0 : x)), sum = k.reduce((x, y) => x + y, 0);
    if (sum > 0) { JW[i] = [j, k.map((x) => x / sum)]; n++; }
  });
  console.log(side, 'sleeve cut free:', n);
}
/** A long thing planted by its foot at `foot` (world), held `len` up it: the fist as near `want` as the arm allows, the foot kept. */
function planted(shoulder, want, foot, len, reach) {
  const p = want.clone();
  for (let k = 0; k < 12; k++) { const d = p.clone().sub(shoulder); if (d.length() > reach) p.copy(shoulder).add(d.setLength(reach)); p.sub(foot).setLength(len).add(foot); }
  return p;
}
const wide = (f) => f.grip.clone().multiply(v3().setFromMatrixScale(world(f.hand)));
/** The fist on a haft running along `way`, its middle at `spot`. */
function holdAt(f, way, spot, pole) {
  let r; // the hand follows the forearm, which follows the hand
  for (let k = 0; k < 3; k++) { const q = grasp(f, way, at(world(f.hand)).sub(at(world(f.side + 'ForeArm'))), 0); r = reachTo(f.side, spot.clone().sub(wide(f).applyQuaternion(q)), q, pole); }
  return r;
}

/** The basket's two straps, part of the body: laid on the cloth as the idle clip holds it, each point moving with the
 * cloth under it, their upper end with the basket (models.ts backBasket, the same place and measures). Rigid until now,
 * they stood off him at every step. `leather`: a brown spot of the texture. */
function straps(leather) {
  pose(clips.idle, 0);
  const M = joints.map((j, i) => new Matrix4().fromArray(j.getWorldMatrix()).multiply(new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(i, []))));
  const mixed = ([j, w]) => { const e = new Array(16).fill(0); j.forEach((n, k) => w[k] && M[n].elements.forEach((x, c) => (e[c] += w[k] * x))); return new Matrix4().fromArray(e); };
  const now = pos.map((p, i) => p.clone().applyMatrix4(mixed(JW[i]))), H = now.reduce((m, p) => Math.max(m, p.y), -9) - now.reduce((m, p) => Math.min(m, p.y), 9);
  const ARM = ['Left', 'Right'].flatMap((x) => [x + 'Arm', x + 'ForeArm', x + 'Hand']), cloth = [];
  for (let t = 0; t < index.length; t += 3) { const f = index.slice(t, t + 3); if (f.every((i) => share(i, ARM) < 0.6 && share(i, ['Head']) < 0.5)) cloth.push(f); }
  const hit = (o, d) => { // the first cloth met from `o` along `d`: its place, its way out, its bones
    let best;
    for (const f of cloth) {
      const [a, b, c] = f.map((i) => now[i]), e1 = b.clone().sub(a), e2 = c.clone().sub(a), h = d.clone().cross(e2), det = e1.dot(h); if (Math.abs(det) < 1e-12) continue;
      const q0 = o.clone().sub(a), u = q0.dot(h) / det, q = q0.cross(e1), v = d.dot(q) / det, t = e2.dot(q) / det;
      if (u >= 0 && v >= 0 && u + v <= 1 && t > 0 && (!best || t < best.t)) best = { t, f, w: [1 - u - v, u, v], n: e1.clone().cross(e2).normalize() };
    }
    if (!best) return; if (best.n.dot(d) > 0) best.n.negate();
    const m = new Map(); best.f.forEach((i, n) => JW[i][0].forEach((j, c) => m.set(j, (m.get(j) ?? 0) + JW[i][1][c] * best.w[n])));
    const top = [...m].filter(([, w]) => w > 0).sort((x, y) => y[1] - x[1]).slice(0, 4), sum = top.reduce((x, [, w]) => x + w, 0); while (top.length < 4) top.push([0, 0]);
    return { p: o.clone().addScaledVector(d, best.t), n: best.n, jw: [top.map(([j]) => j), top.map(([, w]) => w / sum)] };
  };
  const S = at(world('Spine')), k = (H / 0.72) * 1.3, wall = (y) => (0.072 + 0.115 * y + 0.01) * 0.72 * k, foot = S.y - 0.19 * H; let back = S.z - 0.115 * H;
  for (const y of [0, 0.05, 0.1, 0.15, 0.2]) for (const x of [-0.03, 0, 0.03]) { const h = hit(v3(S.x + x * k, foot + y * k, S.z - H), v3(0, 0, 1)); if (h) back = Math.min(back, h.p.z + 0.18 * y * k - wall(y) * Math.sqrt(1 - (x / 0.1) ** 2) - 0.004 * H); }
  const only = [[joints.indexOf(node('Spine')), 0, 0, 0], [1, 0, 0, 0]], N0 = index.length;
  for (const side of ['Left', 'Right']) {
    const s = at(world(side + 'Arm')), x = S.x + (s.x - S.x) * 0.6, way = [];
    way.push({ p: v3(x, foot + 0.178 * k, back - 0.032 * k + 0.86 * wall(0.178)), n: v3(0, 1, 0), jw: only });
    for (const z of [-0.055, -0.025, 0.005, 0.03]) { const h = hit(v3(x, S.y + H, S.z + z * H), v3(0, -1, 0)); if (h && h.p.y > s.y - 0.06 * H) way.push(h); } // past the chest it would find his thigh
    for (let y = 0; y > -0.15; y -= 0.0225) { const h = hit(v3(x, s.y + y * H, S.z + H), v3(0, 0, -1)); if (h && Math.abs(h.p.z - way.at(-1).p.z) < 0.05 * H) way.push(h); } // not through a gap to the inside of his back
    const line = way, W = 0.013 * H, T = 0.011 * H, rings = line.map((q, i) => {
      const t = line[Math.min(i + 1, line.length - 1)].p.clone().sub(line[Math.max(i - 1, 0)].p).normalize(), u = t.clone().cross(q.n).normalize(), out = u.clone().cross(t).normalize(), M1 = mixed(q.jw).invert();
      return [[-W, -T], [-W, T], [W, T], [W, -T]].map(([a, b]) => { // sunk a little into the cloth, proud of it by T
        pos.push(q.p.clone().addScaledVector(u, a).addScaledVector(out, b).applyMatrix4(M1)); norm.push(u.clone().multiplyScalar(Math.sign(a)).addScaledVector(out, Math.sign(b)).normalize().transformDirection(M1).toArray());
        uvs.push([leather[0] + a / W * 0.004, leather[1] + (b / T) * 0.004]); JW.push(q.jw); return pos.length - 1;
      });
    });
    for (let i = 0; i + 1 < rings.length; i++) for (let c = 0; c < 4; c++) {
      if (c === 3 && i) continue; // the side on the cloth
      const [a, b, d, e] = [rings[i][c], rings[i][(c + 1) % 4], rings[i + 1][(c + 1) % 4], rings[i + 1][c]]; index.push(a, b, d, a, d, e);
    }
    const z = rings.at(-1); index.push(z[0], z[1], z[2], z[0], z[2], z[3]);
  }
  console.log('straps:', (index.length - N0) / 3, 'triangles');
}

if (unit === 'auxiliaire') {
  // Firing where he stands (`ready`), the rifle as his rest held it before the carry, a little further to his left, both hands on
  // it; firing on the move, aimed the same way from the same shoulder (the clip had it up over his back). At rest and walking, carried as a hunter does (the user 25/12:
  // « porté sous l'avant bras droit et dans le coude droit »): the stock between forearm and ribs, its butt out behind the
  // elbow, the barrel forward and down, the left arm free (it could not reach the barrel).
  const READY = () => { const x = at(world('LeftArm')).sub(at(world('RightArm'))).setY(0).normalize(); return x.clone().multiplyScalar(0.2).add(v3(-x.z, 0, x.x).multiplyScalar(0.07)); };
  // from the right shoulder, in the shoulders' own directions: the fist (to his left, up, forward), the elbow's side; the barrel's dip and its turn inward
  const CARRY = { idle: { fist: [-0.02, -0.34, 0.1], elbow: [-1, -0.25, -0.45], dip: 0.6, inward: 0.3 }, walk: { fist: [-0.03, -0.34, 0.1], elbow: [-1, -0.25, -0.45], dip: 0.6, inward: 0.08 } };
  const BIG = 1.4, NECK = v3(0, 0.0, -0.07).multiplyScalar(BIG), FORE = v3(0, 0.02, 0.28).multiplyScalar(BIG);
  const R = fist('Right', { R: 0.045 }), L = fist('Left', { R: 0.055 });
  // two facets behind the left sleeve share the boot tip's place in the texture: they take the plain blue of the facet beside them
  let moved = 0;
  for (let t = 0; t < index.length; t += 3) {
    const [u, v] = [0, 1].map((c) => ((uvs[index[t]][c] + uvs[index[t + 1]][c] + uvs[index[t + 2]][c]) / 3) * 2048);
    if (![[1959, 957], [1962, 923]].some(([a, b]) => Math.hypot(u - a, v - b) < 2)) continue;
    [[-3, -3], [3, -3], [0, 3]].forEach(([a, b], k) => { const i = index[t + k]; index[t + k] = pos.length; pos.push(pos[i].clone()); norm.push(norm[i]); JW.push(JW[i]); uvs.push([(1508 + a) / 2048, (720 + b) / 2048]); });
    moved++;
  }
  if (moved !== 2) throw new Error(`sleeve facets: ${moved} found, 2 expected`);
  pose(clips.idle, 0);
  const seat = (n) => place(turn(world(n)), at(world(n)));
  const p = at(world('RightHand')), aimed = place(new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(at(world('LeftHand')), p, v3(0, 1, 0))), p);
  const inHand = seat('RightHand').invert().multiply(aimed);
  const local = (f) => f.grip.clone().multiply(v3().setFromMatrixScale(world(f.hand)));
  const hold = turn(aimed).invert().multiply(grasp(R, v3(0, 0, 1).applyQuaternion(turn(aimed)), at(world('RightHand')).sub(at(world('RightForeArm')))));
  const put = (f, gun, spot, h, pole) => { const hq = turn(gun).multiply(h), to = spot.clone().applyMatrix4(gun).sub(local(f).applyQuaternion(hq)); return reachTo(f.side, to, hq, pole); };
  clips.ready = doc.createAnimation('ready');
  for (const c of clips.idle.listChannels()) {
    const s = c.getSampler().clone(); // its keys shared with the idle's
    clips.ready.addSampler(s).addChannel(c.clone().setSampler(s));
  }
  const held = place(new Quaternion(), READY()).multiply(aimed), fromShoulder = at(held).sub(at(world('RightArm')));
  let left, aiming;
  for (const name of ['ready', 'fire']) {
    rekey(name, ARMS, () => {
      if (name === 'fire') aiming.forEach(([n, r]) => node(n).setRotation(r)); // bent from the same arms: blending one into the other spun the rifle
      const gun = name === 'fire' ? place(turn(held), at(world('RightArm')).add(fromShoulder)) : seat('RightHand').multiply(inHand).premultiply(place(new Quaternion(), READY())), q = turn(gun);
      put(R, gun, NECK, hold);
      left ??= q.clone().invert().multiply(grasp(L, v3(0, 0, 1).applyQuaternion(q), FORE.clone().applyMatrix4(gun).sub(at(world('LeftForeArm')))));
      put(L, gun, FORE, left);
      aiming ??= ARMS.map((n) => [n, node(n).getRotation()]);
    });
  }
  pose(clips.walk, 0);
  const hanging = ARMS.slice(0, 3).map((n) => [n, node(n).getRotation()]);
  for (const name of ['idle', 'walk']) {
    const seen = { far: 0, twist: 0 };
    rekey(name, ARMS, () => {
      if (name === 'idle') hanging.forEach(([n, r]) => node(n).setRotation(r));
      const s = at(world('RightArm')), x = at(world('LeftArm')).sub(s).setY(0).normalize(), z = v3(-x.z, 0, x.x), along = ([l, u, f]) => x.clone().multiplyScalar(l).add(v3(0, u, 0)).addScaledVector(z, f);
      const w = at(world('LeftHand')); // the free hand's fingers to his thigh, they curled outward
      reachTo('Left', w, grasp(L, z, w.clone().sub(at(world('LeftForeArm'))), 0));
      const { fist: at0, elbow, dip, inward } = CARRY[name], way = along([Math.cos(dip) * Math.sin(inward), -Math.sin(dip), Math.cos(dip) * Math.cos(inward)]);
      const q = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(way, v3(), v3(0, 1, 0))), gun = place(q, s.clone().add(along(at0)).sub(NECK.clone().applyQuaternion(q)));
      const r = put(R, gun, NECK, hold, along(elbow)); seen.far = Math.max(seen.far, r.far); seen.twist = Math.max(seen.twist, r.twist);
    });
    console.log(name, 'reach', seen.far.toFixed(2), 'twist', seen.twist.toFixed(2));
  }
  pose(clips.idle, 0);
  hang(place(turn(world('RightHand')).multiply(hold.clone().invert()), v3()).setPosition(R.grip.clone().applyMatrix4(world('RightHand')).sub(NECK.clone().applyQuaternion(turn(world('RightHand')).multiply(hold.clone().invert())))));
}
if (unit === 'legionnaire') {
  const R = fist('Right', { bend: false }), old = node('fistgrip'), z = v3(0, 0, 1).applyQuaternion(new Quaternion().fromArray(old.getRotation()));
  const y = R.down.clone().negate(); y.addScaledVector(z, -y.dot(z)).normalize(); // the prop's teeth are on its -Y
  old.setRotation(basis(y.clone().cross(z), y, z).toArray());
  // The crest, a fan across the helmet: its outer edge on one circle, cut finer where it ran straight.
  const C = v3(-0.0055, 0.808, 0), RAD = 0.193, r = (p) => Math.hypot(p.x - C.x, p.y - C.y), turnOf = (p) => Math.atan2(p.y - C.y, p.x - C.x);
  const rim = (p) => p.y > 0.8 && p.z > -0.01 && p.z < 0.09 && r(p) > 0.165 && r(p) < 0.21, onArc = (p) => { const a = turnOf(p); p.x = C.x + RAD * Math.cos(a); p.y = C.y + RAD * Math.sin(a); p.z = p.z > 0.035 ? 0.067 : 0.008; };
  const edge = pos.map(rim); pos.forEach((p, i) => edge[i] && onArc(p));
  const long = (a, b) => edge[a] && edge[b] && (pos[a].z > 0.035) === (pos[b].z > 0.035) && Math.abs(turnOf(pos[a]) - turnOf(pos[b])) > 0.2;
  const added = split(long, (p, i) => { onArc(p); edge[i] = true; });
  console.log('crest: rim', edge.filter(Boolean).length, 'added', added);
}
if (unit === 'soigneur') {
  // His staff planted beside him at rest, carried upright as he walks, raised toward the wounded as he heals.
  mend(); sever('Right'); sever('Left'); drape(); skirtChart();
  const R = fist('Right', { knuckle: 0.4, R: 0.044, drop: 0, tight: 0.55, cut: 0.022, girth: 0.75 }), D = v3(0, 0.67, 0.74).normalize(), MID = v3(0, 0, 0.45), LEN = 0.88; // the prop's haft runs aslant in its own frame; LEN from its foot to the fist
  const out = v3(-0.8, -1, -0.4), foot = v3(-0.42, 0.02, 0.3), seen = {};
  const put = (name, spot, way) => { const r = holdAt(R, way, spot, out); (seen[name] ??= []).push(r.far); };
  rekey('idle', ARMS.slice(3), () => { const s = at(world('RightArm')), p = planted(s, v3(-0.4, 0.95, 0.36), foot, LEN, 0.45); put('idle', p, p.clone().sub(foot)); });
  const end = 1.04;
  rekey('walk', ARMS.slice(3), (t) => { const c = at(world('Spine')), w = Math.sin((2 * Math.PI * t) / end); put('walk', v3(-0.36, c.y - 0.27, 0.42 + 0.05 * w), v3(-0.05, 1, 0.12 + 0.1 * w)); });
  const ease = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
  rekey('attack', ARMS.slice(3), (t) => {
    const u = t / 2.29, k = ease(u / 0.35) * (1 - ease((u - 0.6) / 0.4)), c = at(world('Spine'));
    put('attack', v3(-0.38 + 0.04 * k, c.y - 0.25 + 0.27 * k, 0.36 + 0.1 * k), v3(-0.05, 1, 0.1 + 0.35 * k));
  });
  for (const [n, a] of Object.entries(seen)) console.log(n, 'reach', Math.max(...a).toFixed(2));
  pose(clips.idle, 0);
  const way = R.out.clone().applyQuaternion(turn(world('RightHand'))), q0 = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(v3(0, 1, 0.45), v3(), v3(0, 1, 0)));
  const q = new Quaternion().setFromUnitVectors(D.clone().applyQuaternion(q0), way).multiply(q0);
  const spot = R.grip.clone().applyMatrix4(world('RightHand'));
  hang(place(q, spot.sub(MID.applyQuaternion(q))));
}
if (unit === 'serf') {
  // The piqueur by its black handle: standing on its point beside him at rest, carried point down, both fists on it at work.
  mend(); sever('Right'); sever('Left');
  const BIG = 1.25, HAND = -0.27 * BIG, TIP = 0.8 * BIG, LEN = TIP - HAND, R = fist('Right', { R: 0.08 }), L = fist('Left', { R: 0.08 });
  R.out.negate(); L.out.negate(); // its point comes out below the little finger
  const out = v3(-1, -0.8, -0.4), foot = v3(-0.5, 0.02, 0.62), seen = {};
  const put = (name, f, spot, way, pole) => { (seen[name + f.side[0]] ??= []).push(holdAt(f, way, spot, pole).far); };
  rekey('idle', ARMS.slice(3), () => { const s = at(world('RightArm')), p = planted(s, v3(-0.46, 1.27, 0.2), foot, LEN, 0.5); put('idle', R, p, foot.clone().sub(p), out); });
  rekey('walk', ARMS.slice(3), (t) => { const c = at(world('Spine')), w = Math.sin((2 * Math.PI * t) / 1.04), p = v3(-0.45, c.y + 0.02, 0.2 + 0.04 * w); put('walk', R, p, v3(-0.08, -1, 0.42 + 0.06 * w), out); });
  rekey('drill', ARMS, () => {
    const p = v3(-0.06, 1.14, 0.5), way = v3(-0.02, 0, 1.12).sub(p).normalize();
    put('drill', R, p.clone().addScaledVector(way, -0.07), way, v3(-1, 0.3, 0)); put('drill', L, p.clone().addScaledVector(way, 0.1), way, v3(1, 0.3, 0));
  });
  for (const [n, a] of Object.entries(seen)) console.log(n, 'reach', Math.max(...a).toFixed(2));
  pose(clips.drill, 0);
  const way = R.out.clone().applyQuaternion(turn(world('RightHand'))), q = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(way, v3(), v3(0, 1, 0)));
  hang(place(q, R.grip.clone().applyMatrix4(world('RightHand')).addScaledVector(way, -(HAND - 0.07))));
}
if (unit === 'serf') straps([0.555, 0.625]);
for (const [n, t, q, k] of rest) if (n.getName() !== 'fistgrip') n.setTranslation(t).setRotation(q).setScale(k);
writeMesh();
console.log(unit, index.length / 3, 'triangles');
await io.write(dst, doc);
