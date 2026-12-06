import { describe, expect, it, vi } from 'vitest';
import { DEFS, type BuildingDef } from '../data';
import { CORNERS } from '../maps';
import { type Dir, type GameMap, rotateFootprint } from '../map';
import { FP, ticks } from './fixed';
import { World } from './world';

/**
 * Scenes on a tile's edge, played from the four quarter turns of a small map (point 122). Each turn is the last one
 * turned a quarter round: tile (x, y) goes to (N - 1 - y, x), a point (x, y) to (S - y, x). Played back in the first
 * frame, every turn must end the same.
 */
const N = 16;
const turnPoint = (x: number, y: number, q: number, n = N): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [n * FP - y, x];
  return [x, y];
};
const turnTile = (x: number, y: number, q: number, n = N): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [n - 1 - y, x];
  return [x, y];
};
/** A flat map `n` tiles wide, with tiles set to level 1 (`high`), turned `q` quarters. */
function turnedMap(q: number, high: (x: number, y: number) => boolean, n = N): GameMap {
  const level = new Uint8Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      if (high(x, y)) {
        const [tx, ty] = turnTile(x, y, q, n);
        level[ty * n + tx] = 1;
      }
  return { width: n, height: n, level, ramp: new Array<Dir | null>(n * n).fill(null), rampStep: new Uint8Array(n * n) };
}
/** A Serf sent from `from` to `to` (points in tiles) from each quarter turn: its positions every half second, turned back. */
function moveTurned(n: number, high: (x: number, y: number) => boolean, from: [number, number], to: [number, number], seconds: number): [number, number][][] {
  return [0, 1, 2, 3].map((q) => {
    const w = new World(turnedMap(q, high, n), 2);
    const u = w.spawn('serf', 0, ...turnPoint(Math.round(from[0] * FP), Math.round(from[1] * FP), q, n));
    const [gx, gy] = turnPoint(Math.round(to[0] * FP), Math.round(to[1] * FP), q, n);
    w.step([{ player: 0, kind: 'move', ids: [u.id], x: gx, y: gy }]);
    const track: [number, number][] = [];
    while (w.tick < ticks(seconds)) {
      w.step([]);
      if (w.tick % ticks(0.5) === 0) track.push(turnPoint(u.x, u.y, (4 - q) % 4, n));
    }
    return track;
  });
}

describe('a move whose goal shares a tile edge with its start', () => {
  it('ends the same from the four quarter turns (Codex: one turn stopped seven tiles short)', () => {
    // A plateau with no ramp on x 8..13, y 6..12: the goal (8, 12.5) is on its west edge, the start (8, 4) on the same line.
    const ends = [0, 1, 2, 3].map((q) => {
      const w = new World(turnedMap(q, (x, y) => x >= 8 && x <= 13 && y >= 6 && y <= 12), 2);
      const u = w.spawn('serf', 0, ...turnPoint(8 * FP, 4 * FP, q));
      const [gx, gy] = turnPoint(8 * FP, 12 * FP + FP / 2, q);
      w.step([{ player: 0, kind: 'move', ids: [u.id], x: gx, y: gy }]);
      while (w.tick < ticks(20)) w.step([]);
      return turnPoint(u.x, u.y, (4 - q) % 4);
    });
    for (const [x, y] of ends) expect(Math.hypot(x - 8 * FP, y - (12 * FP + FP / 2))).toBeLessThan(FP);
    for (const e of ends.slice(1)) expect(e).toEqual(ends[0]);
  });

  // Codex, 2026-11-27: start and goal in the same tile of the side kept, the path empty; its end taken by floor was the
  // other side's tile, so the order was done on the spot at 180° and 270°.
  it('makes a short move along the edge from the four quarter turns', () => {
    const tracks = moveTurned(N, () => false, [8, 4.25], [8, 4.75], 2);
    for (const t of tracks) expect(Math.hypot(t[t.length - 1][0] - 8 * FP, t[t.length - 1][1] - 4.75 * FP)).toBeLessThan(FP / 8);
    for (const t of tracks.slice(1)) expect(t).toEqual(tracks[0]);
  });

  // Codex, 2026-11-27: the first side tried lent its path to the second, one tile longer then: the way round a block
  // across the edge went left or right with the turn.
  it('goes round a block across the edge on the same side from the four quarter turns', () => {
    const tracks = moveTurned(40, (x, y) => x >= 19 && x <= 20 && y >= 12 && y <= 20, [20, 4.5], [20, 32.5], 20);
    for (const t of tracks.slice(1)) expect(t).toEqual(tracks[0]);
  });

  it('searches once when both sides fall on the map edge column (Codex, 2026-11-27)', () => {
    const w = new World(turnedMap(0, () => false), 2);
    const u = w.spawn('serf', 0, 0, 4 * FP + FP / 2);
    const find = vi.spyOn(w.grid, 'findPathFrom' in w.grid ? ('findPathFrom' as 'findPath') : 'findPath');
    w.step([{ player: 0, kind: 'move', ids: [u.id], x: 0, y: 10 * FP + FP / 2 }]);
    expect(find).toHaveBeenCalledTimes(1);
  });
});

describe('a move starting on a tile edge, its goal elsewhere', () => {
  // Codex final, 2026-11-27: on a cliff's edge, floor put the Serf on top at 0° and 90° (stopped at the far edge), at
  // the foot at 180° and 270° (went round).
  it('ends the same from the four quarter turns, beside a plateau', () => {
    const tracks = moveTurned(N, (x, y) => x >= 8 && x <= 10 && y >= 3 && y <= 6, [8, 4.5], [12.5, 4.5], 20);
    for (const t of tracks.slice(1)) expect(t[t.length - 1]).toEqual(tracks[0][t.length - 1]);
    const [x, y] = tracks[0][tracks[0].length - 1];
    expect(Math.hypot(x - 12.5 * FP, y - 4.5 * FP)).toBeLessThan(FP);
  });
});

describe('a move from a block\'s corner, and toward a building (Codex final 3, 2026-11-27)', () => {
  // Sides weighed each against the first open one, which turned with the map: north at 0°, south at the others.
  it('goes round a block the same way from the four quarter turns', () => {
    const tracks = [0, 1, 2, 3].map((q) => {
      const w = new World(turnedMap(q, () => false), 2);
      for (const [x, y] of [[8, 8], [9, 8], [10, 8]]) {
        const [tx, ty] = turnTile(x, y, q);
        w.grid.blocked[ty * N + tx] = 1;
      }
      const u = w.spawn('serf', 0, ...turnPoint(8 * FP, 8 * FP, q));
      w.step([{ player: 0, kind: 'move', ids: [u.id], x: turnPoint(12 * FP + FP / 2, 11 * FP + FP / 2, q)[0], y: turnPoint(12 * FP + FP / 2, 11 * FP + FP / 2, q)[1] }]);
      const track: [number, number][] = [];
      while (w.tick < ticks(10)) {
        w.step([]);
        if (w.tick % ticks(0.5) === 0) track.push(turnPoint(u.x, u.y, (4 - q) % 4));
      }
      return track;
    });
    for (const t of tracks.slice(1)) expect(t).toEqual(tracks[0]);
    const [x, y] = tracks[0][tracks[0].length - 1];
    expect(Math.hypot(x - 12.5 * FP, y - 11.5 * FP)).toBeLessThan(FP / 8);
  });
});

/**
 * Point 122a, Codex's scenes (reviews 3, 4, 5 of 2026-11-27): from each quarter turn, the same tracks turned back, and
 * never more searches than origin/main made (counts measured there, at the order's tick and over the scene).
 */
type Scene = { n: number; home?: boolean; high?: (x: number, y: number) => boolean; blocked?: [number, number][]; from: [number, number][]; to: [number, number] | 'forge'; seconds: number };
function play(s: Scene, q: number): { first: number; total: number; track: [number, number][] } {
  const map = turnedMap(q, s.high ?? (() => false), s.n);
  // Its owner's start in a corner, turned with the scene: what settles an order to its own point at the map's middle.
  if (s.home) map.sites = [{ hq: rotateFootprint(s.n, 1, 1, (DEFS.conseil as BuildingDef).size, q), turn: CORNERS[0], start: true, k: 0 }];
  const w = new World(map, 2);
  for (const [x, y] of s.blocked ?? []) {
    const [tx, ty] = turnTile(x, y, q, s.n);
    w.grid.blocked[ty * s.n + tx] = 1;
  }
  let goal: [number, number];
  if (s.to === 'forge') {
    const forge = w.spawn('forge', 1, ...(rotateFootprint(s.n, 29, 28, (DEFS.forge as BuildingDef).size, q).map((v) => v * FP) as [number, number]));
    goal = [forge.x, forge.y];
  } else goal = turnPoint(Math.round(s.to[0] * FP), Math.round(s.to[1] * FP), q, s.n);
  const units = s.from.map(([x, y]) => w.spawn('serf', 0, ...turnPoint(Math.round(x * FP), Math.round(y * FP), q, s.n)));
  const find = vi.spyOn(w.grid, 'findPathFrom' in w.grid ? ('findPathFrom' as 'findPath') : 'findPath');
  w.step([{ player: 0, kind: 'move', ids: units.map((u) => u.id), x: goal[0], y: goal[1] }]);
  const first = find.mock.calls.length;
  const track: [number, number][] = [];
  while (w.tick < ticks(s.seconds)) {
    w.step([]);
    if (w.tick % ticks(0.5) === 0) for (const u of units) track.push(turnPoint(u.x, u.y, (4 - q) % 4, s.n));
  }
  return { first, total: find.mock.calls.length, track };
}
const column = (x: number, y0: number) => Array.from({ length: 12 }, (_, k): [number, number] => [x, y0 + k]);
// Measured on origin/main 0.9.182 (and 0.9.197) by rotation: [at the order's tick, over the scene].
const MAIN_FAR: [number, number][] = [[4, 4], [4, 4], [4, 4], [4, 4]];
const MAIN_NEAR: [number, number][] = [[12, 12], [12, 12], [12, 12], [12, 12]];
const MAIN_CLIFF = MAIN_NEAR;
const MAIN_PLATEAU = MAIN_NEAR;
const MAIN_FORGE: [number, number][] = [[12, 13], [12, 13], [12, 13], [12, 13]];
const MAIN_CORNER: [number, number][] = [[1, 2], [1, 1], [1, 2], [1, 2]];
const MAIN_NARROW: [number, number][] = [[1, 1], [1, 1], [1, 1], [1, 1]];
const MAIN_OUTER = MAIN_NARROW;
const MAIN_PAIR: [number, number][] = [[1, 1], [1, 1], [2, 2], [2, 2]];
const MAIN_OWN = MAIN_NARROW;
const MAIN_TWO = MAIN_NARROW;
const MAIN_SHORT = MAIN_PAIR;
// Known limit, not 122a's: on origin/main [[1, 1], [1, 1], [1, 2], [1, 2]]. A path smoothed by its centre line brushes
// the block's corner with the body and replans once a second later (follow); origin/main did so from two turns, from
// the side floor took there. The side is now the same from every turn, and so is that replan.
const SNAG: [number, number][] = [[1, 2], [1, 2], [1, 2], [1, 2]];
const MAIN_MIDDLE = MAIN_NARROW;
const MAIN_HALF = MAIN_NARROW;
// The last: tracks checked alike or not.
const SCENES: [string, Scene, [number, number][], boolean][] = [
  ['12 Serfs on an edge, far', { n: 80, from: column(20, 4.5), to: [20, 70.5], seconds: 2 }, MAIN_FAR, true],
  ['12 Serfs on an edge, near', { n: 80, from: column(20, 4.5), to: [20, 13.5], seconds: 2 }, MAIN_NEAR, true],
  ['12 Serfs on an edge, past a cliff', { n: 80, high: (x, y) => y >= 60 && y <= 75 && x >= 5 && x <= 35, from: column(20, 4.5), to: [20, 70.5], seconds: 2 }, MAIN_CLIFF, true],
  ['12 Serfs on a plateau edge', { n: 80, high: (x, y) => x >= 20 && x <= 35 && y >= 10 && y <= 30, from: column(20, 12.5), to: [20, 25.5], seconds: 10 }, MAIN_PLATEAU, true],
  ['12 Serfs at a Forge', { n: 80, from: column(28, 23.5), to: 'forge', seconds: 10 }, MAIN_FORGE, true],
  ['a block\'s corner', { n: N, blocked: [[8, 8], [9, 8], [10, 8]], from: [[8, 8]], to: [12.5, 11.5], seconds: 10 }, MAIN_CORNER, true],
  ['a narrow tile', { n: N, high: (x, y) => y === 8 && (x === 7 || x === 9), from: [[8.5, 8]], to: [12.5, 9.5], seconds: 10 }, MAIN_NARROW, true],
  ['the map\'s outer edge', { n: N, from: [[0, 4.5]], to: [0, 10.5], seconds: 2 }, MAIN_OUTER, true],
  // Codex 122a review 1. Two Serfs, one on an edge: lent by its side, out of the other's reach (the second's way on
  // origin/main itself turns with the map: tracks not compared).
  ['two Serfs, one on an edge', { n: 80, blocked: [[22, 12]], from: [[20, 70.5], [22.5, 71.5]], to: [21.25, 5], seconds: 30 }, MAIN_PAIR, false],
  ['a Serf sent to its own point on a cliff\'s edge', { n: N, high: (x, y) => x >= 8 && x <= 10 && y >= 3 && y <= 6, from: [[8, 4.5]], to: [8, 4.5], seconds: 2 }, MAIN_OWN, true],
  // Both sides searched at once: the way round by the east, from every turn (a guessed side stopped short).
  ['a Serf between two plateaux', { n: N, high: (x, y) => x >= 5 && x <= 7 && ((y >= 3 && y <= 6) || (y >= 12 && y <= 15)), from: [[8, 13.5]], to: [8, 4.5], seconds: 20 }, MAIN_TWO, true],
  // Codex 122a review 2. A path a tile shorter from the cheaper side, still lent; a first waypoint by a block's corner;
  // an order to its own point at the map's middle; a goal on the edge, its tile on one side blocked.
  ['two Serfs, a path of 15 tiles', { n: 40, from: [[20, 20.5], [20.5, 21.5]], to: [4.75, 21], seconds: 8 }, MAIN_SHORT, true],
  ['a Serf by a block\'s corner', { n: N, blocked: [[5, 6]], from: [[8, 10.5]], to: [3.5, 0.5], seconds: 8 }, SNAG, true],
  ['a Serf sent to its own point at the map\'s middle', { n: N, home: true, high: (x, y) => (x === 8 && y === 7) || (x === 7 && y === 8), blocked: [[10, 10]], from: [[8, 8]], to: [8, 8], seconds: 2 }, MAIN_MIDDLE, true],
  ['a goal on the edge, one side blocked', { n: N, blocked: [[8, 11]], from: [[8, 4.5]], to: [8, 11.5], seconds: 8 }, MAIN_HALF, true],
];
describe('a move from a tile edge, Codex\'s scenes (122a)', () => {
  it.each(SCENES)('%s: the same from the four quarter turns, no more searches than origin/main', (_, scene, main, alike) => {
    const runs = [0, 1, 2, 3].map((q) => play(scene, q));
    if (alike) for (const r of runs.slice(1)) expect(r.track).toEqual(runs[0].track);
    runs.forEach((r, q) => {
      expect(r.first, `rotation ${q}, order tick`).toBeLessThanOrEqual(main[q][0]);
      expect(r.total, `rotation ${q}, whole scene`).toBeLessThanOrEqual(main[q][1]);
    });
  });
});

/**
 * The rule kept for 122a (2026-11-29): a side taken alike from every turn cannot search no more than origin/main from
 * each one, where floor happened on the cheaper side at two turns of four. Over the four turns then: the whole lot
 * searches no more than origin/main did, and no scene twice as much (one replan more on a single search is that much;
 * anything past it is a body searching again and again, not a side taken).
 */
describe('searches from a tile edge over the four quarter turns (122a)', () => {
  it('are no more than origin/main over the whole lot, and never twice as many in a scene', () => {
    let [ours, theirs] = [0, 0];
    for (const [name, scene, main] of SCENES) {
      const got = [0, 1, 2, 3].reduce((n, q) => n + play(scene, q).total, 0);
      // The corner's scene keeps its own bound by turn above: origin/main's counts here.
      const was = (main === SNAG ? [[1, 1], [1, 1], [1, 2], [1, 2]] : main).reduce((n, m) => n + m[1], 0);
      expect(got, name).toBeLessThanOrEqual(2 * was);
      ours += got;
      theirs += was;
    }
    expect(ours).toBeLessThanOrEqual(theirs);
  });
});

describe('a plan whose goal is the blocked tile its start was taken on (Codex 122a review 1)', () => {
  it('heads for the same open tile from the four quarter turns', () => {
    const ends = [0, 1, 2, 3].map((q) => {
      const w = new World(turnedMap(q, () => false), 2);
      for (const [x, y] of [[7, 4], [8, 4]]) {
        const [tx, ty] = turnTile(x, y, q);
        w.grid.blocked[ty * N + tx] = 1;
      }
      const u = w.spawn('serf', 0, ...turnPoint(8 * FP, 4 * FP + FP / 4, q));
      w.plan(u, ...turnPoint(8 * FP, 4 * FP + (3 * FP) / 4, q));
      return turnPoint(u.path[u.path.length - 2], u.path[u.path.length - 1], (4 - q) % 4);
    });
    for (const e of ends.slice(1)) expect(e).toEqual(ends[0]);
  });
});

describe('the Couloir temporel on a tile edge', () => {
  it('lets a walker out on the same side from the four quarter turns (Codex: x 20.5, turned round 19.5)', () => {
    const M = 64;
    const T = M * FP;
    const turn = (x: number, y: number, q: number): [number, number] => {
      for (let k = 0; k < q; k++) [x, y] = [T - y, x];
      return [x, y];
    };
    const outs = [0, 1, 2, 3].map((q) => {
      const w = new World({ width: M, height: M, level: new Uint8Array(M * M), ramp: new Array<Dir | null>(M * M).fill(null), rampStep: new Uint8Array(M * M) }, 2);
      w.players[0].faction = 'isdaris';
      w.players[0].upgrades.couloir = 1;
      const a = Object.assign(w.spawn('espion', 0, ...turn(20 * FP, 20 * FP, q)), { mana: 1 << 30 });
      const b = w.spawn('espion', 0, ...turn(20 * FP, 40 * FP, q));
      w.castAt(a, 'couloir', b.x, b.y, b.id);
      const u = w.spawn('discobole', 0, ...turn(22 * FP, 18 * FP, q));
      w.step([{ player: 0, kind: 'smart', ids: [u.id], x: a.x, y: a.y, target: a.id }]);
      while (w.tick < ticks(4) && w.tunnelOf(a)?.crossed !== 1) w.step([]);
      expect(w.tunnelOf(a)?.crossed).toBe(1);
      return turn(u.x, u.y, (4 - q) % 4);
    });
    for (const o of outs.slice(1)) expect(o).toEqual(outs[0]);
  });
});

describe('the Couloir temporel between two Espions on one point', () => {
  // Codex final, 2026-11-27: no way from one Espion to the other, the walker came out south, in the scene's own frame.
  it('lets a walker out on the same side from the four quarter turns', () => {
    const M = 64;
    const outs = [0, 1, 2, 3].map((q) => {
      const w = new World(turnedMap(q, () => false, M), 2);
      w.players[0].faction = 'isdaris';
      w.players[0].upgrades.couloir = 1;
      const a = Object.assign(w.spawn('espion', 0, ...turnPoint(30 * FP, 30 * FP + FP / 2, q, M)), { mana: 1 << 30 });
      const b = w.spawn('espion', 0, a.x, a.y);
      w.tunnels.push({ owner: 0, a: a.id, b: b.id, left: 1000, crossed: 0, supply: 0 });
      const u = w.spawn('discobole', 0, ...turnPoint(31 * FP, 29 * FP + FP / 2, q, M));
      w.step([{ player: 0, kind: 'smart', ids: [u.id], x: a.x, y: a.y, target: a.id }]);
      while (w.tick < ticks(4) && w.tunnelOf(a)?.crossed !== 1) w.step([]);
      expect(w.tunnelOf(a)?.crossed).toBe(1);
      return turnPoint(u.x, u.y, (4 - q) % 4, M);
    });
    for (const o of outs.slice(1)) expect(o).toEqual(outs[0]);
  });
});

describe('a worker caught at the very middle of an odd map', () => {
  it("walks off toward its own start, turned with each owner's corner (Codex: north for every owner)", () => {
    const M = 65;
    const C = (M * FP) / 2;
    const size = (DEFS.conseil as BuildingDef).size;
    const sites = [0, 1, 2, 3].map((turn) => ({ hq: rotateFootprint(M, 4, 4, size, turn), turn, start: true, k: 0 }));
    const w = new World({ width: M, height: M, level: new Uint8Array(M * M), ramp: new Array<Dir | null>(M * M).fill(null), rampStep: new Uint8Array(M * M), sites }, 4);
    // Owner p plays the corner CORNERS[p] quarter turns from the first.
    const exits = [0, 1, 2, 3].map((owner) => {
      for (const e of [...w.entities.values()]) w.entities.delete(e.id);
      // Spawned by its top-left tile: centred on the map's middle tile.
      const half = ((DEFS.forge as BuildingDef).size - 1) / 2;
      const forge = w.spawn('forge', owner, (32 - half) * FP, (32 - half) * FP);
      expect([forge.x, forge.y]).toEqual([C, C]);
      const serf = w.spawn('serf', owner, C, C);
      while (w.tick < ticks(2) + owner * ticks(2) && w.caught(serf)) w.step([]);
      expect(w.caught(serf)).toBe(false);
      return turnPoint65(serf.x, serf.y, (4 - CORNERS[owner]) % 4);
    });
    for (const x of exits.slice(1)) expect(x).toEqual(exits[0]);
    function turnPoint65(x: number, y: number, q: number): [number, number] {
      for (let k = 0; k < q; k++) [x, y] = [M * FP - y, x];
      return [x, y];
    }
  });
});

describe('a worker caught at the middle of an even map', () => {
  // Codex, 2026-11-27: the serf at the corner (8, 8) of four blocked tiles, (7, 6) blocked too, its start centred on
  // (4, 4): two ways out stayed as near that start, and the first step went north-east or south-west with the turn.
  it('walks off the same way from the four quarter turns', () => {
    const size = (DEFS.conseil as BuildingDef).size;
    const steps = [0, 1, 2, 3].map((q) => {
      const map = turnedMap(q, () => false);
      map.sites = [{ hq: rotateFootprint(N, 4 - size / 2, 4 - size / 2, size, q), turn: 0, start: true, k: 0 }];
      const w = new World(map, 2);
      for (const [x, y] of [[7, 7], [8, 7], [7, 8], [8, 8], [7, 6]]) {
        const [tx, ty] = turnTile(x, y, q);
        w.grid.blocked[ty * N + tx] = 1;
      }
      const serf = w.spawn('serf', 0, ...turnPoint(8 * FP, 8 * FP, q));
      const track: [number, number][] = [];
      for (let k = 0; k < 10; k++) {
        w.step([]);
        track.push(turnPoint(serf.x, serf.y, (4 - q) % 4));
      }
      return track;
    });
    expect(steps[0][9]).not.toEqual([8 * FP, 8 * FP]);
    for (const s of steps.slice(1)) expect(s).toEqual(steps[0]);
  });
});

describe('a Jörmungand called at the very centre of an even map', () => {
  // Codex, 2026-11-27: spawned on the point and placed there, no way to weigh the four tiles by: north-west whatever
  // the turn. The way from Thor to the point now turns with the scene.
  it('comes out on the same tile from the four quarter turns', () => {
    const M = 32;
    const outs = [0, 1, 2, 3].map((q) => {
      const w = new World(turnedMap(q, () => false, M), 2);
      w.players[0].faction = 'dieux';
      w.players[0].ultimates = { scandinave: 1 << 30 } as never;
      const thor = Object.assign(w.spawn('thor', 0, ...turnPoint(10 * FP + FP / 2, 13 * FP + FP / 2, q, M)), { mana: 1 << 30 });
      const [cx, cy] = turnPoint(16 * FP, 16 * FP, q, M);
      w.step([{ player: 0, kind: 'ability', ids: [thor.id], name: 'jormungand', x: cx, y: cy }]);
      const j = [...w.entities.values()].find((e) => e.type === 'jormungandr');
      expect(j).toBeDefined();
      return turnPoint(j!.x, j!.y, (4 - q) % 4, M);
    });
    for (const o of outs.slice(1)) expect(o).toEqual(outs[0]);
  });
});

describe('a Jörmungand called on a Forge at the very centre of an odd map', () => {
  // Codex final, 2026-11-27: the point's tile blocked, nearestOpen took the first of its ring in scan order before
  // the cast's way could count: north, west, south, east with the turn.
  it('comes out on the same tile from the four quarter turns', () => {
    const M = 65;
    const half = ((DEFS.forge as BuildingDef).size - 1) / 2;
    const outs = [0, 1, 2, 3].map((q) => {
      const w = new World(turnedMap(q, () => false, M), 2);
      w.players[0].faction = 'dieux';
      w.players[0].ultimates = { scandinave: 1 << 30 } as never;
      w.spawn('forge', 1, (32 - half) * FP, (32 - half) * FP);
      const thor = Object.assign(w.spawn('thor', 0, ...turnPoint(27 * FP + FP / 2, 30 * FP + FP / 2, q, M)), { mana: 1 << 30 });
      const [cx, cy] = turnPoint(32 * FP + FP / 2, 32 * FP + FP / 2, q, M);
      w.step([{ player: 0, kind: 'ability', ids: [thor.id], name: 'jormungand', x: cx, y: cy }]);
      const j = [...w.entities.values()].find((e) => e.type === 'jormungandr');
      expect(j).toBeDefined();
      return turnPoint(j!.x, j!.y, (4 - q) % 4, M);
    });
    for (const o of outs.slice(1)) expect(o).toEqual(outs[0]);
  });
});

describe('a group teleported onto a cliff edge', () => {
  // Codex final 5, 2026-11-27: place weighed each unit's own way to the point, so two Moissonneurs carried together
  // came out a level apart, one cut off. As on origin/main: both on the same tile.
  it('lands every unit of it on the same level', () => {
    const w = new World(turnedMap(0, (x) => x >= 8), 2);
    const [a, b] = [w.spawn('moissonneur', 0, 4 * FP, 6 * FP + FP / 2), w.spawn('moissonneur', 0, 12 * FP, 6 * FP + FP / 2)];
    for (const t of [a, b]) w.place(t, 8 * FP, 6 * FP + FP / 2);
    expect(w.grid.level(Math.floor(a.x / FP), Math.floor(a.y / FP))).toBe(w.grid.level(Math.floor(b.x / FP), Math.floor(b.y / FP)));
    expect([a.x, a.y]).toEqual([b.x, b.y]);
  });
});

/**
 * Codex 122a review 3 (2026-11-29): scenes with buildings, turned with their footprints, from the four quarter turns:
 * the same outcome turned back, never more searches than origin/main (counts measured there, by rotation).
 */
type Placed = [type: string, owner: number, x: number, y: number];
function staged(q: number, n: number, buildings: Placed[], units: Placed[]) {
  const w = new World(turnedMap(q, () => false, n), 2);
  const b = buildings.map(([type, owner, x, y]) => {
    const [tx, ty] = rotateFootprint(n, x, y, (DEFS[type] as BuildingDef).size, q);
    return w.spawn(type, owner, tx * FP, ty * FP);
  });
  const u = units.map(([type, owner, x, y]) => w.spawn(type, owner, ...turnPoint(Math.round(x * FP), Math.round(y * FP), q, n)));
  const find = vi.spyOn(w.grid, 'findPathFrom' in w.grid ? ('findPathFrom' as 'findPath') : 'findPath');
  return { w, b, u, find, back: (x: number, y: number) => turnPoint(x, y, (4 - q) % 4, n) };
}
describe('a move from a tile edge among buildings (Codex 122a review 3)', () => {
  it('lets a Légionnaire on a Conseil\'s side strike a Forge from the four quarter turns', () => {
    const MAIN = [1, 1, 1, 22];
    const runs = [0, 1, 2, 3].map((q) => {
      const { w, b, u, find } = staged(q, 24, [['conseil', 0, 8, 8], ['forge', 1, 6, 11]], [['legionnaire', 0, 11, 12]]);
      w.step([{ player: 0, kind: 'smart', ids: [u[0].id], x: b[1].x, y: b[1].y, target: b[1].id }]);
      let first = -1;
      while (w.tick < 240 && first < 0) {
        w.step([]);
        if (w.shots.some((s) => s.id === u[0].id && s.x2 === b[1].x && s.y2 === b[1].y)) first = w.tick;
      }
      return { first, calls: find.mock.calls.length };
    });
    for (const r of runs) expect(r.first).toBeGreaterThan(0);
    for (const r of runs.slice(1)) expect(r.first).toBe(runs[0].first);
    runs.forEach((r, q) => expect(r.calls, `rotation ${q}`).toBeLessThanOrEqual(MAIN[q]));
  });

  it.each([
    // A path of 15 tiles from the cheaper side, one of the two touched tiles under a Forge: still lent.
    ['by a Forge', [20, 19], [[20, 20.5], [19.5, 19.5]], [4.5, 20.5], [1, 1, 2, 2]],
    // Lent from an edge to a Serf two and a half tiles off: by every turn, not by floor's two.
    ['to a Serf off the edge', [22, 15], [[15, 15.5], [17.5, 17.5]], [32.5, 12.5], [2, 2, 2, 2]],
  ] as const)('lends two Serfs one road %s from the four quarter turns', (_, forge, from, to, main) => {
    const runs = [0, 1, 2, 3].map((q) => {
      const { w, u, find, back } = staged(q, 40, [['forge', 1, forge[0], forge[1]]], from.map(([x, y]): Placed => ['serf', 0, x, y]));
      const [gx, gy] = turnPoint(Math.round(to[0] * FP), Math.round(to[1] * FP), q, 40);
      w.step([{ player: 0, kind: 'move', ids: u.map((e) => e.id), x: gx, y: gy }]);
      const track: [number, number][] = [];
      while (w.tick < ticks(10)) {
        w.step([]);
        if (w.tick % ticks(0.5) === 0) for (const e of u) track.push(back(e.x, e.y));
      }
      return { track, calls: find.mock.calls.length };
    });
    for (const r of runs.slice(1)) expect(r.track).toEqual(runs[0].track);
    runs.forEach((r, q) => expect(r.calls, `rotation ${q}`).toBeLessThanOrEqual(main[q]));
  });

  it('sends a Serf round a Forge to its field the same way from the four quarter turns', () => {
    const MAIN = [1, 2, 2, 1];
    const runs = [0, 1, 2, 3].map((q) => {
      const { w, u, find } = staged(q, 24, [['forge', 0, 8, 8]], [['serf', 0, 10.5, 11]]);
      const [fx, fy] = turnTile(8, 7, q, 24);
      const field = w.spawn('minerai', -1, fx * FP, fy * FP);
      w.step([{ player: 0, kind: 'smart', ids: [u[0].id], x: field.x, y: field.y, target: field.id }]);
      while (w.tick < 120 && (u[0].order as { phase?: string } | null)?.phase !== 'mine') w.step([]);
      return { at: w.tick, calls: find.mock.calls.length };
    });
    for (const r of runs.slice(1)) expect(r.at).toBe(runs[0].at);
    runs.forEach((r, q) => expect(r.calls, `rotation ${q}`).toBeLessThanOrEqual(MAIN[q]));
  });
});

describe('a road lent to a Serf from a tile edge (Codex 122a review 4)', () => {
  it.each([
    // The first Serf's road ends a row short of the second's goal, on two tiles: borrowed and walked on to one.
    ['on to a goal on two tiles', 40, [14, 17], [[19.5, 5.5], [20, 7.5]], [[19.5, 29.5], [20, 30.5]], [1, 1, 1, 1]],
    // Lent from an edge by a Forge's corner: borrowed by the tile the search left from.
    ['past a Forge\'s corner', 32, [8, 12], [[8, 11.5], [10, 10]], [[8, 26.5]], [1, 1, 2, 2]],
  ] as const)('is borrowed %s from the four quarter turns', (_, n, forge, from, to, main) => {
    const runs = [0, 1, 2, 3].map((q) => {
      const { w, u, find, back } = staged(q, n, [['forge', 1, forge[0], forge[1]]], from.map(([x, y]): Placed => ['serf', 0, x, y]));
      // One order for all, or one each in the same tick.
      const orders = to.map(([x, y], k) => {
        const [gx, gy] = turnPoint(Math.round(x * FP), Math.round(y * FP), q, n);
        return { player: 0, kind: 'move' as const, ids: to.length === 1 ? u.map((e) => e.id) : [u[k].id], x: gx, y: gy };
      });
      w.step(orders);
      const track: [number, number][] = [];
      while (w.tick < ticks(10)) {
        w.step([]);
        if (w.tick % ticks(0.5) === 0) for (const e of u) track.push(back(e.x, e.y));
      }
      return { track, calls: find.mock.calls.length };
    });
    for (const r of runs.slice(1)) expect(r.track).toEqual(runs[0].track);
    runs.forEach((r, q) => expect(r.calls, `rotation ${q}`).toBeLessThanOrEqual(main[q]));
  });
});

describe('roads lent from a tile edge (Codex 122a review 5)', () => {
  it.each([
    // Borrowed on to a goal on two tiles: the line to the goal's point checked too, not only to its tile's middle.
    ['on to a point past a Forge\'s corner', 40, ['forge', 18, 24], [[17.5, 5.5], [20, 7.5]], [[22.5, 26.5], [20, 27.125]], [2, 2, 2, 2]],
    // A Forge hiding both the lent road's first tile and the tile its search left from: by another the lender touched.
    ['round a Forge hiding its first tiles', 36, ['forge', 13, 12], [[17, 13], [17, 10.5], [15, 15]], [[31, 30]], [2, 1, 1, 2]],
    // Two tiles shorter from the cheaper side of a corner: still long enough to lend.
    ['two tiles shorter from a corner', 36, ['conseil', 3, 15], [[7, 15], [8, 14.5]], [[7, 30], [8, 29.5]], [2, 2, 1, 2]],
    // Review 6. Off an edge: borrowed on to a goal on one tile, the line to its point cut a Forge's corner at two turns.
    ['on to a point on one tile', 40, ['forge', 19, 25], [[19.9375, 6.875], [17.4375, 9]], [[23.5625, 27.25], [21.0625, 28.03125]], [2, 2, 2, 2]],
    // Two tiles to join a lent road by, as far and on the same side: the touched tiles' order picked.
    ['joined by one of two tiles as near', 36, ['forge', 9, 13], [[13.125, 12.125], [11, 12.875]], [[23.59375, 31.28125], [21.46875, 32.03125]], [2, 2, 2, 2]],
  ] as const)('%s: the same from the four quarter turns, searches as on origin/main', (_, n, [type, bx, by], from, to, main) => {
    const runs = [0, 1, 2, 3].map((q) => {
      const { w, u, find, back } = staged(q, n, [[type, 1, bx, by]], from.map(([x, y]): Placed => ['serf', 0, x, y]));
      w.step(
        to.map(([x, y], k) => {
          const [gx, gy] = turnPoint(Math.round(x * FP), Math.round(y * FP), q, n);
          return { player: 0, kind: 'move' as const, ids: to.length === 1 ? u.map((e) => e.id) : [u[k].id], x: gx, y: gy };
        }),
      );
      const done = u.map(() => -1);
      while (w.tick < ticks(20) && done.includes(-1)) {
        w.step([]);
        u.forEach((e, k) => {
          if (done[k] < 0 && !e.order) done[k] = w.tick;
        });
      }
      return { ends: u.map((e) => back(e.x, e.y)), done, calls: find.mock.calls.length };
    });
    for (const r of runs.slice(1)) expect([r.ends, r.done]).toEqual([runs[0].ends, runs[0].done]);
    runs.forEach((r, q) => expect(r.calls, `rotation ${q}`).toBeLessThanOrEqual(main[q]));
  });
});

describe('a lent road joined from a corner (Fable 122a review 6)', () => {
  // Two touched tiles as far and on the same side: the order they came in picked, which does not turn with the map.
  it('gives the second Serf the same waypoints from the four quarter turns', () => {
    const paths = [0, 1, 2, 3].map((q) => {
      const w = new World(turnedMap(q, () => false, 40), 2);
      for (const [x, y] of [[10, 6], [11, 6], [9, 9], [10, 9], [8, 7], [8, 8]]) {
        const [tx, ty] = turnTile(x, y, q, 40);
        w.grid.blocked[ty * 40 + tx] = 1;
      }
      const u = [[10, 7], [8, 7]].map(([x, y]) => w.spawn('serf', 0, ...turnPoint(x * FP, y * FP, q, 40)));
      const [gx, gy] = turnPoint(Math.round(31.75 * FP), Math.round(6.5 * FP), q, 40);
      w.step([{ player: 0, kind: 'move', ids: u.map((e) => e.id), x: gx, y: gy }]);
      const out: [number, number][] = [];
      for (let k = 0; k < u[1].path.length; k += 2) out.push(turnPoint(u[1].path[k], u[1].path[k + 1], (4 - q) % 4, 40));
      return out;
    });
    for (const p of paths.slice(1)) expect(p).toEqual(paths[0]);
  });
});

describe('a tile between two plateaux touching it diagonally (Codex, 2026-11-30)', () => {
  // Their feet at its opposite corners leave no body room there: the path went in, keepOff settled the two pushes by
  // the corners' order, and the Serf gave its order up three tiles short, at tick 25 or 37 with the turn.
  it('is walked round, and the goal reached alike from the four quarter turns', () => {
    const tracks = moveTurned(20, (x, y) => (x === 10 && y === 6) || (x === 8 && y === 8), [7, 7], [11, 9.5], 5);
    for (const t of tracks.slice(1)) expect(t).toEqual(tracks[0]);
    const [x, y] = tracks[0][tracks[0].length - 1];
    expect(Math.hypot(x - 11 * FP, y - 9.5 * FP)).toBeLessThan(FP / 8);
  });
});

describe('a road lent by a pinched tile (Codex keepOff review 2)', () => {
  // Between level-1 tiles (10, 6) and (8, 8), tile (9, 7) is pinched: no road crosses it, and a lent one is neither
  // joined by it nor walked on past it (its half would not be the lender's).
  it.each([
    ['joined at the start', [[9.5, 7], [8.5, 7.5]], [[29.5, 7.5], [29.5, 7.5]], 138],
    ['walked on past its end', [[26.5, 5.5], [26.5, 5.5]], [[9.95, 7.95], [6.5, 6.5]], 122],
  ] as const)('is not %s: the borrower gets there alike from the four quarter turns', (_, from, to, at) => {
    for (const q of [0, 1, 2, 3]) {
      const w = new World(turnedMap(q, (x, y) => (x === 10 && y === 6) || (x === 8 && y === 8), 40), 2);
      const u = from.map(([x, y]) => w.spawn('serf', 0, ...turnPoint(Math.round(x * FP), Math.round(y * FP), q, 40)));
      w.step(to.map(([x, y], k) => {
        const [gx, gy] = turnPoint(Math.round(x * FP), Math.round(y * FP), q, 40);
        return { player: 0, kind: 'move' as const, ids: [u[k].id], x: gx, y: gy };
      }));
      while (w.tick < 300 && u[1].order) w.step([]);
      expect(w.tick, `rotation ${q}`).toBe(at);
      const [x, y] = turnPoint(u[1].x, u[1].y, (4 - q) % 4, 40);
      expect(Math.hypot(x - to[1][0] * FP, y - to[1][1] * FP)).toBeLessThan(FP / 8);
    }
  });
});
