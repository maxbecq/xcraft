// The Intelligence centrale's dish taken off its roof (point 423, Adrien 20/12: « supprimer l'antenne blanche sur le
// toit »): every triangle whose centre lies within a vertical cylinder about the model's axis and above a height, in
// model space (Y up), is dropped. When the base goes too (a texture given: B, C), the few dome-top triangles left whose
// UVs point outside the dome's painted disc are sent into it, on a plane map fitted to the dome's own UVs; the fifth
// argument replaces the body's colour texture (a webp, as the game's models carry: tools/blender/z_intelligence_toit.py
// repaints the dome top).
// In the game: option A, the dish and its mast off, the base kept (the user 22/12: « Ok »), made from 0.9.287's model:
//   node tools/meshy/intelligence423.mjs <0.9.287 intelligence-meshy.glb> public/models/intelligence-meshy.glb 0.75 2.79
// Usage: node tools/meshy/intelligence423.mjs in.glb out.glb <radius> <height> [colour.webp]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { readFileSync } from 'node:fs';

const [src, dst, rs, hs, tex] = process.argv.slice(2);
const R = Number(rs), H = Number(hs);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const apply = (m, p) => {
  const [x, y, z] = p;
  return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
};
let cut = 0, fixed = 0;
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const w = node.getWorldMatrix();
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION'), uv = prim.getAttribute('TEXCOORD_0'), idx = prim.getIndices();
    const tri = idx.getArray(), keep = [];
    const v = (i) => apply(w, pos.getElement(i, []));
    const top = [], bad = [];  // dome-top triangles: [x, z, u, v] of the good ones' corners, the strays' corners
    for (let t = 0; t < tri.length; t += 3) {
      const a = v(tri[t]), b = v(tri[t + 1]), c = v(tri[t + 2]);
      const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, cz = (a[2] + b[2] + c[2]) / 3;
      if (cy > H && Math.hypot(cx, cz) < R) { cut++; continue; }
      keep.push(tri[t], tri[t + 1], tri[t + 2]);
      if (!tex || !uv || cy < H - 0.12 || Math.hypot(cx, cz) > R) continue;  // only with the base gone (B, C)
      const u = [0, 1, 2].map((j) => uv.getElement(tri[t + j], []));
      const [mu, mv] = [0, 1].map((j) => (u[0][j] + u[1][j] + u[2][j]) / 3 * 2048);
      const stray = Math.hypot(mu - 212, mv - 1068) > 150;
      for (let j = 0; j < 3; j++) (stray ? bad : top).push([[a, b, c][j], tri[t + j], u[j]]);
    }
    if (bad.length) {  // the dome's UVs as a plane map of x and z, fitted on the good corners, give the strays theirs
      const fit = (k) => {
        const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], y = [0, 0, 0];
        for (const [q, , u] of top) {
          const r = [q[0], q[2], 1];
          for (let i = 0; i < 3; i++) { y[i] += r[i] * u[k]; for (let j = 0; j < 3; j++) A[i][j] += r[i] * r[j]; }
        }
        for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {  // Gauss, no pivoting: A is well conditioned
          const f = A[j][i] / A[i][i];
          for (let l = i; l < 3; l++) A[j][l] -= f * A[i][l];
          y[j] -= f * y[i];
        }
        const s = [0, 0, 0];
        s[2] = y[2] / A[2][2];
        s[1] = (y[1] - A[1][2] * s[2]) / A[1][1];
        s[0] = (y[0] - A[0][1] * s[1] - A[0][2] * s[2]) / A[0][0];
        return s;
      };
      const fu = fit(0), fv = fit(1);
      for (const [q, i] of bad) { uv.setElement(i, [fu[0] * q[0] + fu[1] * q[2] + fu[2], fv[0] * q[0] + fv[1] * q[2] + fv[2]]); fixed++; }
    }
    idx.setArray(new tri.constructor(keep));
  }
}
if (tex) for (const m of doc.getRoot().listMaterials()) m.getBaseColorTexture()?.setImage(readFileSync(tex)).setMimeType('image/webp');
await io.write(dst, doc);
console.log(`${src}: ${cut} triangles off, ${fixed / 3} sent onto the dome's disc`);
