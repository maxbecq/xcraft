import { describe, expect, it } from 'vitest';
import { type Faction, FACTIONS } from '../data';
import type { Dir, GameMap } from '../map';
import { FP, ticks } from '../sim/fixed';
import { type Entity, World } from '../sim/world';
import { AI } from './ai';

/** The minor points of the review of 0.9.292 (backlog 440 to 443), each by a scene of its own. */

const N = 80;
function flat(cliff: (x: number, y: number) => boolean = () => false): World {
  const level = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (cliff(x, y)) level[y * N + x] = 1;
  const map: GameMap = { width: N, height: N, level, ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) };
  return new World(map, 2);
}
const run = (w: World, ai: AI, seconds: number, each: () => void = () => {}) => {
  const end = w.tick + ticks(seconds);
  while (w.tick < end) {
    w.step(ai.think());
    each();
  }
};
const strip = (x: number, y0: number, y1: number) => Array.from({ length: y1 - y0 + 1 }, (_, i) => (y0 + i) * N + x);

describe('breakOut and the energy walls', () => {
  /** A base (x < 30) shut by a ridge with a gap of four (y 38 to 41), its road out seen once. */
  function gap(faction: Faction = 'humains') {
    const w = flat((x, y) => (x === 30 || x === 31) && (y < 38 || y > 41));
    w.players[0].faction = faction;
    w.spawn(FACTIONS[faction].hq, 0, 10 * FP, 38 * FP);
    w.spawn('conseil', 1, 70 * FP, 38 * FP);
    [w.players[0].minerals, w.players[0].energy] = [500, 500];
    for (let i = 0; i < 4; i++) w.spawn(FACTIONS[faction].worker, 0, 16 * FP, (36 + i) * FP);
    const ai = new AI(w, 0, undefined, 'hard');
    run(w, ai, 2);
    return { w, ai };
  }
  const army = (w: World, type = 'legionnaire') => Array.from({ length: 6 }, (_, i) => w.spawn(type, 0, 20 * FP, (36 + i) * FP));

  it('one far away does not hold an AI its own buildings wall in', () => {
    const { w, ai } = gap();
    const walls = [w.spawn('grenier', 0, 30 * FP, 38 * FP), w.spawn('grenier', 0, 30 * FP, 40 * FP)];
    army(w);
    w.forbid(1, strip(75, 5, 9), ticks(600), true);
    run(w, ai, 90);
    expect(walls.some((b) => !w.entities.get(b.id))).toBe(true);
  });

  it('one that shuts the way itself is waited out, the building beside it left alone', () => {
    const { w, ai } = gap();
    const b = w.spawn('grenier', 0, 30 * FP, 38 * FP);
    army(w);
    w.forbid(1, strip(30, 40, 41), ticks(40));
    run(w, ai, 35, () => expect((ai as unknown as { wall?: unknown }).wall).toBeUndefined());
    expect(b.hp).toBe(b.maxHp);
  });

  it('one in front of the buildings that wall it in: those are the wall, not another building by it', () => {
    const { w, ai } = gap();
    const walls = [w.spawn('grenier', 0, 30 * FP, 38 * FP), w.spawn('grenier', 0, 30 * FP, 40 * FP)];
    army(w);
    w.forbid(1, strip(28, 0, N - 1), ticks(60));
    run(w, ai, 10);
    expect(walls.map((b) => b.id)).toContain((ai as unknown as { wall?: { id: number } }).wall?.id);
  });

  it('Isdaris with no ground for the gate outside: the Observateur does not join the wave', () => {
    const { w, ai } = gap('isdaris');
    const spies = [38, 40].map((y) => w.spawn('espion', 0, 18 * FP, y * FP));
    const inner = ai as unknown as { wave: Set<number>; wall: unknown; gateOut(ctx: unknown, exits: [number, number][]): boolean };
    inner.wall = { id: 0, key: '', region: new Uint8Array(N * N), exits: [] };
    const ctx = { w, army: spies, out: [], minerals: 500, energy: 500 };
    expect([inner.gateOut(ctx, []), inner.wave.size]).toEqual([false, 0]);
    // With ground for it, one goes, in the wave.
    expect([inner.gateOut(ctx, [[34, 40]]), inner.wave.size]).toEqual([true, 1]);
  });
});

describe('waves falling back', () => {
  /** An Isdaris base (x 10) against a Conseil (x 60) and, far south, a Conseil with four Tours: the first is the target. */
  function field() {
    const w = flat();
    w.players[0].faction = 'isdaris';
    const home = w.spawn('obelisque', 0, 10 * FP, 40 * FP);
    w.players[0].minerals = 300;
    for (let i = 0; i < 4; i++) w.spawn('moissonneur', 0, 14 * FP, (38 + i) * FP);
    const main = w.spawn('conseil', 1, 60 * FP, 40 * FP);
    w.spawn('conseil', 1, 60 * FP, 74 * FP);
    for (const x of [54, 58, 62, 66]) w.spawn('tour', 1, x * FP, 70 * FP);
    const ai = new AI(w, 0, undefined, 'hard');
    const inner = ai as unknown as { wave: Set<number>; outmatched(wave: Entity[]): Entity[]; enemyTarget(home: Entity): Entity | undefined; heldOff: unknown[] };
    return { w, ai, inner, home, main };
  }

  it('one retreat, its groups leaving think after think, counts once: the target is not shunned', () => {
    const { w, ai, inner, home, main } = field();
    const group = Array.from({ length: 8 }, (_, i) => w.spawn('archer', 0, 46 * FP, (36 + i) * FP));
    for (const u of group) inner.wave.add(u.id);
    let left = 0;
    // One archer more falls back at each think.
    inner.outmatched = (wave) => {
      const u = wave.find((o) => group.includes(o));
      if (u) left++;
      return u ? [u] : [];
    };
    run(w, ai, 9);
    expect(left).toBeGreaterThanOrEqual(6);
    expect(inner.heldOff).toEqual([]);
    expect(inner.enemyTarget(home)).toBe(main);
  });
});
