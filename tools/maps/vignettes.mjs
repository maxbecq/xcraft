// Draws again the pictures of the game's own maps, into their files (`thumb`, a PNG as a data URL), and the plan each was
// drawn from (src/maps/vignettes/index.json): the map picker shows them as they are, without building the maps. Run after
// changing a map, or the code that draws them (src/mappicker.ts); src/mappicker.test.ts fails while one is missing or no
// longer matches its map. Run: node tools/maps/vignettes.mjs (Google Chrome needed, run headless).
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const DIR = 'src/maps/vignettes';
let done;
const result = new Promise((resolve) => (done = resolve));
// The page posts its pictures back here.
const post = { name: 'vignettes', configureServer(s) {
  s.middlewares.use('/__vignettes', (req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    res.end('ok');
    done(JSON.parse(body));
  });
  });
} };
const server = await createServer({ logLevel: 'error', server: { port: 0 }, plugins: [post] });
await server.listen();
const chrome = spawn(CHROME, ['--headless', '--disable-gpu', `--user-data-dir=${process.env.TMPDIR ?? '/tmp'}/xcraft-vignettes-chrome`, `http://localhost:${server.httpServer.address().port}/xcraft/tools/maps/vignettes.html`], { stdio: 'ignore' });
try {
  const all = await Promise.race([result, new Promise((_, no) => setTimeout(() => no(new Error('pas de réponse de la page en 5 min')), 300_000).unref())]);
  mkdirSync(DIR, { recursive: true });
  const index = {};
  for (const file of readdirSync('src/maps').filter((f) => f.endsWith('.json'))) {
    const path = `src/maps/${file}`;
    const text = readFileSync(path, 'utf8');
    const id = JSON.parse(text).id;
    const { print, url } = all[id];
    // Written into the text as it is: each file keeps its own layout (some written by hand, some by a script).
    const field = `"thumb": "${url}"`;
    const next = /"thumb":\s*"[^"]*"/.test(text) ? text.replace(/"thumb":\s*"[^"]*"/, field) : text.replace(/\s*}\s*$/, `,\n ${field}\n}\n`);
    writeFileSync(path, next);
    index[id] = print;
    console.log(`${id} : vignette de ${url.length} caractères, fichier de ${next.length}`);
  }
  writeFileSync(`${DIR}/index.json`, `${JSON.stringify(Object.fromEntries(Object.entries(index).sort()), null, 1)}\n`);
} finally {
  chrome.kill();
  await server.close();
}
