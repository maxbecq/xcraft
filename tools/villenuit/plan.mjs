// Measures the plans plan.py proposes with the game's own ground: node tools/villenuit/plan.mjs <dir>
// Reads <dir>/<name>.json, writes <dir>/measures.json: walkable tiles, walking distances, and the walks of the
// biggest ground units through the passages given in <dir>/walks.json. Nothing in src or public is written.
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
const dir = resolve(process.argv[2]);
const s = await createServer({ configFile: false, cacheDir: join(tmpdir(), 'cite-vite'), logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' });
const BIG = ['gaia', 'thor', 'octopode', 'ankylosaure', 'orbemob'];
try {
  const { createMatch } = await s.ssrLoadModule('/src/sim/setup.ts'), { FP } = await s.ssrLoadModule('/src/sim/fixed.ts');
  const { parseMap } = await s.ssrLoadModule('/src/mapcheck.ts'), { unplayable } = await s.ssrLoadModule('/src/mapplay.ts');
  const out = {}, walks = JSON.parse(readFileSync(join(dir, 'walks.json'), 'utf8'));
  for (const name of ['actuel', ...Object.keys(walks).filter((n) => n !== 'actuel')]) {
    const text = readFileSync(join(dir, name + '.json'), 'utf8'), def = JSON.parse(text), parsed = parseMap(text);
    const match = () => createMatch(['humains', 'humains'], undefined, def, def.biome);
    const w = match(), g = w.grid, L = w.map.width;
    /** Walking distance from a tile to every other, in 8 directions, round buildings and resources. */
    const field = (starts) => {
      const d = new Float64Array(L * L).fill(Infinity), bins = [];
      const put = (j, v) => { if (v < d[j] - 1e-9) { d[j] = v; (bins[Math.floor(v)] ??= []).push(j); } };
      for (const [x, y] of starts) if (g.open(x, y)) put(y * L + x, 0);
      for (let c = 0; c < bins.length; c++) for (let k = 0; k < (bins[c]?.length ?? 0); k++) {
        const i = bins[c][k], x = i % L, y = (i / L) | 0;
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if ((dx || dy) && g.inside(x + dx, y + dy) && g.canStep(x, y, x + dx, y + dy)) put((y + dy) * L + x + dx, d[i] + Math.hypot(dx, dy));
      }
      return d;
    };
    const ring = ([x, y], n = 4) => Array.from({ length: (n + 2) ** 2 }, (_, i) => [x - 1 + (i % (n + 2)), y - 1 + ((i / (n + 2)) | 0)]);
    const least = (d, tiles) => Math.min(...tiles.map(([x, y]) => d[y * L + x]));
    const hq = [0, 1].map((p) => { const e = [...w.entities.values()].find((e) => e.owner === p && e.def.kind === 'building'); return [e.tx, e.ty]; });
    const [a, b] = hq.map((h) => field(ring(h))), bridge = [[31, 116]];
    const dist = { 'QG à QG': least(a, ring(hq[1])), 'QG à QG par le pont du bord': least(a, bridge) + least(b, bridge) };
    for (const [i, t] of w.map.sites.entries()) if (!t.start && t.turn === 0) dist['QG à ' + def.bases[i % def.bases.length].name] = least(a, ring(t.hq, 5));
    dist['pont du bord au belvédère'] = least(field(bridge), ring([59, 92], 5));
    const open = Array.from({ length: L * L }, (_, i) => +g.open(i % L, (i / L) | 0)), chasm = [...w.map.chasm];
    if (chasm.some((v, i) => v !== chasm[L * L - 1 - i])) throw new Error(name + ': the two halves differ');
    const failed = [];
    for (const [what, p, q] of walks[name] ?? []) for (const type of BIG) for (const [from, to] of [[p, q], [q, p]]) {
      const m = match(), u = m.spawn(type, 0, Math.round(from[0] * FP), Math.round(from[1] * FP));
      m.step([{ player: 0, kind: 'move', ids: [u.id], x: Math.round(to[0] * FP), y: Math.round(to[1] * FP) }]);
      let t = 0; const there = () => Math.hypot(u.x / FP - to[0], u.y / FP - to[1]) < 2.5;
      while (t++ < 3000 && !there()) m.step([]);
      if (!there()) failed.push([what, type, from, to, u.x / FP, u.y / FP]);
    }
    out[name] = { walkable: chasm.filter((v) => !v).length, dist, failed, walks: (walks[name] ?? []).length * BIG.length * 2, open };
    console.log(name, typeof parsed === 'string' ? parsed : 'map ok', unplayable(def) ?? 'playable', out[name].walkable, JSON.stringify(dist), 'failed walks', JSON.stringify(failed));
  }
  writeFileSync(join(dir, 'measures.json'), JSON.stringify(out));
} finally { await s.close(); }
