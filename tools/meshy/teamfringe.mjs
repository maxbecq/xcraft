// Makes a model's team cloth take the team colour to its very edges: the texels the team shader only half-tints
// (teamSkin's teamMask between 0 and 1: the repainted cloth's borders, blended with the stone round it, which came out
// dark violet or navy whatever the team) are pushed to a full mask, their brightness kept. Run after redteam.py.
// Re-encoded as lossy WebP with sharp YUV, which keeps about 4 in 5 of them fixed (its halved chroma blurs the rest back
// in). Not repeated: each pass spread the cloth's border out onto the stone. Lossless would weigh seven times as much.
// Usage: node tools/meshy/teamfringe.mjs public/models/<name>.glb  (needs ffmpeg and cwebp)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
// teamSkin's mask, on the texel's linear colour.
const mask = (r, g, b) => Math.min(1, Math.max(0, (b - Math.max(1.5 * r, g) - 0.03) / 0.09));
// The repainted cloth's hue (linear): its mask full from a brightness of 0.135 up.
const CLOTH = [0.03, 0.05, 1];
const CLOTH_LUM = 0.3 * CLOTH[0] + 0.59 * CLOTH[1] + 0.11 * CLOTH[2];

const dir = mkdtempSync(join(tmpdir(), 'teamfringe-'));
const decode = (bytes) => {
  writeFileSync(join(dir, 'in.webp'), bytes);
  const [w, h] = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', join(dir, 'in.webp')]).toString().trim().split(',').map(Number);
  const px = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', join(dir, 'in.webp'), '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:'], { maxBuffer: 1 << 28 });
  return { w, h, px };
};
const encode = ({ w, h, px }) => {
  writeFileSync(join(dir, 'out.ppm'), Buffer.concat([Buffer.from(`P6\n${w} ${h}\n255\n`), px]));
  execFileSync('cwebp', ['-quiet', '-q', '92', '-sharp_yuv', '-m', '6', join(dir, 'out.ppm'), '-o', join(dir, 'out.webp')]);
  return readFileSync(join(dir, 'out.webp'));
};
/** Half-tinted texels pushed to a full mask; returns how many there were. */
const fix = (px) => {
  let n = 0;
  for (let i = 0; i < px.length; i += 3) {
    const r = lin(px[i] / 255), g = lin(px[i + 1] / 255), b = lin(px[i + 2] / 255);
    const m = mask(r, g, b);
    if (m <= 0 || m >= 1) continue;
    const s = Math.max((0.3 * r + 0.59 * g + 0.11 * b) / CLOTH_LUM, 0.135);
    for (let k = 0; k < 3; k++) px[i + k] = Math.round(srgb(Math.min(1, CLOTH[k] * s)) * 255);
    n++;
  }
  return n;
};

const file = process.argv[2];
const doc = await io.read(file);
for (const tex of doc.getRoot().listTextures()) {
  const before = tex.getImage().length;
  const img = decode(tex.getImage());
  const fixed = fix(img.px);
  const bytes = encode(img);
  const left = fix(decode(bytes).px); // counted only
  console.log(`${tex.getName() || 'texture'}: ${fixed} half-tinted texels, ${left} left after encoding; ${before} -> ${bytes.length} bytes`);
  tex.setImage(new Uint8Array(bytes)).setMimeType('image/webp');
}
rmSync(dir, { recursive: true, force: true });
await io.write(file, doc);
