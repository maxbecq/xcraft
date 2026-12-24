// Writes into the game's maps the tiles under the scenery's big stones (`rocks`, see tools/maps/gros-rochers.ts), and says how
// many each keeps. Run after changing a map, or how the scenery is laid (src/render/decor.ts); src/render/rochers.test.ts
// fails while a list no longer matches. Run: node tools/maps/rochers.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({ logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
try {
  const { BARE, listsOf } = await server.ssrLoadModule('/tools/maps/gros-rochers.ts');
  for (const file of readdirSync('src/maps').filter((f) => f.endsWith('.json'))) {
    const path = `src/maps/${file}`;
    const text = readFileSync(path, 'utf8');
    const def = JSON.parse(text);
    const lists = BARE.includes(def.biome) ? {} : listsOf(def);
    // Into the text as it is, each file keeping its own layout: before the picture.
    let next = text.replace(/[ \t]*"rocks4?":\s*\[(?:\[\d+,\d+\],?)*\],\n?/g, '');
    for (const [key, { tiles, report }] of Object.entries(lists)) {
      console.log(def.id, key, JSON.stringify(report), `${tiles.length} tuiles`);
      if (tiles.length) next = next.replace(/([ \t]*)"thumb":/, (m, pad) => `${pad}"${key}": ${JSON.stringify(tiles)},${text.includes('\n' + pad + '"thumb"') ? '\n' : ''}${pad}"thumb":`);
    }
    JSON.parse(next);
    if (next !== text) writeFileSync(path, next);
  }
} finally {
  await server.close();
}
