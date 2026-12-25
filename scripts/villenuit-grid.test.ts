import { readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { cutCorner, heightAt } from '../src/map';
import { MAPS, buildMap } from '../src/maps';
// The night city's ground for the painter (tools/villenuit/blockout.py): each tile's four corner heights (nw, ne, se,
// sw), and what it is (0 ground, 1 block of buildings, 2 open chasm).
// `cut`: the corner each tile loses where a cliff runs at 45 degrees (cutCorner, -1: none); `arch`: 1 on a bridge over the chasm.
// Run: VILLENUIT_GRID=1 npx vitest run scripts/villenuit-grid.test.ts
// Another map than the live one: VILLENUIT_GRID=tools/villenuit/viaduc.json, its grid written beside it (viaduc-grid.json).
it.skipIf(!process.env.VILLENUIT_GRID)('ville-nuit grid', () => {
  const file = process.env.VILLENUIT_GRID!.endsWith('.json') ? process.env.VILLENUIT_GRID! : null;
  const map = buildMap(file ? JSON.parse(readFileSync(file, 'utf8')) : MAPS['ville-nuit'], 2, 'villenuit');
  const e = 1e-3;
  const corners: number[] = [];
  const kind: number[] = [];
  const cut: number[] = [];
  const arch: number[] = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const i = y * map.width + x;
      for (const [u, v] of [[e, e], [1 - e, e], [1 - e, 1 - e], [e, 1 - e]]) corners.push(Math.round(heightAt(map, x + u, y + v) * 100) / 100);
      kind.push(map.block?.[i] ? 1 : map.chasm?.[i] ? 2 : 0);
      cut.push(cutCorner(map, x, y));
      arch.push(map.arch?.[i] ? 1 : 0);
    }
  }
  writeFileSync(file ? file.replace('.json', '-grid.json') : 'tools/villenuit/grid.json', JSON.stringify({ size: map.width, corners, kind, cut, arch, sites: map.sites }));
});
