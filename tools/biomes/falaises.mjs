// The cliffs' picture of Les Ponts (public/textures/falaises-ponts.jpg, render/crags.ts): the validated mock-up, two
// screens of the game with its cliffs drawn over, unrolled along the rim. Every wall triangle of the running game knows
// where it lies in the picture (`pic`) and where it shows on each screen; the screen's pixels are carried from one to the other.
//   node tools/biomes/falaises.mjs <folder of the mock-up: centre.png, centre-masque.png, est.png, est-masque.png>
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { browserOptions, devServer, loadPlaywright } from '../film/browser.mjs';

const root = process.cwd();
const src = process.argv[2];
const D = 64; // pixels a tile
const WIDE = [[9.6, 10.6], [9.2, 14.4]]; // as render/crags.ts
const [W, H] = [2048, 12 * D];
// Each screen: its size, where it looks, how high it is (tiles), and which of a row's two drawings it fills.
const SCREENS = [
  { name: 'centre', size: [1632, 750], view: [46.5, 48.5, 12.3], part: 0, near: (x, z) => x + z < 94 && Math.abs(x - z) < 32 },
  { name: 'est', size: [1600, 900], view: [78, 16, 24], part: 1, near: (x, z) => x + z < 94 && x - z > 40 },
];
const read = (f, [w, h], pix) => new Uint8Array(execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-vf', `scale=${w}:${h}`, '-f', 'rawvideo', '-pix_fmt', pix, '-'], { maxBuffer: 1 << 28 }));

const server = await devServer(root);
const browser = await loadPlaywright(root).chromium.launch({ ...browserOptions(), args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'] });
const DEPTH = 500; // half the camera's range (camera.ts), in tiles
const FRONT = false; // the screen's y runs down: a front face turns the other way
const out = new Float32Array(W * H * 3).fill(-1);
try {
  for (const s of SCREENS) {
    const page = await (await browser.newContext({ viewport: { width: s.size[0], height: s.size[1] } })).newPage();
    await page.addInitScript(() => { localStorage.setItem('xcraft.scroll', JSON.stringify({ mute: true, volume: 0 })); localStorage.setItem('xcraft.hdoffer', 'never'); localStorage.setItem('xcraft.seenNews', '9.9.9'); });
    await page.goto(`${server.url}?play&camp=isdaris&adversaire=humains&map=les-ponts&ai=you&nostats&quality=haute`);
    await page.waitForFunction(() => window.xcraft?.frame && (!document.getElementById('loading') || document.getElementById('loading').classList.contains('done')), null, { timeout: 180000 });
    const tris = await page.evaluate(([[x, z, h], [w, ht]]) => {
      const X = window.xcraft;
      X.renderer.setAnimationLoop(null);
      X.rig.maxView = 200; X.rig.lookAt(x, z); X.rig.viewHeight = h;
      for (let i = 0; i < 8; i++) X.frame(0.1);
      const cam = X.rig.camera, v = cam.position.clone(), all = [];
      let scene; X.renderer.render = ((r) => function (sc, c) { scene ??= c === cam ? sc : undefined; return r.call(this, sc, c); })(X.renderer.render);
      X.frame(0.01);
      (scene ?? X.scene).traverse((m) => {
        const pic = m.geometry?.getAttribute('pic');
        if (!pic || m.userData.noPick || m.customDepthMaterial?.userData.own) return; // the walls alone, no bridge's rock
        const p = m.geometry.getAttribute('position'), ix = m.geometry.index;
        for (let t = 0; t < (ix ? ix.count : p.count); t += 3) {
          const c = [0, 1, 2].map((k) => (ix ? ix.getX(t + k) : t + k));
          if (c.some((i) => pic.getZ(i) <= 0)) continue;
          const o = [];
          for (const i of c) { v.set(p.getX(i), p.getY(i), p.getZ(i)); m.localToWorld(v); const [gx, gz] = [v.x, v.z]; v.project(cam); o.push(((v.x + 1) / 2) * w, ((1 - v.y) / 2) * ht, pic.getX(i), pic.getY(i), gx, gz, v.z); }
          all.push(o);
        }
      });
      return all;
    }, [s.view, s.size]);
    await page.close();
    const img = read(join(src, `${s.name}.png`), s.size, 'rgb24');
    const mask = read(join(src, `${s.name}-masque.png`), s.size, 'gray');
    let n = 0;
    // What of the walls shows on the screen: the nearest at each pixel.
    const near = new Float32Array(s.size[0] * s.size[1]).fill(Infinity);
    for (const [ax, ay, , , , , az, bx, by, , , , , bz, cx, cy, , , , , cz] of tris) {
      const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(det) < 1e-9) continue;
      for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(s.size[1] - 1, Math.max(ay, by, cy)); y++)
        for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(s.size[0] - 1, Math.max(ax, bx, cx)); x++) {
          const [u, v] = [x + 0.5 - ax, y + 0.5 - ay];
          const [p, q] = [(u * (cy - ay) - (cx - ax) * v) / det, ((bx - ax) * v - u * (by - ay)) / det];
          if (p >= 0 && q >= 0 && p + q <= 1) near[y * s.size[0] + x] = Math.min(near[y * s.size[0] + x], az + (bz - az) * p + (cz - az) * q);
        }
    }
    for (const [ax, ay, au, av, gx, gz, az, bx, by, bu, bv, , , bz, cx, cy, cu, cv, , , cz] of tris) {
      const side = av >= 6 ? 1 : 0;
      const [w0, w1] = WIDE[side];
      const T = W / (w0 + w1); // pixels a tile across
      const turn = Math.min(au, bu, cu) * W;
      const [from, to] = s.part ? [Math.round(w0 * T), W] : [0, Math.round(w0 * T)]; // nothing of one drawing in the other
      if (!s.near(gx, gz) || turn < s.part * w0 * T - 12 || turn > (s.part ? W : w0 * T)) continue;
      if ((bx - ax) * (cy - ay) - (cx - ax) * (by - ay) > 0 !== FRONT) continue; // turned away from the view
      const det = (bu - au) * (cv - av) - (cu - au) * (bv - av);
      if (Math.abs(det) < 1e-9 || det > 0 !== (side > 0) === FRONT) continue; // none drawn the other way (under a bridge)
      n++;
      for (let y = Math.max(0, Math.floor(Math.min(av, bv, cv) * D)); y <= Math.min(H - 1, Math.max(av, bv, cv) * D); y++)
        for (let x = Math.max(from, Math.floor(Math.min(au, bu, cu) * W)); x <= Math.min(to - 1, Math.max(au, bu, cu) * W); x++) {
          const [u, v] = [(x + 0.5) / W - au, (y + 0.5) / D - av];
          const p = (u * (cv - av) - (cu - au) * v) / det;
          const q = ((bu - au) * v - u * (bv - av)) / det;
          if (p < -0.02 || q < -0.02 || p + q > 1.02) continue;
          const [px, py] = [ax + (bx - ax) * p + (cx - ax) * q - 0.5, ay + (by - ay) * p + (cy - ay) * q - 0.5];
          const [ix, iy] = [Math.floor(px), Math.floor(py)];
          if (ix < 0 || iy < 0 || ix >= s.size[0] - 1 || iy >= s.size[1] - 1) continue;
          const [fx, fy] = [px - ix, py - iy];
          const at = (k, c = 3, a = img) => { const o = (iy * s.size[0] + ix) * c + k, r = s.size[0] * c; return (a[o] * (1 - fx) + a[o + c] * fx) * (1 - fy) + (a[o + r] * (1 - fx) + a[o + r + c] * fx) * fy; };
          if (az + (bz - az) * p + (cz - az) * q > near[Math.round(py) * s.size[0] + Math.round(px)] + 0.3 / DEPTH) continue; // behind another
          const seen = at(0, 1, mask) > 128;
          const o = (y * W + x) * 3;
          if (seen) for (let k = 0; k < 3; k++) out[o + k] = at(k);
        }
    }
    console.log(s.name, n, 'triangles');
  }
} finally { await browser.close(); server.stop(); }
const VOID = [2, 3, 14];
const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const px = (x, y) => out.subarray((y * W + x) * 3, (y * W + x) * 3 + 3);
const parts = WIDE.flatMap(([w0, w1], row) => [[0, w0], [w0, w0 + w1]].map(([a, b]) => ({ row, a: Math.round((a / (w0 + w1)) * W), b: Math.round((b / (w0 + w1)) * W), tile: W / (w0 + w1) })));
for (const { row, a, b, tile } of parts) {
  const [y0, y1] = [row * 6 * D, (row + 1) * 6 * D];
  // Behind the bridge the mock-up shows no rock: what stands beside it, turned round.
  const hidden = Array.from({ length: y1 - y0 }, (_, y) => { for (let x = Math.round(a + 2.6 * tile); x >= a; x--) if (px(x, y + y0)[0] < 0) return x; return 0; });
  for (let y = y0; y < y1; y++) {
    let x0 = 0;
    const mid = Math.max(y, y0 + Math.round(0.4 * D));
    for (let q = mid - 10; q <= Math.min(y1 - D, mid + 14); q++) x0 = Math.max(x0, hidden[q - y0]);
    if (!x0) continue;
    x0 += 10; // past the bridge's own light
    const lit = 1 - 0.85 * ease(1.2, 3.2, (y - y0) / D);
    for (let x = a; x < x0; x++) {
      const p = px(x, y);
      p.set(px(Math.min(b - 1, 2 * x0 - x), y));
      if (p[0] >= 0) for (let c = 0; c < 3; c++) p[c] = VOID[c] + (p[c] - VOID[c]) * (1 - (1 - lit) * Math.min(1, (x0 - x) / (0.6 * tile)));
    }
  }
  // The small holes left between two pieces: from one side to the other.
  for (let y = y0; y < y1; y++)
    for (let x = a + 1, from = a; x < b; x++) {
      if (px(x, y)[0] < 0) continue;
      if (x - from > 1 && x - from < 0.6 * tile && px(from, y)[0] >= 0) for (let q = from + 1; q < x; q++) for (let c = 0; c < 3; c++) px(q, y)[c] = px(from, y)[c] + ((px(x, y)[c] - px(from, y)[c]) * (q - from)) / (x - from);
      from = x;
    }
  // Over the drawing its first row carried on up; the void's dark elsewhere.
  for (let x = a; x < b; x++) {
    let y = y0;
    while (y < y1 && px(x, y)[0] < 0) y++;
    if (y < y0 + D) for (let q = y0; q < y; q++) px(x, q).set(px(x, y));
    for (let q = y0; q < y1; q++) if (px(x, q)[0] < 0) px(x, q).set(VOID);
  }
}
// Each ends in a dark crevice, by the next one's worn side.
for (const [i, { a, b, tile, row }] of parts.entries()) {
  const next = parts[i ^ 1];
  for (let y = row * 6 * D; y < (row + 1) * 6 * D; y++) {
    const v = (y / D) % 6 - 0.2;
    const side = 0.32 + 0.14 * Math.sin(v * 2.1 + i) + 0.07 * Math.sin(v * 6.7 + 2 * i) + 0.03 * Math.sin(v * 17);
    for (let x = Math.round(b - 1.6 * tile); x < b; x++) {
      const far = (b - x) / tile - side;
      const [p, q] = [px(x, y), px(next.a + b - 1 - x, y)];
      const over = ease(0.04, -0.04, far); // the next one's side
      const top = ease(0.6, 0.1, v) * ease(0.8, 0, far); // the lip runs on
      const dark = 1 - 0.9 * ease(0.8, 0.05, far) * ease(0.15, 0.7, v);
      for (let c = 0; c < 3; c++) p[c] = (VOID[c] + (p[c] - VOID[c]) * dark) * (1 - Math.max(over, top)) + q[c] * Math.max(over, top);
    }
  }
}
// All are gone into the dark by the walls' foot.
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const k = 1 - ease(4.3, 5.5, ((y / D) % 6) - 0.2);
  const p = px(x, y);
  for (let c = 0; c < 3; c++) p[c] = VOID[c] + (p[c] - VOID[c]) * k;
}
const bytes = Uint8Array.from(out, Math.round);
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-i', '-', '-q:v', '2', '-pix_fmt', 'yuvj444p', 'public/textures/falaises-ponts.jpg'], { input: bytes });
