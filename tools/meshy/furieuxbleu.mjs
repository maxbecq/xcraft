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
  // A texel inside a triangle beats one only in another's gutter, so a root's gutter no longer browns the rim's blue
  // (the user, 21/12 on A: « refaire la texture du pourtour »).
  const RANK = [0, 3, 2, 4, 1];
  const core = new Uint8Array(W * H), gut = new Uint8Array(W * H);
  const rimTris = [];
  const pos = p.getAttribute('POSITION'), uv = p.getAttribute('TEXCOORD_0'), idx = p.getIndices().getArray();
  for (let t = 0; t < idx.length; t += 3) {
    const P = [0, 1, 2].map((k) => pos.getElement(idx[t + k], [])), U = [0, 1, 2].map((k) => uv.getElement(idx[t + k], []).map((v, j) => v * (j ? H : W)));
    const c = [0, 1, 2].map((a) => (P[0][a] + P[1][a] + P[2][a]) / 3);
    const socle = planted && c[1] < SOCLE_TOP;
    // by its radius and its facing outwards: roots lie on the socle too, and overhang its edge
    const e1 = [0, 1, 2].map((a) => P[1][a] - P[0][a]), e2 = [0, 1, 2].map((a) => P[2][a] - P[0][a]);
    const nrm = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    // the pennant: in its sphere and facing out from the trunk as it does; the roots in the sphere facing elsewhere
    // lose their blue (the user, 22/12 on A3: « Ici aussi »)
    const pennant = Math.hypot(c[0] - cx, c[1] - cy, c[2] - cz) < cr && nrm[0] * cx + nrm[2] * cz > 0.3 * Math.hypot(...nrm) * Math.hypot(cx, cz);
    const side = (nrm[0] * c[0] + nrm[2] * c[2]) / (Math.hypot(...nrm) * Math.hypot(c[0], c[2]) || 1);
    const rim = ring && socle && Math.hypot(c[0], c[2]) > RIM && (side > 0.5 || nrm[1] < -0.5 * Math.hypot(...nrm)) && nrm[1] < 0.5 * Math.hypot(...nrm);
    const z = pennant ? 3 : rim ? 4 : socle ? 2 : 1;
    if (z === 4) rimTris.push(t);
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
        const zs = l1 >= 0 && l2 >= 0 && l1 + l2 <= 1 ? core : gut;
        if (l1 >= -pad && l2 >= -pad && l1 + l2 <= 1 + pad && RANK[z] > RANK[zs[y * W + x]]) zs[y * W + x] = z;
      }
  }
  const zone = core.map((z, i) => z || gut[i]);
  // The bark's and the marble's own colour: the mean of their texels with no blue in them.
  const mean = [1, 2, 4].map((z) => {
    const s = [0, 0, 0, 0];
    for (let i = 0; i < W * H; i++)
      if (zone[i] === z && (z === 4 ? -1 : 1) * blue(px[i * 3] / 255, px[i * 3 + 1] / 255, px[i * 3 + 2] / 255) < (z === 4 ? -0.2 : -0.05)) s[0] += px[i * 3], s[1] += px[i * 3 + 1], s[2] += px[i * 3 + 2], s[3]++;
    return s.slice(0, 3).map((v) => v / Math.max(1, s[3]));
  });
  // On the wood the blue is mostly the atlas's ground showing at the seams: filled from the nearest wood texels that are
  // not blue (a few passes, each taking its unmasked neighbours' mean), else the wood's mean, then blended in. On the
  // socle (its rim, a dark blue band) a plain stone: the marble's mean, a little darker; purples count as blue there.
  const k = new Float32Array(W * H), todo = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++)
    if (zone[i] === 1) (k[i] = smooth(-0.15, -0.02, blue(px[i * 3] / 255, px[i * 3 + 1] / 255, px[i * 3 + 2] / 255))), (todo[i] = k[i] > 0 ? 1 : 0);
    else if (zone[i] === 2) k[i] = smooth(-0.3, -0.15, blue(px[i * 3] / 255, px[i * 3 + 1] / 255, px[i * 3 + 2] / 255));
    // the rim kept blue: its brown seams and patches filled from the blue round them
    else if (zone[i] === 4) (k[i] = 1 - smooth(0.05, 0.2, blue(px[i * 3] / 255, px[i * 3 + 1] / 255, px[i * 3 + 2] / 255))), (todo[i] = k[i] > 0 ? 1 : 0);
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
    const c = zone[i] === 2 ? mean[1].map((v) => v * 0.8) : todo[i] ? mean[zone[i] === 4 ? 2 : 0] : [fill[i * 3], fill[i * 3 + 1], fill[i * 3 + 2]];
    for (let a = 0; a < 3; a++) px[i * 3 + a] = Math.round(px[i * 3 + a] * (1 - k[i]) + c[a] * k[i]);
    painted++;
  }
  // The rim drawn from one plain patch of its own blue (the user, 21/12 on A: « refaire la texture du pourtour »): its
  // atlas islands left seams of bark and marble along their edges, so its triangles get vertices of their own, all
  // mapped to the centre of a 32x32 block of the atlas, empty or the rim's own, painted the rim's mean blue
  // (big enough to survive the texture's downsizing and its mipmaps).
  if (rimTris.length) {
    let bx = -1, by = -1;
    for (let y = 0; y + 32 < H && bx < 0; y += 4)
      for (let x = 0; x + 32 < W; x += 4) {
        let free = true;
        for (let j = 0; j < 32 && free; j++) for (let i = 0; i < 32 && free; i++) free = [0, 4].includes(zone[(y + j) * W + x + i]);
        if (free) { (bx = x), (by = y); break; }
      }
    if (bx < 0) throw new Error('no free block for the rim');
    // a second block, the socle's stone in shadow, for the band's inside (below)
    let sx = -1, sy = -1;
    for (let y = 0; y + 32 < H && sx < 0; y += 4)
      for (let x = 0; x + 32 < W; x += 4) {
        if (Math.abs(x - bx) < 40 && Math.abs(y - by) < 40) continue;
        let free = true;
        for (let j = 0; j < 32 && free; j++) for (let i = 0; i < 32 && free; i++) free = [0, 4].includes(zone[(y + j) * W + x + i]);
        if (free) { (sx = x), (sy = y); break; }
      }
    if (sx < 0) throw new Error('no free block for the band inside');
    console.log('rim block', bx, by, 'inside block', sx, sy, 'of', W, H);
    for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) for (let a = 0; a < 3; a++) {
      px[((by + j) * W + bx + i) * 3 + a] = Math.round(mean[2][a]);
      px[((sy + j) * W + sx + i) * 3 + a] = Math.round(mean[1][a] * 0.45);
    }
    // The rim rebuilt clean (the user, 21/12 on A2: « c'est encore un peu hésitant ici », « la lume ce n'est pas très
    // net »): Meshy's rim triangles, ragged where its decimation crossed the edge, give way to a plain band round the
    // socle just outside them, straight along its foot and its top, a narrow blue ledge on top and a ring under it, all
    // mapped to that block of plain blue; the marble's lip overhanging the old edge falls behind the band.
    const ys = rimTris.flatMap((t) => [0, 1, 2].map((k) => pos.getElement(idx[t + k], [])[1])).sort((a, b) => a - b);
    const R = Math.max(...rimTris.flatMap((t) => [0, 1, 2].map((k) => { const q = pos.getElement(idx[t + k], []); return Math.hypot(q[0], q[2]); }))) * 1.003;
    const yB = ys[0], yT = ys[Math.floor(0.9 * ys.length)];
    console.log('rim band r', R.toFixed(3), 'y', yB.toFixed(3), yT.toFixed(3));
    const attrs = p.listSemantics().map((sem) => [sem, p.getAttribute(sem)]);
    for (const [sem, a] of attrs) if (a.getComponentType() !== 5126) throw new Error(`${sem}: not float`);
    const arrs = attrs.map(([, a]) => Array.from(a.getArray()));
    const tmpl = idx[rimTris[0]];
    const gone = new Set(rimTris);
    const newIdx = [];
    for (let t = 0; t < idx.length; t += 3) if (!gone.has(t)) newIdx.push(idx[t], idx[t + 1], idx[t + 2]);
    let n = pos.getCount();
    const vert = (P, N, inside = false) => {
      attrs.forEach(([sem, a], m) => {
        const e = a.getElementSize();
        arrs[m].push(...(sem === 'POSITION' ? P : sem === 'NORMAL' ? N : sem === 'TEXCOORD_0' ? (inside ? [(sx + 16) / W, (sy + 16) / H] : [(bx + 16) / W, (by + 16) / H]) : arrs[m].slice(tmpl * e, tmpl * e + e)));
      });
      return n++;
    };
    const SEG = 128, LEDGE = 0.025;
    for (let k = 0; k < SEG; k++) {
      const a0 = (2 * Math.PI * k) / SEG, a1 = (2 * Math.PI * (k + 1)) / SEG;
      const c0 = [Math.cos(a0), Math.sin(a0)], c1 = [Math.cos(a1), Math.sin(a1)];
      // the band, facing out
      const q = [[c0, yB], [c1, yB], [c1, yT], [c0, yT]].map(([c, y]) => vert([R * c[0], y, R * c[1]], [c[0], 0, c[1]]));
      newIdx.push(q[0], q[2], q[1], q[0], q[3], q[2]);
      // the ledge on top, facing up, and the ring under the foot, facing down
      const t = [[c0, R], [c1, R], [c1, R - LEDGE], [c0, R - LEDGE]].map(([c, r]) => vert([r * c[0], yT, r * c[1]], [0, 1, 0]));
      newIdx.push(t[0], t[2], t[1], t[0], t[3], t[2]);
      const b = [[c0, R], [c1, R], [c1, R * 0.8], [c0, R * 0.8]].map(([c, r]) => vert([r * c[0], yB, r * c[1]], [0, -1, 0]));
      newIdx.push(b[0], b[1], b[2], b[0], b[2], b[3]);
      // its inside, facing in, dark stone (the user, 22/12 on A3: « Il y a encore des petites touches de bleu ici »):
      // the material is double-sided, so the band's far side showed its blue back through the gaps of the roots and
      // the socle's top
      const w = [[c0, yB], [c1, yB], [c1, yT], [c0, yT]].map(([c, y]) => vert([R * 0.994 * c[0], y, R * 0.994 * c[1]], [-c[0], 0, -c[1]], true));
      newIdx.push(w[0], w[1], w[2], w[0], w[2], w[3]);
    }
    attrs.forEach(([, a], m) => a.setArray(new Float32Array(arrs[m])));
    p.getIndices().setArray(n > 65535 ? new Uint32Array(newIdx) : new Uint16Array(newIdx));
  }
  const out = execFileSync('magick', ['-size', `${W}x${H}`, '-depth', '8', 'rgb:-', '-quality', '92', 'webp:-'], { input: px, maxBuffer: 1 << 28 });
  tex.setImage(new Uint8Array(out)).setMimeType('image/webp');
}
if (!painted) throw new Error(`${src}: no blue texel found`);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(dst, doc);
console.log(dst, painted, 'texels repainted');
