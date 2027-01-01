// The small pyramid's game file (pyramide_basse.py): node tools/blender/sanctuaire/pyramide_basse.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const dir = mkdtempSync(join(tmpdir(), 'pyramide-'));
const great = await io.read('public/models/sanctuaire-pyramide.glb');
for (const e of great.getRoot().listExtensionsUsed()) if (/meshopt/.test(e.extensionName)) e.dispose();
const buffer = great.getRoot().listBuffers()[0] ?? great.createBuffer();
for (const a of great.getRoot().listAccessors()) a.setBuffer(buffer); // (unpacked, they have none)
await io.write(join(dir, 'grande.glb'), great);
execFileSync('blender', ['-b', '-P', 'tools/blender/sanctuaire/pyramide_basse.py', '--', join(dir, 'grande.glb'), join(dir, 'basse.glb')]);
const small = await io.read(join(dir, 'basse.glb'));
small.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write('public/models/sanctuaire-pyramide-basse.glb', small);
