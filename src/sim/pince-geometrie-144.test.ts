import { describe, expect, it } from 'vitest';
import { DEFS, type UnitDef } from '../data';
import { CLIFF_FOOT, type Dir, type GameMap } from '../map';
import { FP } from './fixed';
import { KEEP_OFF } from './grid';
import { pathFor } from './movement';
import { createMatch } from './setup';
import { World } from './world';

/**
 * Backlog 144: pinched tiles from the real ground, the cliffs' feet and the bodies' radii. The feet hold a body
 * CLIFF_FOOT and its radius (up to KEEP_OFF) off each plateau's corner; a pinched tile's two corners are 1.41 tile apart.
 */
const MAPS = ['asteroides', 'carrefour', 'l-anneau', 'le-col', 'les-ponts', 'origine', 'quatre-contre-quatre', 'sanctuaire-grand', 'sanctuaire-six', 'sanctuaire', 'trois-contre-trois', 'ville-nuit'];

describe('pinched tiles, from the ground (backlog 144)', () => {
  it('no body passes between a pinched tile\'s two feet: its halves hold for every unit', () => {
    for (const [type, d] of Object.entries(DEFS)) {
      if (d.kind !== 'unit') continue;
      const c = Math.min((d as UnitDef).radius * FP, KEEP_OFF);
      expect(2 * (CLIFF_FOOT * FP + c), type).toBeGreaterThan(Math.SQRT2 * FP);
    }
  });

  it('on the maps shipped, no step between feet at both its ends but by a pinched or narrow tile, no field by a pinched tile', () => {
    for (const id of MAPS) {
      const w = createMatch(['humains', 'humains'], undefined, id);
      const g = w.grid as unknown as { width: number; height: number; feet: Uint8Array; steps: Uint8Array; inside(x: number, y: number): boolean; narrow(x: number, y: number): boolean; pinched(t: number): boolean; open(x: number, y: number): boolean; canStep(ax: number, ay: number, bx: number, by: number, through: boolean): boolean };
      const W = g.width;
      const F = (x: number, y: number) => (g.inside(x, y) ? g.feet[y * W + x] : 0);
      const odd = (a: number, b: number) => g.narrow(a % W, Math.floor(a / W)) || g.narrow(b % W, Math.floor(b / W)) || g.pinched(a) || g.pinched(b);
      // Feet bits: sides 1 N, 2 E, 4 S, 8 W; corners 16 NW, 32 NE, 64 SE, 128 SW.
      for (let y = 0; y < g.height; y++)
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          if (x + 1 < W && g.steps[i] & 2 && (F(x, y) & 33 || F(x + 1, y) & 17) && (F(x, y) & 68 || F(x + 1, y) & 132)) expect(odd(i, i + 1), `${id} (${x}, ${y}) east`).toBe(true);
          if (y + 1 < g.height && g.steps[i] & 4 && (F(x, y) & 136 || F(x, y + 1) & 24) && (F(x, y) & 66 || F(x, y + 1) & 34)) expect(odd(i, i + W), `${id} (${x}, ${y}) south`).toBe(true);
        }
      for (const f of w.entities.values()) {
        if (f.def.kind !== 'resource') continue;
        const [tx, ty] = [Math.floor(f.x / FP), Math.floor(f.y / FP)];
        for (let y = ty - 1; y <= ty + 1; y++) for (let x = tx - 1; x <= tx + 1; x++) if ((x !== tx || y !== ty) && g.inside(x, y) && g.open(x, y) && g.canStep(x, y, tx, ty, true)) expect(g.pinched(y * W + x), `${id} field (${tx}, ${ty})`).toBe(false);
      }
    }
  });
});

const N = 64;
const turn = (x: number, y: number, q: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [N * FP - y, x];
  return [x, y];
};
const tile = (x: number, y: number, q: number): number => {
  for (let k = 0; k < q; k++) [x, y] = [N - 1 - y, x];
  return y * N + x;
};
const ground = (q: number, high: (x: number, y: number) => boolean, ramp = false): GameMap => {
  const map: GameMap = { width: N, height: N, level: new Uint8Array(N * N), ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (high(x, y)) map.level[tile(x, y, q)] = 1;
  if (ramp)
    for (let y = 21; y < 25; y++)
      for (let x = 47; x < 50; x++) {
        map.ramp[tile(x, y, q)] = (['N', 'E', 'S', 'W'] as Dir[])[q];
        map.rampStep[tile(x, y, q)] = y - 21;
      }
  return map;
};

describe('a goal out of every body\'s reach by a cliff (backlog 144)', () => {
  // A plateau north of row 21, up by a ramp at x 47..49; a slot a tile wide into it at x 20, rows 18 to 20, held shut by
  // the feet either side. Sent into it from below: the plateau's tile beside it was a little nearer, a walk round by
  // the ramp (345 ticks on 0.9.278).
  it.each([0, 1, 2, 3])('a Serf sent into a shut slot stays at its mouth, not round by the ramp onto the plateau (turn %i)', (q) => {
    const run = (q: number) => {
      const w = new World(ground(q, (x, y) => y < 21 && !(x === 20 && y >= 18), true), 2);
      const u = w.spawn('serf', 0, ...turn(20.5 * FP, 24 * FP, q));
      const [gx, gy] = turn(20.5 * FP, 18.5 * FP, q);
      w.step([{ player: 0, kind: 'move', ids: [u.id], x: gx, y: gy }]);
      let [t, top] = [0, Infinity];
      for (; t < 400 && u.order; t++) {
        w.step([]);
        top = Math.min(top, turn(u.x, u.y, (4 - q) % 4)[1]);
      }
      return { t, top, at: turn(u.x, u.y, (4 - q) % 4) };
    };
    const r = run(q);
    expect(r.t).toBeLessThan(60);
    expect(r.top).toBeGreaterThan(20 * FP);
    expect(Math.hypot(r.at[0] - 20.5 * FP, r.at[1] - 18.5 * FP)).toBeLessThan(2.5 * FP);
    expect(r).toEqual(run(0));
  });

  it('a search with a limit gives up only when every way to the goal costs more, else finds the same way', () => {
    const w = new World(ground(0, (x, y) => y < 21 && !(x === 20 && y >= 18), true), 2);
    const g = w.grid;
    const full = g.findPath(20, 24, 20, 17);
    expect(g.pathCut).toBe(false);
    expect(full.length).toBeGreaterThan(20);
    const [s, t] = [24 * g.width + 20, 17 * g.width + 20];
    // Each step costs 10 or 14: dearer than 10 a tile short of its length, the way is cut; at 14 a tile, never.
    expect(g.findPathFrom([s], [t], 41, 49, 41, 35, false, undefined, undefined, 10 * full.length - 1)).toEqual([]);
    expect(g.pathCut).toBe(true);
    expect(g.findPathFrom([s], [t], 41, 49, 41, 35, false, undefined, undefined, 14 * full.length)).toEqual(full);
    expect(g.pathCut).toBe(false);
    // Through pathFor: a way cut is neither lent nor kept as a failure; the whole way, long, is lent.
    const u = w.spawn('serf', 0, 20.5 * FP, 24.5 * FP);
    const [lent, failed] = [w.searched.length, w.regions.flatMap((r) => r.failed).length];
    expect(pathFor.call(w, u, 20, 17, undefined, undefined, undefined, undefined, 3)).toEqual([]);
    expect(g.pathCut).toBe(true);
    expect([w.searched.length, w.regions.flatMap((r) => r.failed).length]).toEqual([lent, failed]);
    expect(pathFor.call(w, u, 20, 17).length).toBeGreaterThan(20);
    expect(w.searched.length).toBe(lent + 1);
  });

  it('on Origine, a Serf by the dead end at (91, 70) is not sent round the map', () => {
    const w = createMatch(['humains', 'humains'], undefined, 'origine');
    const u = w.spawn('serf', 0, 95232, 71168);
    w.step([{ player: 0, kind: 'move', ids: [u.id], x: 93820, y: 71768 }]);
    let t = 0;
    for (; t < 400 && u.order; t++) w.step([]);
    expect(t).toBeLessThan(60);
    expect(Math.hypot(u.x - 93820, u.y - 71768)).toBeLessThan(2 * FP);
  });

  // Point 144's field reached only by a pinched tile: the tile (20, 20) pinched by plateaux at (21, 19) and (19, 21),
  // the field south of it, its other sides shut. From either half, no body comes within reach of it (its feet hold it
  // 0.8 tile and more off their corners): the workers sent there turn to another field, a search or so each.
  it.each([0, 1, 2, 3])('a field reached only by a pinched tile: its workers turn to another (turn %i)', (q) => {
    const run = (q: number) => {
      const shut = [[21, 19], [19, 21], [21, 21], [19, 22], [20, 22], [21, 22]];
      const w = new World(ground(q, (x, y) => shut.some(([a, b]) => a === x && b === y)), 2);
      expect(w.grid.pinched(tile(20, 20, q))).toBe(true);
      const f = w.spawn('minerai', -1, ...turn(20.5 * FP, 21.5 * FP, q));
      const other = w.spawn('minerai', -1, ...turn(22.5 * FP, 25.5 * FP, q));
      const out: unknown[] = [];
      for (const [sx, sy] of [[20, 14], [26, 20], [14, 20]]) {
        const s = w.spawn('serf', 0, ...turn((sx + 0.5) * FP, (sy + 0.5) * FP, q));
        w.setOrder(s, { kind: 'gather', target: f.id, phase: 'go', timer: 0 });
        const s0 = w.grid.searches;
        for (let t = 0; t < 400; t++) w.step([]);
        out.push([s.carry, w.grid.searches - s0, f.amount === 2500, (s.order as { target?: number } | null)?.target ?? 0]);
      }
      return { out, other: other.amount };
    };
    const r = run(q);
    for (const [carry, searches, untouched] of r.out as [number, number, boolean][]) {
      expect(carry).toBeGreaterThan(0);
      expect(searches).toBeLessThanOrEqual(3);
      expect(untouched).toBe(true);
    }
    expect(r).toEqual(run(0));
  });
});
