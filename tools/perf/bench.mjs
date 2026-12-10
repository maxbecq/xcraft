#!/usr/bin/env node
/*
 * Banc de performance : la même partie, rejouée à l'identique, à la taille d'un iPhone, avec un processeur ralenti.
 * Muet. Mesure, tous les 2 000 ticks : le temps de travail d'une image, ce que le moteur de rendu garde en mémoire
 * (géométries, textures, programmes), le tas JavaScript après ramasse-miettes, les objets de la scène, les nœuds du
 * DOM, les appels de dessin et les triangles.
 *
 *   node tools/perf/bench.mjs --scenario longue --minutes 40 --sortie avant.json
 *   node tools/perf/bench.mjs --scenario armee --cpu 4 --profil --sortie armee.json
 *
 *   --scenario longue   quatre IA sur Carrefour, en spectateur, la caméra sur les combats (défaut)
 *   --scenario armee    deux armées de --unites (150) unités chacune, renforcées tant que le banc tourne
 *   --minutes 40        durée de jeu (longue : 40 ; armee : 3)
 *   --cpu 4             ralentissement du processeur (Chrome, 1 = aucun ; défaut 4, un téléphone)
 *   --qualite moyenne   qualité graphique (défaut : celle d'un téléphone, moyenne)
 *   --taille 844x390    fenêtre en pixels CSS (défaut : un iPhone couché), densité 3
 *   --vitesse 8         ticks joués par image, en multiple de la vitesse normale (longue : 8 ; armee : 1)
 *   --capture f.png     l'image de la fin du banc
 *   --joueurs normal.isdaris.0,normal.z.1   les camps de la partie longue
 *   --carte sanctuaire  sa carte
 *   --params ink,xray   des paramètres d'adresse en plus (ici : l'encre et les silhouettes gardées sur téléphone)
 *   --profil            profil échantillonné du processeur (les 40 fonctions les plus coûteuses)
 *   --essai clé=valeur  posé dans localStorage avant le chargement (plusieurs : « a=1;b=2 »)
 *   --demi Infinity     seuil de la demi-cadence des squelettes (units.halfAt ; Infinity : coupée, l'« avant »)
 *   --url http://localhost:5173/   un serveur de dev déjà lancé (sinon le banc lance vite, puis l'arrête)
 *
 * Le hasard de la page est figé (la graine des IA vient de crypto.getRandomValues) : deux passages jouent la même
 * partie, à condition que le code de la simulation et des IA soit le même.
 * Limite : le temps du processeur graphique n'est pas attendu, et Chrome n'est pas Safari : les chiffres comparent
 * un avant et un après, ils ne disent pas ce qu'un iPhone affiche.
 * Il faut playwright et un Chromium, trouvés comme par tools/film/film.mjs (rien n'est téléchargé).
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const opts = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith('--')) throw new Error(`argument inconnu : ${a}`);
  const next = process.argv[i + 1];
  opts[a.slice(2)] = next === undefined || next.startsWith('--') ? true : (i++, next);
}
const scenario = opts.scenario ?? 'longue';
const army = scenario === 'armee';
const minutes = Number(opts.minutes ?? (army ? 3 : 40));
const cpu = Number(opts.cpu ?? 4);
const speed = Number(opts.vitesse ?? (army ? 1 : 8));
const [W, H] = String(opts.taille ?? '844x390').split('x').map(Number);
const t0 = Date.now();
const lap = () => ((Date.now() - t0) / 1000).toFixed(0) + ' s';

function loadPlaywright() {
  const codex = join(homedir(), '.cache/codex-runtimes');
  const places = [process.env.FILM_PLAYWRIGHT, ROOT, ...(existsSync(codex) ? readdirSync(codex).map((d) => join(codex, d, 'dependencies/node/node_modules')) : [])].filter(Boolean);
  for (const where of places)
    for (const name of ['playwright', 'playwright-core']) {
      try {
        return createRequire(join(where, '/'))(name);
      } catch {}
    }
  throw new Error(`Ni playwright ni playwright-core trouvés (${places.join(', ')}). FILM_PLAYWRIGHT=<node_modules> pour en indiquer un.`);
}
function browserOptions() {
  if (process.env.FILM_CHROMIUM) return { executablePath: process.env.FILM_CHROMIUM };
  const cache = join(homedir(), 'Library/Caches/ms-playwright');
  const found = existsSync(cache) ? readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => +b.split('-')[1] - +a.split('-')[1]) : [];
  for (const d of found) {
    const exe = join(cache, d, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium');
    if (existsSync(exe)) return { executablePath: exe };
  }
  return { channel: 'chrome' };
}
async function devServer() {
  if (opts.url) return { url: String(opts.url), stop() {} };
  const port = 5190 + Math.floor(Math.random() * 300);
  const vite = spawn(join(ROOT, 'node_modules/.bin/vite'), ['--port', String(port), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  vite.stderr.on('data', (d) => (log += d));
  const url = await new Promise((ok, ko) => {
    const timer = setTimeout(() => ko(new Error('vite ne démarre pas :\n' + log)), 30000);
    vite.stdout.on('data', (d) => {
      log += d;
      const m = log.match(/Local:\s+(http\S+)/);
      if (m) (clearTimeout(timer), ok(m[1].replace(/\x1b\[[0-9;]*m/g, '')));
    });
    vite.on('exit', (c) => ko(new Error(`vite s'est arrêté (${c}) :\n${log}`)));
  });
  return { url, stop: () => vite.kill() };
}

// Avant tout script de la page : un hasard figé (la graine des IA), et les essais.
function initScript({ essai }) {
  for (const [k, v] of essai) localStorage.setItem(k, v);
  // Le serveur de dev recharge la page quand un fichier change : pas pendant une mesure.
  window.WebSocket = class { addEventListener() {} removeEventListener() {} send() {} close() {} };
  // Un téléphone : le jeu le reconnaît à son pointeur (le Chromium du banc ne le dit pas de lui-même).
  const media = window.matchMedia.bind(window);
  window.matchMedia = (q) => (q === '(pointer: coarse)' ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : media(q));
  let s = 0x9e3779b9;
  crypto.getRandomValues = (a) => {
    for (let i = 0; i < a.length; i++) a[i] = s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x297a2d39) >>> 0;
    return a;
  };
}

// Dans la page : joue jusqu'au tick donné, par tranches, et rend ce qu'il a mesuré de la tranche.
async function slice({ until, dt, army, units }) {
  const X = window.xcraft, w = X.world;
  const S = (window.__bench ??= { cam: { x: X.rig.target.x, z: X.rig.target.z }, frames: 0 });
  X.renderer.setAnimationLoop(null);
  const ms = [];
  let calls = 0, triangles = 0, maxCalls = 0;
  const compiled = [];
  let freed = 0;
  const FP = 1024;
  const mid = [w.map.width / 2, w.map.height / 2];
  const count = (o) => { let n = 0; o.traverse(() => n++); return n; };
  while (w.tick < until && (army || w.winner === null)) {
    if (army && w.tick % 20 === 0) {
      // Deux armées face à face au milieu de la carte, renforcées dès qu'elles fondent : le combat ne s'arrête pas.
      for (const owner of [0, 1]) {
        let have = 0;
        for (const e of w.entities.values()) if (e.owner === owner && e.def.kind === 'unit' && !e.def.worker) have++;
        for (let i = have; i < units; i++) {
          const t = S.kinds?.[owner]?.[i % S.kinds[owner].length];
          if (!t) break;
          w.spawn(t, owner, Math.round((mid[0] + (owner ? 7 : -7) + (i % 12) * 0.6 * (owner ? 1 : -1)) * FP), Math.round((mid[1] - 8 + ((i * 7) % 16)) * FP));
        }
      }
    }
    const c = S.cam;
    if (army) [c.tx, c.tz] = mid;
    else {
      let sx = 0, sy = 0, n = 0;
      for (const sh of w.shots) { sx += sh.x2; sy += sh.y2; n++; }
      if (n) { c.tx = sx / n / FP; c.tz = sy / n / FP; }
    }
    if (c.tx !== undefined) { c.x += (c.tx - c.x) * 0.05; c.z += (c.tz - c.z) * 0.05; X.rig.lookAt(c.x, c.z); }
    const a = performance.now();
    X.frame(dt);
    ms.push(performance.now() - a);
    // Les programmes compilés en pleine partie (chacun retient une image), et ceux rendus : un programme rendu puis
    // redemandé se recompile.
    const now = new Set(X.renderer.info.programs);
    const made = [...now].filter((p) => !S.programs?.has(p));
    if (S.programs && made.length) compiled.push({ tick: w.tick, ms: Math.round(ms[ms.length - 1]), names: made.map((p) => `${p.name || '?'}${/materialise|laser|ball|mist|godlight/.exec(p.cacheKey)?.[0] ? '+' + /materialise|laser|ball|mist|godlight/.exec(p.cacheKey)[0] : ''}`) });
    if (S.programs) for (const p of S.programs) if (!now.has(p)) freed++;
    S.programs = now;
    const r = X.renderer.info.render;
    calls += r.calls; triangles += r.triangles; maxCalls = Math.max(maxCalls, r.calls);
    if (++S.frames % 40 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  window.gc?.();
  const s = [...ms].sort((a, b) => a - b), q = (p) => +(s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0).toFixed(1);
  const mem = X.renderer.info.memory;
  // Les textures des deux scènes, comptées une fois chacune (Mo sur le processeur graphique, mipmaps compris).
  const seen = new Set();
  let texMb = 0;
  for (const root of [X.scene, X.fxScene]) root.traverse((o) => {
    for (const m of [o.material].flat()) if (m) for (const v of Object.values(m)) if (v?.isTexture && !seen.has(v) && v.image?.width) {
      seen.add(v);
      texMb += (v.image.width * v.image.height * 4 * (v.generateMipmaps ? 4 / 3 : 1)) / 1048576;
    }
  });
  const big = [...seen].map((v) => [Math.round((v.image.width * v.image.height * 4 * (v.generateMipmaps ? 4 / 3 : 1)) / 104857.6) / 10, `${v.image.width}x${v.image.height} ${v.name || v.image.src?.split('/').slice(-1)[0]?.slice(0, 40) || v.image.constructor?.name}`]).sort((a, b) => b[0] - a[0]).slice(0, 30);
  const sizes = {};
  // Tableaux et tables des objets du jeu : ce qui grossit se voit d'une tranche à l'autre.
  for (const [name, o] of Object.entries({ world: w, effects: X.effects, units: X.units, hud: X.hud, input: X.input, rec: X.rec }))
    for (const k of Object.keys(o ?? {})) {
      const v = o[k];
      const n = Array.isArray(v) ? v.length : v instanceof Map || v instanceof Set ? v.size : -1;
      if (n >= 50) sizes[`${name}.${k}`] = n;
    }
  return {
    tick: w.tick, winner: w.winner, frames: ms.length, entities: w.entities.size,
    ms: { avg: +(ms.reduce((a, v) => a + v, 0) / Math.max(1, ms.length)).toFixed(2), p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1), over33: ms.filter((v) => v > 33.3).length, over100: ms.filter((v) => v > 100).length },
    calls: Math.round(calls / Math.max(1, ms.length)), maxCalls, triangles: Math.round(triangles / Math.max(1, ms.length)),
    geometries: mem.geometries, textures: mem.textures, texMb: Math.round(texMb), programs: X.renderer.info.programs?.length ?? 0,
    heapMb: +((performance.memory?.usedJSHeapSize ?? 0) / 1048576).toFixed(1),
    scene: count(X.scene) + count(X.fxScene), dom: document.getElementsByTagName('*').length, particles: X.effects?.live ?? 0,
    sizes, big, compiled, freed,
  };
}

const pw = loadPlaywright();
const server = await devServer();
const browser = await pw.chromium.launch({ ...browserOptions(), args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio', '--disable-gpu-shader-disk-cache', '--autoplay-policy=user-gesture-required', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
try {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('framenavigated', (f) => f === page.mainFrame() && console.log(`[${lap()}] page chargée : ${f.url().slice(0, 120)}`));
  if (opts.journal) page.on('console', (m) => console.log('page:', m.text()));
  await page.addInitScript(initScript, { essai: opts.essai && opts.essai !== true ? String(opts.essai).split(';').map((kv) => kv.split('=')) : [] });
  const q = army
    ? new URLSearchParams({ play: '', camp: 'humains', adversaire: 'isdaris', map: 'carrefour', ai: 'you', nostats: '', perf: 'rec', quality: String(opts.qualite ?? 'moyenne') })
    : new URLSearchParams({ spectate: '', p: String(opts.joueurs ?? 'normal.humains.0,normal.isdaris.1,normal.z.2,normal.dieux.3'), map: String(opts.carte ?? 'carrefour'), speed: String(speed), nostats: '', perf: 'rec', quality: String(opts.qualite ?? 'moyenne') });
  for (const k of opts.params && opts.params !== true ? String(opts.params).split(',') : []) q.set(k, '');
  await page.goto(`${server.url}?${q}`.replace(/=(&|$)/g, '$1'));
  await page.waitForFunction(() => window.xcraft?.frame && (!document.getElementById('loading') || document.getElementById('loading').classList.contains('done')), null, { timeout: 240000 });
  const cdp = await ctx.newCDPSession(page);
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  if (opts.demi !== undefined) await page.evaluate((n) => (window.xcraft.units.halfAt = Number(n)), opts.demi);
  if (army) await page.evaluate(() => (window.__bench = { cam: { x: 0, z: 0 }, frames: 0, kinds: [['auxiliaire', 'legionnaire', 'phalangiste'], ['creature', 'archer', 'druide']] }, (window.__bench.cam = { x: window.xcraft.rig.target.x, z: window.xcraft.rig.target.z })));
  console.log(`[${lap()}] chargé (${scenario}, ${W}x${H}, cpu ÷${cpu}, vitesse ×${speed})`);
  if (opts.profil) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
    await cdp.send('Profiler.start');
  }
  const end = minutes * 60 * 20;
  const step = army ? 600 : 2000;
  const samples = [];
  for (let until = step; until <= end; until += step) {
    const s = await page.evaluate(slice, { until, dt: (speed / 20) * (army ? 1 / 3 : 1 / 6), army, units: Number(opts.unites ?? 150) });
    samples.push(s);
    console.log(`[${lap()}] tick ${s.tick} ent ${s.entities} | image ${s.ms.avg} ms p95 ${s.ms.p95} max ${s.ms.max} | appels ${s.calls} tri ${s.triangles} | géo ${s.geometries} tex ${s.textures} (${s.texMb} Mo) prog ${s.programs} | tas ${s.heapMb} Mo | scène ${s.scene} dom ${s.dom}`);
    const made = s.compiled.reduce((n, c) => n + c.names.length, 0);
    if (made || s.freed) console.log(`    programmes compilés en jeu : ${made} (rendus : ${s.freed}) ; pires images : ${[...s.compiled].sort((x, y) => y.ms - x.ms).slice(0, 4).map((c) => `${c.ms} ms tick ${c.tick} ${c.names.slice(0, 6).join(',')}`).join(' | ')}`);
    if (s.tick < until) break; // la partie est finie
  }
  let profile = null;
  if (opts.profil) {
    const { profile: p } = await cdp.send('Profiler.stop');
    const self = new Map();
    p.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + p.timeDeltas[i]));
    const by = new Map();
    for (const n of p.nodes) {
      const k = `${n.callFrame.functionName || '(anonyme)'} ${n.callFrame.url.split('/').slice(-1)[0].split('?')[0]}:${n.callFrame.lineNumber + 1}`;
      by.set(k, (by.get(k) ?? 0) + (self.get(n.id) ?? 0));
    }
    const all = [...by.values()].reduce((a, v) => a + v, 0);
    profile = [...by].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, us]) => `${((100 * us) / all).toFixed(1)} % ${k}`);
    console.log(profile.join('\n'));
    // Le même temps, rendu à la fonction du jeu la plus proche dans la pile (le temps passé dans three compté à qui l'appelle).
    const parent = new Map();
    for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n);
    const byId = new Map(p.nodes.map((n) => [n.id, n]));
    const ours = new Map();
    for (const n of p.nodes) {
      let a = n;
      while (a && !a.callFrame.url.includes('/src/')) a = parent.get(a.id);
      const k = a ? `${a.callFrame.functionName || '(anonyme)'} ${a.callFrame.url.split('/').slice(-1)[0].split('?')[0]}:${a.callFrame.lineNumber + 1}` : '(hors du jeu)';
      ours.set(k, (ours.get(k) ?? 0) + (self.get(n.id) ?? 0));
    }
    void byId;
    const mine = [...ours].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, us]) => `${((100 * us) / all).toFixed(1)} % ${k}`);
    console.log('--- par fonction du jeu, three compris ---\n' + mine.join('\n'));
    profile = { self: profile, mine };
  }
  if (opts.capture && opts.capture !== true) await page.screenshot({ path: resolve(String(opts.capture).replace(/^~/, homedir())) });
  const report = JSON.parse(await page.evaluate(() => window.xcraft.rec.report({})));
  const out = { scenario, minutes, cpu, speed, size: [W, H], samples, steps: report.steps, draw: report.draw, memory: report.memory, worst: [...report.worst].sort((a, b) => b.gap - a.gap).slice(0, 25), profile, errors };
  console.log('étapes (ms par image, moyenne / pire) :', Object.entries(report.steps).map(([k, v]) => `${k} ${v.avg}/${v.max}`).join(', '));
  if (errors.length) console.log('erreurs de la page :', errors.slice(0, 5));
  if (opts.sortie && opts.sortie !== true) writeFileSync(resolve(String(opts.sortie).replace(/^~/, homedir())), JSON.stringify(out, null, 1));
} finally {
  await browser.close();
  server.stop();
}
