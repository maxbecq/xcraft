// Paints the Minotaures' hooves in their models' own texture (the user 23/12, backlog 536: « préciser un peu la texture
// du sabot »): horn lighter than the hide, fine grooves, the cleft between the two claws, a worn pale edge, and a fringe
// of hair over the horn. Each texel is painted from where it sits on the model; mesh and UVs stay as they are. The
// texture is taken to 1024 px (the hooves had too few texels at 512).
// Usage: node tools/meshy/hooves.mjs <minotaure|minotaureroi> in.glb out.glb   (in: the model before its hooves; needs magick)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';

// Model frame (facing +z, feet at y 0). body: the mesh; top: where the horn ends, at the toe and at the heel; cleft: the
// notch between the claws at the toe, for the foot on +x then the one on -x: its x, how far up it runs, and its lean (dx/dz).
const HOOVES = {
  minotaure: { body: 'geometry_0', top: [0.125, 0.1], cleft: [[0.52, 0.12, 0.09], [-0.461, 0.12, 0]] },
  minotaureroi: { body: 'Mesh_0', top: [0.15, 0.115], cleft: [[0.353, 0.15, 0], [-0.339, 0.15, 0]] },
};
const [who, src, dst] = process.argv.slice(2);
const spec = HOOVES[who];
const N = 1024;
const HORN = [156, 144, 130], GROOVE = [82, 73, 68], WORN = [206, 194, 176], SLIT = [14, 11, 14], HAIR = [84, 59, 45], HAIR_DARK = [24, 17, 22];

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const tex = doc.getRoot().listTextures()[0];
const big = { maxBuffer: 1 << 28 };
const px = execFileSync('magick', ['-', '-filter', 'Lanczos', '-resize', `${N}x${N}!`, '-depth', '8', 'rgb:-'], { ...big, input: Buffer.from(tex.getImage()) });

const clamp = (x) => Math.max(0, Math.min(1, x));
const smooth = (a, b, x) => ((x = clamp((x - a) / (b - a))), x * x * (3 - 2 * x));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const hash = (x, y, s) => ((x = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453), x - Math.floor(x));
const noise = (x, y, s) => {
  const [i, j] = [Math.floor(x), Math.floor(y)], [u, v] = [smooth(0, 1, x - i), smooth(0, 1, y - j)];
  return (hash(i, j, s) * (1 - u) + hash(i + 1, j, s) * u) * (1 - v) + (hash(i, j + 1, s) * (1 - u) + hash(i + 1, j + 1, s) * u) * v;
};

// Every triangle of the model: position, texel, and whether it is the body's.
const tris = [];
for (const node of doc.getRoot().listNodes())
  for (const p of node.getMesh()?.listPrimitives() ?? []) {
    const m = node.getWorldMatrix(), P = p.getAttribute('POSITION'), U = p.getAttribute('TEXCOORD_0'), I = p.getIndices();
    const at = (i) => { const e = P.getElement(i, []); return [0, 1, 2].map((r) => m[r] * e[0] + m[4 + r] * e[1] + m[8 + r] * e[2] + m[12 + r]); };
    for (let t = 0; t < I.getCount(); t += 3) {
      const v = [0, 1, 2].map((k) => I.getScalar(t + k));
      tris.push({ body: node.getName() === spec.body, p: v.map(at), uv: v.map((i) => U.getElement(i, []).map((c) => c * N)) });
    }
  }
// Each foot's middle and its reach to the toe, on the ground.
const feet = [1, -1].map((side) => {
  const q = tris.filter((t) => t.body).flatMap((t) => t.p).filter((p) => p[1] < 0.06 && p[0] * side > 0);
  const [xs, zs] = [q.map((p) => p[0]), q.map((p) => p[2])];
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2, r: (Math.max(...zs) - Math.min(...zs)) / 2, toe: Math.max(...zs) };
});

/** The hoof's colour at a point of the skin, over the hide's; undefined above its hair. */
function paint([x, y, z], front, hide) {
  const i = x > 0 ? 0 : 1, f = feet[i], [cx, up, lean] = spec.cleft[i];
  const a = Math.atan2(x - f.x, z - f.z); // round the hoof, 0 at the toe
  const line = spec.top[1] + (spec.top[0] - spec.top[1]) * clamp((z - f.z) / f.r / 2 + 0.5);
  const lock = noise(a * 9, 0, i + 5) * 0.6 + noise(a * 22, 0, i + 9) * 0.4; // locks of hair, longer and shorter
  const hem = line + 0.012 - lock * 0.04;
  if (y > line + 0.11) return undefined;
  if (y > hem) {
    const strand = noise(a * 34, y * 14, i + 1);
    const c = mix(HAIR_DARK, HAIR, 0.25 + 0.75 * strand);
    const tip = 1 - smooth(0, 0.012, y - hem); // the locks' tips catch the light
    return mix(mix(c, HAIR.map((v) => v * 1.35), tip * 0.6), hide, smooth(line + 0.03 + lock * 0.03, line + 0.11, y));
  }
  const h = clamp(y / line);
  const groove = noise(a * 26, h * 1.5, i + 2);
  let c = mix(HORN, GROOVE, smooth(0.5, 0.9, groove) * 0.75);
  c = mix(c, GROOVE, 0.28 * smooth(0.55, 0.9, noise(a * 1.5, h * 7, i + 3))); // growth rings
  c = mix(c, WORN, (1 - smooth(0.02, 0.24, h + (noise(a * 14, 0, i + 4) - 0.5) * 0.16)) * 0.85); // worn at the ground
  c = mix(c, GROOVE.map((v) => v * 0.55), 1 - smooth(0, 0.018, hem - y)); // the hair's shadow
  if (front > 0.1 && y < up) {
    const w = 0.004 + 0.013 * (1 - y / up);
    c = mix(c, SLIT, 1 - smooth(w, w + 0.008, Math.abs(x - (cx + lean * (z - f.toe)))));
  }
  return c;
}

const used = new Uint8Array(N * N); // 1: another part's, 2: painted
let shared = 0;
const raster = (t, grow, put) => {
  const [[ax, ay], [bx, by], [cx, cy]] = t.uv, d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
  if (Math.abs(d) < 1e-6) return;
  const e = grow / Math.sqrt(Math.abs(d));
  for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy) - grow)); y <= Math.min(N - 1, Math.max(ay, by, cy) + grow); y++)
    for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx) - grow)); x <= Math.min(N - 1, Math.max(ax, bx, cx) + grow); x++) {
      const [qx, qy] = [x + 0.5, y + 0.5];
      const u = ((qx - ax) * (cy - ay) - (cx - ax) * (qy - ay)) / d, v = ((bx - ax) * (qy - ay) - (qx - ax) * (by - ay)) / d;
      if (u >= -e && v >= -e && u + v <= 1 + e) put(y * N + x, [1 - u - v, u, v]);
    }
};
const hoof = (t) => t.body && Math.min(...t.p.map((p) => p[1])) < 0.27;
for (const t of tris) if (!hoof(t)) raster(t, 0, (i) => (used[i] = 1));
// Inside the triangles first, then a margin round them for the filtering, never over a texel already someone's.
for (const grow of [0, 1, 3])
  for (const t of tris.filter(hoof)) {
    const [a, b, c] = t.p, e = b.map((v, i) => v - a[i]), g = c.map((v, i) => v - a[i]);
    const n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]], front = n[2] / (Math.hypot(...n) || 1);
    raster(t, grow, (i, w) => {
      if (used[i]) return void (shared += used[i] === 1 && !grow);
      const c = paint([0, 1, 2].map((k) => w[0] * t.p[0][k] + w[1] * t.p[1][k] + w[2] * t.p[2][k]), front, [...px.subarray(i * 3, i * 3 + 3)]);
      used[i] = 2;
      if (c) for (let k = 0; k < 3; k++) px[i * 3 + k] = Math.round(Math.max(0, Math.min(255, c[k])));
    });
  }
tex.setImage(new Uint8Array(execFileSync('magick', ['-size', `${N}x${N}`, '-depth', '8', 'rgb:-', '-quality', '90', '-define', 'webp:use-sharp-yuv=1', 'webp:-'], { ...big, input: px }))).setMimeType('image/webp');
await io.write(dst, doc);
console.log(who, 'feet', JSON.stringify(feet), 'texels shared with another part', shared, 'texture', tex.getImage().length);
