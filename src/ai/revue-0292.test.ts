import { describe, expect, it } from 'vitest';
import { type Faction, FACTIONS } from '../data';
import type { Dir, GameMap } from '../map';
import { dist, FP, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import { type Command, type Entity, World } from '../sim/world';
import { AI } from './ai';

/** The minor points of the review of 0.9.292 (backlog 440 to 443), each by a scene of its own. */

const N = 80;
/** `ramp`: the row of an open ramp one tile wide, up to a cliff whose edge is at x 50. */
function flat(cliff: (x: number, y: number) => boolean = () => false, ramp?: number): World {
  const level = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (cliff(x, y)) level[y * N + x] = 1;
  const map: GameMap = { width: N, height: N, level, ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) };
  if (ramp !== undefined) for (let k = 0; k < 4; k++) [map.ramp[ramp * N + 49 - k], map.rampStep[ramp * N + 49 - k]] = ['E', k];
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

  it('514: a lone Balise on the way is no goal for a wave, a base is', () => {
    const { w, inner, home, main } = field();
    const beacon = w.spawn('balisecreep', 1, 30 * FP, 40 * FP);
    expect(inner.enemyTarget(home)).toBe(main);
    w.remove(main);
    expect(inner.enemyTarget(home)).not.toBe(beacon);
  });

  /** A plateau (x ≥ 50) with no way up, a wave at its foot; `guns` of the enemy on the edge, out of the wave's sight. */
  function foot(guns: number, fight: boolean, set: (w: World, wave: Entity[], above: Entity[]) => void = () => {}) {
    const w = flat((x) => x >= 50);
    w.spawn('conseil', 0, 10 * FP, 40 * FP);
    w.spawn('conseil', 1, 70 * FP, 40 * FP);
    w.players[0].minerals = 2000;
    for (let i = 0; i < 4; i++) w.spawn('serf', 0, 12 * FP, (36 + i) * FP);
    const ai = new AI(w, 0, undefined, 'hard');
    const wave = Array.from({ length: 12 }, (_, i) => w.spawn('auxiliaire', 0, (44 + (i % 2)) * FP, (35 + (i >> 1)) * FP));
    const above = Array.from({ length: guns }, (_, i) => w.spawn('phalangiste', 1, 52 * FP, (37 + i) * FP));
    const inner = ai as unknown as { wave: Set<number>; heldOff: unknown[]; still: Map<number, { x: number; y: number; at: number }>; withdraw(ctx: unknown): void; outmatched(w: Entity[]): Entity[]; raid(r: Entity[]): Command[]; focus(w: Entity[]): Command[] };
    for (const u of wave) inner.wave.add(u.id);
    // Held there and shot from above by turns, four of them; the others at grips with something below, or not.
    w.tick = ticks(30);
    wave.forEach((u, i) => {
      inner.still.set(u.id, { x: u.x, y: u.y, at: 0 });
      if (i < 4) [u.lastAttacker, u.lastHit] = [above[i % guns].id, w.tick - 1];
      else if (fight) u.cooldown = 5;
    });
    set(w, wave, above);
    for (const u of wave) Object.assign(inner.still.get(u.id)!, { x: u.x, y: u.y });
    inner.outmatched = () => [];
    [inner.raid, inner.focus] = [() => [], () => []];
    const home = [...w.entities.values()].find((e) => e.owner === 0)!;
    inner.withdraw({ w, gods: [], raiders: [], buildings: [home], rally: { x: 14 * FP, y: 40 * FP }, home, out: [] });
    return inner;
  }

  it('shot from a cliff top by several and held there: the wave falls back (Adrien, 441)', () => {
    expect(foot(2, false).wave.size).toBe(0);
  });

  it('half of it trading shots with the top, the melee held under it: the wave falls back (487, A)', () => {
    const inner = foot(2, false, (w, wave, above) => {
      w.sees = () => true;
      wave.forEach((u, i) => {
        const a = above[i % 2];
        [u.lastAttacker, u.lastHit] = [a.id, w.tick - 1];
        if (i < 6) u.x = u.px = 49 * FP;
        else return;
        u.y = u.py = a.y;
        u.cooldown = 5;
        // In reach of the one that shoots it: it answers.
        expect(dist(u.x, u.y, a.x, a.y)).toBeLessThan(w.fightsWith(u)!.range * FP);
      });
    });
    expect(inner.wave.size).toBe(0);
  });

  it('all of it at a wall under the cliff, shot from the top: the wave falls back (487, B)', () => {
    const inner = foot(2, false, (w, wave, above) => wave.forEach((u, i) => ([u.lastAttacker, u.lastHit, u.cooldown] = [above[i % 2].id, w.tick - 1, 5])));
    expect(inner.wave.size).toBe(0);
  });

  it('up an open ramp, its front rank striking those at the top, the queue behind shot: the assault goes on and wins (review 0.9.294)', () => {
    const w = flat((x) => x >= 50, 38);
    w.spawn('conseil', 0, 10 * FP, 40 * FP);
    w.spawn('conseil', 1, 66 * FP, 40 * FP);
    for (let i = 0; i < 4; i++) w.spawn('serf', 0, 12 * FP, (36 + i) * FP);
    const top = [w.spawn('thor', 1, 50.5 * FP, 38.5 * FP), ...Array.from({ length: 6 }, (_, i) => w.spawn('phalangiste', 1, 52 * FP, (36 + i) * FP))];
    w.step([{ player: 1, kind: 'hold', ids: top.map((u) => u.id) }]);
    const ai = new AI(w, 0, undefined, 'hard');
    const inner = ai as unknown as { wave: Set<number>; heldOff: unknown[] };
    // The Dirigeables see the top for the others.
    for (let i = 0; i < 47; i++) inner.wave.add(w.spawn(i < 45 ? 'legionnaire' : 'dirigeable', 0, (40 - Math.floor(i / 6)) * FP, (36 + (i % 6)) * FP).id);
    run(w, ai, 60, () => expect(inner.heldOff).toEqual([]));
    expect(top.filter((u) => w.entities.get(u.id))).toEqual([]);
  }, 60000);

  it('by a lone gun, or while most of it fights below: it stays, the target not shunned', () => {
    for (const inner of [foot(1, false), foot(2, true)]) {
      expect(inner.wave.size).toBe(12);
      expect(inner.heldOff).toEqual([]);
    }
  });
});

describe('the walk out of a zone and the other orders of the turn', () => {
  it('a dying god under a Pluie de feu still goes home by Retour à Asgaard', () => {
    const w = createMatch(['dieux', 'humains']);
    const ai = new AI(w, 0);
    const [cx, cy] = [(w.map.width / 2) * FP, (w.map.height / 2) * FP];
    const thor = w.spawn('thor', 0, cx, cy);
    thor.hp = Math.floor(thor.maxHp / 5);
    for (let i = 0; i < 8; i++) w.spawn('legionnaire', 1, cx + (3 + (i % 2)) * FP, cy + ((i % 4) - 2) * FP);
    w.rains.push({ owner: 1, x: cx, y: cy, r: 3 * FP, damage: 1, building: 0, hits: 20, next: w.tick + ticks(1), gap: ticks(1) });
    let cast = false;
    for (let t = 0; t < ticks(3) && !cast; t++) {
      const out = ai.think();
      cast = out.some((c) => c.kind === 'ability' && c.name === 'retourasgaard' && c.ids.includes(thor.id));
      w.step(out);
    }
    expect(cast).toBe(true);
  });

  type Inside = { dodge(mine: Entity[], home: Entity, skip: Set<number>, orders: Command[]): { out: Command[]; kept: number[] }; tried: Map<string, number> };
  function builder() {
    const w = createMatch(['humains', 'z']);
    const ai = new AI(w, 0);
    const mine = [...w.entities.values()].filter((e) => e.owner === 0);
    const home = mine.find((e) => e.type === 'conseil')!;
    const serf = mine.find((e) => e.type === 'serf')!;
    const cloud = (r: number) => w.clouds.push({ owner: 1, x: serf.x - FP, y: serf.y, r: r * FP, damage: 0, hits: 200, next: w.tick + ticks(1) });
    return { w, ai, mine, home, serf, cloud };
  }

  it('a builder sent to a site clear of the zone goes there; to one in it, it steps out', () => {
    const { ai, home, serf, cloud } = builder();
    cloud(3);
    const [tx, ty] = [Math.floor(serf.x / FP), Math.floor(serf.y / FP)];
    const build = (x: number): Command => ({ player: 0, kind: 'build', ids: [serf.id], type: 'grenier', tx: x, ty });
    const dodge = (o: Command[]) => (ai as unknown as Inside).dodge([serf], home, new Set(), o);
    expect(dodge([build(tx + 10)])).toEqual({ out: [], kept: [] });
    expect(dodge([build(tx + 1)]).out.length).toBe(1);
    // On its way there since an earlier turn: that order kept.
    serf.order = { kind: 'build', type: 'grenier', tx: tx + 10, ty } as Entity['order'];
    expect(dodge([])).toEqual({ out: [], kept: [serf.id] });
  });

  it('a base under a cloud: the sites its builders leave are not given up', () => {
    const { w, ai, home, cloud } = builder();
    cloud(1);
    Object.assign(w.clouds[0], { x: home.x, y: home.y, r: 16 * FP });
    w.players[0].minerals = 2000;
    run(w, ai, 30);
    expect([...(ai as unknown as Inside).tried.values()].filter((n) => n >= 3)).toEqual([]);
  });
});
