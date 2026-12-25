// Writes into the pool rooms' maps the tiles under their parapets (`unbuilt`, see tools/maps/sous-parapets.ts). Run after
// changing such a map, or how its parapets are laid (src/render/bains.ts); src/render/parapets.test.ts fails while the
// list no longer matches. Run: node tools/maps/parapets.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({ logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
try {
  const { unbuiltOf } = await server.ssrLoadModule('/tools/maps/sous-parapets.ts');
  for (const file of readdirSync('src/maps').filter((f) => f.endsWith('.json'))) {
    const path = `src/maps/${file}`;
    const text = readFileSync(path, 'utf8');
    const def = JSON.parse(text);
    if (def.biome !== 'bains') continue;
    const tiles = unbuiltOf(def);
    console.log(def.id, `${tiles.length} tuiles`);
    const next = text
      .replace(/[ \t]*"unbuilt":\s*\[(?:\[\d+,\d+\],?)*\],\n?/, '')
      .replace(/([ \t]*)"thumb":/, (_, pad) => `${pad}"unbuilt": ${JSON.stringify(tiles)},\n${pad}"thumb":`);
    JSON.parse(next);
    if (next !== text) writeFileSync(path, next);
  }
} finally {
  await server.close();
}
