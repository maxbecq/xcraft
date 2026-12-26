#!/usr/bin/env node
/**
 * Banc du premier affichage : le panneau de sélection et le menu pause, ouverts trois fois chacun dans une vraie partie
 * (processeur ralenti), pour chaque camp. Pour chaque ouverture, la plus longue image (Long Animation Frames) qui la suit :
 * la première ouverture contre les suivantes montre ce que coûte un élément jamais affiché. Muet, sans capture.
 *
 *   node tools/perf/firstshow.mjs [--cpu 4] [--camps humains,dieux,isdaris,z] [--url http://localhost:5173/] [--sortie f.json]
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserOptions, devServer, loadPlaywright } from '../film/browser.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const opts = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  const next = process.argv[i + 1];
  opts[a.slice(2)] = next === undefined || next.startsWith('--') ? true : (i++, next);
}
const cpu = Number(opts.cpu ?? 4);
const camps = String(opts.camps ?? 'humains,dieux,isdaris,z').split(',');

function initScript() {
  window.WebSocket = class { addEventListener() {} removeEventListener() {} send() {} close() {} };
  let s = 0x9e3779b9;
  crypto.getRandomValues = (a) => {
    for (let i = 0; i < a.length; i++) a[i] = s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x297a2d39) >>> 0;
    return a;
  };
  window.__loaf = [];
  // Les écarts entre deux images (la vraie cadence, ce que le joueur voit figer, peinture et décodage compris).
  window.__gaps = [];
  let last = 0;
  const tick = (now) => { if (last && now - last > 34) window.__gaps.push({ gap: now - last, at: now, label: window.__label }); last = now; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) window.__loaf.push({ start: e.startTime, duration: e.duration, style: e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0, render: e.renderStart ? e.startTime + e.duration - e.renderStart : 0, label: window.__label, scripts: e.scripts.map((s) => `${s.sourceFunctionName} ${String(s.sourceURL).split('/').pop().split('?')[0]} ${Math.round(s.duration)}ms`) });
  }).observe({ type: 'long-animation-frame', buffered: true });
}

const pw = loadPlaywright(ROOT);
const server = await devServer(ROOT, opts.url);
const browser = await pw.chromium.launch({ ...browserOptions(), args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=user-gesture-required'] });
const out = {};
try {
  for (const camp of camps) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.addInitScript(initScript);
    const foe = camp === 'isdaris' ? 'humains' : 'isdaris';
    await page.goto(`${server.url}?play&camp=${camp}&adversaire=${foe}&map=carrefour-remastered&ai=you&nostats&quality=haute`);
    await page.waitForFunction(() => window.xcraft?.frame && (!document.getElementById('loading') || document.getElementById('loading').classList.contains('done')), null, { timeout: 240000 });
    // Le reste du préchauffage (LateWarm) fini d'abord : il compile en jeu et brouillerait la mesure.
    await page.waitForFunction(() => window.xcraft.rec?.load?.warmed, null, { timeout: 180000 }).catch(() => console.log(`${camp} : préchauffage en jeu pas fini en 3 min`));
    console.log(camp, 'chargement', await page.evaluate(() => JSON.stringify(window.xcraft.rec.load)));
    if (opts.sonde) console.log(camp, 'sonde', await page.evaluate(() => { const P = window.xcraft.hud.portrait; return JSON.stringify({ framed: [...P.framed.keys()], w: P.canvas.width, h: P.canvas.height, rendererMade: !!P.renderer }); }));
    // Le temps des étapes du jeu, image par image, pour dire ce que coûte une image longue.
    await page.evaluate(() => {
      const X = window.xcraft, t = (window.__parts = []);
      const wrap = (o, k, name) => { const f = o[k].bind(o); o[k] = (...a) => { const t0 = performance.now(); try { return f(...a); } finally { const d = performance.now() - t0; if (d > 1) t.push({ at: t0, name, d, label: window.__label }); } }; };
      wrap(X.hud, 'update', 'hud.update');
      wrap(X.hud.portrait, 'render', 'portrait.render');
      wrap(X.renderer, 'render', 'renderer.render');
      wrap(X.units, 'sync', 'units.sync');
    });
    const cdp = await ctx.newCDPSession(page);
    if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
    await page.waitForTimeout(3000);
    // Les programmes compilés par le moteur principal pendant l'action (ce que le préchauffage a manqué).
    const label = async (l) => {
      const fresh = await page.evaluate(() => { const ps = window.xcraft.renderer.info.programs ?? []; const now = new Set(ps); const X = window.xcraft, neu = ps.filter((p) => !window.__known?.has(p)).map((p) => {
        let who = p.name || '?';
        for (const sc of [X.scene, X.fxScene]) sc.traverse((o) => { for (const m of [o.material].flat()) if (m && X.renderer.properties.get(m).currentProgram === p) who = `${p.name || '?'}<${m.type} ${o.type} ${o.name || o.parent?.name || ''}>`; });
        return who;
      }); window.__known = now; return neu; });
      if (fresh.length && prev) console.log(`${camp.padEnd(8)} ${prev.padEnd(9)} programmes neufs : ${fresh.join(', ')}`);
      prev = l;
      return page.evaluate((l) => (window.__label = l), l);
    };
    let prev = '';
    await label('');
    const settle = () => page.waitForTimeout(1200);
    const unit = () => page.evaluate(() => {
      const X = window.xcraft, FP = 1024, cam = X.rig.camera, P = cam.position.clone();
      // Un ouvrier d'abord (ce qu'on sélectionne en premier), sinon une autre unité.
      const ours = [...X.world.entities.values()].filter((e) => e.owner === 0 && e.def.kind === 'unit').sort((a, b) => !!b.def.worker - !!a.def.worker);
      for (const e of ours) {
        P.set(e.x / FP, 0.4, e.y / FP).project(cam);
        const [x, y] = [((P.x + 1) / 2) * innerWidth, ((1 - P.y) / 2) * innerHeight];
        if (x > 40 && x < innerWidth - 40 && y > 80 && y < innerHeight * 0.6) return [x, y];
      }
      return null;
    });
    for (let r = 1; r <= 3; r++) {
      const u = await unit();
      if (u) {
        await label(`panneau${r}`);
        if (opts.profil && r === 1) {
          await cdp.send('Profiler.enable');
          await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
          await cdp.send('Profiler.start');
        }
        await page.mouse.click(u[0], u[1]);
        await settle();
        if (opts.sonde && r === 1) console.log(camp, 'sonde après clic', await page.evaluate(() => { const P = window.xcraft.hud.portrait; return JSON.stringify({ framed: [...P.framed.keys()], cw: P.canvas.clientWidth, ch: P.canvas.clientHeight }); }));
        if (opts.profil && r === 1) {
          const { profile: p } = await cdp.send('Profiler.stop');
          const byId = new Map(p.nodes.map((n) => [n.id, n]));
          const parent = new Map();
          for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n);
          const name = (n) => `${n.callFrame.functionName || '(anonyme)'} ${n.callFrame.url.split('/').pop().split('?')[0]}:${n.callFrame.lineNumber + 1}`;
          const total = new Map(), self = new Map();
          p.samples.forEach((id, i) => {
            const dt = p.timeDeltas[i] / 1000;
            const n = byId.get(id);
            self.set(name(n), (self.get(name(n)) ?? 0) + dt);
            const seen = new Set();
            for (let b = n; b; b = parent.get(b.id)) { const k = name(b); if (!seen.has(k)) (seen.add(k), total.set(k, (total.get(k) ?? 0) + dt)); }
          });
          const top = (m) => [...m].filter(([k]) => !/^\((idle|program|root)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => `    ${v.toFixed(0)} ms ${k}`).join('\n');
          console.log(`${camp} profil panneau1\n  -- cumulé --\n${top(total)}\n  -- propre --\n${top(self)}`);
        }
        const tip = await page.evaluate(() => { const b = [...document.querySelectorAll('.cmd')].find((b) => b.offsetParent && !b.disabled); const r = b?.getBoundingClientRect(); return r ? [r.x + r.width / 2, r.y + r.height / 2] : null; });
        if (tip) {
          await label(`bulle${r}`);
          await page.mouse.move(tip[0], tip[1]);
          await settle();
          await page.mouse.move(640, 300);
          await settle();
        }
        await label('');
        await page.keyboard.press('Escape'); // désélection
        await settle();
      }
      await label(`pause${r}`);
      await page.keyboard.press('F10');
      await settle();
      await label('');
      await page.keyboard.press('F10');
      await settle();
    }
    const loaf = await page.evaluate(() => window.__loaf);
    const gaps = await page.evaluate(() => window.__gaps);
    const parts = await page.evaluate(() => window.__parts);
    out[camp] = {};
    for (const l of ['panneau1', 'panneau2', 'panneau3', 'bulle1', 'bulle2', 'bulle3', 'pause1', 'pause2', 'pause3']) {
      const g = loaf.filter((e) => e.label === l).sort((a, b) => b.duration - a.duration);
      const top = g[0];
      const gap = Math.round(Math.max(0, ...gaps.filter((e) => e.label === l).map((e) => e.gap)));
      const big = gaps.filter((e) => e.label === l).sort((a, b) => b.gap - a.gap)[0];
      if (big && opts.parts) console.log(`   ${l} : ` + Object.entries(parts.filter((p) => p.label === l && p.at > big.at - big.gap - 5 && p.at < big.at + 5).reduce((m, p) => ((m[p.name] = (m[p.name] ?? 0) + p.d), m), {})).map(([k, v]) => `${k} ${Math.round(v)}`).join(', '));
      out[camp][l] = { gap, loaf: top ? Math.round(top.duration) : 0, style: top ? Math.round(top.style) : 0, render: top ? Math.round(top.render) : 0, scripts: top?.scripts.slice(0, 3) ?? [] };
      console.log(`${camp.padEnd(8)} ${l.padEnd(9)} image max ${String(gap).padStart(4)} ms | LoAF ${String(out[camp][l].loaf).padStart(4)} (style ${out[camp][l].style}, rendu ${out[camp][l].render}) ${out[camp][l].scripts.join(' ; ')}`);
    }
    await ctx.close();
  }
} finally {
  await browser.close();
  server.stop();
}
if (opts.sortie) writeFileSync(String(opts.sortie), JSON.stringify(out, null, 2));
