import { describe, expect, it, vi } from 'vitest';
import { DEFS, type BuildingDef } from '../data';
import { type Dir, type GameMap, rotateFootprint } from '../map';
import { FP, ticks, tileOf } from './fixed';
import { createMatch } from './setup';
import { type Entity, World } from './world';

/**
 * Orders to large groups, and what held units on their way for good (audit 29/11 point 1, Fable review 122a-6, Codex
 * 122a review 5 point 4). Scenes are played from the four quarter turns of the map, as in edge-turn.test.ts: tile
 * (x, y) goes to (n - 1 - y, x), a point (x, y) to (n * FP - y, x).
 */
const turnPoint = (x: number, y: number, q: number, n: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [n * FP - y, x];
  return [x, y];
};
const turnTile = (x: number, y: number, q: number, n: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [n - 1 - y, x];
  return [x, y];
};
const flat = (n: number): GameMap => ({ width: n, height: n, level: new Uint8Array(n * n), ramp: new Array<Dir | null>(n * n).fill(null), rampStep: new Uint8Array(n * n) });
/** A flat world `n` tiles wide turned `q` quarters, with walls (tile rectangles x, y, w, h). */
function walled(n: number, q: number, walls: [number, number, number, number][], players = 2): World {
  const w = new World(flat(n), players);
  for (const [x0, y0, ww, hh] of walls)
    for (let y = y0; y < y0 + hh; y++)
      for (let x = x0; x < x0 + ww; x++) {
        const [tx, ty] = turnTile(x, y, q, n);
        w.grid.blocked[ty * n + tx] = 1;
      }
  w.grid.changes++;
  return w;
}
/** Serfs in rows of `per` from (x, y), a tile apart. */
const block = (w: World, owner: number, count: number, x: number, y: number, per: number, q: number, n: number) =>
  Array.from({ length: count }, (_, i) => w.spawn('serf', owner, ...turnPoint((x + (i % per)) * FP + FP / 2, (y + Math.floor(i / per)) * FP + FP / 2, q, n)));
const WALLS: [number, number, number, number][] = [[20, 4, 2, 30], [30, 14, 2, 34], [40, 4, 2, 30]];

describe('an order to a large group', () => {
  it('sets its units out over several ticks, with no more searches than all at once', () => {
    const n = 64;
    const w = walled(n, 0, WALLS);
    const u = block(w, 0, 200, 3, 10, 14, 0, n);
    const to: [number, number] = [56 * FP, 30 * FP];
    w.step([{ player: 0, kind: 'move', ids: u.map((e) => e.id), x: to[0], y: to[1] }]);
    const first = u.filter((e) => e.goal).length;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(u.length);
    // The first tick's share: 80 ways, a search worth 10 of them, the last one let finish.
    expect(w.planning.all).toBeLessThan(80 + 11);
    let after = 0;
    while (u.some((e) => !e.goal) && after < 40) {
      w.step([]);
      after++;
    }
    expect(after).toBeGreaterThan(0);
    expect(after).toBeLessThan(20);
    for (const e of u) expect(e.waited).toBe(0);
    const spread = w.grid.searches;
    // All at once, as before: each unit's way planned in the tick of the order.
    const all = walled(n, 0, WALLS);
    const v = block(all, 0, 200, 3, 10, 14, 0, n);
    const [ox, oy] = all.formation(v, to);
    v.forEach((e, i) => all.plan(e, to[0] + ox[i], to[1] + oy[i]));
    expect(spread).toBeLessThanOrEqual(all.grid.searches);
  });

  it('keeps a share of the tick for the other player', () => {
    const n = 64;
    const w = walled(n, 0, WALLS);
    const a = block(w, 0, 200, 3, 10, 14, 0, n);
    const b = block(w, 1, 3, 50, 50, 3, 0, n);
    w.step([
      { player: 0, kind: 'move', ids: a.map((e) => e.id), x: 56 * FP, y: 30 * FP },
      { player: 1, kind: 'move', ids: b.map((e) => e.id), x: 8 * FP, y: 50 * FP },
    ]);
    expect(a.some((e) => !e.goal)).toBe(true);
    for (const e of b) expect(e.goal).not.toBeNull();
  });

  it('gets every unit going under an order given again every other tick (Fable review 1)', () => {
    const n = 96;
    const w = walled(n, 0, []);
    const u = block(w, 0, 200, 10, 10, 20, 0, n);
    const start = u.map((e) => [e.x, e.y]);
    // Five seconds of clicks a tile or two apart: each order sent the group back to wait its turn, the first units
    // of the list served again before the last had set out once (21 of 200 never did).
    while (w.tick < 100) w.step(w.tick % 2 === 0 ? [{ player: 0, kind: 'move', ids: u.map((e) => e.id), x: (60 + (w.tick % 3)) * FP, y: (20 + (w.tick % 2)) * FP }] : []);
    const walked = u.map((e, i) => Math.hypot(e.x - start[i][0], e.y - start[i][1]) / FP);
    // 16.7 tiles with every way planned at once.
    expect(Math.min(...walked)).toBeGreaterThan(14);
  });

  it('walks the same from the four quarter turns, the units that wait their turn too', () => {
    const n = 64;
    const runs = [0, 1, 2, 3].map((q) => {
      const w = walled(n, q, WALLS);
      const u = block(w, 0, 150, 3, 10, 12, q, n);
      const [gx, gy] = turnPoint(56 * FP, 30 * FP, q, n);
      w.step([{ player: 0, kind: 'move', ids: u.map((e) => e.id), x: gx, y: gy }]);
      const waited = u.filter((e) => !e.goal).length;
      const track: number[] = [];
      while (w.tick < ticks(12)) {
        w.step([]);
        if (w.tick % ticks(1) === 0) for (const e of u) track.push(...turnPoint(e.x, e.y, (4 - q) % 4, n));
      }
      return { waited, track, searches: w.grid.searches };
    });
    expect(runs[0].waited).toBeGreaterThan(0);
    for (const r of runs.slice(1)) {
      expect(r.waited).toBe(runs[0].waited);
      expect(r.searches).toBe(runs[0].searches);
      expect(r.track).toEqual(runs[0].track);
    }
  });

  it('smooths a long winding way with a few lines, each leg walkable', () => {
    const n = 64;
    const w = walled(n, 0, WALLS);
    const [e] = block(w, 0, 1, 3, 10, 1, 0, n);
    const line = vi.spyOn(w.grid as unknown as { line: () => boolean }, 'line');
    w.plan(e, 56 * FP, 30 * FP);
    // Round three walls: 24 lines, where every waypoint tried in turn from the far end took 77.
    expect(line.mock.calls.length).toBeLessThan(40);
    expect(e.path.slice(-2)).toEqual([56 * FP, 30 * FP]);
    let [x, y] = [e.x, e.y];
    for (let i = 0; i < e.path.length; i += 2) {
      expect(w.grid.lineWalkable(x, y, e.path[i], e.path[i + 1])).toBe(true);
      [x, y] = [e.path[i], e.path[i + 1]];
    }
  });
});

describe('units that never ended their order', () => {
  it('ends the orders of two Serfs each sent to the same point, from the four quarter turns (Fable review 122a-6)', () => {
    const n = 40;
    const runs = [0, 1, 2, 3].map((q) => {
      const w = walled(n, q, [[9, 14, 2, 2], [9, 11, 1, 2], [12, 9, 1, 2]]);
      const u = [[12.25, 10], [12, 11]].map(([x, y]) => w.spawn('serf', 0, ...turnPoint(Math.round(x * FP), Math.round(y * FP), q, n)));
      const [gx, gy] = turnPoint(30 * FP + FP / 2, 8 * FP + (3 * FP) / 4, q, n);
      w.step(u.map((e) => ({ player: 0, kind: 'move' as const, ids: [e.id], x: gx, y: gy })));
      const done = [0, 0];
      while (w.tick < ticks(25)) {
        w.step([]);
        u.forEach((e, i) => (done[i] ||= e.order ? 0 : w.tick));
      }
      return { done, searches: w.grid.searches };
    });
    for (const r of runs) {
      for (const t of r.done) expect(t).toBeGreaterThan(0);
      expect(r.done).toEqual(runs[0].done);
      // One each to set out, none again and again once there.
      expect(r.searches).toBeLessThanOrEqual(3);
    }
  });

  it('ends the orders of a group whose block falls past the map\'s edge', () => {
    const n = 48;
    for (const q of [0, 1, 2, 3]) {
      const w = walled(n, q, []);
      const u = block(w, 0, 36, 20, 20, 6, q, n);
      const [gx, gy] = turnPoint(FP, 24 * FP, q, n);
      w.step([{ player: 0, kind: 'move', ids: u.map((e) => e.id), x: gx, y: gy }]);
      while (w.tick < ticks(40) && u.some((e) => e.order)) w.step([]);
      expect(u.filter((e) => e.order).length, `turn ${q}`).toBe(0);
      for (const e of u) expect(e.x >= 0 && e.y >= 0 && e.x <= n * FP && e.y <= n * FP).toBe(true);
    }
  });
});

describe('a body pushed against the corner its way grazes', () => {
  it('slides along a Forge instead of pressing at it, from the four quarter turns (Codex 122a review 5, point 4)', () => {
    const n = 36;
    const runs = [0, 1, 2, 3].map((q) => {
      const w = new World(flat(n), 2);
      const [tx, ty] = rotateFootprint(n, 14, 11, (DEFS.forge as BuildingDef).size, q);
      w.spawn('forge', 0, tx * FP, ty * FP);
      const u = [[15, 11], [14.5, 9]].map(([x, y]) => w.spawn('serf', 0, ...turnPoint(x * FP, y * FP, q, n)));
      const [gx, gy] = turnPoint(15 * FP, 29 * FP, q, n);
      w.step([{ player: 0, kind: 'move', ids: u.map((e) => e.id), x: gx, y: gy }]);
      const done = [0, 0];
      while (w.tick < 200) {
        w.step([]);
        u.forEach((e, i) => (done[i] ||= e.order ? 0 : w.tick));
      }
      return { done, searches: w.grid.searches };
    });
    for (const r of runs) {
      expect(r.done).toEqual(runs[0].done);
      // The one search of the order; the second Serf pressed 11 ticks at the corner and searched again (there at 130).
      expect(r.searches).toBe(1);
      expect(r.done[1]).toBeGreaterThan(0);
      expect(r.done[1]).toBeLessThan(125);
    }
  });
});

describe('800 units ordered across Carrefour (QA 0.9.202, M1)', () => {
  // The QA's probe set them in rings round the map's middle and round a headquarters: some on a plateau with no ramp
  // (31-41, 31-41) and its two ledges, some in the low pocket behind the minerals (0-8, 0-8). Those have no way out,
  // on 0.9.199 as now: they go as near as they can. Every unit with a way arrives.
  it.each([
    ['round the middle', 'mid'],
    ['round the headquarters', 'hq'],
  ] as const)('%s: every unit with a way gets there', (_, where) => {
    const w = createMatch(['humains', 'z'], undefined, 'carrefour');
    const g = w.grid;
    const W = g.width;
    const hq = [...w.entities.values()].find((e) => e.owner === 0 && e.def.kind === 'building')!;
    const [cx, cy] = where === 'mid' ? [Math.floor(W * 0.32), Math.floor(g.height * 0.32)] : [Math.floor(hq.x / FP), Math.floor(hq.y / FP)];
    const u: Entity[] = [];
    for (let r = 4; u.length < 800 && r < 40; r++)
      for (let dx = -r; dx <= r && u.length < 800; dx++)
        for (let dy = -r; dy <= r && u.length < 800; dy++) {
          const [x, y] = [cx + dx, cy + dy];
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || x < 1 || y < 1 || x >= W - 1 || y >= g.height - 1 || g.blocked[y * W + x]) continue;
          u.push(w.spawn('legionnaire', 0, x * FP + FP / 2, y * FP + FP / 2));
        }
    const [gx, gy] = [64, 48];
    const way = (e: Entity) => {
      const p = g.findPath(tileOf(e.x), tileOf(e.y), gx, gy);
      return p.length > 0 && p[p.length - 1] === gy * W + gx;
    };
    const going = u.filter(way);
    expect(going.length).toBeGreaterThan(600);
    w.step([{ player: 0, kind: 'move', ids: u.map((e) => e.id), x: gx * FP + FP / 2, y: gy * FP + FP / 2 }]);
    while (w.tick < ticks(90) && u.some((e) => e.order)) w.step([]);
    for (const e of u) expect(e.order).toBeNull();
    // A block of 800 is some 30 tiles across.
    for (const e of going) expect(Math.hypot(e.x / FP - gx - 0.5, e.y / FP - gy - 0.5)).toBeLessThan(24);
  }, 120_000);
});
