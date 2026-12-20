// A model cut with its UVs kept (decimate.mjs without weld) stays as sharp as its full model, but a triangle on the
// edge of a UV island, once simplified, can reach past the island onto the paint next to it (Apollon's red stains at
// the shoulders: the skirt's red packed beside the skin). This finds those triangles and moves them to a material of
// their own, `<material>_fix`, with a small blank colour image: tools/meshy/retexture.mjs (protect.json `seamfix`)
// then bakes them alone from the full model, and every other triangle keeps the original texture.
// Usage: node tools/meshy/seamfix.mjs full.glb low.glb out.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';

const [full, low, dst] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const FIX_SIZE = 1024;
const blank = new Uint8Array(execFileSync('magick', ['-size', `${FIX_SIZE}x${FIX_SIZE}`, 'xc:gray', 'png:-']));

const byMaterial = (doc) => {
  const out = {};
  for (const p of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) (out[p.getMaterial()?.getName()] ??= []).push(p);
  return out;
};
const uvKey = (U, i) => U.getElement(i, []).map((x) => x.toFixed(5)).join();

/** The full model's UV islands of one material: `covers(u, v, island)` says whether a point of the image lies on one
 * of that island's triangles, give or take a texel (islands may overlap, so each is asked alone). */
function islands(prims, W, H) {
  const id = new Map(), par = [];
  const at = (k) => {
    if (!id.has(k)) id.set(k, par.length), par.push(par.length);
    return id.get(k);
  };
  const root = (x) => (par[x] === x ? x : (par[x] = root(par[x])));
  const tris = [];
  for (const p of prims) {
    const U = p.getAttribute('TEXCOORD_0'), ix = p.getIndices().getArray();
    for (let t = 0; t < ix.length; t += 3) {
      const v = [0, 1, 2].map((c) => at(uvKey(U, ix[t + c])));
      par[root(v[0])] = root(v[1]);
      par[root(v[1])] = root(v[2]);
      tris.push([v[0], [0, 1, 2].map((c) => U.getElement(ix[t + c], []).map((x, i) => x * (i ? H : W)))]);
    }
  }
  const G = 64, grid = new Map();
  for (const [v, P] of tris) {
    const isl = root(v);
    const g = (x, n) => Math.max(0, Math.min(G - 1, Math.floor((x / n) * G)));
    const xs = P.map((q) => q[0]), ys = P.map((q) => q[1]);
    for (let gy = g(Math.min(...ys) - 1, H); gy <= g(Math.max(...ys) + 1, H); gy++)
      for (let gx = g(Math.min(...xs) - 1, W); gx <= g(Math.max(...xs) + 1, W); gx++) {
        const k = gy * G + gx;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push([isl, P]);
      }
  }
  // Distance in texels from a point to a triangle (0 inside).
  const seg = (px, py, [ax, ay], [bx, by]) => {
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  };
  const dist = (px, py, P) => {
    const s = (a, b) => (b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0]);
    const d0 = s(P[0], P[1]), d1 = s(P[1], P[2]), d2 = s(P[2], P[0]);
    if ((d0 >= 0 && d1 >= 0 && d2 >= 0) || (d0 <= 0 && d1 <= 0 && d2 <= 0)) return 0;
    return Math.min(seg(px, py, P[0], P[1]), seg(px, py, P[1], P[2]), seg(px, py, P[2], P[0]));
  };
  const covers = (u, w, isl) => {
    const px = u * W, py = w * H;
    const cell = grid.get(Math.max(0, Math.min(G - 1, Math.floor(w * G))) * G + Math.max(0, Math.min(G - 1, Math.floor(u * G)))) ?? [];
    return cell.some(([i, P]) => i === isl && dist(px, py, P) <= 0.5);
  };
  return { covers, island: (k) => (id.has(k) ? root(id.get(k)) : -1) };
}

const fullDoc = await io.read(full), doc = await io.read(low);
const F = byMaterial(fullDoc);
let moved = 0;
for (const [name, prims] of Object.entries(byMaterial(doc))) {
  const img = prims[0].getMaterial()?.getBaseColorTexture()?.getSize();
  if (!img || !F[name] || !prims[0].getAttribute('TEXCOORD_0')) continue;
  const [W, H] = img;
  // A strip (the bow's 2048x4 gradient) has no islands to leave.
  if (Math.min(W, H) < 16) continue;
  const { covers: inside, island } = islands(F[name], W, H);
  let fixMaterial;
  for (const p of prims) {
    const U = p.getAttribute('TEXCOORD_0'), ix = p.getIndices().getArray(), keep = [], fix = [], seen = new Set();
    const Pos = p.getAttribute('POSITION'), at = (i) => Pos.getElement(i, []).join();
    for (let t = 0; t < ix.length; t += 3) {
      const isl = island(uvKey(U, ix[t]));
      const uv = [0, 1, 2].map((c) => U.getElement(ix[t + c], []));
      let out = false;
      // Interior samples of the triangle: any off its own island means paint from elsewhere.
      for (let a = 1; a < 6 && !out; a++)
        for (let b = 1; a + b < 6 && !out; b++) {
          const l = [a / 6, b / 6, 1 - (a + b) / 6];
          out = !inside(l[0] * uv[0][0] + l[1] * uv[1][0] + l[2] * uv[2][0], l[0] * uv[0][1] + l[1] * uv[1][1] + l[2] * uv[2][1], isl);
        }
      // A triangle on a line, or a second face on the same three points, Blender drops: it stays where it was.
      const pts = [at(ix[t]), at(ix[t + 1]), at(ix[t + 2])], k = [...pts].sort().join('|');
      if (out && (new Set(pts).size < 3 || seen.has(k))) out = false;
      if (out) seen.add(k);
      (out ? fix : keep).push(ix[t], ix[t + 1], ix[t + 2]);
    }
    if (!fix.length) continue;
    moved += fix.length / 3;
    console.error(`${name}: ${fix.length / 3} of ${ix.length / 3} triangles off their island`);
    const Index = ix.constructor;
    p.setIndices(doc.createAccessor().setType('SCALAR').setArray(Index.from(keep)).setBuffer(p.getIndices().getBuffer()));
    if (!fixMaterial) {
      const tex = doc.createTexture(`fix_${name}`).setImage(blank).setMimeType('image/png');
      fixMaterial = p.getMaterial().clone().setName(`${name}_fix`).setBaseColorTexture(tex);
    }
    const q = p.clone().setMaterial(fixMaterial);
    q.setIndices(doc.createAccessor().setType('SCALAR').setArray(Index.from(fix)).setBuffer(p.getIndices().getBuffer()));
    // In a node of its own beside the part's: Blender may drop a degenerate triangle of the part, and the bake matches
    // its triangles to ours node by node.
    const mesh = p.listParents().find((m) => m.propertyType === 'Mesh');
    for (const node of mesh.listParents().filter((n) => n.propertyType === 'Node')) {
      const twin = doc.createNode(`${node.getName()}_fix_${name}`).setMesh(doc.createMesh(`${mesh.getName()}_fix_${name}`).addPrimitive(q))
        .setTranslation(node.getTranslation()).setRotation(node.getRotation()).setScale(node.getScale()).setSkin(node.getSkin());
      const parent = node.getParentNode();
      if (parent) parent.addChild(twin);
      else for (const scene of doc.getRoot().listScenes()) if (scene.listChildren().includes(node)) scene.addChild(twin);
    }
  }
}
await io.write(dst, doc);
console.log(dst, moved, 'triangles to bake');
