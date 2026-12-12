#!/usr/bin/env node
/*
 * Le film du fond de menu (essai du point 286, `?fond=video`) : la scène du menu d'aujourd'hui, sans l'interface,
 * tournée comme au banc (film.mjs) : le temps de la page est figé puis avancé d'un pas fixe par image (`xcraft.frame`),
 * chaque image capturée. Une boucle de --duree secondes, la caméra sur un huit qui revient à son départ, raccordée par un fondu d'une demi-seconde sur ses premières images.
 *
 *   node tools/film/menu.mjs --port 5173 --sortie public/menu/fond [--duree 16] [--taille 1920x1080] [--debit 900k]
 *
 * Écrit <sortie>.webm (VP9, deux passes), <sortie>.mp4 (H.264) et <sortie>.jpg (la première image, l'affiche).
 * Le serveur de dev doit tourner (window.xcraft). Muet. ffmpeg et playwright requis (FILM_PLAYWRIGHT=<node_modules>).
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

// playwright as the bench finds it first: FILM_PLAYWRIGHT=<node_modules>, else the repository's
const { webkit } = createRequire(join(process.env.FILM_PLAYWRIGHT ?? process.cwd(), '/'))('playwright');

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const port = arg('port', '5173'), out = arg('sortie', 'public/menu/fond'), loop = Number(arg('duree', 16)), rate = arg('debit', '900k');
const [W, H] = arg('taille', '1920x1080').split('x').map(Number);
const fps = 30, cross = 0.5, n = Math.round((loop + cross) * fps);

const b = await webkit.launch({ headless: true });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await ctx.addInitScript(() => {
  localStorage.setItem('xcraft.quality', 'haute'); localStorage.setItem('xcraft.hdoffer', 'never'); localStorage.setItem('xcraft.seenNews', '9.9.9');
  localStorage.setItem('xcraft.scroll', JSON.stringify({ mute: true, volume: 0 }));
  const real = performance.now.bind(performance);
  let now = null;
  performance.now = () => now ?? real();
  window.__film = { freeze: () => (now = real()), tick: (ms) => (now += ms) };
});
const page = await ctx.newPage();
await page.goto(`http://localhost:${port}/xcraft/?pr=1`);
await page.waitForFunction(() => window.xcraft?.frame && !document.getElementById('loading'), null, { timeout: 180000 });
await page.waitForTimeout(3000);
await page.evaluate((LOOP) => {
  const X = window.xcraft;
  X.renderer.setAnimationLoop(null);
  window.__film.freeze();
  for (const el of document.body.children) if (el !== X.renderer.domElement) el.style.visibility = 'hidden';
  // the camera on a path that comes back to its start in one loop: a slow figure of eight over the middle of the map
  // (the menu's own drift goes too far in 16 s for the loop's ends to meet)
  const look = X.rig.lookAt.bind(X.rig), cx = X.world.map.width / 2, cy = X.world.map.height / 2, t0 = performance.now();
  X.rig.lookAt = () => {
    const a = (2 * Math.PI * (performance.now() - t0)) / 1000 / LOOP, along = Math.sin(a) * 5, across = Math.sin(2 * a) * 2;
    look(cx - (along - across) / Math.SQRT2, cy - (along + across) / Math.SQRT2);
  };
}, loop);
const dir = mkdtempSync(join(tmpdir(), 'menu-film-'));
try {
  for (let f = 0; f < n; f += 10) {
    const shots = await page.evaluate(([count, dt]) => {
      const X = window.xcraft, out = [];
      for (let i = 0; i < count; i++) {
        window.__film.tick(dt * 1000);
        X.frame(dt);
        out.push(X.renderer.domElement.toDataURL('image/jpeg', 0.95).split(',')[1]);
      }
      return out;
    }, [Math.min(10, n - f), 1 / fps]);
    shots.forEach((s, i) => writeFileSync(join(dir, `${f + i}.jpg`), Buffer.from(s, 'base64')));
  }
  await b.close();
  // the loop: from `cross` to `loop`, then the last `cross` seconds faded into the first ones (its end is the loop's first picture)
  const fade = `[0:v]trim=start=${cross}:end=${loop},setpts=PTS-STARTPTS[main];[0:v]trim=start=${loop}:end=${loop + cross},setpts=PTS-STARTPTS[tail];[0:v]trim=start=0:end=${cross},setpts=PTS-STARTPTS[head];[tail][head]blend=all_expr='A*(1-T/${cross})+B*T/${cross}'[xf];[main][xf]concat=n=2:v=1,format=yuv420p[v]`;
  const src = ['-y', '-loglevel', 'error', '-framerate', String(fps), '-start_number', '0', '-i', join(dir, '%d.jpg'), '-filter_complex', fade, '-map', '[v]', '-an'];
  const run = (a) => { const r = spawnSync('ffmpeg', a, { stdio: 'inherit' }); if (r.status) throw new Error(`ffmpeg : ${r.status}`); };
  const vp9 = ['-c:v', 'libvpx-vp9', '-b:v', rate, '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2'];
  run([...src, ...vp9, '-pass', '1', '-passlogfile', join(dir, 'vp9'), '-f', 'webm', '/dev/null']);
  run([...src, ...vp9, '-pass', '2', '-passlogfile', join(dir, 'vp9'), `${out}.webm`]);
  run([...src, '-c:v', 'libx264', '-preset', 'slow', '-b:v', rate, '-maxrate', rate, '-bufsize', '2M', '-profile:v', 'high', '-movflags', '+faststart', `${out}.mp4`]);
  run(['-y', '-loglevel', 'error', '-i', join(dir, `${Math.round(cross * fps)}.jpg`), '-q:v', '4', `${out}.jpg`]);
  console.log(`${out}.webm, .mp4, .jpg`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
