/*
 * Checks the built page (node tools/reglage/check.mjs <folder> [--captures <folder>]): served as plain files, muted.
 * Every model opened in turn (no error in the console, how long it takes, nothing asked outside the folder); on ten
 * drawn at random the values shown against the game's own source read again here, and the click zone against what the
 * game picks; settings put into the game and measured there; a setting exported, taken back, compared.
 */
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { rolldown } from 'rolldown';
import { browserOptions, loadPlaywright } from '../film/browser.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
const dir = resolve(process.argv[2]);
const at = process.argv.indexOf('--captures');
const shots = at > 0 ? resolve(process.argv[at + 1]) : null;
if (shots) mkdirSync(shots, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = createServer((q, r) => {
  const f = join(dir, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!f.startsWith(dir) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await loadPlaywright(ROOT).chromium.launch({ ...browserOptions(), headless: true, args: ['--mute-audio', '--use-angle=metal', '--enable-gpu'] });
const SOURCE = await readSource();
let bad = 0;
const fail = (...a) => (bad++, console.log('ÉCHEC', ...a));
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  let on = 'ouverture';
  p.on('console', (m) => m.type() === 'error' && fail(on, m.text().slice(0, 300), m.location().url));
  p.on('pageerror', (e) => fail(on, e.stack.slice(0, 500)));
  p.on('request', (r) => /^http/.test(r.url()) && !r.url().startsWith(origin) && fail(on, 'appel extérieur', r.url()));
  await p.goto(`${origin}/`);
  await p.waitForFunction(() => window.reglage?.m, null, { timeout: 60000 });
  const types = await p.evaluate(() => reglage.TYPES);
  const times = [];
  const rows = {};
  const bare = [];
  for (const t of types) {
    on = t;
    const r = await p.evaluate(async (t) => {
      await reglage.show(t);
      const { took, game, m } = reglage;
      return { took, game, base: m.base, box: m.drawn.box, pick: m.pick.box, shape: m.click.shape, air: m.air };
    }, t);
    if (JSON.stringify(r.game).includes('null')) fail(t, 'valeur absente', JSON.stringify(r.game));
    if (!r.box.w) fail(t, 'modèle vide');
    if (!r.game.barres) bare.push(t);
    if (Math.abs(r.pick.x) + r.pick.w / 2 > 8.9 || r.pick.y + r.pick.h / 2 > 13.9 || r.pick.y - r.pick.h / 2 < -3.9) fail(t, 'modèle hors du masque', JSON.stringify(r.pick));
    times.push([r.took, t]);
    rows[t] = r;
    if (shots) {
      await p.waitForTimeout(250);
      await p.screenshot({ path: join(shots, `${t}.png`), clip: { x: 264, y: 74, width: 844, height: 750 } });
    }
  }
  on = 'mesures';
  console.log('Sans barre :', bare.join(', ') || 'aucun');
  times.sort((a, b) => b[0] - a[0]);
  console.log(`${types.length} modèles ouverts. Changement de modèle : médiane ${times[times.length >> 1][0].toFixed(0)} ms, le plus long ${times.slice(0, 4).map(([n, t]) => `${n.toFixed(0)} ms (${t})`).join(', ')}`);
  if (times[0][0] >= 1000) fail('un changement de modèle dépasse 1 s');
  if (process.argv.includes('--valeurs')) console.log(Object.entries(rows).map(([t, r]) => `${t} ${JSON.stringify(r)}`).join('\n'));

  const only = process.argv.indexOf('--types');
  const ten = only > 0 ? process.argv[only + 1].split(',') : [...types].sort(() => Math.random() - 0.5).slice(0, 10);
  for (const t of ten) {
    on = t;
    await p.evaluate((t) => reglage.show(t), t);
    const r = await p.evaluate(spots);
    const src = expected(t, r.game);
    console.log(t, r.wrong.length ? `clic ${r.wrong.length} écarts ${JSON.stringify(r.wrong.slice(0, 5))}` : 'clic juste', `(${r.asked} points)`, src.length ? src.join(' ; ') : 'emprise et cercle égaux au code');
    // Jörmungand's spines: the game looks for them where they first stood (three.js keeps their sphere), a few are missed
    // The walking Branche: the page shows the box round it, the game leaves that box's empty corners out (input.ts nearParts)
    if (r.wrong.length > r.asked * ({ jormungandr: 0.06, branchemob: 0.15 }[t] ?? 0.02) || src.length) fail(t);
  }
  // Pieces ignored: the zone shown against what the game picks with those pieces marked noPick.
  for (const [t, piece] of [['trone', 'base'], ['grandconseil', 'nervures'], ['portetemporelle', 'float_porte'], ['discobole', 'spin_anneau']]) {
    on = `${t} sans ${piece}`;
    const known = await p.evaluate(async ([t, piece]) => {
      await reglage.show(t);
      const all = reglage.game.pieces;
      reglage.apply({ pieces: { ...all, [piece]: 1 } });
      return piece in all;
    }, [t, piece]);
    const r = await p.evaluate(spots);
    console.log(on, r.wrong.length ? `${r.wrong.length} écarts ${JSON.stringify(r.wrong.slice(0, 5))}` : 'juste', `(${r.asked} points)`);
    if (!known || r.wrong.length > r.asked * 0.02) fail(on, known ? '' : 'pièce inconnue');
    await p.evaluate(() => reglage.apply(reglage.game));
  }
  // Settings put into the game as appliquer.mjs does: the game then draws and picks exactly what was set.
  for (const t of ['reservepsy', 'trone', 'obelisque', 'modporte', 'caserne', 'supreme', 'druide', 'creature', 'chimere', 'behemoth', 'legionnaire', 'drakegeant', 'thor', 'gaia']) {
    on = `${t} réglé`;
    const r = await p.evaluate(async (t) => {
      await reglage.show(t);
      const { game: g, m } = reglage;
      const unit = m.click.shape !== 'modele';
      const ring = t === 'reservepsy' ? { x: 0.062, z: 0.062, r: 1.45, lift: 0.3 } : { x: g.cercle.x + 0.1, z: g.cercle.z - 0.2, r: g.cercle.r + 0.15, lift: g.cercle.lift + 0.1 };
      const gaps = Object.fromEntries(Object.keys(g.barres).filter((k) => k.length > 1).map((k, i) => [k, 3 + i]));
      const box = { x: m.pick.box.x + 0.1, y: m.pick.box.y + 0.1, w: m.pick.box.w + 1.5, h: m.pick.box.h + 1.5 };
      reglage.apply({ cercle: ring, barres: { ...gaps, x: 0.3, y: g.barres.y + 0.4, w: g.barres.w * 1.2 }, clic: unit ? box : { ...box, boite: 1 } });
      const { clic: c, cercle, barres } = reglage.edits[t];
      const e = 0.03;
      const [a, b] = [c.w / 2, c.h / 2];
      const spots = [[a - e, 0], [-a + e, 0], [0, b - e], [0, -b + e], [a + e, 0], [-a - e, 0], [0, b + e], [0, -b - e]].map(([x, y]) => [c.x + x, c.y + y]);
      const got = reglage.tried({ cercle, barres, clic: c }, spots);
      const off = [];
      // (a flyer sways 0.07 up and down)
      for (const k of ['x', 'z', 'r', 'lift']) if (Math.abs(got.ring[k] - ring[k]) > (k === 'lift' && m.air ? 0.08 : 0.001)) off.push(`cercle.${k} ${got.ring[k]} au lieu de ${ring[k]}`);
      for (const [id, w] of Object.entries(reglage.bars)) for (const k of ['x', 'y', 'w', 'h']) if (!(Math.abs(got.bars[id]?.rect[k] - w[k]) < 0.002)) off.push(`${id}.${k} ${got.bars[id]?.rect[k]} au lieu de ${w[k]}`);
      // out of the zone, only what the ray meets by itself (Thor's hammer)
      const apart = reglage.tried({ clic: { ...c, x: -12, w: 0.5, h: 0.5 } }, spots.slice(4)).picks;
      if (got.picks.join() !== [true, true, true, true, ...apart].join() || apart.filter(Boolean).length > 1) off.push(`clic ${got.picks} / ${apart}`);
      // pieces: the game with them set against the page's own preview of it
      let pieces = '';
      if (!unit && m.parts.length > 1) {
        reglage.apply(g);
        const some = { [m.parts[0].key]: 1 };
        reglage.apply({ pieces: some });
        const at = Array.from({ length: 80 }, (_, i) => [m.pick.box.x + (((i * 0.618) % 1) - 0.5) * m.pick.box.w, m.pick.box.y + (i / 80 - 0.5) * m.pick.box.h]);
        const page = at.map(([x, y]) => reglage.pickedAt(x, y));
        const now = reglage.tried({ pieces: some }, at).picks;
        const n = now.filter((v, i) => v !== page[i]).length;
        pieces = `, sans ${m.parts[0].key} ${page.filter(Boolean).length} points sur 80, ${n} écart`;
        if (n) off.push(`pièces ${n} écarts`);
      }
      reglage.apply(g);
      await reglage.show(t);
      if (JSON.stringify(reglage.game) !== JSON.stringify(g)) off.push('le modèle ne revient pas à ses valeurs');
      return { off, ring: got.ring, pieces };
    }, t);
    console.log(on, r.off.length ? r.off.join(' ; ') : 'juste', JSON.stringify(r.ring), r.pieces);
    if (r.off.length) fail(on);
  }
  // The same model shown five times measures the same.
  for (const t of ['trone', 'corbeau', 'behemoth', 'obelisque', 'drone', 'jormungandr', 'chimere', 'thor']) {
    const all = await p.evaluate(async (t) => {
      const out = new Set();
      for (let i = 0; i < 5; i++) await reglage.show('caserne'), await reglage.show(t), out.add(JSON.stringify(reglage.game));
      return [...out];
    }, t);
    if (all.length > 1) fail(t, 'mesures changeantes', all.slice(0, 2).join(' '));
  }

  on = 'export';
  const back = await p.evaluate(async () => {
    for (const t of ['modcuvegenetique', 'legionnaire', 'thor', 'trone', 'barge']) {
      await reglage.show(t);
      document.querySelector('#auto').click();
    }
    await reglage.show('caserne');
    const f = reglage.game.emprise;
    reglage.apply({ emprise: { ...f, size: f.size + 1 } });
    const before = JSON.stringify(reglage.edits);
    const text = JSON.stringify(reglage.exported());
    reglage.apply(reglage.game);
    reglage.take(text);
    const file = JSON.parse(text);
    return { same: JSON.stringify(reglage.edits) === before, n: Object.keys(file.modeles).length, adrien: file.modeles.caserne.reglages.emprise.aSoumettreAAdrien };
  });
  if (!back.same || back.n !== 6 || !back.adrien) fail('export', JSON.stringify(back));
  else console.log('Export repris : mêmes valeurs (6 modèles), emprise marquée pour Adrien');
  await p.reload();
  await p.waitForFunction(() => window.reglage?.m, null, { timeout: 60000 });
  const kept = await p.evaluate(() => Object.keys(reglage.edits).length);
  if (kept !== 6) fail('réglages perdus au rechargement', kept);
} finally {
  await browser.close();
  server.close();
}
console.log(bad ? `${bad} échec(s)` : 'Tout est juste.');
process.exit(bad ? 1 : 0);

/** In the page: the click zone shown for the model there, spot by spot over it and round it, against the game's own pick. */
function spots() {
  const { m, game, clicks, pickedAt } = reglage;
  const px = clicks.pick.canvas.getContext('2d').getImageData(0, 0, clicks.pick.canvas.width, clicks.pick.canvas.height);
  const solid = (x, y) => {
    const i = Math.floor(((x - m.pick.rect.x) / m.pick.rect.w + 0.5) * px.width);
    const j = Math.floor((0.5 - (y - m.pick.rect.y) / m.pick.rect.h) * px.height);
    // near an edge neither is sure: the picture's own pixels
    const v = [-2, 0, 2].flatMap((a) => [-2, 0, 2].map((b) => px.data[((j + b) * px.width + i + a) * 4 + 3] > 0));
    return v.every(Boolean) ? true : v.some(Boolean) ? null : false;
  };
  let asked = 0;
  const wrong = [];
  const z = clicks.click;
  for (let k = 0; k < 160; k++) {
    const [a, b] = [(Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 1.4];
    const [x, y] = m.click.shape === 'modele' ? [m.pick.box.x + a * m.pick.box.w, m.pick.box.y + b * m.pick.box.h] : [z.x + a * z.w, z.y + b * z.h];
    const s = solid(x, y);
    const inside = m.click.shape === 'modele' ? s : (m.click.shape === 'pieds' ? a * a + b * b < 0.25 : Math.abs(a) < 0.5 && Math.abs(b) < 0.5) || s;
    if (inside === null || (m.click.shape !== 'modele' && (Math.abs(Math.abs(a) - 0.5) < 0.01 || Math.abs(Math.abs(b) - 0.5) < 0.01 || Math.abs(a * a + b * b - 0.25) < 0.01))) continue;
    asked++;
    if (pickedAt(x, y) !== inside) wrong.push([+x.toFixed(2), +y.toFixed(2), s, inside]);
  }
  return { game, asked, wrong };
}

async function readSource() {
  const show = (f) => execFileSync('git', ['show', `origin/main:${f}`], { cwd: ROOT, maxBuffer: 1 << 26 }).toString();
  const tmp = mkdtempSync(join(tmpdir(), 'reglage-'));
  execFileSync('git', ['diff', '--quiet', 'origin/main', '--', 'src/data.ts'], { cwd: ROOT }); // read from the folder: it must be origin/main's
  const bundle = await rolldown({ input: join(ROOT, 'src/data.ts'), platform: 'node' });
  await bundle.write({ file: join(tmp, 'data.mjs'), format: 'esm', codeSplitting: false });
  const data = await import(join(tmp, 'data.mjs'));
  const units = show('src/render/units.ts');
  const read = (n) => units.match(new RegExp(`\\n(?:export )?const ${n}(?:: [^=]+)? = (.+);`))[1];
  const tables = new Function('LOOK_SCALE', `const Z_RING = ${read('Z_RING')}; return { ${['RING_RADIUS', 'RING_OFFSET', 'RING_LIFT', 'RING_AHEAD'].map((n) => `${n}: ${read(n)}`).join(', ')} };`)(data.LOOK_SCALE);
  // The small units' bars, from the folder's own overlay.ts.
  const bars = readFileSync(join(ROOT, 'src/render/overlay.ts'), 'utf8').match(/\nexport const SMALL_BAR: [^=]+ = (\{[^}]+\});/)[1];
  return { ...data, tables, small: new Function(`return ${bars}`)() };
}

/** What the source of origin/main says of a type, read apart from the page's code: footprint, ring, and the bars whose
 * place needs no model. The click zones are checked above, spot by spot, against the game's own pick. */
function expected(t, game) {
  const { DEFS, depthOf, tables, small } = SOURCE;
  const d = DEFS[t];
  const unit = d.kind === 'unit';
  const PPT = 1080 / 17;
  const facts = {
    emprise: unit ? { radius: d.radius } : { size: d.size, depth: depthOf(d) },
    cercle: {
      r: tables.RING_RADIUS[t] ?? (unit ? d.radius * 1.5 : ((d.size + depthOf(d)) / 4) * 1.1) /* a god: × GOD_DRAWN, 1 */,
      ...(tables.RING_OFFSET[t] ? { x: tables.RING_OFFSET[t][0], z: tables.RING_OFFSET[t][1] } : !d.moduleOf && !tables.RING_AHEAD[t] ? { x: 0, z: 0 } : {}),
      ...(!d.flies && !d.flying && !d.air ? { lift: tables.RING_LIFT[t] ?? (unit ? 0.12 : 0.3) } : {}),
    },
    barres: unit ? (small[t] ? { w: Math.max(26 / PPT, small[t][1]) } : {}) : { w: Math.max(30, 0.7 * Math.SQRT2 * d.size * PPT) / PPT },
  };
  const out = [];
  for (const [id, v] of Object.entries(facts)) for (const [k, n] of Object.entries(v)) if (!(Math.abs(game[id][k] - n) <= 0.002)) out.push(`${id}.${k} page ${game[id][k]} code ${n}`);
  return out;
}
