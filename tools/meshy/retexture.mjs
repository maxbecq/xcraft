// Gives a model cut with `decimate.mjs ... weld` new UVs and textures baked from its full model (tools/meshy/retexture.py,
// one Blender at a time): its triangles stretched the old atlas (Isis's headdress, Apollon's red stains), a texture
// baked in its own UVs sits where it was. Every vertex keeps its position, normal and masks; those on a new UV seam are
// split. The materials named in tools/meshy/protect.json `keep` or `ownuv` stay as they were (with `seamfix`: all but
// the `*_fix` ones, tools/meshy/seamfix.mjs).
// One atlas per colour image of the full model, as large as it was. Materials without one keep their faces as they were.
// Usage: node tools/meshy/retexture.mjs full.glb low.glb out.glb workdir
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const [full, low, dst, work] = process.argv.slice(2);
const guard = JSON.parse(readFileSync(new URL('./protect.json', import.meta.url), 'utf8'))[basename(full, '.glb')] ?? {};
const keep = new Set([...(guard.keep ?? []), ...(guard.ownuv ?? [])]);
mkdirSync(work, { recursive: true });
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

async function plain(src, out) {
  const doc = await io.read(src);
  for (const e of doc.getRoot().listExtensionsUsed()) if (e.extensionName === 'EXT_meshopt_compression') e.dispose();
  await io.write(out, doc);
}
await plain(full, join(work, 'full.glb'));
await plain(low, join(work, 'low.glb'));
// protect.json `seamfix`: only the triangles tools/meshy/seamfix.mjs set apart (`*_fix`) are baked, the rest kept.
if (guard.seamfix)
  for (const m of (await io.read(low)).getRoot().listMaterials()) if (!m.getName().endsWith('_fix')) keep.add(m.getName());
const log = execFileSync('blender', ['-b', '-P', new URL('./retexture.py', import.meta.url).pathname, '--', join(work, 'full.glb'), join(work, 'low.glb'), work, [...keep].join(',')], { maxBuffer: 1 << 28 }).toString();
if (!log.includes('RETEXTURE OK')) throw new Error(`${low}: the bake failed\n${log.split('\n').filter((l) => /error/i.test(l)).join('\n')}`);
const uvs = JSON.parse(readFileSync(join(work, 'uv.json'), 'utf8'));

const doc = await io.read(low);
const root = doc.getRoot();
const webp = (png) => new Uint8Array(execFileSync('magick', [png, '-quality', '92', 'webp:-'], { maxBuffer: 1 << 28 }));
const tex = (name) => existsSync(join(work, `${name}.png`)) ? doc.createTexture(name).setImage(webp(join(work, `${name}.png`))).setMimeType('image/webp') : null;
const { group } = JSON.parse(readFileSync(join(work, 'groups.json'), 'utf8'));
const atlas = new Map();
const maps = (g) => {
  if (!atlas.has(g)) atlas.set(g, { base: tex(`base${g}`), emit: tex(`emit${g}`), normal: tex(`normal${g}`) });
  return atlas.get(g);
};
const isWork = (m) => m?.getName() in group;
// A material shared by a kept part and a working one: the working one gets its own copy.
const own = new Map();
const workMaterial = (m) => {
  if (!m.listParents().some((p) => p.propertyType === 'Primitive' && !isWork(p.getMaterial()))) return m;
  if (!own.has(m)) own.set(m, m.clone().setName(`${m.getName()}_retex`));
  return own.get(m);
};
const done = new Set();
for (const node of root.listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  // A node with nothing to bake is left alone (Blender may have dropped a degenerate triangle of it).
  if (!mesh.listPrimitives().some((p) => isWork(p.getMaterial()))) continue;
  const polys = uvs[node.getName()];
  if (!polys) throw new Error(`${low}: no UVs for ${node.getName()}`);
  let at = 0;
  for (const p of mesh.listPrimitives()) {
    const idx = p.getIndices().getArray();
    const tris = idx.length / 3;
    const mine = polys.slice(at, at + tris);
    at += tris;
    if (mine.length !== tris || mine.some(([name]) => name !== (p.getMaterial()?.getName() ?? null)))
      throw new Error(`${low}: ${node.getName()} does not match Blender's triangles`);
    if (!isWork(p.getMaterial())) continue;
    // One vertex per (old vertex, new UV): split where a new seam runs.
    const key = new Map(), from = [], uv = [], index = new Uint32Array(idx.length);
    for (let t = 0; t < tris; t++)
      for (let c = 0; c < 3; c++) {
        const v = idx[t * 3 + c], [u, w] = mine[t][1][c];
        const k = `${v},${u},${w}`;
        if (!key.has(k)) key.set(k, from.length), from.push(v), uv.push(u, w);
        index[t * 3 + c] = key.get(k);
      }
    for (const sem of p.listSemantics()) {
      const a = p.getAttribute(sem);
      if (sem.startsWith('TEXCOORD_')) {
        p.setAttribute(sem, null);
        continue;
      }
      const n = a.getElementSize(), arr = a.getArray(), next = new arr.constructor(from.length * n);
      from.forEach((v, j) => {
        for (let k = 0; k < n; k++) next[j * n + k] = arr[v * n + k];
      });
      p.setAttribute(sem, doc.createAccessor().setType(a.getType()).setNormalized(a.getNormalized()).setArray(next).setBuffer(a.getBuffer()));
    }
    p.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(uv)).setBuffer(p.getAttribute('POSITION').getBuffer()));
    p.setIndices(doc.createAccessor().setType('SCALAR').setArray(from.length < 65536 ? Uint16Array.from(index) : index).setBuffer(p.getAttribute('POSITION').getBuffer()));
    const m = workMaterial(p.getMaterial());
    p.setMaterial(m);
    if (done.has(m)) continue;
    done.add(m);
    const { base, emit, normal } = maps(group[p.getMaterial().getName().replace(/_retex$/, '')]);
    // With `seamfix` the triangles beside keep the full model's shading: a relief on the few baked ones alone would show.
    m.setBaseColorTexture(base).setNormalTexture(guard.seamfix ? null : normal).setMetallicRoughnessTexture(null).setOcclusionTexture(null);
    if (m.getEmissiveTexture()) m.setEmissiveTexture(emit).setEmissiveFactor(emit ? [1, 1, 1] : [0, 0, 0]);
  }
  if (at !== polys.length) throw new Error(`${low}: ${node.getName()} has ${polys.length - at} triangles more in Blender`);
}
for (const a of root.listAccessors()) if (!a.listParents().some((p) => p !== root)) a.dispose();
for (const t of root.listTextures()) if (!t.listParents().some((p) => p !== root)) t.dispose();
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(dst, doc);
console.log(dst, readFileSync(dst).length);
