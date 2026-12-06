// Draws again the pictures of the game's own maps (src/maps/vignettes/<id>.png and index.json, the plan each was drawn
// from): the map picker shows them as they are, without building the maps. Run after changing a map, or the code that
// draws them (src/mappicker.ts); src/mappicker.test.ts fails while one is missing or no longer matches its map.
// Run: node tools/maps/vignettes.mjs (Google Chrome needed, run headless).
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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
  for (const f of readdirSync(DIR)) if (f.endsWith('.png')) rmSync(`${DIR}/${f}`);
  const index = {};
  let bytes = 0;
  for (const [id, { print, url }] of Object.entries(all).sort()) {
    const png = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
    writeFileSync(`${DIR}/${id}.png`, png);
    index[id] = print;
    bytes += png.length;
    console.log(`${id}: ${png.length} octets`);
  }
  writeFileSync(`${DIR}/index.json`, `${JSON.stringify(index, null, 1)}\n`);
  console.log(`${Object.keys(index).length} vignettes, ${bytes} octets`);
} finally {
  chrome.kill();
  await server.close();
}
