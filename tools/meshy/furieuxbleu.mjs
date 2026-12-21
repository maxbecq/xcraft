// The Furieux's stray blue painted out (the user, 22/12: « Enlever toutes les tâches de bleu sauf le fanion »): in its
// 'meshy' texture (wood and socle, baked anew by retexture.mjs), every texel that teamSkin would read as team blue
// (b - max(1.5 r, g)) is filled from the bark or marble round it, except on the pennant (a
// sphere round it, in the mesh's own frame) and, with `anneau`, on the socle's rim. `socle` or `anneau` for the planted
// one (its socle's texels take the marble's colour), nothing for the uprooted one.
// Usage: node tools/meshy/furieuxbleu.mjs in.glb out.glb cx,cy,cz,r [socle|anneau]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';

const [src, dst, sphere, mode] = process.argv.slice(2);
const ring = mode === 'anneau', planted = ring || mode === 'socle';
const [cx, cy, cz, cr] = sphere.split(',').map(Number);
const SOCLE_TOP = -0.86, RIM = 0.74; // the planted one's socle in the mesh's frame (measured 21/12)
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const blue = (r, g, b) => b - Math.max(r * 1.5, g);
const smooth = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));
let painted = 0;
for (const p of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
  const tex = p.getMaterial()?.getName().startsWith('meshy') ? p.getMaterial().getBaseColorTexture() : null;
  if (!tex) continue;
  const [W, H] = tex.getSize();
  const px = new Uint8Array(execFileSync('magick', ['-', '-depth', '8', 'rgb:-'], { input: tex.getImage(), maxBuffer: 1 << 28 }));
  // Each texel's zone, from the triangle drawn on it: 0 none, 1 wood, 2 socle, 3 the pennant, 4 the rim kept blue. Where
  // triangles share texels (Meshy's atlas overlaps), the pennant wins, then the wood, the socle, the rim: a root drawn
  // on the rim's blue loses it.
  const RANK = [0, 3, 2, 4, 1];
  const zone = new Uint8Array(W * H);
  const pos = p.getAttribute('POSITION'), uv = p.getAttribute('TEXCOORD_0'), idx = p.getIndices().getArray();
  for (let t = 0; t < idx.length; t += 3) {
    const P = [0, 1, 2].map((k) => pos.getElement(idx[t + k], [])), U = [0, 1, 2].map((k) => uv.getElement(idx[t + k], []).map((v, j) => v * (j ? H : W)));
    const c = [0, 1, 2].map((a) => (P[0][a] + P[1][a] + P[2][a]) / 3);
    const socle = planted && c[1] < SOCLE_TOP;
    const pennant = Math.hypot(c[0] - cx, c[1] - cy, c[2] - cz) < cr;
    const rim = ring && socle && Math.hypot(c[0], c[2]) > RIM; // by its radius alone: roots lie on the socle too
    const z = pennant ? 3 : rim ? 4 : socle ? 2 : 1;
    // Its texels, and the gutter round them.
    const x0 = Math.max(0, Math.floor(Math.min(...U.map((u) => u[0]))) - 3), x1 = Math.min(W - 1, Math.ceil(Math.max(...U.map((u) => u[0]))) + 3);
    const y0 = Math.max(0, Math.floor(Math.min(...U.map((u) => u[1]))) - 3), y1 = Math.min(H - 1, Math.ceil(Math.max(...U.map((u) => u[1]))) + 3);
    const [[ax, ay], [bx, by], [qx, qy]] = U, d = (bx - ax) * (qy - ay) - (qx - ax) * (by - ay);
    const flat = Math.abs(d) < 1; // a sliver under a texel: all its box
    // About a texel and a half round it in barycentric terms; three for the wood, so its edges never sample the rim's blue.
    const pad = flat ? 0 : (z === 1 ? 3 : 1.5) / Math.sqrt(Math.abs(d));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const X = x + 0.5, Y = y + 0.5;
        const l1 = flat ? 0 : ((X - ax) * (qy - ay) - (qx - ax) * (Y - ay)) / d, l2 = flat ? 0 : ((bx - ax) * (Y - ay) - (X - ax) * (by - ay)) / d;
        if (l1 >= -pad && l2 >= -pad && l1 + l2 <= 1 + pad && RANK[z] > RANK[zone[y * W + x]]) zone[y * W + x] = z;
      }
  }
  // The bark's and the marble's own colour: the mean of their texels with no blue in them.
  const mean = [1, 2].map((z) => {
    const s = [0, 0, 0, 0];
    for (let i = 0; i < W * H; i++)
      if (zone[i] === z && blue(px[i * 3] / 255, px[i * 3 + 1] / 255, px[i * 3 + 2] / 255) < -0.05) s[0] += px[i * 3], s[1] += px[i * 3 + 1], s[2] += px[i * 3 + 2], s[3]++;
    return s.slice(0, 3).map((v) => v / Math.max(1, s[3]));
  });
  // On the wood the blue is mostly the atlas's ground showing at the seams: filled from the nearest wood texels that are
  // not blue (a few passes, each taking its unmasked neighbours' mean), else the wood's mean, then blended in. On the
  // socle (its rim, a dark blue band) a plain stone: the marble's mean, a little darker; purples count as blue there.
  const k = new Float32Array(W * H), todo = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++)
    if (zone[i] === 1) (k[i] = smooth(-0.15, -0.02, blue(px[i * 3] / 255, px[i * 3 + 1] / 255, px[i * 3 + 2] / 255))), (todo[i] = k[i] > 0 ? 1 : 0);
    else if (zone[i] === 2) k[i] = smooth(-0.3, -0.15, blue(px[i * 3] / 255, px[i * 3 + 1] / 255, px[i * 3 + 2] / 255));
  const fill = Uint8Array.from(px);
  for (let pass = 0; pass < 24; pass++) {
    const next = [];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!todo[i]) continue;
        const s = [0, 0, 0, 0];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
          const X = x + dx, Y = y + dy, j = Y * W + X;
          if (X < 0 || Y < 0 || X >= W || Y >= H || todo[j] || zone[j] !== zone[i]) continue;
          (s[0] += fill[j * 3]), (s[1] += fill[j * 3 + 1]), (s[2] += fill[j * 3 + 2]), s[3]++;
        }
        if (s[3]) next.push([i, s[0] / s[3], s[1] / s[3], s[2] / s[3]]);
      }
    for (const [i, r, g, b] of next) (fill[i * 3] = r), (fill[i * 3 + 1] = g), (fill[i * 3 + 2] = b), (todo[i] = 0);
    if (!next.length) break;
  }
  for (let i = 0; i < W * H; i++) {
    if (!k[i]) continue;
    const c = zone[i] === 2 ? mean[1].map((v) => v * 0.8) : todo[i] ? mean[0] : [fill[i * 3], fill[i * 3 + 1], fill[i * 3 + 2]];
    for (let a = 0; a < 3; a++) px[i * 3 + a] = Math.round(px[i * 3 + a] * (1 - k[i]) + c[a] * k[i]);
    painted++;
  }
  const out = execFileSync('magick', ['-size', `${W}x${H}`, '-depth', '8', 'rgb:-', '-quality', '92', 'webp:-'], { input: px, maxBuffer: 1 << 28 });
  tex.setImage(new Uint8Array(out)).setMimeType('image/webp');
}
if (!painted) throw new Error(`${src}: no blue texel found`);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(dst, doc);
console.log(dst, painted, 'texels repainted');
