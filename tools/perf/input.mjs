#!/usr/bin/env node
/**
 * Banc de réactivité : le temps entre un tap (ou un clic) et l'image qui en montre l'effet, dans une vraie partie
 * jouée (la vraie boucle d'images, pas des images pas à pas), au format d'un téléphone, le processeur ralenti.
 *
 *   node tools/perf/input.mjs [--url http://localhost:5173/xcraft/] [--cpu 4] [--tours 12] [--taille 402x812]
 *        [--souris] [--armee 80] [--secondes 25] [--sortie f.json]
 *
 * À chaque tour : un tap sur un de nos ouvriers (sélection), un tap au sol (ordre), un tap sur un bouton du panneau
 * (commande), et, avec --souris, un clic gauche, un clic droit et une touche. Pour chacun, l'Event Timing API du
 * navigateur : l'attente avant le gestionnaire, son temps, et la durée jusqu'à l'image peinte après lui (ce que voit
 * le joueur, à 8 ms près). `--armee N` fait combattre N unités de chaque camp au milieu pendant les taps (le pire cas).
 * Les parties sont muettes. Playwright et Chromium trouvés comme par bench.mjs (rien n'est téléchargé).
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
const cpu = Number(opts.cpu ?? 4);
const rounds = Number(opts.tours ?? 12);
const mouse = !!opts.souris;
const [W, H] = String(opts.taille ?? (mouse ? '1280x800' : '402x812')).split('x').map(Number);

function loadPlaywright() {
  const codex = join(homedir(), '.cache/codex-runtimes');
  const places = [process.env.FILM_PLAYWRIGHT, ROOT, ...(existsSync(codex) ? readdirSync(codex).map((d) => join(codex, d, 'dependencies/node/node_modules')) : [])].filter(Boolean);
  for (const where of places)
    for (const name of ['playwright', 'playwright-core']) {
      try {
        return createRequire(join(where, '/'))(name);
      } catch {}
    }
  throw new Error(`Ni playwright ni playwright-core trouvés (${places.join(', ')}).`);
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
  const vite = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  vite.stderr.on('data', (d) => (log += d));
  const url = await new Promise((ok, ko) => {
    const timer = setTimeout(() => ko(new Error('vite ne démarre pas :\n' + log)), 60000);
    vite.stdout.on('data', (d) => {
      log += d;
      const m = log.replace(/\x1b\[[0-9;]*m/g, '').match(/Local:\s+(http\S+)/);
      if (m) (clearTimeout(timer), ok(m[1]));
    });
  });
  return { url, stop: () => vite.kill() };
}

// Avant tout script de la page : pas de rechargement par le serveur de dev, un hasard figé, un téléphone reconnu, et
// les mesures d'événements gardées dès le début.
function initScript({ touch }) {
  window.WebSocket = class { addEventListener() {} removeEventListener() {} send() {} close() {} };
  if (touch) {
    const media = window.matchMedia.bind(window);
    window.matchMedia = (q) => (q === '(pointer: coarse)' ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : media(q));
  }
  let s = 0x9e3779b9;
  crypto.getRandomValues = (a) => {
    for (let i = 0; i < a.length; i++) a[i] = s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x297a2d39) >>> 0;
    return a;
  };
  window.__events = [];
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) window.__events.push({ name: e.name, start: e.startTime, wait: e.processingStart - e.startTime, handler: e.processingEnd - e.processingStart, duration: e.duration, label: window.__label });
  }).observe({ type: 'event', durationThreshold: 16, buffered: true });
  // Les images longues (plus de 50 ms) et les scripts qui les ont faites.
  window.__loaf = [];
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) window.__loaf.push({ start: e.startTime, duration: e.duration, blocking: e.blockingDuration, render: e.renderStart ? e.startTime + e.duration - e.renderStart : 0, label: window.__label, scripts: e.scripts.map((s) => ({ what: `${s.invoker} ${s.sourceFunctionName} ${String(s.sourceURL).split('/').pop().split('?')[0]}:${s.sourceCharPosition}`, ms: Math.round(s.duration), forced: Math.round(s.forcedStyleAndLayoutDuration) })) });
  }).observe({ type: 'long-animation-frame', buffered: true });
}

const pw = loadPlaywright();
const server = await devServer();
const browser = await pw.chromium.launch({ ...browserOptions(), args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=user-gesture-required'] });
const out = {};
try {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: mouse ? 2 : 3, hasTouch: !mouse, isMobile: !mouse });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(initScript, { touch: !mouse });
  const q = new URLSearchParams({ play: '', camp: 'humains', adversaire: 'isdaris', map: String(opts.carte ?? 'carrefour'), ai: 'you', nostats: '', quality: String(opts.qualite ?? (mouse ? 'haute' : 'moyenne')) });
  await page.goto(`${server.url}?${q}`.replace(/=(&|$)/g, '$1'));
  await page.waitForFunction(() => window.xcraft?.frame && (!document.getElementById('loading') || document.getElementById('loading').classList.contains('done')), null, { timeout: 240000 });
  const cdp = await ctx.newCDPSession(page);
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  const army = Number(opts.armee ?? 0);
  // Deux armées au milieu (renforcées en continu) et la vue dessus ; nos ouvriers amenés dans le champ.
  await page.evaluate((army) => {
    const X = window.xcraft, w = X.world, FP = 1024;
    const mid = [w.map.width / 2, w.map.height / 2];
    const kinds = [['auxiliaire', 'legionnaire', 'phalangiste'], ['creature', 'archer', 'druide']];
    const fill = () => {
      for (const owner of [0, 1]) {
        let have = 0;
        for (const e of w.entities.values()) if (e.owner === owner && e.def.kind === 'unit' && !e.def.worker) have++;
        for (let i = have; i < army; i++) w.spawn(kinds[owner][i % 3], owner, Math.round((mid[0] + (owner ? 6 : -6) + (i % 10) * 0.6 * (owner ? 1 : -1)) * FP), Math.round((mid[1] - 6 + ((i * 7) % 12)) * FP));
      }
    };
    if (army) {
      fill();
      setInterval(fill, 1000);
      X.rig.lookAt(mid[0], mid[1]);
      for (const e of w.entities.values()) if (e.owner === 0 && e.def.kind === 'unit' && e.def.worker) { e.x = e.px = Math.round((mid[0] - 2) * FP); e.y = e.py = Math.round((mid[1] + 4) * FP); }
    }
  }, army);
  await page.waitForTimeout(Number(opts.secondes ?? 8) * 1000);
  // Un point de l'écran (px CSS) sur une chose de la partie.
  const onScreen = (pick) => page.evaluate((pick) => {
    const X = window.xcraft, w = X.world, FP = 1024, cam = X.rig.camera;
    const all = [...w.entities.values()].filter((e) => e.owner === 0 && e.def.kind === 'unit' && (pick === 'worker' ? e.def.worker : true));
    const P = cam.position.clone();
    for (const e of all) {
      P.set(e.x / FP, 0.4, e.y / FP).project(cam);
      const [x, y] = [((P.x + 1) / 2) * innerWidth, ((1 - P.y) / 2) * innerHeight];
      if (x > 40 && x < innerWidth - 40 && y > 80 && y < innerHeight * 0.7) return [x, y, e.id];
    }
    return null;
  }, pick);
  const label = (l) => (count(l), page.evaluate((l) => (window.__label = l), l));
  const settle = () => page.waitForTimeout(350);
  // --profil : le temps passé sous les gestionnaires d'entrée du jeu (fonctions nommées par --sous), par fonction.
  if (opts.profil) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
  }
  const tries = {};
  const count = (l) => (tries[l] = (tries[l] ?? 0) + 1);
  for (let r = 0; r < rounds; r++) {
    let worker = (await onScreen('worker')) ?? (await onScreen('any'));
    if (!worker) {
      // Nos unités sorties du champ (le combat se déplace) : la vue sur l'une d'elles.
      await page.evaluate(() => { const X = window.xcraft; const u = [...X.world.entities.values()].find((e) => e.owner === 0 && e.def.kind === 'unit'); if (u) X.rig.lookAt(u.x / 1024, u.y / 1024); });
      await settle();
      worker = await onScreen('any');
    }
    if (!worker) { console.log('aucune de nos unités à l’écran'); break; }
    await label('sélection');
    if (mouse) await page.mouse.click(worker[0], worker[1]);
    else await page.touchscreen.tap(worker[0], worker[1]);
    await settle();
    const [gx, gy] = [worker[0] + 60 * (r % 2 ? 1 : -1), worker[1] + 40];
    await label('ordre');
    if (mouse) await page.mouse.click(gx, gy, { button: 'right' });
    else await page.touchscreen.tap(gx, gy);
    await settle();
    const button = await page.evaluate(() => {
      const b = [...document.querySelectorAll('.cmd')].find((b) => b.offsetParent && !b.classList.contains('off') && !b.disabled && /stop|arr[eê]t|tenir|hold/i.test(b.title || b.dataset.k || b.textContent));
      const r = b?.getBoundingClientRect();
      return r ? [r.x + r.width / 2, r.y + r.height / 2] : null;
    });
    if (button) {
      await label('bouton');
      if (mouse) await page.mouse.click(button[0], button[1]);
      else await page.touchscreen.tap(button[0], button[1]);
      await settle();
    }
    if (mouse) {
      await label('touche');
      await page.keyboard.press('s');
      await settle();
    }
    await label('rien');
    await page.mouse.move(worker[0] + 5, worker[1] + 5);
    await settle();
  }
  const events = await page.evaluate(() => window.__events);
  const frames = await page.evaluate(() => new Promise((ok) => { const t = []; let last = performance.now(); const f = (now) => { t.push(now - last); last = now; if (t.length < 120) requestAnimationFrame(f); else ok(t); }; requestAnimationFrame(f); }));
  const by = {};
  for (const e of events) if (e.label && e.label !== 'rien' && /^(pointerdown|pointerup|keydown|click)$/.test(e.name)) (by[e.label] ??= []).push(e);
  const pct = (a, p) => (a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : null);
  console.log(`cpu ÷${cpu}, ${W}x${H}, ${mouse ? 'souris' : 'tactile'}${army ? `, armées ${army}+${army}` : ''}, ${rounds} tours`);
  // Par geste et par sorte d'événement (le jeu répond au pointerdown ou au pointerup, pas aux souris simulées d'un
  // tap) ; une entrée manquante a duré moins de 16 ms (le seuil de l'API), comptée comme 16.
  for (const [k, list] of Object.entries(by)) {
    out[k] = {};
    for (const name of [...new Set(list.map((e) => e.name))].sort()) {
      const g = list.filter((e) => e.name === name);
      const d = [...g.map((e) => e.duration), ...Array(Math.max(0, tries[k] - g.length)).fill(16)];
      const h = g.map((e) => e.handler), wt = g.map((e) => e.wait);
      out[k][name] = { n: g.length, p50: pct(d, 0.5), p90: pct(d, 0.9), max: Math.max(...d), handlerMax: +Math.max(...h).toFixed(1), waitP50: +pct(wt, 0.5).toFixed(1) };
      const o = out[k][name];
      console.log(`  ${k.padEnd(10)} ${name.padEnd(12)} ${o.n}/${tries[k]} > 16 ms | durée p50 ${o.p50} p90 ${o.p90} max ${o.max} ms | gestionnaire max ${o.handlerMax} | attente p50 ${o.waitP50}`);
    }
  }
  if (opts.profil) {
    const { profile: p } = await cdp.send('Profiler.stop');
    const under = new RegExp(opts.sous && opts.sous !== true ? String(opts.sous) : '^(tap|touchUp|orderAt|pick)$');
    const parent = new Map();
    for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n);
    const byId = new Map(p.nodes.map((n) => [n.id, n]));
    const name = (n) => `${n.callFrame.functionName || '(anonyme)'} ${n.callFrame.url.split('/').pop().split('?')[0]}:${n.callFrame.lineNumber + 1}`;
    const self = new Map(), total = new Map();
    let all = 0;
    p.samples.forEach((id, i) => {
      const dt = p.timeDeltas[i] / 1000;
      let a = byId.get(id), inside = false;
      const seen = new Set();
      for (let b = a; b; b = parent.get(b.id)) {
        if (under.test(b.callFrame.functionName)) inside = true;
        const k = name(b);
        if (!seen.has(k)) (seen.add(k), total.set(k, (total.get(k) ?? 0) + dt));
      }
      if (!inside) for (const k of seen) total.set(k, total.get(k) - dt);
      if (!inside) return;
      all += dt;
      self.set(name(a), (self.get(name(a)) ?? 0) + dt);
    });
    const top = (m) => [...m].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `    ${v.toFixed(0)} ms ${k}`).join('\n');
    console.log(`  sous ${under} : ${all.toFixed(0)} ms en tout\n  -- propre --\n${top(self)}\n  -- cumulé --\n${top(total)}`);
  }
  const loaf = await page.evaluate(() => window.__loaf);
  const after = loaf.filter((l) => l.label && l.label !== 'rien').sort((a, b) => b.duration - a.duration).slice(0, Number(opts.longues ?? 6));
  for (const l of after) console.log(`  image longue ${Math.round(l.duration)} ms (${l.label}, rendu ${Math.round(l.render)}) : ${l.scripts.map((s) => `${s.what} ${s.ms} ms${s.forced ? ` (mise en page ${s.forced})` : ''}`).join(' | ')}`);
  const f = frames.slice(5);
  out.frames = { p50: +pct(f, 0.5).toFixed(1), p90: +pct(f, 0.9).toFixed(1), max: +Math.max(...f).toFixed(1) };
  console.log(`  images     p50 ${out.frames.p50} p90 ${out.frames.p90} max ${out.frames.max} ms`);
  if (errors.length) console.log('erreurs :', errors.slice(0, 5));
  if (opts.sortie && opts.sortie !== true) writeFileSync(resolve(String(opts.sortie)), JSON.stringify({ opts, out, events }, null, 1));
} finally {
  await browser.close();
  server.stop();
}
