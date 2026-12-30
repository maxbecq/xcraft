import { describe, expect, it } from 'vitest';
import { GAME_VERSION, type Replay, REPLAY_RULES, replayMap } from '../game/replay';
import { buildMap, type MapFile, MAPS } from '../maps';
import { FP, ticks } from './fixed';
import { Grid } from './grid';
import { createMatch } from './setup';

const bare = (m: MapFile): MapFile => ({ ...m, rocks: undefined, rocks4: undefined });
const maps = Object.values(MAPS).filter((m) => m.rocks);

/** Every tile walked to from the first base, a step at a time. */
function reached(g: Grid, from: number): Uint8Array {
  const out = new Uint8Array(g.width * g.height);
  const todo = [from];
  out[from] = 1;
  while (todo.length) {
    const i = todo.pop()!;
    const [x, y] = [i % g.width, Math.floor(i / g.width)];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const j = (y + dy) * g.width + x + dx;
      if ((!dx && !dy) || !g.canStep(x, y, x + dx, y + dy) || out[j]) continue;
      out[j] = 1;
      todo.push(j);
    }
  }
  return out;
}

// Backlog 598 (the user, 24/12): « rendre les objets neutres non traversables au delà d'une certaine taille ».
describe('the scenery’s big stones stop what walks', () => {
  it.each(maps.flatMap((m) => m.players.map((n) => [m.id, n, m] as const)))('%s at %i: no way closed or longer, no tile shut in, no base lost', (_, n, m) => {
    const [now, was] = [buildMap(m, n, m.biome), buildMap(bare(m), n, m.biome)];
    const [g, old] = [new Grid(now), new Grid(was)];
    const W = now.width;
    const door = (s: { hq: [number, number] }) => (s.hq[1] + 1) * W + s.hq[0] + 1;
    const sites = now.sites!;
    const [a, b] = [reached(g, door(sites[0])), reached(old, door(sites[0]))];
    for (let i = 0; i < W * W; i++) if (a[i] !== (now.rocks![i] ? 0 : b[i])) expect.fail(`${i % W},${Math.floor(i / W)}`);
    for (const s of sites) for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) expect(now.rocks![(s.hq[1] + y) * W + s.hq[0] + x]).toBe(0);
    const way = (grid: Grid, s: typeof sites[0], t: typeof sites[0]) => {
      let [l, x, y] = [0, s.hq[0] + 1, s.hq[1] + 1];
      for (const i of grid.findPath(x, y, t.hq[0] + 1, t.hq[1] + 1)) (l += Math.hypot((i % W) - x, Math.floor(i / W) - y)), ([x, y] = [i % W, Math.floor(i / W)]);
      return l;
    };
    for (const t of sites.slice(1)) expect(way(g, sites[0], t)).toBeLessThanOrEqual(way(old, sites[0], t) * 1.02 + 0.5);
  }, 60_000);

  it('a walker goes round one, a flyer over it, a building does not stand on it', () => {
    const w = createMatch(['humains', 'humains'], undefined, 'trois-contre-trois', 'desert');
    const { map, grid } = w;
    const W = map.width;
    w.players[0].reveal = true;
    // A stone with open ground on two opposite sides.
    const i = map.rocks!.findIndex((r, i) => !!r && [-3, -2, -1, 1, 2, 3].every((d) => grid.open((i % W) + d, Math.floor(i / W))) && [-1, 1].every((d) => map.level[i + d] === map.level[i]));
    expect(i).toBeGreaterThan(0);
    const [x, y] = [i % W, Math.floor(i / W)];
    const at = (d: number) => [(x + d) * FP + FP / 2, y * FP + FP / 2] as const;
    const walker = w.spawn('serf', 0, ...at(-3));
    const flyer = w.spawn('chimere', 0, ...at(-3));
    w.step([{ player: 0, kind: 'move', ids: [walker.id, flyer.id], x: at(3)[0], y: at(3)[1] }]);
    let over = false;
    for (let k = 0; k < ticks(30); k++) {
      w.step([]);
      expect(map.rocks![Math.floor(walker.y / FP) * W + Math.floor(walker.x / FP)]).toBe(0);
      over ||= !!map.rocks![Math.floor(flyer.y / FP) * W + Math.floor(flyer.x / FP)];
    }
    expect(Math.hypot(walker.x - at(3)[0], walker.y - at(3)[1])).toBeLessThan(2 * FP);
    expect(over).toBe(true);
    expect(grid.open(x, y)).toBe(false);
    expect(w.canPlace('caserne', x, y, 0)).toBe(false);
  });

  it('one under an enemy wall the fog hides is still no ground to build on', () => {
    const w = createMatch(['humains', 'isdaris'], undefined, 'le-col', 'volcan');
    const { map, grid, vision } = w;
    const W = map.width;
    const dark = (i: number) => vision[0].tiles[i] === 0 && !grid.blocked[i];
    const stone = map.rocks!.findIndex((r, i) => !!r && dark(i));
    const bare = map.rocks!.findIndex((r, i) => !r && dark(i) && grid.open(i % W, Math.floor(i / W)));
    w.forbid(1, [stone, bare], 100);
    const free = w.asSeen(0);
    expect(free(bare % W, Math.floor(bare / W))).toBe(true); // what the fog hides counts as open
    expect(free(stone % W, Math.floor(stone / W))).toBe(false);
  });

  it('a replay from before them plays on the ground as it was', () => {
    const r: Replay = { v: 1, version: GAME_VERSION, rules: 57, map: 'le-col', factions: ['humains', 'z'], biome: 'volcan', handicap: [100, 100], ticks: [] };
    expect(buildMap(replayMap(r), 2, 'volcan').rocks).toBeUndefined();
    expect(replayMap({ ...r, rules: undefined }).rocks).toBeUndefined();
    expect(buildMap(replayMap({ ...r, rules: REPLAY_RULES }), 2, 'volcan').rocks).toBeDefined();
    expect(replayMap({ ...r, rules: 57, map: undefined, carte: MAPS['le-col'] }).rocks).toBeUndefined();
    expect(MAPS['le-col'].rocks).toBeDefined(); // the page's own maps as they were
    // The Thermes' parapets, built on until the rules 60.
    const parapets = (rules: number) => buildMap(replayMap({ ...r, rules, map: 'thermes' }), 2, 'bains');
    for (const rules of [57, 59]) expect(parapets(rules).unbuilt, `rules ${rules}`).toBeUndefined();
    expect(parapets(59).rocks).toEqual(parapets(60).rocks);
    expect(parapets(60).unbuilt).toBeDefined();
  });

  it('nor on their notches, nor on L’Anneau’s wells moved with them; another planet has no notch either', () => {
    const old = (map: string): Replay => ({ v: 1, version: '0.9.301', rules: 58, map, factions: ['humains', 'z'], biome: MAPS[map].biome, handicap: [100, 100], ticks: [] });
    for (const m of maps) {
      const n = Math.max(...m.players);
      const cut = m.terrain.some((s) => 'notch' in s && s.notch);
      const flat = buildMap({ ...m, terrain: m.terrain.filter((s) => !('notch' in s && s.notch)) }, n, m.biome);
      const before = buildMap(replayMap(old(m.id)), n, m.biome);
      expect(before.level, m.id).toEqual(flat.level);
      expect(before.stones, m.id).toBeUndefined();
      expect([...buildMap(m, n, m.biome).level].some((v, i) => v !== flat.level[i]), m.id).toBe(cut);
      const other = buildMap(m, n, m.biome === 'desert' ? 'lune' : 'desert');
      expect(other.level, m.id).toEqual(flat.level);
    }
    expect(maps.filter((m) => m.terrain.some((s) => 'notch' in s && s.notch))).toHaveLength(9); // the art direction trial's two maps among them (backlog 726)
    // The first extractor of a game recorded on 0.9.301.
    const well = (r: Replay) => [...createMatch(r.factions, undefined, replayMap(r), r.biome).entities.values()].some((e) => e.type === 'puits' && e.tx === 51 && e.ty === 13);
    expect(well(old('l-anneau'))).toBe(true);
    expect(well({ ...old('l-anneau'), rules: REPLAY_RULES })).toBe(false);
  });

  it('a body keeps off a cliff’s foot under a big stone as under a bare one', () => {
    let under = 0;
    for (const m of maps) {
      const n = Math.max(...m.players);
      const map = buildMap(m, n, m.biome);
      const [g, bare] = [new Grid(map), new Grid({ ...map, rocks: undefined })];
      const W = map.width;
      for (let i = 0; i < W * W; i++) {
        const [x, y] = [i % W, Math.floor(i / W)];
        if (!g.stands(x, y)) continue;
        // Up against each side where the ground beyond rises, big stone on it or not.
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const j = i + dx + dy * W;
          if (!map.rocks![j] || map.level[j] <= map.level[i] || map.ramp[i] || map.ramp[j]) continue;
          const at = [x * FP + FP / 2 + dx * (FP / 2 - 1), y * FP + FP / 2 + dy * (FP / 2 - 1)] as const;
          expect([...g.keepOff(...at, 300)], `${m.id} ${x},${y}`).toEqual([...bare.keepOff(...at, 300)]);
          under++;
        }
      }
    }
    expect(under).toBeGreaterThan(20);
  });
});
