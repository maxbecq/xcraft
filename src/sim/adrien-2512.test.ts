import { describe, expect, it } from 'vitest';
import { CLASSES, DEFS, spell, type UnitDef } from '../data';
import { createMap } from '../map';
import { clsOf } from './combat';
import { FP, ticks, toFp } from './fixed';
import { flies, type Entity, World } from './world';

/** Adrien's rules of 25/12 (backlog 631). */
const world = () => new World(createMap());
const run = (w: World, seconds: number, each?: () => void) => {
  for (let i = 0; i < ticks(seconds); i++) {
    w.step([]);
    each?.();
  }
};
/** Neither moves, shoots nor falls. */
const dummy = (w: World, type: string, owner: number, x: number, y: number): Entity => Object.assign(w.spawn(type, owner, x, y), { hp: 1e6, maxHp: 1e6, held: 1e6 });
const attack = (e: Entity, x: number, y: number, target?: Entity) => ({ player: e.owner, kind: 'attack' as const, ids: [e.id], x, y, target: target?.id });

describe('Foudre puissante', () => {
  it.each([1, 2, 3])('at level %i hurts one foe and holds those of class I, IL, M and MM in its zone', (lvl) => {
    const w = world();
    const odin = Object.assign(w.spawn('odin', 0, 30 * FP, 30 * FP), { lvl, mana: 1 << 30 });
    const r = [1.5, 2, 2.5][lvl - 1];
    expect(spell('foudre', lvl).radius).toBe(r);
    const [x, y] = [33 * FP, 30 * FP];
    const at = (type: string, owner: number, dx: number, dy: number) => Object.assign(w.spawn(type, owner, x + toFp(dx), y + toFp(dy)), { hp: 5000, maxHp: 5000 });
    const hit = at('legionnaire', 1, 0, 0);
    const near = [at('phalangiste', 1, r - 0.1, 0), at('bourdon', 1, 0, r - 0.1), at('scarabee', 1, 0, 0.1 - r)];
    const out = at('legionnaire', 1, r + 0.2, 0);
    const mine = at('nain', 0, 0.1 - r, 0);
    const god = at('gaia', 1, 0.5, 0.5);
    const hp = new Map(near.concat(out, mine, god).map((e) => [e, e.hp + e.shield]));
    expect(w.castAt(odin, 'foudre', x, y)).toBe(true);
    expect(hit.hp).toBeLessThan(5000);
    for (const e of [hit, ...near]) expect(e.held, e.type).toBe(ticks(spell('foudre', lvl).duration));
    for (const e of [out, mine, god]) expect(e.held, e.type).toBe(0);
    for (const [e, was] of hp) expect(e.hp + e.shield, e.type).toBe(was);
  });
});

describe('units on the ground, unmovable for their foes', () => {
  /** `n` foes of a type sent at `e` from all round, none of them able to kill or be killed. */
  const mob = (w: World, e: Entity, type: string, n: number) => {
    const all = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * 2 * Math.PI;
      return Object.assign(w.spawn(type, 1, e.x + Math.round(Math.cos(a) * 4 * FP), e.y + Math.round(Math.sin(a) * 3 * FP)), { hp: 1e6, maxHp: 1e6 });
    });
    w.step([{ player: 1, kind: 'attack', ids: all.map((c) => c.id), x: e.x, y: e.y, target: e.id }]);
    return all;
  };
  const strong = (w: World, type: string, x = 40) => Object.assign(w.spawn(type, 0, x * FP, 60 * FP), { hp: 1e6, maxHp: 1e6 });

  it.each([['creature', 12], ['creature', 30], ['legionnaire', 20], ['esprit', 6]])('a Sphinx in stone among %s (%i) never moves', (type, n) => {
    const w = world();
    const s = strong(w, 'sphinx');
    w.players[0].upgrades.peauroc = 1;
    w.step([{ player: 0, kind: 'ability', ids: [s.id], name: 'statue' }]);
    expect(s.statue).toBeGreaterThan(0);
    const at = [s.x, s.y];
    mob(w, s, type, n);
    run(w, 15, () => expect([s.x, s.y]).toEqual(at));
  });

  it.each([['thor', 6], ['osiris', 6], ['gaia', 6], ['athena', 20], ['legionnaire', 12], ['archer', 12]])('%s holding its position among Esprits (%i) never moves', (type, n) => {
    const w = world();
    const e = strong(w, type);
    const at = [e.x, e.y];
    w.step([{ player: 0, kind: 'hold', ids: [e.id] }]);
    mob(w, e, 'esprit', n);
    run(w, 15, () => expect([e.x, e.y]).toEqual(at));
  });

  it.each(['thor', 'osiris', 'gaia', 'athena'])('%s walking on through six Esprits is never sent backwards', (type) => {
    const w = world();
    const e = strong(w, type, 20);
    mob(w, e, 'esprit', 6);
    run(w, 4);
    w.step([{ player: 0, kind: 'move', ids: [e.id], x: 40 * FP, y: 60 * FP }]);
    // Nothing but Esprits in its way, straight along x.
    let least = 0;
    run(w, 8, () => (least = Math.min(least, e.x - e.px)));
    expect(least).toBeGreaterThanOrEqual(-2); // a rounding
  });

  it.each(['esprit', 'legionnaire'])('Thor caught in his own summoning Gaïa gets out of her at once, %ss touching him all the same (review of the 0.9.304)', (type) => {
    const w = world();
    const [thor, gaia] = ['thor', 'gaia'].map((g) => Object.assign(w.spawn(g, 0, 30 * FP, 30 * FP), { hp: 1e6, maxHp: 1e6 }));
    Object.assign(gaia, { queue: ['walkyrie'], trainLeft: 1e6 });
    const sum = thor.radius + gaia.radius;
    gaia.x = gaia.px = thor.x + Math.round(sum * 0.8);
    gaia.y = gaia.py = thor.y + 100;
    for (const [side, near] of [[-1, 0.8], [1, 0.9], [-1, 1], [1, 1.1]]) {
      const r = Math.round((thor.radius + toFp((DEFS[type] as UnitDef).radius)) * near * Math.SQRT1_2);
      dummy(w, type, 1, thor.x + r, thor.y + side * r);
    }
    w.step([{ player: 0, kind: 'move', ids: [thor.id], x: thor.x + 14 * FP, y: thor.y }]);
    expect(Math.hypot(gaia.x - thor.x, gaia.y - thor.y)).toBeGreaterThan(sum - FP / 16);
  });
});

describe('the Scarabée with shooters aboard', () => {
  const load = (w: World, turret: boolean, ...types: string[]) => {
    if (turret) w.players[0].upgrades.scarabeassaut = 1;
    const s = w.spawn('scarabee', 0, 30 * FP, 60 * FP);
    const crew = types.map((type) => Object.assign(w.spawn(type, 0, s.x, s.y), { inside: s.id }));
    return { s, crew };
  };
  const shooters = (w: World, t: Entity, seconds: number) => {
    const ids = new Set<number>();
    run(w, seconds, () => w.shots.forEach((s) => s.to === t.id && s.id !== undefined && ids.add(s.id)));
    return ids;
  };

  it.each([0, 1])('told to attack one target (side %i), drives up and all of them fire at it, not at a nearer foe', (side) => {
    const w = world();
    const { s, crew } = load(w, false, 'auxiliaire', 'archer', 'legionnaire');
    const t = dummy(w, 'legionnaire', side, 38 * FP, 60 * FP);
    const other = dummy(w, 'legionnaire', 1, 38 * FP, 61 * FP + FP / 2);
    w.step([]);
    w.step([attack(s, t.x, t.y, t)]);
    expect(s.order).toMatchObject({ kind: 'attack', target: t.id });
    run(w, 5);
    expect(shooters(w, t, 4)).toEqual(new Set([crew[0].id, crew[1].id])); // the Légionnaire only shelters there
    expect(shooters(w, other, 3).size).toBe(0);
  });

  it('with its turret, fires at that same target with them', () => {
    const w = world();
    const { s, crew } = load(w, true, 'auxiliaire', 'archer');
    const t = dummy(w, 'legionnaire', 0, 36 * FP, 60 * FP);
    dummy(w, 'legionnaire', 1, 36 * FP, 61 * FP + FP / 2);
    w.step([]);
    w.step([attack(s, t.x, t.y, t)]);
    run(w, 5);
    expect(shooters(w, t, 4)).toEqual(new Set([s.id, ...crew.map((c) => c.id)]));
  });

  it('on an attack-move, stops for a foe on its way and all of them fire', () => {
    const w = world();
    const { s, crew } = load(w, false, 'auxiliaire', 'archer');
    const t = dummy(w, 'legionnaire', 1, 38 * FP, 60 * FP);
    w.step([]);
    w.step([attack(s, 50 * FP, 60 * FP)]);
    run(w, 5);
    expect(shooters(w, t, 4)).toEqual(new Set(crew.map((c) => c.id)));
  });

  it('told to attack a building, none of them wastes a shot on it once its Bouclier de plasma is up', () => {
    const w = world();
    // Aboard, one older than the Scarabée: its turn comes before the Scarabée lets the shielded building be.
    const old = w.spawn('archer', 0, 30 * FP, 60 * FP);
    const { s, crew } = load(w, false, 'archer');
    old.inside = s.id;
    const b = Object.assign(w.site('portail', 1, 36, 58), { buildLeft: 0, hp: 1e6, maxHp: 1e6 });
    const near = dummy(w, 'legionnaire', 1, 34 * FP, 57 * FP);
    w.step([]);
    w.step([attack(s, b.x, b.y, b)]);
    run(w, 5);
    expect(shooters(w, b, 4)).toEqual(new Set([old.id, crew[0].id]));
    [old.cooldown, crew[0].cooldown] = [0, 0];
    b.phased = 1000;
    w.step([]);
    expect(new Set(w.shots.map((x) => x.to))).toEqual(new Set([near.id]));
  });

  it('empty, or once they are out, takes no target', () => {
    const w = world();
    const t = dummy(w, 'legionnaire', 1, 36 * FP, 60 * FP);
    const { s } = load(w, false);
    w.step([]);
    w.step([attack(s, t.x, t.y, t)]);
    expect(s.order?.kind).toBe('attackMove');
    const full = load(w, false, 'archer').s;
    w.step([attack(full, t.x, t.y, t)]);
    expect(full.order?.kind).toBe('attack');
    w.step([{ player: 0, kind: 'unload', ids: [full.id] }]);
    w.step([]);
    expect(full.order).toBeNull();
  });
});

describe('the Z socles\' target classes', () => {
  const classes = (type: string) => {
    const e = world().spawn(type, 0, 30 * FP, 60 * FP);
    return Array.from({ length: 1 + ((e.def as UnitDef).tiers?.length ?? 0) }, (_, i) => clsOf(Object.assign(e, { tier: i + 1 })));
  };

  it.each([
    ['dronecombat', ['M']], ['quadripode', ['M', 'M', 'M']], ['coleoptere', ['M', 'M', 'M']], ['hexapode', ['M', 'M', 'MM']],
    ['barge', ['M', 'MM']], ['octopode', ['MM', 'MM']], ['mastodonte', ['MM', 'MM']],
  ])('%s, tier by tier: %j', (type, by) => expect(classes(type)).toEqual(by));

  it('an Hexapode N3 is struck as an MM', () => {
    const w = world();
    const h = w.spawn('hexapode', 1, 30 * FP, 60 * FP);
    const ram = w.spawn('phalangiste', 0, 33 * FP, 60 * FP);
    const a = w.weapon(ram)!;
    const [m, mm] = [CLASSES.indexOf('M'), CLASSES.indexOf('MM')];
    expect(a.vs![m]).not.toBe(a.vs![mm]);
    expect(w.blow(ram, h, a)).toBe(a.vs![m]);
    h.tier = 3;
    expect(w.blow(ram, h, a)).toBe(a.vs![mm]);
  });
});

describe('an attack in the air', () => {
  const FLYERS = Object.keys(DEFS).filter((k) => (DEFS[k] as UnitDef).flying && ((DEFS[k] as UnitDef).speed ?? 0) > 0);
  const SHOOTERS = ['pegase', 'chimere', 'behemoth', 'dragon', 'bourdon', 'plesiosaure', 'transporteur'];
  const up = (w: World, type: string) => {
    const e = w.spawn(type, 0, 30 * FP, 60 * FP);
    if (type === 'pegase') Object.assign(e, { airborne: true });
    return e;
  };
  // Named by the click, ours or a foe's, or met on the way.
  describe.each(SHOOTERS)('%s', (type) => {
    it.each(FLYERS.flatMap((f) => [[f, 'named', 1], [f, 'named', 0], [f, 'on the way', 1]] as const))('%s, %s (side %i)', (f, how, side) => {
      const w = world();
      const e = up(w, type);
      const t = dummy(w, f, side, 37 * FP, 60 * FP);
      w.scans.push({ owner: 0, x: t.x, y: t.y, left: 1e6, radius: 9 });
      expect(flies(t)).toBe(true);
      w.step([]);
      w.step([how === 'named' ? attack(e, t.x, t.y, t) : attack(e, 50 * FP, 60 * FP)]);
      let hit = 0;
      run(w, 8, () => (hit += w.shots.filter((s) => s.id === e.id && s.to === t.id).length));
      expect(hit).toBeGreaterThan(0);
      expect(t.hp + t.shield).toBeLessThan(1e6 + t.maxShield);
    });
  });
});
