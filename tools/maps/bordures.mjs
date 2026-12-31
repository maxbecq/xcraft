// Writes into the game's maps the scenery of their border (`border.decor`) as the game scatters it, so that the editor can take it
// over. Done once per map: a map that lists its own is left alone, its list being drawn by hand from then on.
// Run: node tools/maps/bordures.mjs [map id...]
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const only = process.argv.slice(2);
const server = await createServer({ logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
try {
  const { piecesOf } = await server.ssrLoadModule('/tools/maps/bordures.ts');
  for (const file of readdirSync('src/maps').filter((f) => f.endsWith('.json'))) {
    const path = `src/maps/${file}`;
    const text = readFileSync(path, 'utf8');
    const def = JSON.parse(text);
    if (!def.border || def.border.decor || (only.length && !only.includes(def.id))) continue;
    const pieces = piecesOf(def);
    if (!pieces.length) continue;
    // Into the text as it is, each file keeping its own layout: after the border's tiles.
    const next = text.replace(/"border":\s*\{"width":\s*\d+,\s*"tiles":\s*\[[^\]]*\]/, (m) => `${m}, "decor": ${JSON.stringify(pieces)}`);
    if (JSON.stringify(JSON.parse(next)) !== JSON.stringify({ ...def, border: { ...def.border, decor: pieces } })) throw new Error(`${def.id}: list not written`);
    writeFileSync(path, next);
    console.log(def.id, `${pieces.length} pièces`, `${next.length - text.length} octets`);
  }
} finally {
  await server.close();
}
