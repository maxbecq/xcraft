import { describe, expect, it } from 'vitest';
import { createMap } from '../map';
import { hits } from './combat';
import { FP, ticks, tileOf } from './fixed';
import { VISIBLE } from './vision';
import { soars, World, type Entity } from './world';

// The balance designer's answer of 11/12 (Q2 B): a Double énergétique has none of its original's passives.
const at = (tx: number, ty: number) => [tx * FP + FP / 2, ty * FP + FP / 2] as const;
const run = (w: World, s: number) => {
  for (let i = 0; i < s * 20; i++) w.step([]);
};

/** A Double of a fresh `type` of player 0's, its original and the Druide taken away. */
const double = (type: string): { w: World; copy: Entity } => {
  const w = new World(createMap());
  const d = w.spawn('druide', 0, ...at(40, 60));
  const t = w.spawn(type, 0, ...at(41, 60));
  w.step([{ player: 0, kind: 'ability', ids: [d.id], name: 'double', x: t.x, y: t.y }]);
  const copy = [...w.entities.values()].find((e) => e.type === type && e.id !== t.id)!;
  expect(copy.illusion).toBe(true);
  w.remove(t);
  w.remove(d);
  return { w, copy };
};

describe('Double énergétique: no passive (équilibreur 11/12, Q2 B)', () => {
  it.each([
    { type: 'pegase', state: {}, seesCliff: false },
    { type: 'pegase', state: { airborne: true }, seesCliff: true },
    { type: 'espion', state: {}, seesCliff: true },
    { type: 'pegase', state: { airborne: true, blind: ticks(2) }, seesCliff: false },
    { type: 'barge', state: { tier: 2 }, seesCliff: true },
    { type: 'quadripode', state: { kit: 'canonx04', tier: 3 }, seesCliff: false },
  ])('a double of $type with $state reveals the same tiles as its original', ({ type, state, seesCliff }) => {
    const width = 100;
    const height = 100;
    const level = new Uint8Array(width * height);
    for (let y = 55; y <= 65; y++) level.fill(1, y * width + 45, y * width + 50);
    const map = { width, height, level, ramp: Array<null>(width * height).fill(null), rampStep: new Uint8Array(width * height) };
    const w = new World(map);
    const caster = w.spawn('druide', 0, ...at(40, 60));
    const original = w.spawn(type, 0, ...at(41, 60));
    Object.assign(original, state);
    w.step([{ player: 0, kind: 'ability', ids: [caster.id], name: 'double', x: original.x, y: original.y }]);
    const copy = [...w.entities.values()].find((e) => e.illusion)!;
    w.remove(caster);
    w.remove(original);
    const reference = new World(map);
    Object.assign(reference.spawn(type, 0, copy.x, copy.y), state);

    for (let i = 0; i < 4; i++) w.step([]);
    reference.step([]);
    const visible = (world: World) => world.vision[0].tiles.map((tile) => Number(tile === VISIBLE));
    expect(visible(w)).toEqual(visible(reference));
    expect(w.vision[0].visible(42, 60)).toBe(true);
    expect(w.vision[0].visible(46, 60)).toBe(seesCliff);
  });

  it('a Double of an airborne Pégase keeps its flight and has no abilities', () => {
    const w = new World(createMap());
    const caster = w.spawn('druide', 0, ...at(40, 60));
    const original = w.spawn('pegase', 0, ...at(41, 60));
    original.airborne = true;
    w.step([{ player: 0, kind: 'ability', ids: [caster.id], name: 'double', x: original.x, y: original.y }]);
    const copy = [...w.entities.values()].find((e) => e.illusion)!;
    const groundAttack = { damage: 30, range: 3, cooldown: 1, air: false };

    expect(copy.airborne).toBe(true);
    expect(soars(copy)).toBe(true);
    expect(copy.speed).toBe(w.baseSpeed(original));
    expect(w.ownWeapon(copy)).toBe(w.ownWeapon(original));
    expect(hits(groundAttack, copy)).toBe(false);
    expect(w.abilitiesFor(original)).toContain('decollage');
    expect(w.abilitiesFor(copy)).toEqual([]);
    w.players[0].upgrades.decollage = 1;
    for (const e of [original, copy]) expect(w.grid.open(tileOf(e.x), tileOf(e.y))).toBe(true);
    w.step([{ player: 0, kind: 'ability', ids: [original.id, copy.id], name: 'decollage' }]);
    expect(original.airborne).toBe(false);
    expect(copy.airborne).toBe(true);
  });

  it("an Assassin's double takes whole blows (no Danse du soldat) and is not cloaked", () => {
    const { w, copy } = double('assassin');
    const real = w.spawn('assassin', 0, ...at(45, 60));
    expect(w.hidden(real)).toBe(true);
    expect(w.hidden(copy)).toBe(false);
    const foe = w.spawn('legionnaire', 1, ...at(43, 60));
    for (const t of [copy, real]) [t.shield, t.hp] = [0, t.maxHp];
    w.hit(foe, copy, { damage: 30, range: 1, cooldown: 0 });
    w.hit(foe, real, { damage: 30, range: 1, cooldown: 0 });
    expect(copy.maxHp - copy.hp).toBeGreaterThan(real.maxHp - real.hp);
  });

  it("a Drone protecteur's double guards nobody", () => {
    const { w, copy } = double('droneprotecteur');
    const ally = w.spawn('archer', 0, copy.x + FP, copy.y);
    expect(w.guarded(ally)).toBe(false);
    w.spawn('droneprotecteur', 0, copy.x, copy.y + FP);
    w.unlist();
    expect(w.guarded(ally)).toBe(true);
  });

  it("an Orbe plasma's double detects nothing", () => {
    const { w, copy } = double('orbemob');
    const sneak = w.spawn('assassin', 1, copy.x + 2 * FP, copy.y);
    run(w, 1);
    expect(w.vision[0].visible(Math.floor(sneak.x / FP), Math.floor(sneak.y / FP))).toBe(true);
    expect(w.sees(0, sneak)).toBe(false);
    w.spawn('orbemob', 0, copy.x, copy.y + FP);
    run(w, 1);
    expect(w.sees(0, sneak)).toBe(true);
  });

  it('mends neither its hit points nor its shield', () => {
    const { w, copy } = double('archer');
    copy.lastHit = -1e9;
    [copy.hp, copy.shield] = [copy.maxHp - 20, 0];
    run(w, 15);
    expect(copy.hp).toBe(copy.maxHp - 20);
    expect(copy.shield).toBe(0);
  });

  it("a Voyageur's double recharges no shield", () => {
    const { w, copy } = double('voyageur');
    const ally = w.spawn('archer', 0, copy.x + FP, copy.y);
    ally.shield = 0;
    for (let i = 0; i < ticks(3); i++) {
      ally.lastHit = w.tick; // its own recharge held back
      w.step([]);
    }
    expect(ally.shield).toBe(0);
  });

  it("an Observateur's double is no way out for a Couloir temporel", () => {
    const { w, copy } = double('espion');
    const caster = w.spawn('espion', 0, ...at(30, 60));
    expect(w.couloirEnd(caster, copy.id)).toBeUndefined();
    const real = w.spawn('espion', 0, ...at(50, 60));
    expect(w.couloirEnd(caster, real.id)).toBe(real);
  });

  it("a Gaïa's double, once gone, brings no Gaïa back, raises nothing and leaves the summoning free", () => {
    const { w, copy } = double('gaia');
    w.players[0].faction = 'dieux';
    w.players[0].minerals = 5000;
    expect(w.lacks(0, 'gaia')).not.toBe('Un seul par joueur.');
    const [tx, ty] = [0, 1, 2, 3, 4, 5, 6, 7, 8].flatMap((d) => [[46 + d, 60], [36 - d, 60], [41, 66 + d]]).find(([x, y]) => w.canPlace('branche', x, y, 0))!;
    w.step([{ player: 0, kind: 'build', ids: [copy.id], type: 'branche', tx, ty }]);
    expect(copy.order?.kind).not.toBe('build');
    // The real one would (the same order, the same spot).
    const gaia = w.spawn('gaia', 0, ...at(30, 50));
    w.step([{ player: 0, kind: 'build', ids: [gaia.id], type: 'branche', tx, ty }]);
    expect(gaia.order?.kind).toBe('build');
    w.remove(gaia);
    const n = w.respawns.length;
    copy.hp = 0;
    w.step([]);
    expect(w.entities.has(copy.id)).toBe(false);
    expect(w.respawns.length).toBe(n);
  });

  it('its energy does not come back', () => {
    const { w, copy } = double('espion');
    copy.mana = 0;
    run(w, 5);
    expect(copy.mana).toBe(0);
  });

  it("a Z Espion's double is not hidden by Invisibilité du métal", () => {
    const { w, copy } = double('zespion');
    w.players[0].upgrades.invistemp = 1;
    expect(w.hidden(copy)).toBe(false);
    expect(w.hidden(w.spawn('zespion', 0, ...at(50, 60)))).toBe(true);
  });
});

describe('Double énergétique: its cast names its copy (point 348)', () => {
  it('a second Double cast beside an older one carries the new copy, not the old', () => {
    const w = new World(createMap());
    const [d1, d2] = [w.spawn('druide', 0, ...at(40, 60)), w.spawn('druide', 0, ...at(40, 61))];
    const t = w.spawn('pegase', 0, ...at(41, 60));
    w.step([{ player: 0, kind: 'ability', ids: [d1.id], name: 'double', x: t.x, y: t.y }]);
    const old = w.casts.find((c) => c.kind === 'double')!;
    expect(w.entities.get(old.id!)?.illusion).toBe(true);
    w.step([{ player: 0, kind: 'ability', ids: [d2.id], name: 'double', x: t.x, y: t.y }]);
    const cast = w.casts.find((c) => c.kind === 'double')!;
    expect(cast.id).not.toBe(old.id);
    expect(w.entities.get(cast.id!)?.illusion).toBe(true);
  });
});
