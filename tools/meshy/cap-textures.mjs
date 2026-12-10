// Brings every picture of the given models within MAX pixels a side (default 1024), same format, in place.
// Only the pictures' bytes change: the GLB is rebuilt chunk by chunk, every other buffer view copied as it is (meshopt
// data included), so geometry and nodes stay bit for bit (a decode and re-encode by gltf-transform did not).
// Resizing is Pillow's Lanczos (python3 with PIL); JPEG and WebP are written at quality 90, PNG losslessly.
// Usage: node tools/meshy/cap-textures.mjs [--max 1024] public/models/<name>.glb ...
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const at = args.indexOf('--max');
const max = at >= 0 ? Number(args.splice(at, 2)[1]) : 1024;
if (!(max > 0) || !args.length) throw new Error('usage: cap-textures.mjs [--max 1024] <model.glb> ...');
const EXT = { 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/png': 'png' };
// prints "w h" of the source; resizes it into dst when it is over the side
const RESIZE = `import sys
from PIL import Image
src, dst, side = sys.argv[1], sys.argv[2], int(sys.argv[3])
im = Image.open(src)
print(im.width, im.height)
if max(im.size) > side:
  k = side / max(im.size)
  im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
  fmt = {'jpg': 'JPEG', 'webp': 'WEBP', 'png': 'PNG'}[dst.rsplit('.', 1)[1]]
  opts = {'JPEG': dict(quality=90, subsampling=0), 'WEBP': dict(quality=90, method=6), 'PNG': dict(optimize=True)}[fmt]
  im.save(dst, fmt, **opts)`;
const pad4 = (n) => (n + 3) & ~3;

const tmp = mkdtempSync(join(tmpdir(), 'cap-textures-'));
try {
  for (const glb of args) {
    const file = readFileSync(glb);
    if (file.readUInt32LE(0) !== 0x46546c67) throw new Error(`${glb}: not a GLB`);
    const jsonLen = file.readUInt32LE(12);
    const json = JSON.parse(file.subarray(20, 20 + jsonLen).toString('utf8'));
    const binAt = 20 + jsonLen + 8;
    const bin = file.subarray(binAt, binAt + file.readUInt32LE(20 + jsonLen));
    const views = json.bufferViews ?? [];
    // where each view's bytes sit in the GLB's own buffer (0): its own range, or its meshopt data's
    const spans = views.map((v) => { const m = v.extensions?.EXT_meshopt_compression; return m?.buffer === 0 ? m : v.buffer === 0 ? v : null; });
    const fresh = new Map();
    for (const img of json.images ?? []) {
      const ext = EXT[img.mimeType];
      if (img.bufferView === undefined) continue;
      if (!ext) throw new Error(`${glb}: ${img.mimeType} not handled`);
      const s = spans[img.bufferView];
      const [src, dst] = [join(tmp, `in.${ext}`), join(tmp, `out.${ext}`)];
      writeFileSync(src, bin.subarray(s.byteOffset ?? 0, (s.byteOffset ?? 0) + s.byteLength));
      rmSync(dst, { force: true });
      const size = execFileSync('python3', ['-c', RESIZE, src, dst, String(max)]).toString().trim();
      try { fresh.set(img.bufferView, readFileSync(dst)); } catch { continue; }
      console.log(`${glb}: ${size.replace(' ', 'x')} -> ${max} ${img.mimeType}`);
    }
    if (!fresh.size) continue;
    const parts = [];
    let offset = 0;
    for (const i of spans.map((s, i) => i).filter((i) => spans[i]).sort((a, b) => (spans[a].byteOffset ?? 0) - (spans[b].byteOffset ?? 0))) {
      const s = spans[i];
      const bytes = fresh.get(i) ?? bin.subarray(s.byteOffset ?? 0, (s.byteOffset ?? 0) + s.byteLength);
      s.byteOffset = offset;
      s.byteLength = bytes.length;
      parts.push(bytes, Buffer.alloc(pad4(bytes.length) - bytes.length));
      offset = pad4(offset + bytes.length);
    }
    json.buffers[0].byteLength = offset;
    const text = Buffer.from(JSON.stringify(json));
    const jsonChunk = Buffer.concat([text, Buffer.alloc(pad4(text.length) - text.length, 0x20)]);
    const head = Buffer.alloc(12);
    head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + offset, 8);
    const chunk = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
    writeFileSync(glb, Buffer.concat([head, chunk(jsonChunk.length, 0x4e4f534a), jsonChunk, chunk(offset, 0x004e4942), ...parts]));
    console.log(`${glb}: ${file.length} -> ${12 + 8 + jsonChunk.length + 8 + offset}`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
