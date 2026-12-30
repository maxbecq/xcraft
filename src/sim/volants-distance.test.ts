import { describe, expect, it } from 'vitest';
import { AI } from '../ai/ai';
import BALANCE from '../balance.json';
import { DEFS, type UnitDef } from '../data';
import { createMap } from '../map';
import { FP, ticks, toFp } from './fixed';
import { flies, type Entity, World } from './world';

const MIN = toFp(BALANCE.rules.flyerMin);
const attack = (e: Entity, t: Entity) => ({ player: e.owner, kind: 'attack' as const, ids: [e.id], x: t.x, y: t.y, target: t.id });

/** A world of its own, both sides seeing everything around the fight. */
const world = () => new World(createMap());

/** Steps on, noting each shot of `e` at `t`: its tick and the gap between them. */
function shots(w: World, e: Entity, t: Entity, seconds: number, each?: () => void): { tick: number; gap: number }[] {
  const out: { tick: number; gap: number }[] = [];
  for (let i = 0; i < ticks(seconds); i++) {
    each?.();
    w.step([]);
    if (w.shots.some((s) => s.id === e.id && s.to === t.id)) out.push({ tick: w.tick, gap: w.gap(e, t) });
  }
  return out;
}

/** A foe on the ground that neither moves, shoots back nor falls. */
function dummy(w: World, x: number, y: number, type = 'legionnaire'): Entity {
  const t = w.spawn(type, 1, x, y);
  t.maxHp = t.hp = 1e6;
  t.held = 1e6;
  return t;
}

/** One step without a shot of `e`: who sees whom is worked out there, a new world sees nobody. */
function look(w: World, e: Entity): void {
  e.cooldown = 1e6;
  w.step([]);
  e.cooldown = 0;
}

// Every flyer whose weapon strikes the ground, of the four sides.
const FLYERS = Object.keys(DEFS).filter((type) => {
  const d = DEFS[type];
  // The Conseil Itinérant is let off the rule (Adrien 30/12, Q147).
  if (d.kind !== 'unit' || !d.flying || type === 'conseilitinerant') return false;
  const w = world();
  const a = w.weapon(w.spawn(type, 0, 30 * FP, 30 * FP));
  return !!a && !a.escort && a.ground !== false;
});

describe('flyers keep a least distance from the ground they shoot at (Adrien 24/12, Q88 B)', () => {
  it('touches these units, and no other', () => {
    expect(FLYERS.sort()).toEqual(['behemoth', 'chimere', 'coleoptere', 'dragon', 'drake', 'drakegeant', 'elemeau', 'mastodonte', 'plesiosaure', 'walkyrie']);
  });

  it.each(FLYERS)('%s backs off from a foe right below, then shoots, and stays there', (type) => {
    const w = world();
    const t = dummy(w, 30 * FP, 30 * FP);
    const e = w.spawn(type, 0, 30 * FP + 50, 30 * FP);
    w.step([attack(e, t)]);
    const got = shots(w, e, t, 12);
    expect(got.length).toBeGreaterThan(1);
    for (const s of got) expect(s.gap).toBeGreaterThanOrEqual(MIN);
    // No to and fro: once there, it does not move.
    const at = [e.x, e.y];
    shots(w, e, t, 6, () => expect([e.x, e.y]).toEqual(at));
  });

  it('counts the distance from a large building’s edge, corners included', () => {
    for (const [dx, dy] of [[0, 0], [1, 0], [1, 1], [-1.5, 1.2]]) {
      const w = world();
      const b = w.spawn('conseil', 1, 30 * FP, 30 * FP);
      b.maxHp = b.hp = 1e6;
      const e = w.spawn('chimere', 0, b.x + Math.round(dx * FP), b.y + Math.round(dy * FP));
      w.step([attack(e, b)]);
      const got = shots(w, e, b, 10);
      expect(got.length).toBeGreaterThan(1);
      for (const s of got) expect(s.gap).toBeGreaterThanOrEqual(MIN);
    }
  });

  it('leaves alone a target in the air', () => {
    const w = world();
    const t = dummy(w, 30 * FP, 30 * FP, 'espion');
    const e = w.spawn('chimere', 0, 30 * FP + e0(t), 30 * FP);
    const x = e.x;
    w.step([attack(e, t)]);
    expect(flies(t)).toBe(true);
    expect(w.shots.some((s) => s.id === e.id)).toBe(true);
    expect(Math.abs(e.x - x)).toBeLessThan(FP / 4);
  });

  describe('too near and unable to get away, it does not shoot (Adrien 24/12, Q90 B)', () => {
    it('holding its position: neither shoots nor moves, until the foe is far enough', () => {
      const w = world();
      const t = dummy(w, 30 * FP, 30 * FP);
      const e = w.spawn('chimere', 0, 30 * FP + 50, 30 * FP);
      w.step([{ player: 0, kind: 'hold', ids: [e.id] }]);
      const at = [e.x, e.y];
      expect(shots(w, e, t, 8)).toEqual([]);
      w.place(t, 33 * FP, 30 * FP);
      expect(shots(w, e, t, 8).length).toBeGreaterThan(2);
      expect([e.x, e.y]).toEqual(at);
    });

    it('holding its position: shoots another foe far enough, a building too', () => {
      for (const type of ['legionnaire', 'conseil']) {
        const w = world();
        const t = dummy(w, 30 * FP, 30 * FP);
        const far = dummy(w, 34 * FP, 30 * FP, type);
        const e = w.spawn('chimere', 0, 30 * FP + 50, 30 * FP);
        w.step([{ player: 0, kind: 'hold', ids: [e.id] }]);
        const at = [e.x, e.y];
        expect(shots(w, e, far, 8).length).toBeGreaterThan(2);
        expect(shots(w, e, t, 8)).toEqual([]);
        expect([e.x, e.y]).toEqual(at);
      }
    });

    it('against the map’s edge or in its corner: silent, and still goes where it is told', () => {
      for (const [x, y] of [[0.2, 30], [0.2, 0.2]]) {
        const w = world();
        const e = w.spawn('chimere', 0, toFp(x), toFp(y));
        const t = dummy(w, toFp(x) + 60, toFp(y) + (y < 1 ? 60 : 0));
        w.step([attack(e, t)]);
        expect(shots(w, e, t, 12)).toEqual([]);
        w.step([{ player: 0, kind: 'move', ids: [e.id], x: 10 * FP, y: 30 * FP }]);
        // (Once there it is idle, and may go back to the foe it still sees.)
        let near = Infinity;
        shots(w, e, t, 20, () => { near = Math.min(near, Math.hypot(e.x - 10 * FP, e.y - 30 * FP)); });
        expect(near).toBeLessThan(FP);
      }
    });

    it('against the map’s edge: turns to another foe far enough, or goes on with its attack-move', () => {
      for (const other of [true, false]) {
        const w = world();
        const e = w.spawn('chimere', 0, toFp(0.2), 30 * FP);
        const t = dummy(w, toFp(1), 30 * FP);
        const far = other ? dummy(w, 5 * FP, 30 * FP) : undefined;
        look(w, e);
        // Straight back is the edge: it cannot get away.
        w.place(e, toFp(0.2), 30 * FP);
        w.setOrder(e, { kind: 'attackMove', x: toFp(0.5), y: 45 * FP, target: t.id });
        let pinned = 0;
        // Off the edge, it has room enough: it shoots, from the least distance.
        const got = shots(w, e, far ?? t, 12, () => { if (e.x < FP && w.gap(e, t) < MIN) pinned++; });
        expect(pinned).toBeGreaterThan(1);
        expect(got.length).toBeGreaterThan(2);
        for (const s of got) expect(s.gap).toBeGreaterThanOrEqual(MIN);
      }
    });

    it('followed by a foe that keeps right below it: never shoots it, named or not', () => {
      for (const named of [true, false]) {
        const w = world();
        const t = dummy(w, 30 * FP, 30 * FP);
        const e = w.spawn('mastodonte', 0, 30 * FP + 50, 30 * FP);
        w.step(named ? [attack(e, t)] : []);
        expect(shots(w, e, t, 12, () => w.place(t, e.x - 50, e.y))).toEqual([]);
      }
    });

    it('followed so: shoots another foe far enough, but keeps to the one it was told to attack', () => {
      for (const order of ['none', 'attackMove', 'named'] as const) {
        const w = world();
        const t = dummy(w, 30 * FP, 30 * FP);
        const far = dummy(w, 34 * FP, 30 * FP);
        const e = w.spawn('mastodonte', 0, 30 * FP + 50, 30 * FP);
        w.step(order === 'none' ? [] : order === 'named' ? [attack(e, t)] : [{ player: 0, kind: 'attack', ids: [e.id], x: 40 * FP, y: 30 * FP }]);
        const got = shots(w, e, far, 12, () => w.place(t, e.x - 50, e.y));
        if (order === 'named') expect(got).toEqual([]);
        else expect(got.length).toBeGreaterThan(1);
      }
    });

    it('followed so: still goes where it is told, by an attack-move too', () => {
      for (const kind of ['move', 'attack'] as const) {
        const w = world();
        const t = dummy(w, 30 * FP, 30 * FP);
        const e = w.spawn('mastodonte', 0, 30 * FP - 50, 30 * FP);
        w.step([{ player: 0, kind, ids: [e.id], x: 40 * FP, y: 30 * FP }]);
        let near = Infinity;
        shots(w, e, t, 60, () => { w.place(t, e.x + 50, e.y); near = Math.min(near, Math.hypot(e.x - 40 * FP, e.y - 30 * FP)); });
        expect(near).toBeLessThan(2 * FP);
      }
    });
  });

  it('a group on one point all shoot, by an attack-move too', () => {
    for (const kind of ['attack', 'attackMove'] as const) {
      const w = world();
      const t = dummy(w, 30 * FP, 30 * FP);
      const es = Array.from({ length: 8 }, (_, i) => w.spawn('chimere', 0, 30 * FP + 20 * i, 30 * FP + 10 * i));
      const n = new Map(es.map((e) => [e.id, 0]));
      const cmd = { player: 0, ids: es.map((e) => e.id), x: t.x, y: t.y };
      // Without a target, the attack order is an attack-move.
      w.step([{ ...cmd, kind: 'attack', ...(kind === 'attack' ? { target: t.id } : {}) }]);
      for (let i = 0; i < ticks(12); i++) {
        w.step([]);
        for (const s of w.shots) if (n.has(s.id!)) n.set(s.id!, n.get(s.id!)! + 1);
      }
      for (const c of n.values()) expect(c).toBeGreaterThan(2);
    }
  });

  it('the Béhémoth’s other rays leave a foe right below it', () => {
    const w = world();
    const far = dummy(w, 34 * FP, 30 * FP);
    const e = w.spawn('behemoth', 0, 30 * FP, 30 * FP);
    w.setOrder(e, { kind: 'attack', target: far.id, auto: true, lx: e.x, ly: e.y });
    const below = dummy(w, 30 * FP, 30 * FP);
    look(w, e);
    w.strike(e, far);
    const mine = w.shots.filter((s) => s.id === e.id);
    expect(mine).toHaveLength(3);
    expect(w.sees(0, below)).toBe(true);
    expect(mine.every((s) => s.to !== below.id)).toBe(true);
  });

  it('the Béhémoth’s other rays still take a flyer it overlaps', () => {
    const w = world();
    const far = dummy(w, 34 * FP, 30 * FP);
    const e = w.spawn('behemoth', 0, 30 * FP, 30 * FP);
    w.setOrder(e, { kind: 'attack', target: far.id, auto: true, lx: e.x, ly: e.y });
    const over = dummy(w, 30 * FP, 30 * FP, 'chimere');
    look(w, e);
    expect(w.gap(e, over)).toBeLessThan(0);
    w.strike(e, far);
    expect(w.shots.filter((s) => s.id === e.id && s.to === over.id)).toHaveLength(1);
  });

  it('an AI’s flyers shoot, and only from that distance', () => {
    const w = world();
    const ai = new AI(w, 0);
    const es = Array.from({ length: 6 }, (_, i) => w.spawn('chimere', 0, 30 * FP + 60 * i, 30 * FP));
    const foes = Array.from({ length: 6 }, (_, i) => dummy(w, 30 * FP + 60 * i, 30 * FP + 40));
    for (const f of foes) f.held = 0;
    const n = new Map(es.map((e) => [e.id, 0]));
    let [near, all] = [0, 0];
    for (let i = 0; i < ticks(20); i++) {
      w.step(ai.think());
      for (const s of w.shots) {
        const [e, t] = [w.entities.get(s.id!), w.entities.get(s.to!)];
        if (!e || !t || !n.has(e.id)) continue;
        n.set(e.id, n.get(e.id)! + 1);
        all++;
        if (w.gap(e, t) < MIN) near++;
      }
    }
    for (const c of n.values()) expect(c).toBeGreaterThan(2);
    expect(all).toBeGreaterThan(0);
    expect(near).toBe(0);
  });
});

/** Just off it. */
function e0(t: Entity): number {
  return toFp((DEFS[t.type] as UnitDef).radius) + 200;
}

describe('the Golem too near a building', () => {
  it.each(['named', 'attack-move'])('steps back, then shoots it (%s)', (how) => {
    const w = world();
    const t = dummy(w, 23 * FP, 30 * FP, 'conseil');
    const e = w.spawn('golem', 0, 20 * FP, 30 * FP);
    look(w, e);
    w.step([how === 'named' ? attack(e, t) : { player: 0, kind: 'attack', ids: [e.id], x: t.x, y: t.y }]);
    expect(shots(w, e, t, 20).length).toBeGreaterThan(3);
  });
});
