import { describe, expect, it } from 'vitest';
import BALANCE from '../balance.json';
import { type BuildingDef, DEFS, type UnitDef, type UpgradeDef, WEAPONS } from '../data';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';

/** Adrien's mail of 22/12, the Z and the Isdaris. */
describe('Adrien 22/12, figures', () => {
  it('506: the Drone de combat at 115 minerals (Adrien 30/12)', () => {
    expect((DEFS.dronecombat as UnitDef).cost).toEqual({ minerals: 115, energy: 0 });
  });

  it('508: the Canon X-04 every 3.7 s, its blast 0.75 round', () => {
    expect([WEAPONS.canonx04.attack!.cooldown, WEAPONS.canonx04.attack!.splash]).toEqual([3.7, 0.75]);
  });

  it("510: the Centre d'optimisation built in 85 s", () => {
    expect((DEFS.optimisation as BuildingDef).buildTime).toBe(85);
  });

  it('511: the Centre K built in 95 s', () => {
    expect((DEFS.centrek as BuildingDef).buildTime).toBe(95);
  });

  it('516: Archers composites, 0.1 s less between shots', () => {
    const w = createMatch(['isdaris', 'humains']);
    const archer = w.spawn('archer', 0, 30 * FP, 30 * FP);
    const foe = w.spawn('conseil', 1, 34 * FP, 30 * FP);
    const plain = w.weapon(archer)!;
    w.players[0].upgrades.archerscomposites = 1;
    const quick = w.weapon(archer)!;
    expect([plain.cooldown, quick.cooldown]).toEqual([1.9, 1.8]);
    expect({ ...quick, cooldown: plain.cooldown, splash: plain.splash }).toEqual({ ...plain, splash: plain.splash });
    w.step([{ player: 0, kind: 'attack', ids: [archer.id], x: foe.x, y: foe.y, target: foe.id }]);
    let most = 0;
    for (let i = 0; i < 40; i++) {
      w.step([]);
      most = Math.max(most, archer.cooldown);
    }
    expect(most).toBe(ticks(1.8));
  });

  it("517: the Trône d'Altar Sargon built in 95 s, the Obélisque resting half of it", () => {
    expect((DEFS.trone as BuildingDef).buildTime).toBe(95);
    expect(BALANCE.rules.materialisation.cooldown.trone).toBe(47.5);
  });

  it('515: the Émetteur at 250 minerals', () => {
    expect((DEFS.emetteur as BuildingDef).cost).toEqual({ minerals: 250, energy: 0 });
  });

  it('518: the Transporteur takes infantry on foot, light or heavy, no vehicle', () => {
    const w = createMatch(['isdaris', 'humains']);
    const t = w.spawn('transporteur', 0, 40 * FP, 40 * FP);
    const aboard = (type: string) => w.boards(w.spawn(type, 0, 42 * FP, 40 * FP), t);
    expect(['archer', 'druide', 'creature', 'assassin'].map(aboard)).toEqual([true, true, true, true]);
    expect(['moissonneur', 'baliste', 'discobole', 'transporteur', 'dragon'].map(aboard)).toEqual([false, false, false, false, false]);
  });

  it('520: two linked Portails let the ground units through, not the flyers', () => {
    const w = createMatch(['isdaris', 'humains']);
    const [a, b] = [20, 80].map((x) => w.spawn('portail', 0, x * FP, 40 * FP));
    a.portalLink = b.id;
    const [walker, flyer] = ['archer', 'dragon'].map((t) => w.spawn(t, 0, 24 * FP, 40 * FP));
    w.step([{ player: 0, kind: 'move', ids: [walker.id], x: 84 * FP, y: 40 * FP }]);
    w.step([{ player: 0, kind: 'move', ids: [flyer.id], x: 84 * FP, y: 40 * FP }]);
    for (let i = 0; i < ticks(3); i++) w.step([]);
    expect(walker.x).toBeGreaterThan(75 * FP);
    expect(flyer.x).toBeLessThan(60 * FP);
  });

  it('519: the Voyageur gives 6 of shield a second for 2 of energy, the Réserve psy still 20 for 10', () => {
    const w = createMatch(['isdaris', 'humains']);
    for (const [i, [type, shield, mana]] of ([['voyageur', 6, 2], ['reservepsy', 20, 10]] as const).entries()) {
      const giver = Object.assign(w.spawn(type, 0, (20 + 20 * i) * FP, 20 * FP), { mana: 50 * FP });
      const archer = Object.assign(w.spawn('archer', 0, (22 + 20 * i) * FP, 20 * FP), { shield: 0 });
      w.rechargeShields(giver);
      w.rechargeShields(giver); // within the same second: nothing more
      expect([archer.shield, giver.mana], type).toEqual([Math.min(shield, archer.maxShield), (50 - mana) * FP]);
    }
  });

  it("521: the Cercle d'énergie at the Orbe de commandement, one level: 200 / 200, 40 s, 500 of shield to every Obélisque", () => {
    const d = DEFS.cercle as UpgradeDef;
    expect([d.cost, d.buildTime]).toEqual([{ minerals: 200, energy: 200 }, 40]);
    expect((DEFS.orbecommandement as BuildingDef).researches).toContain('cercle');
    expect((DEFS.obelisque as BuildingDef).researches).toBeUndefined();
    const w = createMatch(['isdaris', 'humains']);
    const orbe = w.spawn('orbecommandement', 0, 40 * FP, 40 * FP);
    const obs = [w.spawn('obelisque', 0, 60 * FP, 40 * FP), [...w.entities.values()].find((e) => e.type === 'obelisque' && e.owner === 0)!];
    const before = obs.map((o) => o.maxShield);
    w.finish(orbe, 'cercle');
    expect(obs.map((o) => o.maxShield)).toEqual(before.map((s) => s + 500));
    expect(w.spawn('obelisque', 0, 80 * FP, 40 * FP).maxShield).toBe(before[0] + 500);
  });

  it('515: one materialisation at once for each Obélisque and each Émetteur of a zone, the zones apart counted apart', () => {
    const w = createMatch(['isdaris', 'humains']);
    for (const e of [...w.entities.values()]) if (e.owner === 0) w.remove(e);
    w.players[0].minerals = 100000;
    // Two Obélisques tied by an Émetteur, a third far off.
    const [a, b, far] = [[40, 40], [58, 40], [40, 90]].map(([x, y]) => w.spawn('obelisque', 0, x * FP, y * FP));
    expect(w.matSlots(a)).toHaveLength(w.matSlots(a).includes(b) ? 2 : 1);
    const tie = w.spawn('emetteur', 0, 49 * FP, 40 * FP);
    expect(w.matSlots(a)).toEqual([a, b, tie]);
    expect(w.matSlots(b)).toEqual([a, b, tie]);
    expect(w.matSlots(far)).toEqual([far]);
    // Its evolved form counts as it did.
    w.retype(tie, 'pylonesanglant');
    expect(w.matSlots(a)).toHaveLength(3);
    // Three taken near, the far zone still has its own; each Obélisque raises in its own zone only.
    const sites = () => [...w.entities.values()].filter((e) => e.type === 'recepteur' || (e.type === 'emetteur' && e !== tie)).length;
    const raise = (by: typeof a[], tx: number, ty: number) => w.step([{ player: 0, kind: 'build', ids: by.map((o) => o.id), type: 'emetteur', tx, ty }]);
    raise([far], 46, 34);
    raise([a, b], 44, 90);
    expect(sites()).toBe(0);
    expect(w.materialisable(0, 'emetteur', 46, 34, [far])).toBe(false);
    expect(w.materialisable(0, 'emetteur', 46, 34, [far, b])).toBe(true);
    for (const [i, tx] of [46, 49, 52, 55].entries()) {
      raise(i % 2 ? [a] : [far, b], tx, 34);
      expect(sites()).toBe(Math.min(3, i + 1));
    }
    raise([far], 44, 90);
    expect(sites()).toBe(4);
  });

  it('509: two Réparateurs never mend the same machine at once; the second takes another, or waits', () => {
    const w = createMatch(['z', 'humains']);
    const medic = (y: number) => Object.assign(w.spawn('quadripode', 0, 40 * FP, y * FP), { kit: 'reparateur' });
    const [a, b] = [medic(39), medic(41)];
    const hurt = [38, 42].map((y, i) => Object.assign(w.spawn('mastodonte', 0, 42 * FP, y * FP), { hp: 50 + 100 * i }));
    const mended = (e: { cooldown: number }) => ((e.cooldown = 0), w.mendAround(e as typeof a));
    expect([mended(a), mended(b)]).toEqual([true, true]);
    expect(hurt.map((h) => h.hp)).toEqual([54, 154]); // one each, not both on the most hurt
    hurt[1].hp = hurt[1].maxHp;
    expect(mended(b)).toBe(false);
    w.tick += ticks(1);
    expect(mended(b)).toBe(true);
    expect(mended(a)).toBe(false);
    expect(hurt[0].hp).toBe(58);
  });

  it('512: an Accumulateur (a Réparateur too) goes along on an attack-move, and strikes nothing', () => {
    const w = createMatch(['z', 'humains']);
    for (const [i, kit] of ['accumulateur', 'reparateur'].entries()) {
      const y = 58 + 6 * i;
      const e = Object.assign(w.spawn('quadripode', 0, 60 * FP, y * FP), { kit });
      expect([w.weapon(e)?.escort, w.fightsWith(e)]).toEqual([true, undefined]);
      w.step([{ player: 0, kind: 'attack', ids: [e.id], x: 72 * FP, y: y * FP }]);
      expect(e.order?.kind).toBe('attackMove');
      for (let t = 0; t < ticks(3); t++) w.step([]);
      expect(e.x).toBeGreaterThan(62 * FP);
    }
    const tower = Object.assign(w.spawn('tourelle', 0, 30 * FP, 40 * FP), { kit: 'reparateur' });
    expect(w.weapon(tower)).toBeUndefined();
  });

  it("513: nobody builds on another side's creep, another Z neither; its own creep and what only moves are free", () => {
    const w = createMatch(['z', 'humains', 'z']);
    const pod = w.spawn('podsup', 0, 60 * FP, 60 * FP);
    const r = (pod.def as BuildingDef).power!;
    const free = (type: string, player: number, x: number, moved = false) => w.canPlace(type, x, 59, player, undefined, moved);
    const near = [60 + r - 2, 60 + r - 1].find((x) => free('pod', 0, x))!;
    expect(near).toBeDefined();
    expect([free('fortin', 1, near), free('pod', 2, near), free('casernevolante', 1, near, true)]).toEqual([false, false, true]);
    expect(w.misplaced(DEFS.fortin as BuildingDef, near, 59, 1)).toMatch('creep');
    // Not seen, it is not told on the order (a Z base in the fog): the worker goes, and finds out on the spot.
    w.players[1].minerals = 10000;
    w.spawn('caserne', 1, 100 * FP, 100 * FP);
    const serf = w.spawn('serf', 1, 80 * FP, 60 * FP);
    const said = (text: string) => w.events.some((e) => e.kind === 'error' && e.player === 1 && e.text.includes(text));
    expect(w.sees(1, pod)).toBe(false);
    w.step([{ player: 1, kind: 'build', ids: [serf.id], type: 'fortin', tx: near, ty: 59 }]);
    expect([serf.order?.kind, said('creep')]).toEqual(['build', false]);
    let told = false;
    for (let i = 0; i < ticks(30) && serf.order; i++) (w.step([]), (told ||= said('creep')));
    expect([told, [...w.entities.values()].some((e) => e.type === 'fortin')]).toEqual([true, false]);
    // Seen, it is told at once.
    w.step([{ player: 1, kind: 'build', ids: [serf.id], type: 'fortin', tx: near, ty: 59 }]);
    expect([serf.order, said('creep')]).toEqual([null, true]);
    // The Pod gone, its creep goes.
    w.remove(pod);
    expect(free('fortin', 1, near)).toBe(true);
  });

  it('514: the Espion sets down a Balise where it is told, 3 tiles off at most (23/12), for 50 of energy, its creep 2 tiles round it, again 30 s later', () => {
    const w = createMatch(['z', 'humains']);
    const spy = Object.assign(w.spawn('zespion', 0, 48 * FP, 48 * FP), { mana: 100 * FP });
    const beacons = () => [...w.entities.values()].filter((e) => e.type === 'balisecreep');
    const cast = (tx: number) => w.step([{ player: 0, kind: 'ability', ids: [spy.id], name: 'generebalise', x: tx * FP + FP / 2, y: 48 * FP + FP / 2 }]);
    cast(50);
    const [b] = beacons();
    expect([b.hp, w.armorBonus(b), (b.def as BuildingDef).cls, (b.def as BuildingDef).armor, b.buildLeft]).toEqual([50, 0, 'M', 0, 0]);
    expect([b.tx, b.ty, spy.x]).toEqual([50, 48, 48 * FP]);
    expect(spy.mana).toBeLessThan(51 * FP);
    expect([w.powered(0, b.x + 2 * FP, b.y), w.powered(0, b.x + 2 * FP + FP / 2, b.y)]).toEqual([true, false]);
    expect(w.foreignCreep(1, 51, 48)).toBe(true);
    // Its rest runs from the cast; elsewhere, once it is over.
    for (let i = 0; i < ticks(28); i++) w.step([]);
    spy.mana = 100 * FP;
    cast(46);
    expect(beacons()).toHaveLength(1);
    for (let i = 0; i < ticks(3); i++) w.step([]);
    // Not on another building, and nothing paid for the refusal.
    cast(50);
    expect([beacons().length, spy.mana]).toEqual([1, 100 * FP]);
    expect(w.events.some((e) => e.text === 'Impossible de poser une balise ici.')).toBe(true);
    cast(46);
    expect(beacons()).toHaveLength(2);
    // Farther than 3 tiles, it flies up to it first.
    for (let i = 0; i < ticks(31); i++) w.step([]);
    spy.mana = 100 * FP;
    cast(58);
    expect(beacons()).toHaveLength(2);
    for (let i = 0; i < ticks(15); i++) w.step([]);
    expect(beacons()).toHaveLength(3);
    expect(Math.hypot(spy.x - 58.5 * FP, spy.y - 48.5 * FP)).toBeLessThanOrEqual(3 * FP);
    // It does not keep a side with nothing else in the game.
    for (const e of [...w.entities.values()]) if (e.owner === 0 && e.type !== 'balisecreep') w.remove(e);
    for (let i = 0; i < ticks(2); i++) w.step([]);
    expect(w.winner).toBe(1);
  });
});
