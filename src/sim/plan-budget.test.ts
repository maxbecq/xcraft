import { describe, expect, it } from 'vitest';
import { type Dir, type GameMap } from '../map';
import { FP } from './fixed';
import { fingerprint } from './fingerprint';
import { type Entity, World } from './world';

/**
 * Every way planned on foot goes through the tick's count (planTurn), whatever the order: an attack's chase and a walk
 * to a building's edge planned outside it, 200 units at once (night review 01/12, point 1).
 */
const turnPoint = (x: number, y: number, q: number, n: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [n * FP - y, x];
  return [x, y];
};
const turnTile = (x: number, y: number, q: number, n: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [n - 1 - y, x];
  return [x, y];
};
/** A flat map `n` tiles wide, the tiles `high` a level up with no ramp, turned `q` quarters. */
function map(n: number, q: number, high: (x: number, y: number) => boolean = () => false): GameMap {
  const level = new Uint8Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      if (high(x, y)) {
        const [tx, ty] = turnTile(x, y, q, n);
        level[ty * n + tx] = 1;
      }
  return { width: n, height: n, level, ramp: new Array<Dir | null>(n * n).fill(null), rampStep: new Uint8Array(n * n) };
}
/** 200 Légionnaires of player 0 in a block, tiles (10..29, 40..49), turned `q` quarters. */
function block(w: World, n: number, q: number, type = 'legionnaire'): Entity[] {
  const u: Entity[] = [];
  for (let i = 0; i < 200; i++) u.push(w.spawn(type, 0, ...turnPoint((10 + (i % 20)) * FP + FP / 2, (40 + Math.floor(i / 20)) * FP + FP / 2, q, n)));
  return u;
}
/** Steps the world `ticks` times: the most searches of a tick, and the ticks' searches all told. */
function run(w: World, ticks: number, done = () => false): { peak: number; all: number } {
  let peak = 0;
  const s0 = w.grid.searches;
  for (let t = 0; t < ticks && !done(); t++) {
    const s = w.grid.searches;
    w.step([]);
    peak = Math.max(peak, w.grid.searches - s);
  }
  return { peak, all: w.grid.searches - s0 };
}

describe('ways planned within the tick\'s count, whatever the order', () => {
  it.each([0, 1, 2, 3])('200 units told to attack a unit far off: a dozen searches a tick at most (turn %i)', (q) => {
    const n = 112;
    const w = new World(map(n, q), 2);
    const u = block(w, n, q);
    const foe = w.spawn('serf', 1, ...turnPoint(95 * FP + FP / 2, 60 * FP + FP / 2, q, n));
    // Seen: an attack aims only at what its side sees.
    w.spawn('serf', 0, ...turnPoint(93 * FP + FP / 2, 60 * FP + FP / 2, q, n));
    w.step([]);
    const s = w.grid.searches;
    w.step([{ player: 0, kind: 'attack', ids: u.map((e) => e.id), x: foe.x, y: foe.y, target: foe.id }]);
    expect(u.every((e) => e.order?.kind === 'attack')).toBe(true);
    const first = w.grid.searches - s;
    const { peak } = run(w, 60);
    expect(Math.max(first, peak)).toBeLessThanOrEqual(13);
    // And all of them on their way within those 3 seconds.
    expect(u.filter((e) => e.goal).length).toBe(200);
  });

  it.each([0, 1, 2, 3])('200 units told to attack a building far off: the same (turn %i)', (q) => {
    const n = 112;
    const w = new World(map(n, q), 2);
    const u = block(w, n, q);
    // A Conseil of 4 tiles, (92..95, 58..61) turned: its top-left tile wherever the turn puts it.
    const [ax, ay] = turnTile(92, 58, q, n);
    const [cx, cy] = turnTile(95, 61, q, n);
    const foe = w.spawn('conseil', 1, Math.min(ax, cx) * FP, Math.min(ay, cy) * FP);
    w.spawn('serf', 0, ...turnPoint(89 * FP + FP / 2, 60 * FP + FP / 2, q, n));
    w.step([]);
    const s = w.grid.searches;
    w.step([{ player: 0, kind: 'attack', ids: u.map((e) => e.id), x: foe.x, y: foe.y, target: foe.id }]);
    const first = w.grid.searches - s;
    const { peak } = run(w, 60);
    expect(Math.max(first, peak)).toBeLessThanOrEqual(13);
    expect(u.filter((e) => e.goal).length).toBe(200);
  });
});

describe('turns waited and regions kept, unchanged by a turn of the map', () => {
  /** Each scene played from the four quarter turns: its units' points every 20 ticks, turned back, and its searches. */
  const scene = (q: number, kind: 'unit' | 'building' | 'plateau') => {
    const n = kind === 'plateau' ? 160 : 112;
    const w = new World(map(n, q, kind === 'plateau' ? (x, y) => x >= 110 && x < 130 && y >= 60 && y < 80 : undefined), 2);
    const u = block(w, n, q);
    if (kind === 'plateau') {
      const [gx, gy] = turnPoint(120 * FP + FP / 2, 70 * FP + FP / 2, q, n);
      w.step([{ player: 0, kind: 'move', ids: u.map((e) => e.id), x: gx, y: gy }]);
    } else {
      const [ax, ay] = turnTile(92, 58, q, n);
      const [cx, cy] = turnTile(95, 61, q, n);
      const foe = kind === 'unit' ? w.spawn('serf', 1, ...turnPoint(95 * FP + FP / 2, 60 * FP + FP / 2, q, n)) : w.spawn('conseil', 1, Math.min(ax, cx) * FP, Math.min(ay, cy) * FP);
      w.spawn('serf', 0, ...turnPoint(89 * FP + FP / 2, 60 * FP + FP / 2, q, n));
      w.step([]);
      w.step([{ player: 0, kind: 'attack', ids: u.map((e) => e.id), x: foe.x, y: foe.y, target: foe.id }]);
    }
    const s = w.grid.searches;
    const at: [number, number][][] = [];
    for (let t = 0; t < 400; t++) {
      w.step([]);
      if (t % 20 === 0) at.push(u.map((e) => turnPoint(e.x, e.y, (4 - q) % 4, n)));
    }
    return { at, searches: w.grid.searches - s };
  };
  it.each(['unit', 'building', 'plateau'] as const)('told to attack a %s, or sent onto the plateau: the same from every turn', (kind) => {
    const ends = [0, 1, 2, 3].map((q) => scene(q, kind));
    for (const q of [1, 2, 3]) {
      expect(ends[q].searches, `turn ${q}`).toBe(ends[0].searches);
      expect(ends[q].at, `turn ${q}`).toEqual(ends[0].at);
    }
  }, 120_000);
});

describe('a goal no way reaches, searched once for the region (night review 01/12, point 2)', () => {
  it.each([
    [0, 1],
    [1, 1],
    [2, 1],
    [3, 1],
    [0, 2],
    [1, 2],
    [2, 2],
    [3, 2],
  ])('200 units sent onto a plateau with no ramp, on a map 160 wide: a search or two fall short (turn %i, %i tile apart)', (q, gap) => {
    const n = 160;
    const w = new World(map(n, q, (x, y) => x >= 110 && x < 130 && y >= 60 && y < 80), 2);
    // A tile apart, as tight as the block it would gather into: its formation kept (magic box, 05/12). Two apart,
    // spread out: a block round the click.
    const u =
      gap === 1
        ? block(w, n, q)
        : Array.from({ length: 200 }, (_, i) => w.spawn('legionnaire', 0, ...turnPoint((10 + 2 * (i % 20)) * FP + FP / 2, (30 + 2 * Math.floor(i / 20)) * FP + FP / 2, q, n)));
    // The searches that fall short of their goal: each floods the 25 000 tiles of the low ground.
    let short = 0;
    const find = w.grid.findPathFrom.bind(w.grid);
    w.grid.findPathFrom = (starts, goals, ...rest) => {
      const p = find(starts, goals, ...rest);
      if (!goals.includes(p.length ? p[p.length - 1] : -1)) short++;
      return p;
    };
    const [gx, gy] = turnPoint(120 * FP + FP / 2, 70 * FP + FP / 2, q, n);
    w.step([{ player: 0, kind: 'move', ids: u.map((e) => e.id), x: gx, y: gy }]);
    const { all } = run(w, 1200, () => u.every((e) => !e.order));
    // Before: 263 searches, most of them short, and two orders never done. Now the first unit's, and a straggler's
    // replan once the region went unused for two seconds (LENT). A block as tight as it would gather into keeps its
    // formation (magic box, 05/12): its slots spread over the plateau, 3 short of 51 searches (2 of 61 in a block).
    expect(short).toBeLessThanOrEqual(gap === 1 ? 3 : 2);
    // 51 searches in formation, 89 spread out (from further, over 40 tiles by 20). 82 and 107 since point 367: the
    // first there stand, those after go round them, and one held a second plans again (the worst tick unchanged).
    // 118 spread out since the tick's planning stops at so many nodes (backlog 152, 21/12): a few set out a tick or two
    // later, round those already there.
    expect(all).toBeLessThan(gap === 1 ? 90 : 125);
    expect(u.filter((e) => e.order).length).toBe(0);
    // At the plateau's foot: within 8.1 tiles in formation, each sent to its own slot over the plateau (3.7 in a block
    // round its middle).
    for (const e of u) {
      const [x, y] = turnPoint(e.x, e.y, (4 - q) % 4, n).map((v) => v / FP);
      const off = Math.max(110 - x, x - 130, 60 - y, y - 80);
      expect(off, `unit ${e.id}`).toBeLessThan(gap === 1 ? 9 : 6);
    }
  });
});

describe('a retreat ordered in a fight (night review 01/12, point 7)', () => {
  it('units waiting their turn no longer walk on toward the foe they chased', () => {
    const n = 112;
    const w = new World(map(n, 0), 2);
    const u: Entity[] = [];
    for (let i = 0; i < 400; i++) u.push(w.spawn('legionnaire', 0, (10 + (i % 20)) * FP + FP / 2, (30 + Math.floor(i / 20)) * FP + FP / 2));
    const foes: Entity[] = [];
    for (let i = 0; i < 40; i++) foes.push(w.spawn('serf', 1, (60 + (i % 5)) * FP + FP / 2, (36 + Math.floor(i / 5)) * FP + FP / 2));
    w.step([{ player: 0, kind: 'attack', ids: u.map((e) => e.id), x: 62 * FP, y: 40 * FP }]);
    // On their way, some chasing a foe they saw.
    run(w, 1000, () => u.filter((e) => e.order?.kind === 'attackMove' && e.order.target && e.path.length).length >= 200);
    const chasing = u.filter((e) => e.order?.kind === 'attackMove' && e.order.target && e.path.length);
    expect(chasing.length).toBeGreaterThanOrEqual(200);
    // Half of them have just given their target up (out of reach, chase): their way still leads to it (Codex review 1).
    for (const e of chasing.slice(0, 100)) if (e.order?.kind === 'attackMove') e.order.target = 0;
    w.step([{ player: 0, kind: 'move', ids: u.map((e) => e.id), x: 5 * FP, y: 40 * FP }]);
    // From the tick the order is in force, none walks toward the foe: its way to it dropped, it waits its turn where
    // it stands, the crowd aside (before: some 0.4 s on to the foe).
    for (let t = 0; t < 10; t++) {
      for (const e of chasing) expect(!e.goal || e.goal.x < e.x, `unit ${e.id} at tick ${t}`).toBe(true);
      w.step([]);
    }
    expect(chasing.filter((e) => e.goal).length).toBeGreaterThan(100);
  });
});

describe('the count of searches is the same on every machine', () => {
  it('two worlds, the same orders: the same fingerprint at every tick', () => {
    const play = () => {
      const n = 160;
      const w = new World(map(n, 0, (x, y) => x >= 110 && x < 130 && y >= 60 && y < 80), 2);
      const u = block(w, n, 0);
      const foe = w.spawn('serf', 1, 95 * FP + FP / 2, 45 * FP + FP / 2);
      w.spawn('serf', 0, 93 * FP + FP / 2, 45 * FP + FP / 2);
      w.step([]);
      w.step([{ player: 0, kind: 'move', ids: u.slice(0, 100).map((e) => e.id), x: 120 * FP, y: 70 * FP }]);
      w.step([{ player: 0, kind: 'attack', ids: u.slice(100).map((e) => e.id), x: foe.x, y: foe.y, target: foe.id }]);
      const prints: number[] = [];
      for (let t = 0; t < 200; t++) {
        w.step([]);
        prints.push(fingerprint(w));
      }
      return prints;
    };
    expect(play()).toEqual(play());
  });
});

describe('the regions kept (Codex review 1 of night review 01/12)', () => {
  const counting = (w: World) => {
    const n = { short: 0, floods: 0 };
    const find = w.grid.findPathFrom.bind(w.grid);
    w.grid.findPathFrom = (starts, goals, ...rest) => {
      const p = find(starts, goals, ...rest);
      if (!goals.includes(p.length ? p[p.length - 1] : w.grid.pathStart)) n.short++;
      return p;
    };
    const doors = w.grid.nearestDoors.bind(w.grid);
    w.grid.nearestDoors = (...a) => (n.floods++, doors(...a));
    return n;
  };

  it('are in the fingerprint, tile by tile', () => {
    const n = 160;
    const w = new World(map(n, 0, (x, y) => x >= 110 && x < 130 && y >= 60 && y < 80), 2);
    const u = block(w, n, 0);
    w.step([{ player: 0, kind: 'move', ids: u.map((e) => e.id), x: 120 * FP, y: 70 * FP }]);
    expect(w.regions.length).toBe(1);
    const before = fingerprint(w);
    const r = w.regions[0];
    const t = r.list.find((i) => !r.edge.includes(i))!;
    r.tiles.delete(t);
    r.list.splice(r.list.indexOf(t), 1);
    expect(fingerprint(w)).not.toBe(before);
  });

  it('a target on a pinched tile out of reach: one region, a few searches short of it', () => {
    const n = 112;
    // A pen walled by a plateau with no ramp (x 50..70, y 30..50, its inside 52..68, 32..48 low), and in it a tile
    // two plateaux touch diagonally (60, 40): pinched, out of reach from the low ground outside.
    const wall = (x: number, y: number) => (x >= 50 && x <= 70 && y >= 30 && y <= 50 && !(x >= 52 && x <= 68 && y >= 32 && y <= 48)) || (x === 61 && y === 39) || (x === 59 && y === 41);
    const w = new World(map(n, 0, wall), 2);
    expect(w.grid.pinched(40 * n + 60)).toBe(true);
    const foe = w.spawn('legionnaire', 0, 60 * FP + FP / 2, 40 * FP + FP / 2);
    const u: Entity[] = [];
    for (let i = 0; i < 80; i++) u.push(w.spawn('legionnaire', 0, (10 + (i % 10)) * FP + FP / 2, (40 + Math.floor(i / 10)) * FP + FP / 2));
    const c = counting(w);
    w.step([{ player: 0, kind: 'attack', ids: u.map((e) => e.id), x: foe.x, y: foe.y, target: foe.id }]);
    let most = 0;
    for (let t = 0; t < 40; t++) {
      w.step([]);
      most = Math.max(most, w.regions.length);
    }
    // Before: 160 searches, 80 copies of the region.
    expect(most).toBe(1);
    expect(c.short).toBeLessThanOrEqual(2);
  });

  it('a Conseil at a plateau\'s edge, out of reach: its region flooded once, however long the attack', () => {
    const n = 160;
    const w = new World(map(n, 0, (x, y) => x >= 110 && x < 130 && y >= 60 && y < 80), 2);
    const u = block(w, n, 0);
    const foe = w.spawn('conseil', 1, 110 * FP, 68 * FP);
    // Seen from the plateau itself (from below, a cliff hides it).
    w.spawn('serf', 0, 116 * FP + FP / 2, 73 * FP + FP / 2);
    // Vision is seen to every 4 ticks.
    for (let t = 0; t < 4; t++) w.step([]);
    const c = counting(w);
    w.step([{ player: 0, kind: 'attack', ids: u.map((e) => e.id), x: foe.x, y: foe.y, target: foe.id }]);
    for (let t = 0; t < 80; t++) w.step([]);
    // Before: once at each of the ticks units were let in, and again each time the region went unused.
    expect(c.floods).toBeLessThanOrEqual(1);
  });

  it('workers beside their fields set to mining at once, no search short', () => {
    const n = 112;
    const w = new World(map(n, 0), 2);
    const serfs: Entity[] = [];
    const fields: Entity[] = [];
    for (let i = 0; i < 80; i++) {
      const [x, y] = [10 + 3 * (i % 20), 10 + 4 * Math.floor(i / 20)];
      fields.push(w.spawn('minerai', -1, x * FP, y * FP));
      serfs.push(w.spawn('serf', 0, x * FP - (7 * FP) / 8, y * FP + FP / 2));
    }
    const c = counting(w);
    for (const [i, e] of serfs.entries()) w.setOrder(e, { kind: 'gather', target: fields[i].id, phase: 'go', timer: 0 });
    for (let t = 0; t < 4; t++) w.step([]);
    // Before: an empty way from the tile beside the field taken for one short of it, the region flooded for each, 8 let in
    // a tick, 16 mining after 4 ticks (all by tick 10).
    expect(serfs.filter((e) => e.order?.kind === 'gather' && e.order.phase === 'mine').length).toBe(80);
    expect(c.floods).toBe(0);
  });
  // Codex review 2 of night review 01/12.
  const pen = (x: number, y: number) => (x >= 50 && x <= 70 && y >= 30 && y <= 50 && !(x >= 52 && x <= 68 && y >= 32 && y <= 48)) || (x === 61 && y === 39) || (x === 59 && y === 41);

  it('a chase replanned to the same goal stays a chase, its way dropped by a retreat', () => {
    const w = new World(map(112, 0), 2);
    const e = w.spawn('legionnaire', 0, 10 * FP + FP / 2, 10 * FP + FP / 2);
    w.plan(e, 40 * FP, 10 * FP);
    e.chases = true;
    // As follow does when held: the same goal again.
    w.plan(e, 40 * FP, 10 * FP);
    expect(e.chases).toBe(true);
    w.plan(e, 40 * FP, 20 * FP);
    expect(e.chases).toBe(false);
  });

  it('an ore field out of reach, a pinched tile in its ring: one region, flooded at the first tick only', () => {
    const n = 112;
    const w = new World(map(n, 0, pen), 2);
    // Tile (61, 41) within the pen, (60, 40) pinched in its ring.
    const field = w.spawn('minerai', -1, 61 * FP + FP / 2, 41 * FP + FP / 2);
    const serfs: Entity[] = [];
    for (let i = 0; i < 40; i++) serfs.push(w.spawn('serf', 0, (10 + (i % 10)) * FP + FP / 2, (40 + Math.floor(i / 10)) * FP + FP / 2));
    const c = counting(w);
    for (const e of serfs) w.setOrder(e, { kind: 'gather', target: field.id, phase: 'go', timer: 0 });
    let most = 0;
    for (let t = 0; t < 40; t++) {
      w.step([]);
      most = Math.max(most, w.regions.length);
    }
    // Once short of the field, once for its ring, at the first tick; before: a copy of the region for each search.
    expect(most).toBe(1);
    expect(c.floods).toBeLessThanOrEqual(2);
  });

  it('from a pinched tile, a goal out of reach: no flood for a region that cannot hold it', () => {
    const n = 112;
    const w = new World(map(n, 0, (x, y) => pen(x, y) || (x >= 90 && x < 100 && y >= 90 && y < 100)), 2);
    const e = w.spawn('legionnaire', 0, 60 * FP + FP / 2, 40 * FP + FP / 2);
    expect(w.grid.pinched(40 * n + 60)).toBe(true);
    const c = counting(w);
    w.step([{ player: 0, kind: 'move', ids: [e.id], x: 95 * FP, y: 95 * FP }]);
    expect(c.short).toBe(1);
    expect(c.floods).toBe(0);
  });

  it('from under an ore field, a goal out of reach: no region with a blocked tile in it', () => {
    const n = 112;
    const w = new World(map(n, 0, (x, y) => x >= 90 && x < 100 && y >= 90 && y < 100), 2);
    w.spawn('minerai', -1, 30 * FP, 30 * FP);
    const e = w.spawn('legionnaire', 0, 28 * FP + FP / 2, 28 * FP + FP / 2);
    // Under the field, as a unit pushed onto it.
    [e.x, e.y] = [30 * FP + FP / 2, 30 * FP + FP / 2];
    w.plan(e, 95 * FP, 95 * FP);
    expect(w.regions.every((r) => r.list.every((t) => w.grid.open(t % n, Math.floor(t / n))))).toBe(true);
  });
  it('a region astride a cliff: a worker below shut off from a field on top shuts no worker on top off', () => {
    const n = 24;
    const w = new World(map(n, 0, (x) => x >= 12), 2);
    const field = w.spawn('minerai', -1, 16 * FP + FP / 2, 12 * FP + FP / 2);
    // Its side facing the worker on top taken: the way in goes by doorstep.
    w.spawn('minerai', -1, 17 * FP + FP / 2, 12 * FP + FP / 2);
    const below = w.spawn('serf', 0, 5 * FP + FP / 2, 12 * FP + FP / 2);
    // As kept from a body astride the cliff's edge, its open tiles on both grounds (Codex review 3).
    const all = Array.from({ length: n * n }, (_, i) => i).filter((i) => w.grid.open(i % n, Math.floor(i / n)));
    w.regions.push({ tiles: new Set(all), list: all, edge: [], failed: [], at: 0, changes: w.grid.changes });
    const c = counting(w);
    let most = 0;
    // Sent there again at each tick, its way planned afresh each time.
    for (let t = 0; t < 40; t++) {
      w.setOrder(below, { kind: 'gather', target: field.id, phase: 'go', timer: 0 });
      w.step([]);
      most = Math.max(most, w.regions.length);
    }
    // Its own ground marked once and kept to (Codex review 4: the region astride taken each tick, 41 floods in 41).
    expect(c.floods).toBeLessThanOrEqual(2);
    expect(most).toBeLessThanOrEqual(2);
    const top = w.spawn('serf', 0, 20 * FP + FP / 2, 12 * FP + FP / 2);
    w.setOrder(top, { kind: 'gather', target: field.id, phase: 'go', timer: 0 });
    const mines = () => top.order?.kind === 'gather' && top.order.phase === 'mine' && top.order.target === field.id;
    // Before: the field taken for shut off, given up for the next one.
    for (let t = 0; t < 60 && !mines(); t++) w.step([]);
    expect(mines()).toBe(true);
  });
});
