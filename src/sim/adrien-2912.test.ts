import { describe, expect, it } from 'vitest';
import { ABILITIES, type BuildingDef, DEFS, FACTIONS, type UnitDef, type UpgradeDef } from '../data';
import { FP, ticks } from './fixed';
import { noRegen } from './noregen';
import { createMatch } from './setup';
import type { World } from './world';

// Adrien's mail of 29/12 (« XCRAFT MaJ Humains »).
const run = (w: World, seconds: number) => {
  for (let i = 0; i < ticks(seconds); i++) w.step([]);
};
const field = (factions: [string, string] = ['humains', 'isdaris']) => {
  noRegen();
  const w = createMatch(factions as never);
  for (const e of [...w.entities.values()]) if (e.def.kind === 'unit') w.remove(e);
  w.grid.blocked.fill(0);
  return w;
};

describe('Adrien 29/12', () => {
  it('Alchimisterie 2200, Grande Alchimisterie 2400 in 60 s, Métallurgie 2800', () => {
    expect((DEFS.alchimisterie as BuildingDef).hp).toBe(2200);
    expect(DEFS.grandealchimisterie).toMatchObject({ hp: 2400, buildTime: 60 });
    expect((DEFS.metallurgie as BuildingDef).hp).toBe(2800);
  });

  it('the advanced list: Forge, Alchimisterie, Marché, then Créaturium, Métallurgie', () => {
    expect(FACTIONS.humains.advanced).toEqual(['forge', 'alchimisterie', 'marche', 'creaturium', 'metallurgie']);
    expect(FACTIONS.humains.advancedRow).toBe(3);
  });

  it('Festin needs the Grand Conseil', () => {
    expect((DEFS.festin as UpgradeDef).requires).toEqual({ grandconseil: 1 });
    const w = field();
    w.spawn('creaturium', 0, 40 * FP, 40 * FP);
    expect(w.lacks(0, 'festin')).toBeTruthy();
    w.spawn('grandconseil', 0, 50 * FP, 40 * FP);
    expect(w.lacks(0, 'festin')).toBeFalsy();
  });

  it('the Tour alchimistique: 27 against every class, the air only', () => {
    expect((DEFS.tour as BuildingDef).attack).toMatchObject({ damage: 27, vs: [27, 27, 27, 27, 27, 27], ground: false });
  });

  it('the Explosion suicidaire hurts allied buildings too', () => {
    const w = field();
    const cuve = w.spawn('cuve', 0, 60 * FP, 60 * FP);
    const own = w.spawn('grenier', 0, 63 * FP, 60 * FP);
    const far = w.spawn('grenier', 0, 75 * FP, 60 * FP);
    const [o, f] = [own.hp, far.hp];
    w.step([{ player: 0, kind: 'ability', ids: [cuve.id], name: 'explosioncuve' }]);
    run(w, 2.2);
    expect(w.entities.has(cuve.id)).toBe(false);
    // The blast's 356, give or take what a building mends meanwhile; none out of its radius of 6.
    expect(o - own.hp).toBeGreaterThan(300);
    expect(f - far.hp).toBeLessThan(50);
  });

  it('the Orbe plasma no longer moves by itself, told or not', () => {
    expect((DEFS.orbemob as UnitDef).speed).toBe(0);
    const w = field(['isdaris', 'humains']);
    const orbe = w.spawn('orbemob', 0, 60 * FP, 60 * FP);
    w.step([{ player: 0, kind: 'move', ids: [orbe.id], x: 70 * FP, y: 60 * FP }]);
    run(w, 5);
    expect([orbe.x, orbe.y]).toEqual([60 * FP, 60 * FP]);
  });

  it('Hauts Fourneaux: the Métallurgie grown for 300 and 300 in 60 s, Grand Conseil needed, +200 HP; the Char Pégase, Décollage and the Munitions alchimiques only there', () => {
    expect(DEFS.hautsfourneaux).toMatchObject({ hp: (DEFS.metallurgie as BuildingDef).hp + 200, cost: { minerals: 300, energy: 300 }, buildTime: 60, requires: { grandconseil: 1 }, morphOnly: true });
    const m = DEFS.metallurgie as BuildingDef, h = DEFS.hautsfourneaux as BuildingDef;
    expect([m.trains, m.researches, m.morphs]).toEqual([['bourdon', 'dirigeable', 'scarabee'], ['scarabeassaut'], ['hautsfourneaux']]);
    expect([h.trains, h.researches]).toEqual([['bourdon', 'dirigeable', 'scarabee', 'pegase'], ['charlourd', 'decollage', 'scarabeassaut']]);
    const w = field();
    Object.assign(w.players[0], { minerals: 5000, energy: 5000 });
    const b = w.spawn('metallurgie', 0, 40 * FP, 40 * FP);
    w.spawn('forge', 0, 50 * FP, 40 * FP);
    // No Char Pégase from the Métallurgie; no Hauts Fourneaux without a Grand Conseil.
    w.step([{ player: 0, kind: 'train', ids: [b.id], type: 'pegase' }, { player: 0, kind: 'train', ids: [b.id], type: 'hautsfourneaux' }]);
    expect(b.queue).toEqual([]);
    w.spawn('grandconseil', 0, 60 * FP, 40 * FP);
    w.step([{ player: 0, kind: 'train', ids: [b.id], type: 'hautsfourneaux' }]);
    expect(b.queue).toEqual(['hautsfourneaux']);
    expect(w.players[0].minerals).toBe(4700);
    run(w, 60.5);
    expect([b.type, b.maxHp]).toEqual(['hautsfourneaux', 3000]);
    // Still a Métallurgie for what needs one (the vehicles' armour).
    expect(w.builtCounts(0).get('metallurgie')).toBe(1);
    w.step([{ player: 0, kind: 'train', ids: [b.id], type: 'pegase' }]);
    expect(b.queue).toEqual(['pegase']);
  });

  it('the Lunettes alchimistiques, at the Forge: Dirigeables and Alchimistes detect, and not before', () => {
    const w = field();
    const hidden = w.spawn('assassin', 1, 60 * FP, 60 * FP);
    const alch = w.spawn('alchimiste', 0, 64 * FP, 60 * FP);
    const blimp = w.spawn('dirigeable', 0, 60 * FP, 80 * FP);
    run(w, 0.5);
    expect(w.detected[0].has(hidden.id)).toBe(false);
    w.players[0].upgrades.lunettes = 1;
    run(w, 0.5);
    expect(w.detected[0].has(hidden.id)).toBe(true);
    w.remove(alch);
    run(w, 0.5);
    expect(w.detected[0].has(hidden.id)).toBe(false);
    [blimp.x, blimp.y] = [66 * FP, 60 * FP];
    run(w, 0.5);
    expect(w.detected[0].has(hidden.id)).toBe(true);
  });

  it('the Humains detect with nothing else: the Tour and its Observatoire, the Dirigeable and the Alchimiste with their Lunettes', () => {
    const humans = Object.keys(DEFS).filter((t) => (DEFS[t] as UnitDef).faction === 'humains' && (DEFS[t] as UnitDef).detector);
    // The Conseil Itinérant joins them (third batch).
    expect(humans.filter((t) => t !== 'conseilitinerant')).toEqual(['tour']);
    const w = field();
    Object.assign(w.players[0].upgrades, { oeilpercant: 0 });
    const hidden = w.spawn('assassin', 1, 60 * FP, 60 * FP);
    for (const t of ['bourdon', 'plesiosaure', 'pegase', 'cuve', 'belluaire', 'serf']) w.spawn(t, 0, 62 * FP, 60 * FP).frozen = ticks(60);
    run(w, 0.5);
    expect(w.detected[0].has(hidden.id)).toBe(false);
  });

  it('the Réservoir: 370 HP, armour 1, same blow and pace; full strength over a radius of 2, allies too; a puddle of 3 a second for 3 s on the ground', () => {
    expect(DEFS.cuve).toMatchObject({ hp: 370, armor: 1, attack: { damage: 36, cooldown: 3.5, splash: 2, full: true, allies: true, puddle: { seconds: 3, damage: 3, radius: 2 } } });
    const w = field();
    const cuve = w.spawn('cuve', 0, 50 * FP, 60 * FP);
    const big = (type: string, owner: number, x: number, y: number) => Object.assign(w.spawn(type, owner, x * FP, y * FP), { hp: 9000, maxHp: 9000, frozen: ticks(60), held: ticks(60) });
    const [t, near, ally, far, flyer] = [big('nain', 1, 56, 60), big('nain', 1, 57.5, 60), big('auxiliaire', 0, 56, 61.5), big('nain', 1, 59, 60), big('bourdon', 1, 56, 60.5)];
    cuve.frozen = ticks(60);
    w.hit(cuve, t, w.weapon(cuve)!);
    const lost = (e: { hp: number }) => 9000 - e.hp;
    expect(lost(t)).toBeGreaterThan(0);
    // Full strength, not half: two bodies of a kind lose as much, the ally its own share.
    expect(lost(near)).toBe(lost(t));
    expect(lost(ally)).toBeGreaterThan(0);
    expect([lost(far), lost(flyer)]).toEqual([0, 0]);
    // The puddle: 3 bites, a second apart, on the ground only, friend or foe.
    const [t0, a0] = [t.hp, ally.hp];
    run(w, 0.5);
    expect(t.hp).toBe(t0);
    run(w, 3);
    // 3 a bite whatever the armour (his answer of 30/12, Q140).
    expect((DEFS.nain as UnitDef).armor).toBeGreaterThan(0);
    expect(t0 - t.hp).toBe(9);
    expect(a0 - ally.hp).toBe(9);
    expect(lost(flyer)).toBe(0);
    const [t1] = [t.hp];
    run(w, 3);
    expect(t.hp).toBe(t1);
    expect(w.clouds).toHaveLength(0);
  });

  it('the Acide anti-structure: 25 of energy for 150, armour or not, again every 2 s till the energy runs short or any order; each Réservoir its own', () => {
    expect(ABILITIES.acidedissolvant).toMatchObject({ mana: 25, damage: 150, repeat: 2 });
    const w = field();
    w.players[0].upgrades.acide = 1;
    const b = Object.assign(w.spawn('trone', 1, 60 * FP, 60 * FP), { hp: 90000, maxHp: 90000, shield: 0, maxShield: 0 });
    expect((b.def as BuildingDef).armor).toBeGreaterThan(0);
    // Its gun kept quiet, to count the acid alone.
    const cuve = (y: number) => Object.assign(w.spawn('cuve', 0, 57 * FP, y * FP), { mana: 60 * FP, cooldown: ticks(900) });
    const c = cuve(62);
    const cast = (e: { id: number }) => ({ player: 0, kind: 'ability' as const, ids: [e.id], name: 'acidedissolvant', x: b.x, y: b.y });
    w.step([cast(c)]);
    run(w, 0.3);
    expect(90000 - b.hp).toBe(150);
    expect(c.acid).toBe(b.id);
    // 60 of energy: 25 at once, 25 more 2 s on, then short of the third (it comes back at 0.5 a second meanwhile).
    run(w, 2);
    expect(90000 - b.hp).toBe(300);
    run(w, 2.2);
    expect(90000 - b.hp).toBe(300);
    expect(c.acid).toBe(0);
    // Any order ends it.
    c.mana = 200 * FP;
    w.step([cast(c)]);
    run(w, 2.3);
    expect(90000 - b.hp).toBe(600);
    w.step([{ player: 0, kind: 'stop', ids: [c.id] }]);
    expect(c.acid).toBe(0);
    run(w, 4);
    expect(90000 - b.hp).toBe(600);
    // Two Réservoirs on the same building: each its own doses.
    const d = cuve(58);
    d.mana = 200 * FP;
    w.step([cast(c), cast(d)]);
    run(w, 0.3);
    expect(90000 - b.hp).toBe(900);
    run(w, 2);
    expect(90000 - b.hp).toBe(1200);
  });

  it('several Grands Conseils, their Planification industrielle adding up to 50 % at most, never for the Serfs', () => {
    expect((DEFS.grandconseil as BuildingDef).unique).toBeFalsy();
    const w = field();
    const caserne = w.spawn('caserne', 0, 30 * FP, 30 * FP);
    const base = ticks((DEFS.auxiliaire as UnitDef).buildTime);
    const time = () => w.trainTime(caserne, 'auxiliaire');
    expect(time()).toBe(base);
    const councils: { hp: number }[] = [];
    for (const [n, speed] of [[1, 110], [2, 120], [5, 150], [7, 150]] as const) {
      while (councils.length < n) councils.push(w.spawn('grandconseil', 0, (40 + 6 * councils.length) * FP, 50 * FP));
      expect(time(), `${n}`).toBe(Math.floor((base * 100) / speed));
    }
    expect(w.trainTime(councils[0] as never, 'serf')).toBe(ticks((DEFS.serf as UnitDef).buildTime));
    expect(w.lacks(0, 'grandconseil')).not.toBe('Un seul par joueur.');
  });

  it('the Flamboiement d\'Amon-Râ: announced 3 s ahead, radius 6; I, IL, M and MM only; they move and cast but no longer attack', () => {
    expect(ABILITIES.amonra).toMatchObject({ radius: 6, warn: 3, duration: 15 });
    const w = field(['dieux', 'humains']);
    const seth = w.spawn('seth', 0, 30 * FP, 60 * FP);
    w.players[0].ultimates = { egyptien: 1 << 30 } as never;
    const [man, tank, tower, out] = [w.spawn('legionnaire', 1, 40 * FP, 60 * FP), w.spawn('pegase', 1, 40 * FP, 65 * FP), w.spawn('casernevol', 1, 40 * FP, 56 * FP), w.spawn('legionnaire', 1, 40 * FP, 67 * FP)];
    // Seth's own blows kept quiet, and they where they stand till it falls.
    seth.frozen = ticks(60);
    for (const u of [man, tank, tower, out]) u.held = ticks(3.1);
    out.frozen = ticks(60); // spared, its own gun kept quiet: only the dazzled are counted
    expect(w.castAt(seth, 'amonra', 40 * FP, 60 * FP)).not.toBe(false);
    expect(w.flares).toHaveLength(1);
    run(w, 2.5);
    expect(man.muted).toBe(0);
    run(w, 0.7);
    expect(w.flares).toHaveLength(0);
    expect([man.muted > ticks(14), tank.muted > ticks(14)]).toEqual([true, true]);
    // A class S unit (the flying Caserne) and who stands past the radius of 6: spared.
    expect([tower.muted, out.muted]).toEqual([0, 0]);
    // Not held: it walks where it is told, and deals no blow meanwhile.
    expect(man.held).toBe(0);
    const [x, hp] = [man.x, seth.hp];
    w.step([{ player: 1, kind: 'attack', ids: [man.id], x: seth.x, y: seth.y }]);
    run(w, 8);
    expect(man.x).toBeLessThan(x - FP);
    expect(seth.hp).toBe(hp);
    // Once it is over they strike again.
    run(w, 12);
    expect(seth.hp).toBeLessThan(hp);
  });
});

describe('Adrien 30/12, his answers Q140 to Q149', () => {
  it('the Réservoir as wide as the Char Pégase, 4 of supply; the Char Pégase at 650 and 300 (Q142)', () => {
    expect([(DEFS.cuve as UnitDef).radius, (DEFS.cuve as UnitDef).supply]).toEqual([(DEFS.pegase as UnitDef).radius, 4]);
    expect((DEFS.pegase as UnitDef).cost).toEqual({ minerals: 650, energy: 300 });
  });

  it('the Réservoir shoots nothing while its Acide goes on, and again once it ends (Q143)', () => {
    const w = field();
    w.players[0].upgrades.acide = 1;
    const b = Object.assign(w.spawn('trone', 1, 60 * FP, 60 * FP), { hp: 90000, maxHp: 90000, shield: 0, maxShield: 0 });
    const c = Object.assign(w.spawn('cuve', 0, 57 * FP, 62 * FP), { mana: 200 * FP });
    const foe = Object.assign(w.spawn('nain', 1, 55 * FP, 64 * FP), { hp: 9000, maxHp: 9000, frozen: ticks(60) });
    w.step([{ player: 0, kind: 'ability', ids: [c.id], name: 'acidedissolvant', x: b.x, y: b.y }]);
    run(w, 5);
    expect(c.acid).toBe(b.id);
    expect(foe.hp).toBe(9000);
    w.step([{ player: 0, kind: 'attack', ids: [c.id], x: foe.x, y: foe.y, target: foe.id }]);
    run(w, 1);
    expect(c.acid).toBe(0);
    expect(foe.hp).toBeLessThan(9000);
  });

  it('the Réservoir stays where it is while its Acide goes on: it goes after no foe in sight and answers no blow; free again once it ends (Q156)', () => {
    const w = field();
    w.players[0].upgrades.acide = 1;
    const b = Object.assign(w.spawn('trone', 1, 60 * FP, 60 * FP), { hp: 90000, maxHp: 90000, shield: 0, maxShield: 0 });
    const c = Object.assign(w.spawn('cuve', 0, 57 * FP, 62 * FP), { mana: 75 * FP, hp: 90000, maxHp: 90000 });
    // In its sight, out of its reach; and one that shoots at it.
    const far = Object.assign(w.spawn('nain', 1, 48 * FP, 62 * FP), { hp: 90000, maxHp: 90000, frozen: ticks(60), held: ticks(60) });
    const archer = Object.assign(w.spawn('discobole', 1, 57 * FP, 67 * FP), { hp: 90000, maxHp: 90000 });
    w.step([{ player: 0, kind: 'ability', ids: [c.id], name: 'acidedissolvant', x: b.x, y: b.y }]);
    const [x, y] = [c.x, c.y];
    while (c.acid) {
      expect([c.order, c.x, c.y]).toEqual([null, x, y]);
      w.step([]);
    }
    expect(c.hp).toBeLessThan(90000);
    expect([far.hp, archer.hp]).toEqual([90000, 90000]);
    run(w, 1);
    expect(c.order).toMatchObject({ kind: 'attack', auto: true });
  });

  it('the Conseil Itinérant shoots what is right below it, and as it flies on under a move order (Q147)', () => {
    const w = field();
    w.spawn('grandealchimisterie', 0, 20 * FP, 20 * FP);
    const g = w.spawn('conseilitinerant', 0, 40 * FP, 60 * FP);
    const below = Object.assign(w.spawn('nain', 1, 40 * FP + 50, 60 * FP), { hp: 9000, maxHp: 9000, frozen: ticks(60), held: ticks(60) });
    const onWay = Object.assign(w.spawn('nain', 1, 60 * FP, 63 * FP), { hp: 9000, maxHp: 9000, frozen: ticks(60), held: ticks(60) });
    w.step([{ player: 0, kind: 'attack', ids: [g.id], x: below.x, y: below.y, target: below.id }]);
    const x = g.x;
    run(w, 2);
    expect(below.hp).toBeLessThan(9000);
    expect(g.x).toBe(x);
    w.remove(below);
    w.step([{ player: 0, kind: 'move', ids: [g.id], x: 90 * FP, y: 60 * FP }]);
    run(w, 25);
    expect(onWay.hp).toBeLessThan(9000);
    expect(g.order).toBeNull();
    expect(Math.abs(g.x - 90 * FP)).toBeLessThan(2 * FP);
  });

  it('a player left with a Conseil Itinérant alone is not defeated (Q149)', () => {
    const w = field();
    for (const e of [...w.entities.values()]) if (e.owner === 0 && e.def.kind === 'building') w.remove(e);
    const g = w.spawn('conseilitinerant', 0, 40 * FP, 60 * FP);
    run(w, 1);
    expect(w.winner).toBeNull();
    w.remove(g);
    run(w, 1);
    expect(w.winner).toBe(1);
  });
});

describe('Adrien 29/12, the review of the batch', () => {
  it('the Conseil Itinérant trains its Serfs as it flies', () => {
    const w = field();
    Object.assign(w.players[0], { minerals: 1000 });
    w.spawn('silo', 0, 20 * FP, 20 * FP);
    const g = w.spawn('conseilitinerant', 0, 20 * FP, 60 * FP);
    const serfs = () => [...w.entities.values()].filter((e) => e.owner === 0 && e.type === 'serf').length;
    w.step([{ player: 0, kind: 'move', ids: [g.id], x: 110 * FP, y: 60 * FP }, { player: 0, kind: 'train', ids: [g.id], type: 'serf' }]);
    run(w, (DEFS.serf as UnitDef).buildTime + 2);
    expect(g.order?.kind).toBe('move');
    expect(serfs()).toBe(1);
  });

  it('the Acide ends as an order waiting in the list begins, when the Réservoir falls, under a Silence des ions; no dose while it is held', () => {
    const scene = () => {
      const w = field();
      w.players[0].upgrades.acide = 1;
      const b = Object.assign(w.spawn('trone', 1, 60 * FP, 60 * FP), { hp: 90000, maxHp: 90000, shield: 0, maxShield: 0 });
      const c = Object.assign(w.spawn('cuve', 0, 57 * FP, 62 * FP), { mana: 200 * FP, cooldown: ticks(900) });
      return { w, b, c, cast: (queue?: boolean) => ({ player: 0, kind: 'ability' as const, ids: [c.id], name: 'acidedissolvant', x: b.x, y: b.y, queue }) };
    };
    // The cast, then a move waiting behind it: the move begins as the cast is done, and ends the acid.
    let { w, b, c, cast } = scene();
    w.step([cast(), { player: 0, kind: 'move', ids: [c.id], x: 40 * FP, y: 62 * FP, queue: true }]);
    run(w, 5);
    expect(90000 - b.hp).toBe(150);
    expect(c.acid).toBe(0);
    // Fallen.
    ({ w, b, c, cast } = scene());
    w.step([cast()]);
    run(w, 0.3);
    expect(c.acid).toBe(b.id);
    c.hp = 0;
    run(w, 5);
    expect(90000 - b.hp).toBe(150);
    // Under a Silence des ions.
    ({ w, b, c, cast } = scene());
    w.step([cast()]);
    run(w, 0.3);
    w.silences.push({ x: c.x, y: c.y, r: 3 * FP, until: w.tick + ticks(60) });
    run(w, 5);
    expect([90000 - b.hp, c.acid]).toEqual([150, 0]);
    // Held: the doses wait, and come again after.
    ({ w, b, c, cast } = scene());
    w.step([cast()]);
    run(w, 0.3);
    c.held = ticks(5);
    run(w, 4.5);
    expect([90000 - b.hp, c.acid]).toEqual([150, b.id]);
    run(w, 1.5);
    expect(90000 - b.hp).toBe(300);
  });

  it('the Acide ends for the Réservoir that takes an order only: not at a spell another of the group casts, nor at an order refused', () => {
    const w = field();
    Object.assign(w.players[0].upgrades, { acide: 1, cocktail: 1 });
    const b = Object.assign(w.spawn('trone', 1, 60 * FP, 60 * FP), { hp: 90000, maxHp: 90000, shield: 0, maxShield: 0 });
    const c = Object.assign(w.spawn('cuve', 0, 57 * FP, 62 * FP), { mana: 200 * FP, cooldown: ticks(900) });
    const al = Object.assign(w.spawn('alchimiste', 0, 55 * FP, 62 * FP), { mana: 200 * FP, cooldown: ticks(900) });
    w.step([{ player: 0, kind: 'ability', ids: [c.id], name: 'acidedissolvant', x: b.x, y: b.y }]);
    run(w, 0.3);
    expect(c.acid).toBe(b.id);
    // Both picked, the Alchimiste's Explosif toxique: the Réservoir has no such spell, and was told nothing.
    w.step([{ player: 0, kind: 'ability', ids: [c.id, al.id], name: 'explosiftoxique', x: 50 * FP, y: 62 * FP }]);
    run(w, 0.3);
    expect(w.clouds).toHaveLength(1);
    expect(c.acid).toBe(b.id);
    // A spell not researched: refused.
    w.step([{ player: 0, kind: 'ability', ids: [c.id], name: 'gazeuphorisants', x: 50 * FP, y: 62 * FP }]);
    expect(c.acid).toBe(b.id);
    // An order it takes.
    w.step([{ player: 0, kind: 'stop', ids: [c.id, al.id] }]);
    expect(c.acid).toBe(0);
  });

  // Adrien 30/12, Q155: « il faut que la cible type S soit immobile » ; « Le sort ne vise pas les cibles en l'air ».
  describe('the Acide and a target that moves, leaves or takes off (Q155)', () => {
    const scene = (type: string, faction: [string, string] = ['humains', 'dieux']) => {
      const w = field(faction);
      w.players[0].upgrades.acide = 1;
      const b = Object.assign(w.spawn(type, 1, 60 * FP, 60 * FP), { hp: 90000, maxHp: 90000, shield: 0, maxShield: 0 });
      const c = Object.assign(w.spawn('cuve', 0, 57 * FP, 62 * FP), { mana: 200 * FP, cooldown: ticks(900) });
      const cast = () => w.step([{ player: 0, kind: 'ability', ids: [c.id], name: 'acidedissolvant', x: b.x, y: b.y }]);
      return { w, b, c, cast, lost: () => 90000 - b.hp };
    };

    it('an Yggdrasill uprooted but still: it goes on, and may be cast on it; as it starts to walk it ends, and is refused on it walking', () => {
      const { w, b, c, cast, lost } = scene('branche');
      cast();
      run(w, 0.3);
      expect([lost(), c.acid]).toEqual([150, b.id]);
      w.transmute(b, 'branchemob');
      Object.assign(b, { hp: 90000 - 150, maxHp: 90000 });
      run(w, 2);
      expect([lost(), c.acid]).toEqual([300, b.id]);
      // Cast anew on it, uprooted and still.
      w.step([{ player: 0, kind: 'stop', ids: [c.id] }]);
      expect(c.acid).toBe(0);
      cast();
      run(w, 0.3);
      expect([lost(), c.acid]).toEqual([450, b.id]);
      // It walks: over, and no cast on it meanwhile.
      w.step([{ player: 1, kind: 'move', ids: [b.id], x: 90 * FP, y: 60 * FP }]);
      run(w, 1);
      expect(c.acid).toBe(0);
      const before = lost();
      c.abilityCd = 0;
      w.step([{ player: 0, kind: 'ability', ids: [c.id], name: 'acidedissolvant', x: b.x, y: b.y }]);
      run(w, 0.3);
      expect([lost(), c.acid]).toEqual([before, 0]);
    });

    it('walking or not is not a matter of who was made first: refused on an Yggdrasill under way, made after the Réservoir too', () => {
      const w = field(['humains', 'dieux']);
      w.players[0].upgrades.acide = 1;
      const c = Object.assign(w.spawn('cuve', 0, 57 * FP, 62 * FP), { mana: 200 * FP, cooldown: ticks(900) });
      const b = Object.assign(w.spawn('branchemob', 1, 60 * FP, 60 * FP), { hp: 90000, maxHp: 90000 });
      expect(b.id).toBeGreaterThan(c.id);
      w.step([{ player: 1, kind: 'move', ids: [b.id], x: 60 * FP, y: 110 * FP }]);
      run(w, 1);
      for (let i = 0; i < 20; i++) {
        c.abilityCd = 0;
        w.step([{ player: 0, kind: 'ability', ids: [c.id], name: 'acidedissolvant', x: b.x, y: b.y }]);
        w.step([]);
      }
      expect([90000 - b.hp, c.acid, c.mana]).toEqual([0, 0, 200 * FP]);
    });

    it('an order given with Shift to a Réservoir with nothing else to do is taken at once, and ends the acid', () => {
      const { w, b, c, cast, lost } = scene('branche');
      cast();
      expect([c.acid, c.order]).toEqual([b.id, null]);
      w.step([{ player: 0, kind: 'move', ids: [c.id], x: 30 * FP, y: 62 * FP, queue: true }]);
      expect([c.acid, c.order?.kind]).toEqual([0, 'move']);
      run(w, 5);
      expect(lost()).toBe(150);
    });

    it('an Orbe plasma afloat cannot move: told to move, it is still a target', () => {
      const { w, b, c, cast, lost } = scene('orbemob', ['humains', 'isdaris']);
      w.step([{ player: 1, kind: 'move', ids: [b.id], x: 80 * FP, y: 60 * FP }]);
      run(w, 1);
      expect([b.order?.kind, b.x]).toEqual(['move', 60 * FP]);
      cast();
      run(w, 0.3);
      expect([lost(), c.acid]).toEqual([150, b.id]);
    });

    it('an Yggdrasill uprooted that boards a flyer: the acid ends, and no cast reaches it in there', () => {
      const { w, b, c, cast, lost } = scene('branchemob');
      cast();
      run(w, 0.3);
      expect([lost(), c.acid]).toEqual([150, b.id]);
      b.inside = w.spawn('dirigeable', 1, 60 * FP, 60 * FP).id;
      run(w, 3);
      expect([lost(), c.acid]).toEqual([150, 0]);
      c.abilityCd = 0;
      cast();
      run(w, 3);
      expect([lost(), c.acid]).toEqual([150, 0]);
    });

    it('an Orbe plasma that redeploys: it goes on while the Orbe is still there, and ends as it is gone', () => {
      const { w, b, c, cast, lost } = scene('orbemob', ['humains', 'isdaris']);
      cast();
      run(w, 0.3);
      expect([lost(), c.acid]).toEqual([150, b.id]);
      w.redeploys.push({ id: b.id, tx: 30, ty: 30, left: ticks(3) });
      run(w, 2);
      expect([lost(), c.acid]).toEqual([300, b.id]);
      w.place(b, 30 * FP, 30 * FP);
      run(w, 3);
      expect([lost(), c.acid]).toEqual([300, 0]);
    });

    it('a Caserne that takes off: over at once, and no cast on one in the air', () => {
      const { w, b, c, cast, lost } = scene('casernevolante', ['humains', 'humains']);
      cast();
      run(w, 0.3);
      expect([lost(), c.acid]).toEqual([150, b.id]);
      w.transmute(b, 'casernevol');
      Object.assign(b, { hp: 90000 - 150, maxHp: 90000, held: ticks(60) });
      run(w, 3);
      expect([lost(), c.acid]).toEqual([150, 0]);
      c.abilityCd = 0;
      cast();
      run(w, 0.3);
      expect([lost(), c.acid]).toEqual([150, 0]);
    });
  });

  it('one the Flamboiement keeps from attacking shoots out of no Fortin', () => {
    const w = field();
    const fort = w.spawn('fortin', 0, 60 * FP, 60 * FP);
    const man = w.spawn('auxiliaire', 0, 60 * FP, 60 * FP);
    man.inside = fort.id;
    const foe = Object.assign(w.spawn('nain', 1, 63 * FP, 60 * FP), { hp: 9000, maxHp: 9000, frozen: ticks(60), held: ticks(60) });
    man.muted = ticks(3);
    run(w, 2.5);
    expect(foe.hp).toBe(9000);
    run(w, 3);
    expect(foe.hp).toBeLessThan(9000);
  });

  it('a Conseil Itinérant slowed shoots as slowly as it flies on', () => {
    const w = field();
    w.spawn('grandealchimisterie', 0, 20 * FP, 20 * FP);
    const g = w.spawn('conseilitinerant', 0, 40 * FP, 60 * FP);
    Object.assign(w.spawn('nain', 1, 44 * FP, 62 * FP), { hp: 9000, maxHp: 9000, frozen: ticks(60), held: ticks(60) });
    Object.assign(g, { pace: ticks(60), paceMove: 100, paceAtk: 200 });
    w.step([{ player: 0, kind: 'move', ids: [g.id], x: 90 * FP, y: 60 * FP }]);
    let i = 0;
    while (g.cooldown === 0 && i++ < ticks(3)) w.step([]);
    expect(g.order?.kind).toBe('move');
    expect(g.cooldown).toBeGreaterThan(ticks(1.5) * 2 - 3);
  });
});

describe('Adrien 29/12, the Conseil Itinérant', () => {
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
  /** A Grand Conseil grown at once into its Conseil Itinérant, at (x, y). */
  const rover = (w: World, x = 60, y = 60) => {
    w.spawn('grandealchimisterie', 0, 20 * FP, 20 * FP);
    const g = w.spawn('grandconseil', 0, x * FP, y * FP);
    Object.assign(w.players[0], { minerals: 5000, energy: 5000 });
    w.step([{ player: 0, kind: 'train', ids: [g.id], type: 'conseilitinerant' }]);
    g.trainLeft = 1;
    run(w, 0.2);
    expect(g.type).toBe('conseilitinerant');
    return g;
  };

  it('its numbers: 750 and 375, 80 s; 4500 HP, armour 7, class S, speed 2.1, sight 14; four projectiles, ground and air, 24 / 18 / 24 / 18 / 12 / 12', () => {
    expect(DEFS.conseilitinerant).toMatchObject({
      kind: 'unit', flying: true, unique: true, cost: { minerals: 750, energy: 375 }, buildTime: 80, hp: 4500, armor: 7, cls: 'S', speed: 2.1, sight: 14,
      attack: { vs: [24, 18, 24, 18, 12, 12], air: true, barrels: 4 }, requiresAny: { of: ['grandealchimisterie', 'hautsfourneaux'], count: 1 },
    });
    expect((DEFS.conseilitinerant as UnitDef).attack!.ground).not.toBe(false);
  });

  it('grown from a Grand Conseil with a Grande Alchimisterie or the Hauts Fourneaux; loads still brought while it grows; one per player; made again once it has fallen', () => {
    const w = field();
    Object.assign(w.players[0], { minerals: 5000, energy: 5000 });
    const [g, other] = [w.spawn('grandconseil', 0, 60 * FP, 60 * FP), w.spawn('grandconseil', 0, 80 * FP, 60 * FP)];
    const grow = (b: { id: number }) => w.step([{ player: 0, kind: 'train', ids: [b.id], type: 'conseilitinerant' }]);
    const room = w.supply(0).max;
    grow(g);
    expect(g.queue).toEqual([]);
    const forge = w.spawn('metallurgie', 0, 20 * FP, 20 * FP);
    w.retype(forge, 'hautsfourneaux');
    grow(g);
    expect(g.queue).toEqual(['conseilitinerant']);
    expect([w.players[0].minerals, w.players[0].energy]).toEqual([4250, 4625]);
    // The others have it no more, from the order on.
    grow(other);
    expect(other.queue).toEqual([]);
    // 80 s, whatever the Planification; a Grand Conseil meanwhile, where loads are brought.
    expect(g.trainLeft).toBeGreaterThan(ticks(79.5));
    run(w, 40);
    expect([g.type, (g.def as BuildingDef).dropoff]).toEqual(['grandconseil', true]);
    expect(w.listed().dropoffs).toContain(g);
    run(w, 40.5);
    expect([g.type, g.def.kind, g.maxHp]).toEqual(['conseilitinerant', 'unit', 4500]);
    expect(w.listed().dropoffs).not.toContain(g);
    // Its tiles free again; still a Grand Conseil for what needs one, its room in the supply kept.
    expect(w.grid.blocked[Math.floor(g.y / FP) * w.grid.width + Math.floor(g.x / FP)]).toBe(0);
    expect(w.builtCounts(0).get('grandconseil')).toBe(2);
    expect(w.lacks(0, 'marche')).toBe('');
    expect(w.supply(0).max).toBe(room);
    grow(other);
    expect(other.queue).toEqual([]);
    w.remove(g);
    grow(other);
    expect(other.queue).toEqual(['conseilitinerant']);
  });

  it('flies at 2.1, plans the production as a Grand Conseil, detects at 14', () => {
    const w = field();
    const g = rover(w);
    const caserne = w.spawn('caserne', 0, 30 * FP, 30 * FP);
    expect(w.trainTime(caserne, 'auxiliaire')).toBe(Math.floor((ticks((DEFS.auxiliaire as UnitDef).buildTime) * 100) / 110));
    const hidden = w.spawn('assassin', 1, 73 * FP, 60 * FP);
    hidden.frozen = ticks(60);
    run(w, 0.5);
    expect(w.detected[0].has(hidden.id)).toBe(true);
    w.remove(hidden);
    const x = g.x;
    w.step([{ player: 0, kind: 'move', ids: [g.id], x: 90 * FP, y: 60 * FP }]);
    run(w, 5);
    expect((g.x - x) / FP).toBeGreaterThan(9);
    expect((g.x - x) / FP).toBeLessThan(11.5);
  });

  it('a volley of four projectiles, each on its own enemy; all four on one alone', () => {
    const w = field();
    rover(w);
    const foes = [0, 1, 2, 3, 4].map((i) => Object.assign(w.spawn(i === 4 ? 'bourdon' : 'nain', 1, 64 * FP, (56 + 2 * i) * FP), { hp: 9000, maxHp: 9000, frozen: ticks(60), held: ticks(60) }));
    const lost = () => foes.map((f) => 9000 - f.hp);
    const total = () => lost().reduce((a, b) => a + b, 0);
    const volley = () => {
      const was = total();
      for (let i = 0; i < ticks(3) && total() === was; i++) w.step([]);
    };
    volley();
    // One volley: four of the five hurt, once each, on the ground or in the air.
    expect(lost().filter((d) => d > 0)).toHaveLength(4);
    expect(Math.max(...lost())).toBeLessThanOrEqual(24);
    const left = foes.find((f) => f.type === 'nain')!;
    for (const f of foes) if (f !== left) w.remove(f);
    const before = 9000 - left.hp;
    volley();
    const one = 24 - (DEFS.nain as UnitDef).armor;
    expect(9000 - left.hp - before).toBe(4 * one);
    // A volley every 1.5 s (his answer of 30/12, Q134).
    const t = 9000 - left.hp;
    run(w, 3.5);
    expect((9000 - left.hp - t) / (4 * one)).toBe(2);
  });

  it('Présence galvanisante: 10 % more for its side\'s I, IL, M and MM within 16, not itself nor farther', () => {
    const w = field();
    const aux = w.spawn('legionnaire', 0, 30 * FP, 30 * FP);
    const foe = w.spawn('nain', 1, 31 * FP, 30 * FP);
    const a = w.weapon(aux)!;
    const plain = w.blow(aux, foe, a);
    const g = rover(w, 40, 28);
    expect(dist(g, aux) / FP).toBeLessThan(16);
    expect(w.blow(aux, foe, a)).toBe(plain + Math.floor(plain / 10));
    expect(w.galvanised(g)).toBe(false);
    // An enemy's or one out of reach gets nothing.
    expect(w.galvanised(foe)).toBe(false);
    [aux.x, aux.y] = [25 * FP, 30 * FP];
    expect(w.blow(aux, foe, a)).toBe(plain);
  });

  it('still trains Serfs, set down on the ground, and stays 1 s where it is as each steps out; its Refuge takes four of them', () => {
    const w = field();
    const g = rover(w);
    w.spawn('grenier', 0, 30 * FP, 30 * FP);
    w.step([{ player: 0, kind: 'train', ids: [g.id], type: 'serf' }]);
    expect(g.queue).toEqual(['serf']);
    const serfs = () => [...w.entities.values()].filter((e) => e.type === 'serf' && !e.inside);
    for (let i = 0; i < ticks(40) && !serfs().length; i++) w.step([]);
    const [serf] = serfs();
    expect(serf).toBeDefined();
    expect(dist(serf, g) / FP).toBeLessThan(4);
    expect(g.rooted).toBeGreaterThan(ticks(0.8));
    const x = g.x;
    w.step([{ player: 0, kind: 'move', ids: [g.id], x: 90 * FP, y: g.y }]);
    run(w, 0.8);
    expect(g.x).toBe(x);
    run(w, 2);
    expect(g.x).toBeGreaterThan(x + FP);
    // Refuge: the Serfs round it go in, four at most.
    w.step([{ player: 0, kind: 'stop', ids: [g.id] }]);
    for (let i = 0; i < 5; i++) w.spawn('serf', 0, g.x + (i - 2) * FP, g.y + 2 * FP);
    w.step([{ player: 0, kind: 'ability', ids: [g.id], name: 'refuge' }]);
    run(w, 6);
    expect(w.load(g)).toBe(4);
  });
});
