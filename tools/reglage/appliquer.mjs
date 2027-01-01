/*
 * Writes the settings of the model page into the game (node tools/reglage/appliquer.mjs <file>): the page's own
 * export, or its database's documents (collection `reglages`) as a JSON list or one a line. Each model in the file has
 * its settings in src/adjusted.json replaced by the file's, so that running it again changes nothing and a setting
 * withdrawn on the page goes; a model not in the file keeps its own. The footprint is the balancer's: told, never applied.
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { rolldown } from 'rolldown';
import { applied } from './model.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const OUT = join(ROOT, 'src/adjusted.json');
const bundle = await rolldown({ input: join(ROOT, 'src/data.ts'), platform: 'node' });
const tmp = join(mkdtempSync(join(tmpdir(), 'reglage-')), 'data.mjs');
await bundle.write({ file: tmp, format: 'esm', codeSplitting: false });
const { DEFS } = await import(tmp);

const text = readFileSync(process.argv[2], 'utf8');
let data;
try {
  data = JSON.parse(text);
} catch {
  data = text.split('\n').filter((l) => l.trim().startsWith('{')).map((l) => JSON.parse(l));
}
const docs = data.modeles
  ? Object.entries(data.modeles).map(([type, m]) => [type, Object.fromEntries(Object.entries(m.reglages ?? {}).map(([id, r]) => [id, r.regle]))])
  : [data.docs ?? data.documents ?? data].flat().map((d) => [d.id, d.data?.layers]);
if (!docs.length || docs.some(([type, layers]) => typeof type !== 'string' || !layers || typeof layers !== 'object')) {
  console.error("Ce fichier n'est ni un export de la page, ni les documents de sa base. Rien n'est écrit.");
  process.exit(1);
}
const before = readFileSync(OUT, 'utf8');
const { game, lines } = applied(JSON.parse(before), docs, DEFS);
const after = `${JSON.stringify(game, null, 2)}\n`;
if (after !== before) writeFileSync(OUT, after);
console.log(lines.join('\n'));
console.log(after === before ? 'Le jeu avait déjà ces réglages : rien ne change.' : 'Écrit dans src/adjusted.json.');
