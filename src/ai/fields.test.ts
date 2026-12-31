import { expect, it } from 'vitest';
import { dist, FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Entity } from '../sim/world';
import { SLOW_OFF } from '../slow-tests';
import { AI } from './ai';

type Inside = { wayLength(sx: number, sy: number, fx: number, fy: number): number; closestField(s: Entity, bases: Entity[], ok: (e: Entity) => boolean): Entity | undefined };

it('a road\'s length kept by the AI is the one a new search gives, before and after the grid changes', () => {
  const w = createMatch(['humains', 'z'], undefined, 'carrefour-remastered');
  const ai = new AI(w, 0) as unknown as Inside;
  const g = w.grid;
  const fresh = (sx: number, sy: number, fx: number, fy: number) => {
    if (sx === fx && sy === fy) return 0;
    const path = g.findPath(sx, sy, fx, fy);
    return path.length && path[path.length - 1] === fy * g.width + fx ? path.length : Infinity;
  };
  const open: [number, number][] = [];
  // A coarser sample on the push CI (CI_FAST): the night and local runs keep every seventh tile.
  const every = SLOW_OFF ? 14 : 7;
  for (let y = 0; y < g.height; y += every) for (let x = 0; x < g.width; x += every) if (g.open(x, y)) open.push([x, y]);
  const pairs = open.flatMap((a, i) => open.slice(i % 5, i % 5 + 6).map((b): [number, number, number, number] => [...a, ...b]));
  const check = () => {
    // Twice: the second answer comes from what was kept. The fresh search once a check, the grid the same for both rounds.
    const want = pairs.map((p) => fresh(...p));
    for (let round = 0; round < 2; round++) pairs.forEach((p, i) => { if (ai.wayLength(...p) !== want[i]) expect([round, ...p]).toBe('the same'); });
  };
  check();
  // A wall across the middle of the map: roads change, some end short. What was kept must go with the grid.
  const y = Math.floor(g.height / 2);
  for (let x = 0; x < g.width; x++) g.blocked[y * g.width + x]++;
  g.changes++;
  check();
  expect(pairs.some((p) => ai.wayLength(...p) === Infinity)).toBe(true);
  // Small squares blocked here and there (buildings put, backlog 152): the roads clear of them are kept, and still the
  // ones a new search gives; then the wall opened again, all forgotten.
  for (let k = 0; k < 40; k++) {
    const [x0, y0] = [(k * 37) % (g.width - 3), (k * 53) % (g.height - 3)];
    for (let dy = 0; dy < 2 + (k % 3); dy++) for (let dx = 0; dx < 2 + (k % 2); dx++) g.blocked[(y0 + dy) * g.width + x0 + dx]++;
    g.changes++;
    if (k % 8 === 7) check();
  }
  for (let x = 0; x < g.width; x++) g.blocked[y * g.width + x]--;
  g.changes++;
  check();
});

it('the field picked for a worker is the same asked twice in a thought, and the one a plain scan of the fields gives', () => {
  const w = createMatch(['humains', 'z'], undefined, 'carrefour-remastered');
  const ai = new AI(w, 0) as unknown as Inside;
  const bases = [...w.entities.values()].filter((e) => e.owner === 0 && e.def.kind === 'building');
  const workers = [...w.entities.values()].filter((e) => e.owner === 0 && (e.def as { worker?: boolean }).worker);
  expect(workers.length).toBeGreaterThan(0);
  const g = w.grid;
  for (const s of workers) {
    const picked = ai.closestField(s, bases, () => true);
    expect(ai.closestField(s, bases, () => true)).toBe(picked);
    // As written before the lists were kept: every entity gone through, each road searched.
    const near = [...w.entities.values()]
      .filter((e) => e.type === 'minerai' && e.amount > 0 && bases.some((b) => dist(b.x, b.y, e.x, e.y) < 12 * FP))
      .sort((a, b) => dist(s.x, s.y, a.x, a.y) - dist(s.x, s.y, b.x, b.y) || a.id - b.id)
      .slice(0, 6);
    const [sx, sy] = g.nearestOpen(Math.floor(s.x / FP), Math.floor(s.y / FP), -1, [(g.width - 1) / 2, (g.height - 1) / 2]);
    let [best, bestD] = [near[0], Infinity];
    for (const e of near) {
      const [fx, fy] = g.nearestOpen(Math.floor(e.x / FP), Math.floor(e.y / FP), -1, [sx, sy]);
      const path = sx === fx && sy === fy ? [] : g.findPath(sx, sy, fx, fy);
      const d = sx === fx && sy === fy ? 0 : path.length && path[path.length - 1] === fy * g.width + fx ? path.length : Infinity;
      if (d < bestD) [best, bestD] = [e, d];
    }
    expect(picked?.id).toBe(best?.id);
  }
});

it('a thought searches no more roads to fields than it may, and a pick with no road known waits', () => {
  const w = createMatch(['humains', 'z'], undefined, 'carrefour-remastered');
  const ai = new AI(w, 0) as unknown as { roadsLeft: number; short: boolean; closestField(s: Entity, bases: Entity[], ok: (e: Entity) => boolean, counted: boolean): Entity | undefined };
  const bases = [...w.entities.values()].filter((e) => e.owner === 0 && e.def.kind === 'building');
  const s = [...w.entities.values()].find((e) => e.owner === 0 && (e.def as { worker?: boolean }).worker)!;
  const g = w.grid;
  const searched = (roads: number) => {
    const before = g.searches;
    [ai.roadsLeft, ai.short] = [roads, false];
    const f = ai.closestField(s, bases, () => true, true);
    return [f, g.searches - before] as const;
  };
  // None allowed and none known: no field, the worker waits.
  expect(searched(0)).toEqual([undefined, 0]);
  expect(ai.short).toBe(true);
  // Two allowed: two searched at most, and a field among them.
  const [f, n] = searched(2);
  expect(n).toBeLessThanOrEqual(2);
  expect(f).toBeDefined();
  expect(ai.short).toBe(false);
  // None allowed again: the roads known are enough for a pick, nothing searched.
  expect(searched(0)).toEqual([f, 0]);
});
