// Lays out more big stones against the cliffs of a map, into its file (`stones`, and the notches in its `terrain`): see
// tools/maps/ajout-rochers.ts. Once a map, on a file that has none yet; then node tools/maps/rochers.mjs and vignettes.mjs.
// Run: node tools/maps/ajout-rochers.mjs <map id> [--sans-relief: no notch]
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({ logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
try {
  const { addedTo } = await server.ssrLoadModule('/tools/maps/ajout-rochers.ts');
  const path = `src/maps/${process.argv[2]}.json`;
  let text = readFileSync(path, 'utf8');
  const def = JSON.parse(text);
  if (def.stones || def.stones4) throw new Error('déjà des rochers ajoutés (« stones ») : les retirer du fichier d’abord');
  const auto = def.symmetry === 'auto';
  const cut = !auto && !process.argv.includes('--sans-relief'); // (auto: the notches of two parts would not be those of four)
  for (const [key, players] of auto ? [['stones', 2], ['stones4', 4]] : [['stones', Math.max(...def.players)]]) {
    const { stones, terrain, feet, notches } = addedTo(def, players, cut);
    console.log(def.id, key, `${stones.length} rochers par part : ${feet} groupes au pied des parois, ${notches} encoches`);
    const lines = /\n[ \t]*"thumb":/.test(text); // else the file is one line
    if (stones.length) text = text.replace(/([ \t]*)"thumb":/, (_, pad) => `${pad}"${key}": ${JSON.stringify(stones)},${lines ? '\n' : ''}${pad}"thumb":`);
    if (terrain.length) {
      // At the terrain's end: the bracket closing it, found by counting (no string in it holds one).
      let i = text.indexOf('[', text.indexOf('"terrain"'));
      for (let n = 0; ; i++) if (text[i] === '[') n++; else if (text[i] === ']' && !--n) break;
      const end = text.slice(0, i).trimEnd().length;
      text = text.slice(0, end) + terrain.map((s) => (lines ? ',\n    ' : ', ') + JSON.stringify(s)).join('') + text.slice(end);
    }
  }
  JSON.parse(text);
  writeFileSync(path, text);
} finally {
  await server.close();
}
