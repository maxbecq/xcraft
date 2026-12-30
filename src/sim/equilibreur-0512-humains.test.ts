import { describe, expect, it } from 'vitest';
import { ABILITIES, CLASSES, DEFS, type UnitDef } from '../data';
import BALANCE from '../balance.json';
import { FP, ticks, TICK_RATE } from './fixed';
import { createMatch } from './setup';
import type { Entity, World } from './world';

// The balancer's mail of 2026-12-05 (« modif générales v2 »): its general rules and the Humains.
const match = (other: 'z' | 'dieux' | 'humains' = 'z') => {
  const w = createMatch(['humains', other]);
  w.players[0].minerals = w.players[0].energy = 99999;
  return w;
};
const run = (w: World, n: number) => {
  for (let i = 0; i < n; i++) w.step([]);
};
const of = (w: World, owner: number, type: string) => [...w.entities.values()].find((e) => e.owner === owner && e.type === type)!;

describe('équilibreur 05/12, general rules', () => {
  it('energy comes back at 1 point every 2 s, units and gods alike', () => {
    for (const k of ['soigneur', 'alchimiste', 'cuve', 'druide', 'espion', 'voyageur', 'zespion', 'pretresse', 'reservepsy']) expect((BALANCE.units as unknown as Record<string, { mana: number[] }>)[k].mana[2]).toBe(0.5);
    expect(BALANCE.rules.godMana.regen).toBe(0.5);
    expect(BALANCE.weapons.accumulateur.mana.regen).toBe(0.5);
    const w = match();
    const s = Object.assign(w.spawn('soigneur', 0, 30 * FP, 30 * FP), { mana: 0 });
    run(w, ticks(10));
    expect(Math.round(s.mana / FP)).toBe(5);
  });

  it('energy comes back at exactly 0.5 a game second: 30 points over 60 s, 35 over 70, no rounding lost', () => {
    const w = match();
    const s = Object.assign(w.spawn('soigneur', 0, 30 * FP, 30 * FP), { mana: 0 });
    const g = Object.assign(w.spawn('druide', 0, 34 * FP, 30 * FP), { mana: 0 });
    w.step([]); // any tick to start from
    const [s0, g0] = [s.mana, g.mana];
    // 60 Normal seconds are 857.14 ticks: over 857, 29.996 points, to the last 1/1024th.
    run(w, ticks(60));
    const due = (60 * FP) / 2 - ((60 * TICK_RATE) / 1.4 - ticks(60)) * ((FP / 2) * 1.4) / TICK_RATE;
    expect(Math.abs(s.mana - s0 - due)).toBeLessThanOrEqual(1);
    expect(Math.abs(g.mana - g0 - due)).toBeLessThanOrEqual(1);
    // 70 s are 1000 ticks: 35 points to the unit.
    run(w, 1000 - ticks(60));
    expect(s.mana - s0).toBe(35 * FP);
    expect(g.mana - g0).toBe(35 * FP);
  });

  it('the Scarabée and the Prêtresse: an unseen 0 at 6, to keep up with an attack-move, never striking', () => {
    const w = match();
    const sc = w.spawn('scarabee', 0, 30 * FP, 30 * FP);
    const a = w.weapon(sc)!;
    expect(a).toMatchObject({ damage: 0, range: 6, escort: true });
    expect((DEFS.pretresse as UnitDef).attack).toMatchObject({ damage: 0, range: 6, escort: true });
    const foe = w.spawn('legionnaire', 1, 34 * FP, 30 * FP);
    w.step([{ player: 0, kind: 'attack', ids: [sc.id], x: 50 * FP, y: 30 * FP }]);
    expect(sc.order?.kind).toBe('attackMove');
    run(w, ticks(5));
    expect(foe.hp).toBe(foe.maxHp);
    // With the Scarabée d'assaut, its gun.
    w.players[0].upgrades.scarabeassaut = 1;
    expect(w.weapon(sc)!.escort).toBeUndefined();
  });

  it('an attack-move takes the nearest enemy, and of two as near the one it hurts most', () => {
    const w = match();
    const ph = w.spawn('phalangiste', 0, 30 * FP, 30 * FP);
    w.step([]); // its side's sight
    // A light infantryman (15) and a machine (38) as near: the machine. A third farther off: not taken.
    w.spawn('auxiliaire', 1, 35 * FP, 30 * FP);
    const machine = w.spawn('quadripode', 1, 30 * FP, 35 * FP);
    expect(w.enemyNear(ph, 8 * FP, false, w.weapon(ph), true)).toBe(machine);
    const near = w.spawn('auxiliaire', 1, 32 * FP, 30 * FP);
    expect(w.enemyNear(ph, 8 * FP, false, w.weapon(ph), true)).toBe(near);
  });

  it('a worker repairing costs 1 mineral a second, any side', () => {
    const w = match();
    const serf = w.spawn('serf', 0, 30 * FP, 30 * FP);
    const pg = w.spawn('pegase', 0, 31 * FP, 30 * FP);
    pg.hp = 100;
    const p = w.players[0];
    p.minerals = 1000;
    p.energy = 1000;
    w.step([{ player: 0, kind: 'smart', ids: [serf.id], x: pg.x, y: pg.y, target: pg.id }]);
    run(w, ticks(5));
    expect(pg.hp).toBeGreaterThan(100);
    const paid = 1000 - p.minerals;
    expect(paid).toBeGreaterThanOrEqual(4);
    expect(paid).toBeLessThanOrEqual(6);
    expect(p.energy).toBe(1000);
  });

  it('a cooldown with no energy starts once its effect is over (Camouflage 15 s, then 45 s)', () => {
    const w = match();
    const b = w.spawn('belluaire', 0, 30 * FP, 30 * FP);
    w.cast(b, 'camouflage');
    expect(b.abilityCd).toBe(ticks(45) + ticks(15));
    // A spell paid with energy: its own cooldown alone.
    const alch = Object.assign(w.spawn('alchimiste', 0, 32 * FP, 30 * FP), { mana: 1 << 30 });
    w.spawn('auxiliaire', 0, 33 * FP, 30 * FP);
    w.castAt(alch, 'regenerant', 33 * FP, 30 * FP);
    expect(alch.abilityCd).toBe(ticks(1));
  });
});

describe('équilibreur 05/12, Humains', () => {
  it('the new numbers', () => {
    const u = (k: string) => DEFS[k] as UnitDef;
    // Attack values and cadences since Adrien's 20/12 mail: see equilibreur-2012-humains.test.ts.
    expect(DEFS.casernevolante).toMatchObject({ cost: { minerals: 150, energy: 0 } });
    expect(u('alchimiste').cost).toEqual({ minerals: 250, energy: 200 });
    expect(DEFS.grandconseil).toMatchObject({ cost: { minerals: 500, energy: 300 } });
    expect(ABILITIES.gazeuphorisants.drain).toBe(20);
    expect(u('cuve').attack!.range).toBe(7);
    expect(u('plesiosaure').speed).toBe(3.1); // Adrien 23/12
    expect(u('plesiosaure').detector).toBeUndefined();
    expect(u('plesiosaure').attack!.air).toBe(true);
    expect(u('ankylosaure').cost).toEqual({ minerals: 595, energy: 200 });
    expect(u('allosaure').cost).toEqual({ minerals: 800, energy: 300 });
    expect(u('bourdon').detector).toBeUndefined();
    expect(u('bourdon').attack!.range).toBe(7);
    expect(u('dirigeable').speed).toBe(2.7);
    expect(u('pegase').attack!.range).toBe(8);
    expect(u('scarabee').cost).toEqual({ minerals: 500, energy: 150 });
    expect(DEFS.lamesempoisonnees).toMatchObject({ requires: { alchimisterie: 1 } });
    expect(DEFS.lunettes).toMatchObject({ cost: { minerals: 200, energy: 200 }, buildTime: 60 });
  });

  it('the Char Pégase: 8 in the air too, sight 10 up there; Munitions alchimiques add no hit points (Adrien 21/12, Q35)', () => {
    const w = match();
    const pg = w.spawn('pegase', 0, 30 * FP, 30 * FP);
    pg.airborne = true;
    expect(w.weapon(pg)!.range).toBe(8);
    const hp = pg.maxHp;
    w.players[0].upgrades.charlourd = 1;
    w.empower(pg, 'charlourd');
    expect(pg.maxHp).toBe(hp);
    expect(w.spawn('pegase', 0, 32 * FP, 30 * FP).maxHp).toBe(hp);
  });

  it('the Scie d’assaut shows in the Légionnaire’s values against MM and S', () => {
    const w = match();
    const l = w.spawn('legionnaire', 0, 30 * FP, 30 * FP);
    const a = w.weapon(l)!;
    const S = CLASSES.indexOf('S');
    const before = w.classValue(l, a, S);
    w.players[0].upgrades.scieassaut = 1;
    expect(w.classValue(l, a, S)).toBe(before + BALANCE.rules.upgrades.scieassautBonus);
    expect(w.classValue(l, a, CLASSES.indexOf('BL'))).toBe(a.vs![0]);
  });

  it('Serfs helping the builder cost 1 mineral a second each; the builder nothing', () => {
    const w = match();
    const p = w.players[0];
    const serfs = [0, 1, 2].map((i) => w.spawn('serf', 0, (30 + i) * FP, 28 * FP));
    w.step([{ player: 0, kind: 'build', ids: [serfs[0].id], type: 'grenier', tx: 30, ty: 30 }]);
    run(w, TICK_RATE * 3);
    const site = of(w, 0, 'grenier');
    expect(site.buildLeft).toBeGreaterThan(0);
    w.step([{ player: 0, kind: 'smart', ids: [serfs[1].id, serfs[2].id], x: site.x, y: site.y, target: site.id }]);
    run(w, TICK_RATE * 3);
    const m = p.minerals;
    run(w, ticks(4)); // seconds of the game's clock
    expect(m - p.minerals).toBe(8);
  });

  it('the Charge de napalm: 75 off an enemy machine (M or MM), 75 back to an ally; nothing on infantry', () => {
    const w = match();
    const ph = w.spawn('phalangiste', 0, 30 * FP, 30 * FP);
    w.players[0].upgrades.chargenapalm = 1;
    const foe = w.spawn('quadripode', 1, 33 * FP, 30 * FP);
    expect(w.castAt(ph, 'napalm', foe.x, foe.y)).toBe(true);
    expect(foe.maxHp - foe.hp).toBe(75);
    ph.abilityCd = 0;
    const ally = w.spawn('scarabee', 0, 30 * FP, 33 * FP);
    ally.hp = 100;
    expect(w.castAt(ph, 'napalm', ally.x, ally.y)).toBe(true);
    expect(ally.hp).toBe(175);
    ph.abilityCd = 0;
    const inf = w.spawn('auxiliaire', 1, 27 * FP, 30 * FP);
    expect(w.castAt(ph, 'napalm', inf.x, inf.y)).toBe(false);
  });

  it('Gaz euphorisants: infantry (I, IL) only, allies and enemies alike, a fifth of their health', () => {
    const w = match('dieux');
    const cuve = Object.assign(w.spawn('cuve', 0, 30 * FP, 30 * FP), { mana: 1 << 30 });
    const ally = w.spawn('auxiliaire', 0, 34 * FP, 30 * FP);
    const foe = w.spawn('nain', 1, 34 * FP, 31 * FP);
    const machine = w.spawn('scarabee', 0, 33 * FP, 29 * FP);
    expect(w.castAt(cuve, 'gazeuphorisants', 34 * FP, 30 * FP)).toBe(true);
    expect(ally.pace).toBeGreaterThan(0);
    expect(foe.pace).toBeGreaterThan(0);
    expect(machine.pace).toBe(0);
    expect(ally.maxHp - ally.hp).toBe(Math.floor(ally.maxHp / 5));
  });

  it('the Festin: an infantryman (I) of 1 supply devoured at once; a third of its hp, half of them in seconds to wait', () => {
    const w = match();
    const allo = w.spawn('allosaure', 0, 30 * FP, 30 * FP);
    allo.hp = 500;
    const prey = w.spawn('auxiliaire', 1, 31 * FP, 30 * FP);
    const big = w.spawn('ankylosaure', 1, 30 * FP, 31.5 * FP);
    w.step([]); // seen
    allo.hp = 500;
    prey.hp = 60; // its hit points left count (équilibreur 06/12)
    expect(w.castAt(allo, 'festin', big.x, big.y)).toBe(false);
    expect(w.castAt(allo, 'festin', prey.x, prey.y)).toBe(true);
    expect(prey.hp).toBe(0);
    const hp = 60;
    expect(allo.hp).toBe(500 + Math.floor(hp / 3));
    expect(allo.held).toBe(ticks(1.5));
    expect(allo.abilityCd).toBe(ticks(1.5) + ticks(hp / 2));
    expect(ABILITIES.festin.range).toBe(2);
  });

  it('the Festin waits its cooldown through ready(), as an order does', () => {
    const w = match();
    w.players[0].upgrades.festin = 1; // a research since Adrien 23/12
    const allo = w.spawn('allosaure', 0, 30 * FP, 30 * FP);
    const a = w.spawn('auxiliaire', 1, 31 * FP, 30 * FP);
    const b = w.spawn('auxiliaire', 1, 30 * FP, 31 * FP);
    w.step([]);
    w.step([{ player: 0, kind: 'ability', ids: [allo.id], name: 'festin', x: a.x, y: a.y }]);
    expect(a.hp).toBe(0);
    expect(w.ready(allo, 'festin')).toBe(false);
    run(w, ticks(2));
    w.step([{ player: 0, kind: 'ability', ids: [allo.id], name: 'festin', x: b.x, y: b.y }]);
    run(w, ticks(1));
    expect(b.hp).toBeGreaterThan(0);
  });

  it('Filet and Festin by hand: not on an enemy out of sight', () => {
    const w = match();
    const bel = w.spawn('belluaire', 0, 30 * FP, 30 * FP);
    const allo = w.spawn('allosaure', 0, 30 * FP, 32 * FP);
    const hid = w.spawn('auxiliaire', 1, 33 * FP, 30 * FP);
    hid.camo = ticks(60); // unseen, and no detector about
    w.step([]);
    expect(w.sees(0, hid)).toBe(false);
    expect(w.castAt(bel, 'filet', hid.x, hid.y)).toBe(false);
    hid.x = 31 * FP;
    hid.y = 32 * FP;
    w.step([]);
    expect(w.castAt(allo, 'festin', hid.x, hid.y)).toBe(false);
  });

  it('the Belluaire nets an enemy (I or M, 1 supply) 5 s, by hand or on its own', () => {
    const w = match();
    const b = w.spawn('belluaire', 0, 30 * FP, 30 * FP);
    expect(w.abilitiesFor(b)).toContain('filet');
    const big = w.spawn('legionnaire', 1, 33 * FP, 30 * FP);
    big.def = { ...big.def, cls: 'BA' } as UnitDef; // heavy infantry: not caught
    expect(w.castAt(b, 'filet', big.x, big.y)).toBe(false);
    const prey = w.spawn('auxiliaire', 1, 34 * FP, 31 * FP);
    w.step([]); // seen
    expect(w.castAt(b, 'filet', prey.x, prey.y)).toBe(true);
    expect(prey.held).toBe(ticks(5));
    // Its own cooldown, apart from the Camouflage's (revue 06/12).
    expect(b.spellCd.filet).toBe(w.tick + ticks(45) + ticks(5));
    expect(b.abilityCd).toBe(0);
    expect(w.ready(b, 'filet')).toBe(false);
    expect(w.ready(b, 'camouflage')).toBe(true);
    w.cast(b, 'camouflage');
    run(w, ticks(50) + 1);
    expect(w.ready(b, 'filet')).toBe(true);
    expect(w.ready(b, 'camouflage')).toBe(false);
    // On its own.
    const b2 = w.spawn('belluaire', 0, 40 * FP, 40 * FP);
    w.step([{ player: 0, kind: 'ability', ids: [b2.id], name: 'autofilet' }]);
    expect(b2.autoNet).toBe(true);
    const prey2 = w.spawn('auxiliaire', 1, 44 * FP, 40 * FP);
    run(w, ticks(1) + 1);
    expect(prey2.held).toBeGreaterThan(0);
  });

  it('the Soigneur: its Soin or its Peau de roc on its own, never both', () => {
    const w = match();
    const s = w.spawn('soigneur', 0, 30 * FP, 30 * FP);
    expect([s.autoOff, s.autoSkin]).toEqual([false, false]);
    w.step([{ player: 0, kind: 'ability', ids: [s.id], name: 'autopeauderoc' }]);
    expect([s.autoOff, s.autoSkin]).toEqual([true, true]);
    w.step([{ player: 0, kind: 'ability', ids: [s.id], name: 'autosoin' }]);
    expect([s.autoOff, s.autoSkin]).toEqual([false, false]);
    w.step([{ player: 0, kind: 'ability', ids: [s.id], name: 'autosoin' }]);
    expect([s.autoOff, s.autoSkin]).toEqual([true, false]);
    // A mixed group switches as one.
    const t = w.spawn('soigneur', 0, 31 * FP, 30 * FP);
    w.step([{ player: 0, kind: 'ability', ids: [s.id, t.id], name: 'autosoin' }]);
    expect([s.autoOff, t.autoOff]).toEqual([false, false]);
  });

  it('Dirigeable (not Bourdon) detects only with the Lunettes alchimistiques', () => {
    const w = match('humains');
    const bd = w.spawn('dirigeable', 0, 30 * FP, 30 * FP);
    const hidden = w.spawn('minechimique', 1, 33 * FP, 30 * FP);
    run(w, 20);
    expect(w.detected[0].has(hidden.id)).toBe(false);
    w.players[0].upgrades.lunettes = 1;
    run(w, 20);
    expect(w.detected[0].has(hidden.id)).toBe(true);
    expect(bd.hp).toBeGreaterThan(0);
  });

  it('the Observatoire (the Forge céleste, Adrien 29/12) is its own Tour’s extension, and its Observation detects', () => {
    const w = match();
    const f1 = w.spawn('tour', 0, 20 * FP, 20 * FP);
    const f2 = w.spawn('tour', 0, 26 * FP, 20 * FP);
    expect(DEFS.observation).toMatchObject({ host: 'tour', name: 'Observatoire', cost: { minerals: 75, energy: 75 }, buildTime: 25 });
    expect(BALANCE.rules.observation.radius).toBe(6); // 2 less than the Forge céleste's 8
    w.players[0].minerals = w.players[0].energy = 500;
    w.step([{ player: 0, kind: 'train', ids: [f1.id], type: 'observation' }]);
    run(w, ticks(BALANCE.units.observation.buildTime) + 2);
    expect(f1.exts).toContain('observation');
    expect(f2.exts).not.toContain('observation');
    // A Tour still, with no hit points more (équilibreur 06/12).
    expect(f1.def.name).toBe('Tour alchimistique');
    expect(f1.maxHp).toBe(f2.maxHp);
    expect(w.needs(0, 'observation', f1)).toBeUndefined();
    expect(w.needs(0, 'observation', f2)).toBeDefined();
    const hidden = w.spawn('minechimique', 1, 50 * FP, 50 * FP);
    w.step([{ player: 0, kind: 'ability', ids: [f1.id], name: 'observation', x: 50 * FP, y: 50 * FP }]);
    run(w, 20);
    expect(w.detected[0].has(hidden.id)).toBe(true);
  });

  it('a Fortin’s soldiers shoot one tile farther, a Scarabée’s not; each passenger shoots its own shot', () => {
    const shots = (holder: string) => {
      const w = match();
      const h = w.spawn(holder, 0, 30 * FP, 30 * FP);
      for (let i = 0; i < 4; i++) w.spawn('auxiliaire', 0, 30 * FP, 30 * FP).inside = h.id;
      // An enemy 4.5 tiles off a Fortin's edge (an Auxiliaire reaches 4): in reach of a Fortin's soldiers only.
      const foe = Object.assign(w.spawn('ankylosaure', 1, 36.4 * FP, 30 * FP), { hp: 99999, maxHp: 99999 });
      w.step([]);
      const seen = w.shots.filter((s) => s.type === 'auxiliaire');
      return { hit: foe.hp < 99999, from: new Set(seen.map((s) => `${s.x1},${s.y1}`)).size, n: seen.length };
    };
    const fortin = shots('fortin');
    expect(fortin.hit).toBe(true);
    expect(fortin.n).toBe(4);
    expect(fortin.from).toBe(4);
    expect(shots('scarabee').hit).toBe(false);
  });

  it('a loaded Scarabée on an attack-move closes in to its passengers’ reach', () => {
    const w = match();
    const sc = w.spawn('scarabee', 0, 30 * FP, 30 * FP);
    for (let i = 0; i < 2; i++) w.spawn('auxiliaire', 0, 30 * FP, 30 * FP).inside = sc.id;
    expect(w.weapon(sc)!.range).toBe((DEFS.auxiliaire as UnitDef).attack!.range);
    const foe = Object.assign(w.spawn('ankylosaure', 1, 40 * FP, 30 * FP), { hp: 99999, maxHp: 99999 });
    w.step([{ player: 0, kind: 'attack', ids: [sc.id], x: 50 * FP, y: 30 * FP }]);
    run(w, ticks(15));
    expect(foe.hp).toBeLessThan(99999);
  });

  // A foe the army does not fight (a flyer over Nains) held the Prêtresse on it for good, the Nain walking on (revue 06/12).
  for (const [side, foe] of [['humains', 'dirigeable'], ['isdaris', 'espion']] as const) {
    it(`on an attack-move, the Prêtresse keeps with the Nain past an enemy ${DEFS[foe].name} the Nain cannot hit`, () => {
      const w = createMatch(['dieux', side]);
      const pr = w.spawn('pretresse', 0, 30 * FP, 30 * FP);
      const nain = w.spawn('nain', 0, 30 * FP, 31 * FP);
      const flyer = Object.assign(w.spawn(foe, 1, 37 * FP, 30 * FP), { hp: 99999, maxHp: 99999 });
      flyer.held = 1 << 20;
      // In sight, and detected: seen all along the walk.
      w.scans.push({ owner: 0, x: 37 * FP, y: 30 * FP, left: 1 << 20, radius: 30 });
      w.step([{ player: 0, kind: 'attack', ids: [pr.id, nain.id], x: 60 * FP, y: 30 * FP }]);
      run(w, ticks(30));
      expect(w.sees(0, flyer)).toBe(true);
      for (const u of [nain, pr]) expect(Math.abs(u.x - 60 * FP), u.type).toBeLessThan(3 * FP);
    });
  }

  it('on an attack-move, the Prêtresse stops by what the army fights, and its foes take the soldiers first', () => {
    const w = createMatch(['dieux', 'humains']);
    const pr = w.spawn('pretresse', 0, 30 * FP, 30 * FP);
    const nain = Object.assign(w.spawn('nain', 0, 30 * FP, 31 * FP), { hp: 99999, maxHp: 99999 });
    const foe = Object.assign(w.spawn('legionnaire', 1, 45 * FP, 30 * FP), { hp: 99999, maxHp: 99999 });
    w.step([{ player: 0, kind: 'attack', ids: [pr.id, nain.id], x: 60 * FP, y: 30 * FP }]);
    run(w, ticks(20));
    expect(foe.hp).toBeLessThan(99999);
    expect(nain.order).toMatchObject({ kind: 'attackMove', target: foe.id });
    expect(pr.order).toMatchObject({ kind: 'attackMove', target: foe.id });
    expect(w.gap(pr, foe)).toBeLessThanOrEqual(6 * FP + FP / 8);
    expect(w.rank(pr)).toBe(1);
    expect(w.rank(nain)).toBe(0);
    expect(w.rank(w.spawn('scarabee', 0, 20 * FP, 20 * FP))).toBe(1);
  });

  it('an attack pointed at a foe, or a right-click on it, sends the Prêtresse with the army (attack-move), not to stand at 6 from it', () => {
    const w = createMatch(['dieux', 'humains']);
    const pr = w.spawn('pretresse', 0, 30 * FP, 30 * FP);
    const nain = w.spawn('nain', 0, 30 * FP, 31 * FP);
    const foe = Object.assign(w.spawn('legionnaire', 1, 36 * FP, 30 * FP), { hp: 99999, maxHp: 99999 });
    w.step([]); // seen
    w.step([{ player: 0, kind: 'attack', ids: [pr.id, nain.id], x: foe.x, y: foe.y, target: foe.id }]);
    expect(nain.order?.kind).toBe('attack');
    expect(pr.order?.kind).toBe('attackMove');
    w.step([{ player: 0, kind: 'smart', ids: [pr.id], x: foe.x, y: foe.y, target: foe.id }]);
    expect(pr.order?.kind).not.toBe('attack');
  });

  it('a Scarabée carrying soldiers of reach 6 stops for them on an attack-move, alone', () => {
    const w = match();
    const sc = w.spawn('scarabee', 0, 30 * FP, 30 * FP);
    for (let i = 0; i < 2; i++) w.spawn('phalangiste', 0, 30 * FP, 30 * FP).inside = sc.id;
    expect(w.weapon(sc)!.range).toBe(6);
    const foe = Object.assign(w.spawn('ankylosaure', 1, 42 * FP, 30 * FP), { hp: 99999, maxHp: 99999 });
    w.step([{ player: 0, kind: 'attack', ids: [sc.id], x: 60 * FP, y: 30 * FP }]);
    run(w, ticks(15));
    expect(foe.hp).toBeLessThan(99999);
    expect(Math.abs(sc.x - 60 * FP)).toBeGreaterThan(6 * FP);
  });

  it('a Scarabée carrying Phalangistes walks on under a Dirigeable they cannot hit', () => {
    const w = match('humains');
    const sc = w.spawn('scarabee', 0, 30 * FP, 30 * FP);
    for (let i = 0; i < 2; i++) w.spawn('phalangiste', 0, 30 * FP, 30 * FP).inside = sc.id;
    const flyer = Object.assign(w.spawn('dirigeable', 1, 42 * FP, 30 * FP), { hp: 99999, maxHp: 99999 });
    flyer.held = 1 << 20;
    w.scans.push({ owner: 0, x: flyer.x, y: flyer.y, left: 1 << 20, radius: 30 });
    w.step([{ player: 0, kind: 'attack', ids: [sc.id], x: 60 * FP, y: 30 * FP }]);
    run(w, ticks(30));
    expect(Math.abs(sc.x - 60 * FP)).toBeLessThan(3 * FP);
  });

  it('a rally point on a foe sends a Prêtresse out to it on foot, not to stand at 6 from it', () => {
    const w = createMatch(['dieux', 'humains']);
    const b = w.spawn('caserne', 0, 20 * FP, 20 * FP);
    const foe = w.spawn('legionnaire', 1, 30 * FP, 22 * FP);
    w.step([]);
    w.step([{ player: 0, kind: 'smart', ids: [b.id], x: foe.x, y: foe.y, target: foe.id }]);
    const pr = w.spawn('pretresse', 0, 22 * FP, 22 * FP);
    const nain = w.spawn('nain', 0, 22 * FP, 23 * FP);
    w.rallyOn(nain, b);
    expect(nain.order?.kind).toBe('attack');
    w.rallyOn(pr, b);
    expect(pr.order?.kind).not.toBe('attack');
  });

  it('a blow on an attack-moving Prêtresse does not turn it round nor replan its way', () => {
    const w = createMatch(['dieux', 'humains']);
    const pr = w.spawn('pretresse', 0, 30 * FP, 30 * FP);
    const foe = w.spawn('auxiliaire', 1, 34 * FP, 34 * FP);
    w.step([{ player: 0, kind: 'attack', ids: [pr.id], x: 60 * FP, y: 30 * FP }]);
    run(w, 3);
    const goal = pr.goal;
    expect(goal).not.toBeNull();
    w.hit(foe, pr, w.weapon(foe)!);
    expect(pr.order).toMatchObject({ kind: 'attackMove', target: 0 });
    expect(pr.goal).toBe(goal);
  });

  it('at rest, the Prêtresse heals with an enemy in sight, and the Scarabée does not go at it', () => {
    const w = match('dieux');
    w.players[1].minerals = 0;
    const pr = w.spawn('pretresse', 1, 30 * FP, 30 * FP);
    const hurt = w.spawn('nain', 1, 31 * FP, 30 * FP);
    hurt.hp = 20;
    const sc = w.spawn('scarabee', 0, 36 * FP, 36 * FP);
    w.spawn('serf', 0, 36 * FP, 30 * FP); // in sight, and harming nobody
    run(w, ticks(6));
    expect(pr.order?.kind === 'attack').toBe(false);
    expect(hurt.hp).toBeGreaterThan(60);
    expect([sc.x, sc.y]).toEqual([36 * FP, 36 * FP]);
  });

  it('the Filet never takes a flyer; the Dirigeable detects nothing', () => {
    const w = match();
    const b = w.spawn('belluaire', 0, 30 * FP, 30 * FP);
    const bourdon = w.spawn('bourdon', 1, 33 * FP, 30 * FP);
    w.step([]);
    expect(w.castAt(b, 'filet', bourdon.x, bourdon.y)).toBe(false);
    expect((DEFS.dirigeable as UnitDef).detector).toBeUndefined();
  });

  it('every unit with no attack keeps up with an attack-move; not a worker, a mine nor the Caserne volante aloft', () => {
    const w = createMatch(['humains', 'isdaris']);
    for (const [k, o] of [['dirigeable', 0], ['voyageur', 1], ['espion', 1]] as const) expect(w.weapon(w.spawn(k, o, 30 * FP, 30 * FP))?.escort, k).toBe(true);
    for (const k of ['minechimique', 'casernevol']) expect(w.weapon(w.spawn(k, 0, 30 * FP, 30 * FP)), k).toBeUndefined();
    // On an attack-move it goes along, and stops by the fight.
    const d = w.spawn('dirigeable', 0, 30 * FP, 40 * FP);
    w.step([{ player: 0, kind: 'attack', ids: [d.id], x: 50 * FP, y: 40 * FP }]);
    expect(d.order?.kind).toBe('attackMove');
    // Loaded with shooters, still an escort: nobody shoots out of a flyer (revue 06/12).
    w.spawn('auxiliaire', 0, d.x, d.y).inside = d.id;
    expect(w.carriesArms(d)).toBe(false);
  });

  it('no powers from inside a vehicle; from a Fortin still', () => {
    const w = match();
    const sc = w.spawn('scarabee', 0, 30 * FP, 30 * FP);
    const a = Object.assign(w.spawn('alchimiste', 0, 30 * FP, 30 * FP), { mana: 1 << 30 });
    a.inside = sc.id;
    w.spawn('auxiliaire', 0, 32 * FP, 30 * FP);
    w.step([{ player: 0, kind: 'ability', ids: [a.id], name: 'regenerant', x: 32 * FP, y: 30 * FP }]);
    expect(a.abilityCd).toBe(0);
    const f = w.spawn('fortin', 0, 40 * FP, 40 * FP);
    [a.inside, a.x, a.y] = [f.id, f.x, f.y];
    const ally = w.spawn('auxiliaire', 0, 42 * FP, 40 * FP);
    w.step([{ player: 0, kind: 'ability', ids: [a.id], name: 'regenerant', x: ally.x, y: ally.y }]);
    expect(ally.ferveur).toBeGreaterThan(0);
  });

  it('a Légionnaire, a Belluaire or a Serf takes shelter in a Fortin, by an order or its rally point, and strikes nothing from it', () => {
    const w = match();
    const f = w.spawn('fortin', 0, 30 * FP, 30 * FP);
    const units = ['legionnaire', 'belluaire', 'serf'].map((k, i) => w.spawn(k, 0, (26 + i) * FP, 34 * FP));
    w.step([{ player: 0, kind: 'smart', ids: units.map((u) => u.id), x: f.x, y: f.y, target: f.id }]);
    run(w, ticks(10));
    expect(units.map((u) => u.inside)).toEqual([f.id, f.id, f.id]);
    const foe = Object.assign(w.spawn('ankylosaure', 1, 32.5 * FP, 30 * FP), { hp: 99999, maxHp: 99999 });
    run(w, ticks(3));
    expect(foe.hp).toBe(99999);
    foe.hp = 0; // gone, not to kill the next one
    // Full: the next waits beside it.
    const k = w.spawn('caserne', 0, 20 * FP, 20 * FP);
    while (w.load(f) < w.room(f)) w.spawn('auxiliaire', 0, 30 * FP, 30 * FP).inside = f.id;
    w.step([{ player: 0, kind: 'rally', ids: [k.id], x: f.x, y: f.y, target: f.id }]);
    w.step([{ player: 0, kind: 'train', ids: [k.id], type: 'legionnaire' }]);
    run(w, ticks((DEFS.legionnaire as UnitDef).buildTime) + ticks(15));
    const late = [...w.entities.values()].filter((e) => e.type === 'legionnaire' && !e.inside);
    expect(late).toHaveLength(1);
    expect(late[0].hp).toBeGreaterThan(0);
  });

  it('a rally point on a Fortin sends the soldiers trained into it', () => {
    const w = match();
    const k = w.spawn('caserne', 0, 20 * FP, 20 * FP);
    const f = w.spawn('fortin', 0, 26 * FP, 20 * FP);
    w.step([{ player: 0, kind: 'rally', ids: [k.id], x: f.x, y: f.y, target: f.id }]);
    w.step([{ player: 0, kind: 'train', ids: [k.id], type: 'auxiliaire' }]);
    run(w, ticks((DEFS.auxiliaire as UnitDef).buildTime) + ticks(15));
    const aux = of(w, 0, 'auxiliaire') as Entity;
    expect(aux.inside).toBe(f.id);
  });
});
