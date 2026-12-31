import { describe, expect, it } from 'vitest';
import BALANCE from '../balance.json';
import { ABILITIES, abilitiesOf, type BuildingDef, DEFS, isMelee, LOOK_SCALE, MYTHS, spell, type UnitDef, type UpgradeDef } from '../data';
import { clsOf, hits } from './combat';
import { FP, dist, speedPerTick, ticks } from './fixed';
import { createMatch } from './setup';
import { type Command, type Entity, repairs, type World } from './world';

const of = (w: World, owner: number, type: string): Entity[] => [...w.entities.values()].filter((e) => e.owner === owner && e.type === type);
const run = (w: World, seconds: number) => {
  for (let i = 0; i < ticks(seconds); i++) w.step([]);
};
const GODS = ['thor', 'apollon', 'seth', 'odin', 'athena', 'isis', 'frigg', 'hades', 'osiris'];
const unit = (t: string) => DEFS[t] as UnitDef;

/** The équilibreur's mail of 05/12, its DIEUX part (taken whole by the user on 06/12). */
describe('équilibreur 05/12, Dieux', () => {
  it('Retour à Asgaard: every god but Gaïa, still 2 s, then by the Porte, its energy at 0', () => {
    for (const g of GODS) expect(abilitiesOf(unit(g)), g).toContain('retourasgaard');
    expect(abilitiesOf(unit('gaia'))).not.toContain('retourasgaard');
    const w = createMatch(['dieux', 'humains']);
    const [porte] = of(w, 0, 'asgaard');
    const odin = Object.assign(w.spawn('odin', 0, 60 * FP, 60 * FP), { mana: 120 * FP });
    w.step([{ player: 0, kind: 'ability', ids: [odin.id], name: 'retourasgaard' }]);
    expect(odin.held).toBeGreaterThan(0);
    run(w, 1.5);
    expect(dist(odin.x, odin.y, 60 * FP, 60 * FP)).toBeLessThan(FP);
    run(w, 1);
    expect(dist(odin.x, odin.y, porte.x, porte.y)).toBeLessThan(6 * FP);
    expect(odin.mana).toBeLessThan(FP); // 0, and a tick of regain at most
    expect(odin.held).toBe(0);
  });

  it('Retour à Asgaard (Fable 06/12): Thor’s Courroux keeps its cooldown; a hold taken meanwhile is kept', () => {
    const w = createMatch(['dieux', 'humains']);
    const thor = Object.assign(w.spawn('thor', 0, 60 * FP, 60 * FP), { mana: 120 * FP, abilityCd: ticks(30) });
    w.step([{ player: 0, kind: 'ability', ids: [thor.id], name: 'retourasgaard' }]);
    expect(thor.abilityCd).toBeGreaterThan(ticks(29));
    thor.held = Math.max(thor.held, ticks(5)); // a Flamboiement on the way
    run(w, 2.5);
    expect(thor.held).toBeGreaterThan(ticks(2));
  });

  it('the same landing from both corners, turned with the map: Retour à Asgaard, a group teleported, a mine dropped over a building', () => {
    const w = createMatch(['dieux', 'dieux'], undefined, 'origine-remastered');
    const S = w.map.width * FP;
    const spots = [0, 1].map((p) => {
      const [porte] = of(w, p, 'asgaard');
      const turn = (v: number) => (p ? S - v : v);
      const at = (dx: number, dy: number): [number, number] => [turn(turn(porte.x) + dx), turn(turn(porte.y) + dy)];
      const group = w.teleportArrivals(w.spawn('sphinx', p, ...at(20 * FP, 20 * FP)), 'teleportgroupe', porte.x, porte.y)!;
      const odin = Object.assign(w.spawn('odin', p, ...at(20 * FP, 20 * FP)), { mana: 120 * FP });
      w.homings.push({ id: odin.id, at: w.tick });
      w.homeward();
      w.players[p].minerals = w.players[p].energy = 1000;
      w.cast(w.spawn('bourdon', p, ...at(300, 200)), 'minealchimique');
      const [mine] = of(w, p, 'minealchimique');
      return [group[0].position, [odin.x, odin.y], [mine.x, mine.y]].map((xy) => xy.map(turn));
    });
    expect(spots[1]).toEqual(spots[0]);
  });

  it('the tree in « or »: a god opens the next of its mythology; two of a rank, the whole next one', () => {
    const w = createMatch(['dieux', 'humains']);
    expect(w.lacks(0, 'odin')).toMatch(/Thor ou 2 parmi/);
    const thor = w.spawn('thor', 0, 60 * FP, 60 * FP);
    expect(w.lacks(0, 'odin')).toBe('');
    expect(w.lacks(0, 'athena')).not.toBe('');
    expect(w.lacks(0, 'frigg')).not.toBe('');
    w.spawn('odin', 0, 64 * FP, 60 * FP);
    expect(w.lacks(0, 'frigg')).toBe(''); // Thor + Odin
    expect(w.lacks(0, 'hades')).not.toBe('');
    w.remove(thor);
    expect(w.lacks(0, 'frigg')).not.toBe('');
    // Apollon + Seth: the whole second rank.
    const w2 = createMatch(['dieux', 'humains']);
    w2.spawn('apollon', 0, 60 * FP, 60 * FP);
    expect([w2.lacks(0, 'athena'), w2.lacks(0, 'odin'), w2.lacks(0, 'isis')].map((s) => s === '')).toEqual([true, false, false]);
    w2.spawn('seth', 0, 64 * FP, 60 * FP);
    expect(['odin', 'athena', 'isis'].map((g) => w2.lacks(0, g))).toEqual(['', '', '']);
    w2.spawn('athena', 0, 68 * FP, 60 * FP);
    expect(w2.lacks(0, 'hades')).toBe(''); // Apollon + Athéna
    expect(w2.lacks(0, 'osiris')).not.toBe(''); // Seth without Isis, one of the second rank
    w2.spawn('isis', 0, 72 * FP, 60 * FP);
    expect(['frigg', 'hades', 'osiris'].map((g) => w2.lacks(0, g))).toEqual(['', '', '']);
  });

  it('the melee gods strike from 2.5 and stay melee: no flyer hit, no Tempête de sable stopping them', () => {
    for (const g of ['thor', 'seth', 'odin', 'athena', 'osiris']) {
      const a = unit(g).attack!;
      expect([a.range, isMelee(a)], g).toEqual([2.5, true]);
    }
    const w = createMatch(['dieux', 'dieux']);
    const athena = w.spawn('athena', 0, 40 * FP, 40 * FP);
    const walk = w.spawn('walkyrie', 1, 41 * FP, 40 * FP);
    expect(hits(w.weapon(athena)!, walk)).toBe(false);
    const foe = w.spawn('nain', 1, 40 * FP, 40 * FP + athena.radius + toTiles(2.3));
    w.storms.push({ owner: 1, x: athena.x, y: athena.y, r: 5 * FP, until: w.tick + 1000 });
    const hp = foe.hp;
    w.setOrder(athena, { kind: 'attack', target: foe.id, auto: false, lx: athena.x, ly: athena.y });
    run(w, 1);
    expect(foe.hp).toBeLessThan(hp);
  });

  it('every god spell paid in energy costs 1 less a level', () => {
    for (const g of [...GODS, 'gaia'])
      for (const s of abilitiesOf(unit(g))) {
        const m = ABILITIES[s].mana;
        if (m === undefined) continue;
        expect([1, 2, 3].map((l) => spell(s, l).mana), s).toEqual([m, m - 1, m - 2]);
      }
    expect(spell('cridegueurre', 1).mana).toBe(80);
    expect(spell('resurrection', 1).mana).toBe(85);
    expect(spell('soumission', 1).mana).toBe(130);
  });

  it('the Esprit: 75 hp, it repairs its side’s buildings, never a god nor a machine', () => {
    expect(unit('esprit').hp).toBe(75);
    const w = createMatch(['dieux', 'humains']);
    expect(repairs('esprit', of(w, 0, 'asgaard')[0])).toBe(true);
    expect(repairs('esprit', w.spawn('thor', 0, 60 * FP, 60 * FP))).toBe(false);
    expect(repairs('esprit', w.spawn('golem', 0, 64 * FP, 60 * FP))).toBe(false);
  });

  it('Gaïa rises again at the Porte 50 s later at her level, where she fell without one; sight 12', () => {
    expect(unit('gaia').sight).toBe(12);
    const w = createMatch(['dieux', 'humains']);
    const [porte] = of(w, 0, 'asgaard');
    const [gaia] = of(w, 0, 'gaia');
    w.ascend(gaia);
    gaia.hp = 0;
    run(w, 49);
    expect(of(w, 0, 'gaia')).toHaveLength(0);
    run(w, 2);
    const [back] = of(w, 0, 'gaia');
    expect(back.lvl).toBe(2);
    expect(back.hp).toBe(unit('gaia').levels!.hp[1]);
    expect(dist(back.x, back.y, porte.x, porte.y)).toBeLessThan(6 * FP);
    // No Porte: where she fell.
    w.remove(porte);
    back.x = back.px = 60 * FP;
    back.y = back.py = 60 * FP;
    back.hp = 0;
    run(w, 51);
    const [again] = of(w, 0, 'gaia');
    expect(dist(again.x, again.y, 60 * FP, 60 * FP)).toBeLessThan(2 * FP);
  });

  it('the Porte d’Asgaard: one per player, 5000 hp', () => {
    const w = createMatch(['dieux', 'humains']);
    expect((DEFS.asgaard as BuildingDef).hp).toBe(5000);
    expect(w.lacks(0, 'asgaard')).toBe('Un seul par joueur.');
  });

  it('the units’ numbers: Nain, Minotaure, Sphinx, Jeune Drake, Élémentaires, Immortel, Titan, Walkyrie, Jörmungand', () => {
    expect([unit('nain').attack!.cooldown, unit('nain').cost]).toEqual([1.8, { minerals: 120, energy: 0 }]); // Adrien 20/12
    expect([unit('minotaure').speed, unit('minotaure').sight]).toEqual([2, 9]);
    expect([ABILITIES.statue.cooldown, BALANCE.rules.upgrades.statue.armor]).toEqual([40, 4]);
    const d = unit('drake');
    expect([d.name, d.hp, d.armor, d.sight, d.cost, d.attack!.vs, d.attack!.splash]).toEqual(['Jeune Drake', 425, 3, 7, { minerals: 425, energy: 150 }, [32, 32, 32, 32, 32, 32], 1]);
    const g = unit('drakegeant');
    expect([g.hp, g.armor, g.sight, g.attack!.range, g.attack!.vs, g.attack!.splash]).toEqual([675, 4, 9, 3.5, [44, 44, 44, 44, 44, 44], 1.5]);
    expect(unit('elembase').attack!.vs).toEqual([8, 6, 8, 6, 4, 4]);
    const fire = unit('elementaire').attack!;
    expect([fire.vs, fire.range, fire.cooldown, fire.splash]).toEqual([[18, 18, 18, 18, 18, 18], 4.5, 2, 0.75]);
    expect(unit('immortel').cost).toEqual({ minerals: 620, energy: 210 });
    expect([unit('titan').speed, unit('titan').armor, unit('titan').attack!.range]).toEqual([2, 4, 7]);
    expect(unit('walkyrie').cost).toEqual({ minerals: 325, energy: 225 });
    expect([unit('jormungandr').attack!.vs, unit('jormungandr').lifetime, ABILITIES.jormungand.duration]).toEqual([[200, 150, 150, 100, 50, 50], 30, 30]);
    expect((DEFS.coupuissant as UpgradeDef).cost).toEqual({ minerals: 275, energy: 225 });
  });

  it('the Minotaure, Immortel and Titan drawn smaller (1.6, 2.1, 2.4 high), their radius with them', () => {
    expect([LOOK_SCALE.minotaure, LOOK_SCALE.immortel, LOOK_SCALE.titan]).toEqual([0.51, 0.73, 0.82]);
    expect([unit('minotaure').radius, unit('immortel').radius, unit('titan').radius]).toEqual([0.4, 0.58, 0.74]);
  });

  it('Thor is 0.1 faster at each level, at once', () => {
    const w = createMatch(['dieux', 'humains']);
    const thor = w.spawn('thor', 0, 60 * FP, 60 * FP);
    const seen = [thor.speed];
    for (const _ of [2, 3]) {
      w.ascend(thor);
      seen.push(thor.speed);
    }
    expect(seen).toEqual([1, 1.1, 1.2].map(speedPerTick));
  });

  it('Apollon, Isis, Hadès +1 of reach a level, Frigg +1 since Adrien 20/12; Apollon’s spells too', () => {
    const w = createMatch(['dieux', 'humains']);
    const reach = (g: string) => {
      const e = w.spawn(g, 0, 60 * FP, 60 * FP);
      return [1, 2, 3].map((l) => ((e.lvl = l), w.weapon(e)!.range));
    };
    expect(reach('apollon')).toEqual([5, 6, 7]);
    expect(reach('isis')).toEqual([6, 7, 8]);
    expect(reach('hades')).toEqual([7, 8, 9]);
    expect(reach('frigg')).toEqual([6, 7, 8]);
    expect([1, 2, 3].map((l) => spell('lumiereardente', l).range)).toEqual([8, 9, 10]);
  });

  it('Seth’s Tempête de sable: its nearest edge 5 from him, +1 a level', () => {
    expect([1, 2, 3].map((l) => Math.round((spell('tempete', l).range! - spell('tempete', l).radius!) * 10) / 10)).toEqual([5, 6, 7]);
  });

  it('the Sphinx’s statue (Adrien 06/12): +4 armour, MM, still, 4 hp/s, 1 more reach, 15 s not cut short, then its 25 s cooldown', () => {
    const w = createMatch(['dieux', 'humains']);
    w.players[0].upgrades.peauroc = 1;
    const sphinx = w.spawn('sphinx', 0, 60 * FP, 60 * FP);
    const bare = w.armorBonus(sphinx);
    const reach = w.weapon(sphinx)!.range;
    w.step([{ player: 0, kind: 'ability', ids: [sphinx.id], name: 'statue' }]);
    expect(sphinx.statue).toBeGreaterThan(0);
    expect([w.armorBonus(sphinx), clsOf(sphinx), sphinx.speed, w.weapon(sphinx)!.range]).toEqual([bare + 4, 'MM', 0, reach + 1]);
    expect(sphinx.abilityCd).toBe(0);
    sphinx.hp = 10;
    w.step([{ player: 0, kind: 'move', ids: [sphinx.id], x: 70 * FP, y: 60 * FP }]);
    run(w, 5);
    expect([sphinx.x, sphinx.y]).toEqual([60 * FP, 60 * FP]);
    expect(sphinx.hp).toBeGreaterThanOrEqual(10 + 4 * 4);
    w.step([{ player: 0, kind: 'ability', ids: [sphinx.id], name: 'statue' }]); // no way back at will
    expect(sphinx.statue).toBeGreaterThan(0);
    run(w, 10.5);
    expect(sphinx.statue).toBe(0);
    expect(sphinx.speed).toBeGreaterThan(0);
    expect(sphinx.abilityCd).toBeGreaterThan(ticks(24));
  });

  it('the Corbeau: a detector passive on its card, and it shows an invisible enemy', () => {
    expect(unit('corbeau').passives).toContain('detecteurcorbeau');
    const w = createMatch(['dieux', 'dieux']);
    const sneak = w.spawn('walkyrie', 1, 60 * FP, 60 * FP);
    sneak.camo = ticks(30);
    run(w, 0.2);
    expect(w.sees(0, sneak)).toBe(false);
    w.spawn('corbeau', 0, 62 * FP, 60 * FP);
    run(w, 0.2);
    expect(w.sees(0, sneak)).toBe(true);
  });

  it('the Jeune Drake mutates in 40 s for 175 / 225 (Adrien 20/12) into a Drake géant, which carries 6 of supply or one god', () => {
    const w = createMatch(['dieux', 'humains']);
    const p = w.players[0];
    [p.minerals, p.energy] = [1000, 1000];
    const drake = w.spawn('drake', 0, 60 * FP, 60 * FP);
    expect(w.room(drake)).toBe(0);
    w.step([{ player: 0, kind: 'ability', ids: [drake.id], name: 'mutationdrake' }]);
    expect([p.minerals, p.energy]).toEqual([825, 775]);
    run(w, 39);
    expect(drake.type).toBe('drake');
    run(w, 1.5);
    expect(drake.type).toBe('drakegeant');
    expect(drake.maxHp).toBe(675);
    expect(w.room(drake)).toBe(6);
    const thor = w.spawn('thor', 0, 70 * FP, 70 * FP);
    expect(w.boards(thor, drake)).toBe(true);
    const nain = w.spawn('nain', 0, 64 * FP, 60 * FP);
    nain.inside = drake.id;
    expect(w.boards(thor, drake)).toBe(false); // a god alone
    expect(w.load(drake)).toBe(1);
    nain.inside = 0;
    thor.inside = drake.id;
    expect(w.load(drake)).toBe(6); // it takes it all
  });

  it('the cocoon (Fable 06/12): an ally’s Dissipation does not free it; 0-supply units weigh 1 in a Drake géant', () => {
    const w = createMatch(['dieux', 'humains']);
    const p = w.players[0];
    [p.minerals, p.energy] = [1000, 1000];
    const drake = w.spawn('drake', 0, 60 * FP, 60 * FP);
    w.step([{ player: 0, kind: 'ability', ids: [drake.id], name: 'mutationdrake' }]);
    const pretresse = Object.assign(w.spawn('pretresse', 0, 62 * FP, 60 * FP), { mana: 200 * FP });
    w.castAt(pretresse, 'dissipation', drake.x, drake.y, drake.id);
    expect(drake.held).toBeGreaterThan(ticks(30));
    run(w, 41);
    expect(drake.type).toBe('drakegeant');
    for (let i = 0; i < 6; i++) w.spawn('fantome', 0, 64 * FP, 60 * FP).inside = drake.id;
    expect(w.load(drake)).toBe(6);
    expect(w.load(drake, w.spawn('fantome', 0, 64 * FP, 62 * FP))).toBeGreaterThan(w.room(drake)); // a 7th finds no room
  });

  it('Isis: her Résurrection raises one fallen infantryman, by hand or on its own, never a god', () => {
    const w = createMatch(['dieux', 'humains']);
    const isis = Object.assign(w.spawn('isis', 0, 60 * FP, 60 * FP), { mana: 1 << 30 });
    for (const x of [62, 63]) w.spawn('nain', 0, x * FP, 60 * FP).hp = 0;
    w.spawn('golem', 0, 61 * FP, 62 * FP).hp = 0; // massive machine: no body
    run(w, 0.5);
    w.step([{ player: 0, kind: 'ability', ids: [isis.id], name: 'autoresurrection' }]);
    expect(isis.autoRaise).toBe(true);
    run(w, 1);
    expect(of(w, 0, 'nain')).toHaveLength(1); // one at a time
    // A god's body is never raised.
    w.corpses.push({ x: 61 * FP, y: 61 * FP, tick: w.tick, owner: 0, type: 'thor' });
    expect(w.raisable(isis).some((c) => c.type === 'thor')).toBe(false);
  });

  it('Athéna’s Cri de guerre: +10 / 20 / 30 % on 3 / 3.5 / 4 for 20 / 25 / 30 s, for 80 energy', () => {
    expect([1, 2, 3].map((l) => [spell('cridegueurre', l).damage, spell('cridegueurre', l).radius, spell('cridegueurre', l).duration, spell('cridegueurre', l).mana])).toEqual([
      [10, 3, 20, 80],
      [20, 3.5, 25, 79],
      [30, 4, 30, 78],
    ]);
  });

  it('an Élémentaire turned into another form never goes back to its base form', () => {
    for (const f of ['elementaire', 'elemeau', 'elemterre', 'elemair']) expect(abilitiesOf(unit(f)).some((a) => a === 'formebase' || a.includes('base'))).toBe(false);
  });

  it('the Walkyrie: Chasseuse strikes harvesters as light infantry, Pourfendeuse ignores armour (gods too, not buildings)', () => {
    expect(unit('walkyrie').passives).toEqual(['chasseuse', 'pourfendeuse']);
    const w = createMatch(['dieux', 'isdaris']);
    const walk = w.spawn('walkyrie', 0, 60 * FP, 60 * FP);
    const robot = w.spawn('moissonneur', 1, 62 * FP, 60 * FP);
    expect(clsOf(robot)).not.toBe('BL');
    expect(w.blow(walk, robot, w.weapon(walk)!)).toBe(unit('walkyrie').attack!.vs![0]);
    const thor = w.spawn('thor', 1, 66 * FP, 66 * FP);
    const hp = thor.hp;
    w.hit(walk, thor, w.weapon(walk)!);
    expect(hp - thor.hp).toBe(w.blow(walk, thor, w.weapon(walk)!)); // Thor's 3 of armour: nothing
  });

  it('Frigg’s Soumission takes no god; 130 energy', () => {
    const w = createMatch(['dieux', 'dieux']);
    const frigg = Object.assign(w.spawn('frigg', 0, 60 * FP, 60 * FP), { mana: 1 << 30 });
    const thor = w.spawn('thor', 1, 64 * FP, 60 * FP);
    w.step([{ player: 0, kind: 'ability', ids: [frigg.id], name: 'soumission', x: thor.x, y: thor.y }]);
    run(w, 2);
    expect(thor.owner).toBe(1);
  });

  it('the Tempête de Zeus (Adrien 06/12): 7 s of storm, then half the full health and shield of all still under it, buildings too, armour or not', () => {
    const w = createMatch(['dieux', 'isdaris']);
    const apollon = w.spawn('apollon', 0, 30 * FP, 30 * FP);
    w.players[0].ultimates = { grec: 1 << 30 };
    // Far from Apollon, who would shoot them meanwhile: the spell's reach is walked to before castAt.
    const foe = w.spawn('archer', 1, 74 * FP, 70 * FP);
    const god = w.spawn('thor', 0, 74 * FP, 73 * FP);
    const away = w.spawn('archer', 1, 73 * FP, 70 * FP);
    const b = w.spawn('reservepsy', 1, 76 * FP, 70 * FP);
    for (const t of [foe, god, away]) t.held = 1 << 20;
    const [fh, fs, gh, bh, bs] = [foe.hp, foe.shield, god.hp, b.hp, b.shield];
    expect(fs).toBeGreaterThan(0);
    expect(w.castAt(apollon, 'tempetezeus', 74 * FP, 70 * FP)).toBe(true);
    run(w, 6);
    w.place(away, 90 * FP, 90 * FP); // out of the zone before the bolts
    const awayHp = [away.hp, away.shield];
    while (w.zeus.length) w.step([]); // to the tick of the bolts, before any shield grows back
    const half = (n: number) => Math.floor(n / 2);
    const left = (hp: number, shield: number) => { const d = half(hp + shield); return [shield - Math.min(shield, d), hp - Math.max(0, d - shield)]; };
    expect([foe.shield, foe.hp]).toEqual(left(fh, fs));
    expect(god.hp).toBe(gh - half(gh));
    expect([b.shield, b.hp]).toEqual(left(bh, bs));
    expect([away.hp, away.shield]).toEqual(awayHp);
  });

  it('Amon-Râ disarms the machines as long as the living, 3 s after its cast (Adrien 29/12)', () => {
    const w = createMatch(['dieux', 'humains']);
    const seth = w.spawn('seth', 0, 30 * FP, 30 * FP);
    w.players[0].ultimates = { egyptien: 1 << 30 };
    const man = w.spawn('legionnaire', 1, 34 * FP, 30 * FP);
    const tank = w.spawn('pegase', 1, 34 * FP, 32 * FP);
    man.frozen = tank.frozen = ticks(60);
    w.castAt(seth, 'amonra', 34 * FP, 31 * FP);
    run(w, 2.8);
    expect([man.muted, tank.muted]).toEqual([0, 0]);
    run(w, 0.4);
    expect(tank.muted).toBe(man.muted);
    expect(tank.muted).toBeGreaterThan(ticks(14));
    expect([man.held, tank.held]).toEqual([0, 0]);
  });

  it('the Temple primordial charges an ultimate again only once its effect is over (Jörmungand gone)', () => {
    const w = createMatch(['dieux', 'humains']);
    const p = w.players[0];
    for (const g of MYTHS.scandinave.gods) Object.assign(w.spawn(g, 0, 40 * FP + MYTHS.scandinave.gods.indexOf(g) * 4 * FP, 60 * FP), { mana: 1 << 30 });
    w.spawn('primordial', 0, 70 * FP, 70 * FP);
    const full = ticks(BALANCE.units.primordial.charge);
    p.ultimates = { scandinave: full };
    const [thor] = of(w, 0, 'thor');
    expect(w.castAt(thor, 'jormungand', thor.x + 3 * FP, thor.y)).toBe(true);
    run(w, 10);
    expect(p.ultimates.scandinave).toBe(0); // the avatar still out
    const [snake] = of(w, 0, 'jormungandr');
    snake.hp = 0;
    run(w, 1);
    expect(p.ultimates.scandinave).toBeGreaterThan(0);
  });

  it('an ultimate does not hold its caster’s own spells for its duration: 1 s of cooldown only', () => {
    for (const [god, myth, name] of [['apollon', 'grec', 'tempetezeus'], ['seth', 'egyptien', 'amonra'], ['thor', 'scandinave', 'jormungand']] as const) {
      const w = createMatch(['dieux', 'humains']);
      const e = Object.assign(w.spawn(god, 0, 30 * FP, 30 * FP), { mana: 1 << 30 });
      w.players[0].ultimates = { [myth]: 1 << 30 };
      expect(w.castAt(e, name, 33 * FP, 30 * FP), name).toBe(true);
      expect(e.abilityCd, name).toBe(ticks(ABILITIES[name].cooldown));
    }
  });

  it('the Artefacterie: 2 per god, never the same twice', () => {
    expect(BALANCE.rules.upgrades.artefacts.max).toBe(2);
  });
});

const toTiles = (t: number) => Math.round(t * FP);

describe('Fusion', () => {
  it('requires the initiating Élémentaire to leave its Fortin', () => {
    const w = createMatch(['dieux', 'humains']);
    const fort = w.spawn('fortin', 0, 30 * FP, 40 * FP);
    const caster = w.spawn('elembase', 0, fort.x, fort.y);
    caster.inside = fort.id;
    const [tx, ty] = w.besideTile(fort, { x: w.map.width * FP / 2, y: w.map.height * FP / 2 }, w.grid.level(fort.tx, fort.ty));
    const other = w.spawn('elembase', 0, (tx + 0.5) * FP, (ty + 0.5) * FP);
    const fusion: Command = { player: 0, kind: 'ability', ids: [caster.id], name: 'fusion' };

    w.step([fusion]);
    expect(w.entities.get(caster.id)).toBe(caster);
    expect(w.entities.get(other.id)).toBe(other);
    w.step([{ player: 0, kind: 'unload', ids: [fort.id], unit: caster.id }, fusion]);
    expect(w.entities.has(other.id)).toBe(false);
    expect([...w.entities.values()].some((e) => e.type === 'golem')).toBe(true);
  });

  it('chooses a real Élémentaire over a nearer Double made under Soumission', () => {
    const w = createMatch(['dieux', 'isdaris']);
    const caster = w.spawn('elembase', 0, 30.5 * FP, 40.5 * FP);
    const other = w.spawn('elembase', 0, caster.x + 2 * FP, caster.y);
    const frigg = w.spawn('frigg', 0, caster.x, caster.y + 2 * FP);
    const druide = w.spawn('druide', 1, frigg.x + FP, frigg.y);
    expect(w.castAt(frigg, 'soumission', druide.x, druide.y)).toBe(true);
    expect(w.castAt(druide, 'double', caster.x, caster.y)).toBe(true);
    const copy = [...w.entities.values()].find((e) => e.illusion)!;

    w.step([{ player: 0, kind: 'ability', ids: [caster.id], name: 'fusion' }]);
    expect(w.entities.has(other.id)).toBe(false);
    expect(w.entities.get(copy.id)).toBe(copy);
  });
});
