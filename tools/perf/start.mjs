#!/usr/bin/env node
/*
 * Banc de démarrage : une partie lancée en spectateur à la taille d'un iPhone, processeur ralenti dès le chargement,
 * la vraie boucle d'images laissée tourner. Mesure le chargement (prêt, jouable), les images lentes des premières
 * secondes et ce qui les a retenues (programmes compilés, préparation en fond). Muet.
 *
 *   node tools/perf/start.mjs --secondes 30 --cpu 4 --sortie avant.json
 *
 *   --carte sanctuaire-grand  --joueurs normal.dieux.0,normal.isdaris.1  --qualite moyenne  --taille 402x812
 *   --navigateur webkit       WebKit de playwright (plus proche de Safari ; pas de ralentissement du processeur)
 *   --url http://localhost:5173/   un serveur de dev déjà lancé
 *
 * Limite : Chrome ou WebKit sur Mac ne sont pas un iPhone ; les chiffres comparent un avant et un après.
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const opts = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  const next = process.argv[i + 1];
  opts[a.slice(2)] = next === undefined || next.startsWith('--') ? true : (i++, next);
}
const seconds = Number(opts.secondes ?? 30);
const cpu = Number(opts.cpu ?? 4);
const [W, H] = String(opts.taille ?? '402x812').split('x').map(Number);
const engine = opts.navigateur === 'webkit' ? 'webkit' : 'chromium';

function loadPlaywright() {
  const codex = join(homedir(), '.cache/codex-runtimes');
  const places = [process.env.FILM_PLAYWRIGHT, ROOT, ...(existsSync(codex) ? readdirSync(codex).map((d) => join(codex, d, 'dependencies/node/node_modules')) : [])].filter(Boolean);
  for (const where of places)
    for (const name of ['playwright', 'playwright-core']) {
      try {
        return createRequire(join(where, '/'))(name);
      } catch {}
    }
  throw new Error('playwright introuvable');
}
function browserOptions() {
  const cache = join(homedir(), 'Library/Caches/ms-playwright');
  if (engine === 'webkit') {
    const d = readdirSync(cache).filter((d) => /^webkit-\d+$/.test(d)).sort((a, b) => +b.split('-')[1] - +a.split('-')[1])[0];
    return d ? { executablePath: join(cache, d, 'pw_run.sh') } : {};
  }
  const found = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => +b.split('-')[1] - +a.split('-')[1]);
  for (const d of found) {
    const exe = join(cache, d, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium');
    if (existsSync(exe)) return { executablePath: exe };
  }
  return { channel: 'chrome' };
}
async function devServer() {
  if (opts.url) return { url: String(opts.url), stop() {} };
  if (opts.prod) return prodServer();
  const port = 5490 + Math.floor(Math.random() * 300);
  const vite = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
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
/** `--prod`: the game bundled as it is online (but with its dev hooks: --mode development), served by vite preview. */
async function prodServer() {
  const out = join(tmpdir(), `xcraft-start-bench-${process.pid}`);
  await new Promise((ok, ko) => {
    const b = spawn('npx', ['vite', 'build', '--mode', 'development', '--outDir', out, '--emptyOutDir'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'ignore'], env: { ...process.env, NODE_ENV: 'development' } });
    b.on('exit', (c) => (c ? ko(new Error(`vite build : ${c}`)) : ok()));
  });
  const port = 5490 + Math.floor(Math.random() * 300);
  const vite = spawn('npx', ['vite', 'preview', '--outDir', out, '--port', String(port), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  await new Promise((ok) => vite.stdout.on('data', (d) => (log += String(d).replace(/\x1b\[[0-9;]*m/g, '')).includes(`:${port}`) && ok()));
  return { url: `http://localhost:${port}/`, stop: () => vite.kill() };
}
function initScript() {
  window.WebSocket = class { addEventListener() {} removeEventListener() {} send() {} close() {} };
  const media = window.matchMedia.bind(window);
  window.matchMedia = (q) => (q === '(pointer: coarse)' ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : media(q));
  let s = 0x9e3779b9;
  crypto.getRandomValues = (a) => {
    for (let i = 0; i < a.length; i++) a[i] = s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x297a2d39) >>> 0;
    return a;
  };
  // Every shader made new for this run (a value no other run has): macOS keeps compiled Metal shaders between runs,
  // a second run of the same code compiled next to nothing and hid the stalls.
  const nonce = String(Date.now() % 1e8) + String(Math.floor(Math.random() * 1e6));
  for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext].filter(Boolean)) {
    const source = C.prototype.shaderSource;
    C.prototype.shaderSource = function (shader, src) {
      if (src.includes('gl_Position')) src = src.replace(/void\s+main\s*\(\s*\)\s*\{/, (m) => `${m} gl_PointSize = 1.${nonce};`);
      return source.call(this, shader, src);
    };
  }
  // The loading bar's value as it moves, to compare with the real work done.
  window.__bar = [];
  const t0 = performance.now();
  const poll = () => {
    const l = document.getElementById('loading');
    if (l) {
      const p = getComputedStyle(l).getPropertyValue('--p');
      const label = l.textContent?.trim().slice(0, 60);
      const last = window.__bar[window.__bar.length - 1];
      if (!last || last[1] !== p || last[2] !== label) window.__bar.push([Math.round(performance.now() - t0), p, label]);
    }
    if (!l || !l.classList.contains('done')) setTimeout(poll, 50);
  };
  addEventListener('DOMContentLoaded', poll);
}

const pw = loadPlaywright();
const server = await devServer();
const args = engine === 'chromium' ? ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio', '--disable-gpu-shader-disk-cache', '--autoplay-policy=user-gesture-required'] : [];
const browser = await pw[engine].launch({ ...browserOptions(), args });
try {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true, isMobile: engine === 'chromium' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (opts.journal) page.on('console', (m) => console.log('page:', m.text()));
  await page.addInitScript(initScript);
  const cdp = engine === 'chromium' ? await ctx.newCDPSession(page) : null;
  if (cdp && cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  // `--profil-chargement`: the loading itself profiled, from the page's start to the match's first frame.
  const loadProfile = cdp && opts['profil-chargement'];
  if (loadProfile) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
    await cdp.send('Profiler.start');
  }
  const q = new URLSearchParams({ spectate: '', p: String(opts.joueurs ?? 'normal.dieux.0,normal.isdaris.1'), map: String(opts.carte ?? 'sanctuaire-grand'), nostats: '', perf: 'rec', quality: String(opts.qualite ?? 'moyenne') });
  for (const k of opts.params && opts.params !== true ? String(opts.params).split(',') : []) q.set(k, '');
  await page.goto(`${server.url}?${q}`.replace(/=(&|$)/g, '$1'));
  await page.waitForFunction(() => window.xcraft?.rec && document.getElementById('loading')?.classList.contains('done') !== false, null, { timeout: 300000 });
  if (loadProfile) {
    const { profile: p } = await cdp.send('Profiler.stop');
    const self = new Map();
    p.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + p.timeDeltas[i]));
    const parent = new Map();
    for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n);
    // Time by function of the game nearest in the stack (three's own work counted to whoever called it).
    const ours = new Map(), flat = new Map();
    for (const n of p.nodes) {
      const k0 = `${n.callFrame.functionName || '(anonyme)'} ${n.callFrame.url.split('/').slice(-1)[0].split('?')[0]}:${n.callFrame.lineNumber + 1}`;
      flat.set(k0, (flat.get(k0) ?? 0) + (self.get(n.id) ?? 0));
      let a = n;
      while (a && !a.callFrame.url.includes('/src/')) a = parent.get(a.id);
      const k = a ? `${a.callFrame.functionName || '(anonyme)'} ${a.callFrame.url.split('/').slice(-1)[0].split('?')[0]}:${a.callFrame.lineNumber + 1}` : '(hors du jeu)';
      ours.set(k, (ours.get(k) ?? 0) + (self.get(n.id) ?? 0));
    }
    console.log('--- chargement, par fonction ---\n' + [...flat].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, us]) => `${(us / 1000).toFixed(0)} ms ${k}`).join('\n'));
    console.log('--- chargement, par fonction du jeu ---\n' + [...ours].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, us]) => `${(us / 1000).toFixed(0)} ms ${k}`).join('\n'));
  }
  if (cdp && opts.profil) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
  }
  await page.waitForTimeout(seconds * 1000);
  let profile = null;
  if (cdp && opts.profil) {
    const { profile: p } = await cdp.send('Profiler.stop');
    const self = new Map();
    p.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + p.timeDeltas[i]));
    const by = new Map();
    for (const n of p.nodes) {
      const k = `${n.callFrame.functionName || '(anonyme)'} ${n.callFrame.url.split('/').slice(-1)[0].split('?')[0]}:${n.callFrame.lineNumber + 1}`;
      by.set(k, (by.get(k) ?? 0) + (self.get(n.id) ?? 0));
    }
    profile = [...by].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, us]) => `${(us / 1000).toFixed(0)} ms ${k}`);
    console.log(profile.join('\n'));
  }
  // What the scene holds, by kind: triangles drawn in the picture and in the shadow map (what is shown, at the end).
  const census = await page.evaluate(() => {
    const X = window.xcraft, by = {};
    const add = (k, field, n) => ((by[k] ??= { meshes: 0, tri: 0, shadowTri: 0 })[field] += n);
    X.scene.traverseVisible((o) => {
      if (!o.isMesh && !o.isInstancedMesh) return;
      const g = o.geometry;
      const n = ((g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3) * (o.isInstancedMesh ? o.count : g.instanceCount ?? 1);
      let a = o, id = null;
      while (a && id === null) { id = a.userData?.id ?? null; a = a.parent; }
      const ent = id !== null ? X.world.entities.get(id) : null;
      const k = ent ? `${ent.def.kind}:${ent.type}` : (o.name || o.material?.name || o.geometry?.type || '?').slice(0, 30);
      add(k, 'meshes', 1);
      add(k, 'tri', Math.round(n));
      if (o.castShadow) add(k, 'shadowTri', Math.round(n));
    });
    return Object.entries(by).sort((a, b) => b[1].tri + b[1].shadowTri - a[1].tri - a[1].shadowTri).slice(0, 40);
  });
  const report = JSON.parse(await page.evaluate(() => window.xcraft.rec.report({})));
  const extra = await page.evaluate(() => ({ lw: window.__lw ?? [], bar: window.__bar ?? [], keys: window.xcraft.renderer.info.programs.map((p) => [p.name, p.cacheKey.length > 600 ? p.cacheKey.slice(0, 300) + '…' + p.cacheKey.slice(-300) : p.cacheKey]) }));
  const worst = report.worst.filter((w) => w.gap > 100).map((w) => `${w.t}s ${w.gap}ms work ${w.work} tail ${w.tail ?? '-'} ${w.programs ?? ''}`);
  console.log(`chargement : ${JSON.stringify(report.load)} | programmes au fil du temps : ${report.course.map((c) => `${c[0]}s:${c[6]}`).join(' ')}`);
  console.log(`écarts : p50 ${report.gap.p50} p90 ${report.gap.p90} p99 ${report.gap.p99} max ${report.gap.max} | hist ${JSON.stringify(report.hist)}`);
  console.log(`programmes ${report.memory.programs}, textures ${report.memory.textures}, appels ${report.draw.calls}/${report.draw.maxCalls}`);
  console.log('images > 100 ms :\n  ' + worst.join('\n  '));
  if (errors.length) console.log('erreurs :', errors.slice(0, 5));
  if (opts.sortie && opts.sortie !== true) writeFileSync(resolve(String(opts.sortie)), JSON.stringify({ engine, cpu, seconds, report, census, ...extra, errors }, null, 1));
} finally {
  await browser.close();
  server.stop();
}
