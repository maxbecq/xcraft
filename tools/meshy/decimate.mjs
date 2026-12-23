// Brings a glb down to a triangle budget (meshoptimizer edge collapse) without moving what the game reads off it:
// every kept vertex keeps its exact position, UV, normal, skin weights and mask attributes (_cape, _arm, ...), and the
// vertices on the model's bounding box are locked, so godrig.ts builds the same bones from the same box (same poses).
// Small parts (eyes, jewels: under SMALL triangles) are left whole. Encoded back with meshopt, no new quantisation.
// Usage: node tools/meshy/decimate.mjs in.glb out.glb <triangles> [weld]
// (weld: UVs ignored, to be made anew and the textures baked into them by tools/meshy/retexture.mjs)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

/** Hands and faces are never cut (the user, 20/12: « Ne pas simplifier la main », « Ne pas simplifier le visage »):
 * per model, parts kept whole by material name and spheres [x, y, z, r] (glTF frame, tools/meshy/orthogrid.py). */
const PROTECT = JSON.parse(readFileSync(new URL('./protect.json', import.meta.url), 'utf8'));

const SMALL = 300;

/** A texture's pixels as grey levels 0-255 (decoded by ImageMagick), or null when it cannot be read. */
function grey(texture) {
  const size = texture.getSize();
  if (!size) return null;
  try {
    const raw = execFileSync('magick', ['-', '-colorspace', 'gray', '-depth', '8', 'gray:-'], { input: texture.getImage(), maxBuffer: 1 << 28 });
    return { w: size[0], h: size[1], px: raw };
  } catch {
    return null;
  }
}
/** Which vertices fetch a lit texel of their material's emissive map (the Golem's eyes): kept whole by the cut. */
function emissiveVertices(p) {
  const m = p.getMaterial(), tex = m?.getEmissiveTexture(), uv = p.getAttribute('TEXCOORD_0');
  if (!tex || !uv || Math.max(...m.getEmissiveFactor()) === 0) return null;
  const img = grey(tex);
  if (!img) return null;
  const lit = new Uint8Array(uv.getCount()), t = [0, 0];
  for (let i = 0; i < lit.length; i++) {
    uv.getElement(i, t);
    const x = Math.min(img.w - 1, Math.max(0, Math.floor((t[0] - Math.floor(t[0])) * img.w)));
    const y = Math.min(img.h - 1, Math.max(0, Math.floor((t[1] - Math.floor(t[1])) * img.h)));
    if (img.px[y * img.w + x] > 24) lit[i] = 1;
  }
  return lit;
}

/** Which vertices fetch team blue from their material's base colour (teamSkin's test, b - max(1.5 r, g)): with
 * protect.json `team`, the triangles touching them are kept whole, so a cut never opens the Pod's blue band. */
function teamVertices(p) {
  const tex = p.getMaterial()?.getBaseColorTexture(), uv = p.getAttribute('TEXCOORD_0'), size = tex?.getSize();
  if (!tex || !uv || !size) return null;
  let px;
  try {
    px = execFileSync('magick', ['-', '-depth', '8', 'rgb:-'], { input: tex.getImage(), maxBuffer: 1 << 28 });
  } catch {
    return null;
  }
  const [w, h] = size, blue = new Uint8Array(uv.getCount()), t = [0, 0];
  for (let i = 0; i < blue.length; i++) {
    uv.getElement(i, t);
    const x = Math.min(w - 1, Math.max(0, Math.floor((t[0] - Math.floor(t[0])) * w)));
    const y = Math.min(h - 1, Math.max(0, Math.floor((t[1] - Math.floor(t[1])) * h)));
    const o = (y * w + x) * 3;
    if (px[o + 2] - Math.max(px[o] * 1.5, px[o + 1]) > 8) blue[i] = 1;
  }
  return blue;
}

const mul = (a, b) => {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
/** Where a node's vertices stand in the world at rest: a skinned mesh through its first joint and inverse bind. */
export function bindMatrix(node) {
  const skin = node.getSkin();
  if (!skin) return node.getWorldMatrix();
  const ibm = skin.getInverseBindMatrices();
  return mul(skin.listJoints()[0].getWorldMatrix(), ibm ? ibm.getElement(0, []) : node.getWorldMatrix());
}

export async function decimate(src, dst, budget, weld = false) {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const doc = await io.read(src);
  const root = doc.getRoot();

  // Every drawn triangle primitive, with its node's world matrix.
  const parts = [];
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    for (const p of mesh.listPrimitives()) {
      if (p.getMode() !== 4) continue;
      if (!p.getIndices()) {
        budget -= p.getAttribute('POSITION').getCount() / 3; // not indexed: left as it is
        continue;
      }
      if (p.listTargets().length) throw new Error(`${src}: morph targets not handled`);
      parts.push({ p, m: bindMatrix(node), tris: p.getIndices().getCount() / 3 });
    }
  }

  // World positions and the model's box.
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const e = [];
  for (const part of parts) {
    const pos = part.p.getAttribute('POSITION');
    const n = pos.getCount();
    part.world = new Float32Array(n * 3);
    part.local = new Float32Array(n * 3);
    const m = part.m;
    for (let i = 0; i < n; i++) {
      pos.getElement(i, e);
      part.local.set(e, i * 3);
      for (let a = 0; a < 3; a++) {
        const w = m[a] * e[0] + m[4 + a] * e[1] + m[8 + a] * e[2] + m[12 + a];
        part.world[i * 3 + a] = w;
        lo[a] = Math.min(lo[a], w);
        hi[a] = Math.max(hi[a], w);
      }
    }
  }
  const eps = 1e-5 * Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);

  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const total = parts.reduce((s, q) => s + q.tris, 0);
  const guard = PROTECT[basename(src, '.glb')] ?? {};
  const work = parts.filter((q) => q.tris > SMALL && !(guard.keep ?? []).includes(q.p.getMaterial()?.getName()));
  // Vertices one part shares with another (parts cut from one mesh): locked, or they crack apart.
  const key = (w, i) => `${Math.round(w[i * 3] / eps)},${Math.round(w[i * 3 + 1] / eps)},${Math.round(w[i * 3 + 2] / eps)}`;
  const owner = new Map();
  for (const [k, q] of parts.entries())
    for (let i = 0; i < q.world.length / 3; i++) {
      const h = key(q.world, i), o = owner.get(h);
      owner.set(h, o === undefined || o === k ? k : -1);
    }
  let teamKept = 0;
  for (const part of work) {
    const { p } = part;
    const n = p.getAttribute('POSITION').getCount();
    part.lock = new Uint8Array(n);
    for (let i = 0; i < n; i++)
      for (let a = 0; a < 3; a++) {
        const w = part.world[i * 3 + a];
        if (w - lo[a] < eps || hi[a] - w < eps) part.lock[i] = 1;
      }
    for (let i = 0; i < n; i++) if (owner.get(key(part.world, i)) === -1) part.lock[i] = 1;
    for (const [x, y, z, r] of guard.spheres ?? [])
      for (let i = 0; i < n; i++)
        if (Math.hypot(part.world[i * 3] - x, part.world[i * 3 + 1] - y, part.world[i * 3 + 2] - z) < r) part.lock[i] = 1;
    const team = guard.team ? teamVertices(p) : null;
    if (team) {
      const idx = p.getIndices().getArray();
      for (let t = 0; t < idx.length; t += 3)
        if (team[idx[t]] || team[idx[t + 1]] || team[idx[t + 2]]) part.lock[idx[t]] = part.lock[idx[t + 1]] = part.lock[idx[t + 2]] = 1;
      teamKept++;
      console.error(`${src}: ${team.reduce((s, v) => s + v, 0)} team-blue vertices kept`);
    }
    const lit = guard.glow ? emissiveVertices(p) : null;
    if (lit) {
      // The glowing faces whole: every vertex of a triangle that touches a lit texel.
      const idx = p.getIndices().getArray();
      for (let t = 0; t < idx.length; t += 3)
        if (lit[idx[t]] || lit[idx[t + 1]] || lit[idx[t + 2]]) part.lock[idx[t]] = part.lock[idx[t + 1]] = part.lock[idx[t + 2]] = 1;
      console.error(`${src}: ${lit.reduce((s, v) => s + v, 0)} glowing vertices kept`);
    }
    // Normals and UVs weigh in the error, so shading and texture seams hold.
    const nrm = p.getAttribute('NORMAL'), uv = p.getAttribute('TEXCOORD_0');
    part.attr = new Float32Array(n * 5);
    for (let i = 0; i < n; i++) {
      if (nrm) part.attr.set(nrm.getElement(i, e), i * 5);
      if (uv) part.attr.set(uv.getElement(i, [0, 0]), i * 5 + 3);
    }
    part.idx = Uint32Array.from(p.getIndices().getArray());
    // protect.json `islands`: the edges of the texture's islands kept whole, or a cut across one's hollow draws the
    // atlas's black ground (the Archer's calves, 23/12). An edge of an island: one triangle alone holds it, by index.
    if (guard.islands) {
      const edges = new Map(), ends = (t, k) => [part.idx[t + k], part.idx[t + ((k + 1) % 3)]].sort((x, y) => x - y);
      for (let t = 0; t < part.idx.length; t += 3) for (let k = 0; k < 3; k++) edges.set(ends(t, k).join(), (edges.get(ends(t, k).join()) ?? 0) + 1);
      for (const [k, c] of edges) if (c === 1) for (const v of k.split(',')) part.lock[+v] = 1;
      console.error(`${src}: ${part.lock.reduce((s, v) => s + v, 0)} vertices of ${n} locked`);
    }
    const m = part.m;
    part.scale = Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10]));
    // In the part's own units: a UV jump of 1 counts as the model's whole size, so the cut keeps the painted texture
    // where it was (Apollon's skin smeared red at the knees and shoulders with UVs weighed as positions).
    const u = size / part.scale;
    part.weights = [0.1 * u, 0.1 * u, 0.1 * u, u, u];
    // protect.json `ownuv`: parts that keep their UVs (Isis's wings: feathers a bake cannot rebuild), cut as usual.
    part.weld = weld && !(guard.ownuv ?? []).includes(p.getMaterial()?.getName());
    if (part.weld) {
      // Its UVs to be made anew (tools/meshy/retexture.mjs): the cut sees the bare surface, one vertex per point, and
      // UVs weigh nothing. Each point kept is drawn by the first vertex found there.
      const first = new Map(), rep = new Uint32Array(n);
      for (let i = 0; i < n; i++) {
        const k = `${part.local[i * 3]},${part.local[i * 3 + 1]},${part.local[i * 3 + 2]}`;
        if (!first.has(k)) first.set(k, i);
        rep[i] = first.get(k);
        if (part.lock[i]) part.lock[rep[i]] = 1;
      }
      for (let t = 0; t < part.idx.length; t++) part.idx[t] = rep[part.idx[t]];
      part.weights = [0.1 * u, 0.1 * u, 0.1 * u, 0, 0];
    } else if ((guard.seams ?? []).includes(p.getMaterial()?.getName())) {
      // protect.json `seams`: when the cut must cross hard edges (Permissive), it still keeps off this material's UV
      // seams: crossing one smears the texture (Apollon's red stains at the shoulders). Vertices on a UV seam are
      // protected (meshopt's vertex flag 2).
      const uvAt = new Map();
      part.seam = Uint8Array.from(part.lock);
      for (let i = 0; i < n; i++) {
        const k = key(part.world, i), w = part.attr.subarray(i * 5, i * 5 + 5).join(), o = uvAt.get(k);
        if (o === undefined) uvAt.set(k, w);
        else if (o !== w) uvAt.set(k, null);
      }
      for (let i = 0; i < n; i++) if (!part.seam[i] && uvAt.get(key(part.world, i)) === null) part.seam[i] = 2;
    }
  }
  // (a team band asked for and read on no part: stop rather than cut it open unseen; Fable review 22/12)
  if (guard.team && !teamKept) throw new Error(`${src}: protect.json asks for its team blue, but no part's base colour could be read (magick?)`);
  // One geometric error (world units) for every part, the largest that fits the budget: the cut falls where it shows
  // least.
  // protect.json `fine`: a material cut finer than the rest (Isis's feathered wings), its error times the factor.
  // protect.json `permissive`: a material whose seams the cut crosses from the start (the Nain's helmet, stuck at 830 otherwise).
  for (const q of work)
    (q.flags = (guard.permissive ?? []).includes(q.p.getMaterial()?.getName()) ? ['ErrorAbsolute', 'Permissive'] : ['ErrorAbsolute']),
      (q.fine = guard.fine?.[q.p.getMaterial()?.getName()] ?? 1);
  const run = (err) =>
    work.map((q) => MeshoptSimplifier.simplifyWithAttributes(q.idx, q.local, 3, q.attr, 5, q.weights, q.seam && q.flags.includes('Permissive') ? q.seam : q.lock, 0, (err * q.fine) / q.scale, q.flags)[0]);
  const count = (outs) => total - work.reduce((s, q) => s + q.tris, 0) + outs.reduce((s, o) => s + o.length / 3, 0);
  let lo_e = 0, hi_e = size, best = null;
  const search = () => {
    (lo_e = 0), (hi_e = size);
    for (let it = 0; it < 30; it++) {
      const mid = (lo_e + hi_e) / 2, outs = run(mid);
      if (count(outs) <= budget) (best = outs), (hi_e = mid);
      else lo_e = mid;
    }
  };
  if (total > budget) {
    search();
    // Hard edges everywhere (Apollon's arrows) hold the seams: let the cut cross them, the texture judged on images.
    // Props and trims first (arrows, bow, gold), the body last: crossing seams on a skin smears its texture.
    if (!best) {
      const body = work.reduce((m, q) => (q.tris > m.tris ? q : m));
      for (const group of [work.filter((q) => q !== body), [body]]) {
        if (best) break;
        for (const q of group) {
          q.flags = ['ErrorAbsolute', 'Permissive'];
          console.error(`${src}: seams crossed on ${q.p.getMaterial()?.getName()}`);
        }
        search();
      }
    }
  }
  if (!best && total > budget) {
    const outs = run(size);
    throw new Error(`${src}: budget out of reach, ${count(outs)} at most: ${work.map((q, i) => `${q.p.getMaterial()?.getName()} ${q.tris}>${outs[i].length / 3}`).join(', ')}`);
  }
  if (best) console.error(`${src}: error ${(hi_e / size * 100).toFixed(3)} % of the model's size`);

  for (const [w, part] of work.entries()) {
    if (!best) break;
    const { p } = part;
    const n = p.getAttribute('POSITION').getCount();
    let out = best[w];
    if (weld) {
      // A thin sheet's two faces can fall on the same three points, or a triangle on a line: Blender drops them
      // (tools/meshy/retexture.py), and so do we, points compared by position.
      const at = (v) => `${part.local[v * 3]},${part.local[v * 3 + 1]},${part.local[v * 3 + 2]}`;
      const seen = new Set(), keep = [];
      for (let t = 0; t < out.length; t += 3) {
        const [a, b, c] = [out[t], out[t + 1], out[t + 2]].map(at);
        const k = [a, b, c].sort().join('|');
        if (a === b || b === c || a === c || seen.has(k)) continue;
        seen.add(k);
        keep.push(out[t], out[t + 1], out[t + 2]);
      }
      out = Uint32Array.from(keep);
    }
    // Keep only the vertices still used, every attribute copied as it was.
    const remap = new Int32Array(n).fill(-1);
    const order = [];
    for (const v of out) if (remap[v] < 0) (remap[v] = order.length), order.push(v);
    for (const sem of p.listSemantics()) {
      const a = p.getAttribute(sem);
      const size = a.getElementSize();
      const arr = a.getArray();
      const next = new arr.constructor(order.length * size);
      for (let j = 0; j < order.length; j++) for (let k = 0; k < size; k++) next[j * size + k] = arr[order[j] * size + k];
      const b = doc.createAccessor().setType(a.getType()).setNormalized(a.getNormalized()).setArray(next).setBuffer(a.getBuffer());
      p.setAttribute(sem, b);
      if (!a.listParents().some((x) => x !== root)) a.dispose();
    }
    const ni = order.length < 65536 ? new Uint16Array(out.length) : new Uint32Array(out.length);
    for (let j = 0; j < out.length; j++) ni[j] = remap[out[j]];
    const old = p.getIndices();
    p.setIndices(doc.createAccessor().setType('SCALAR').setArray(ni).setBuffer(old.getBuffer()));
    if (!old.listParents().some((x) => x !== root)) old.dispose();
  }

  // Same box as before, or the bones move.
  const lo2 = [Infinity, Infinity, Infinity], hi2 = [-Infinity, -Infinity, -Infinity];
  for (const part of parts) {
    const pos = part.p.getAttribute('POSITION'), m = part.m;
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, e);
      for (let a = 0; a < 3; a++) {
        const w = m[a] * e[0] + m[4 + a] * e[1] + m[8 + a] * e[2] + m[12 + a];
        lo2[a] = Math.min(lo2[a], w);
        hi2[a] = Math.max(hi2[a], w);
      }
    }
  }
  // (KEEP_BOX=0: a model whose bones are its own nodes, not built off its box: the Z Drone's arm and tracks)
  if (process.env.KEEP_BOX !== '0') for (let a = 0; a < 3; a++) if (Math.abs(lo2[a] - lo[a]) > 1e-6 || Math.abs(hi2[a] - hi[a]) > 1e-6) throw new Error(`${src}: box moved on axis ${a}`);

  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(dst, doc);
  return parts.reduce((s, q) => s + q.p.getIndices().getCount() / 3, 0);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [src, dst, n, mode] = process.argv.slice(2);
  console.log(`${dst}\t${await decimate(src, dst, Number(n), mode === 'weld')}`);
}
