import { describe, expect, it } from 'vitest';
import BALANCE from '../balance.json';
import { ABILITIES, type BuildingDef, DEFS, spell, type UnitDef } from '../data';
import { FP, ticks } from './fixed';
import { noRegen } from './noregen';
import { createMatch } from './setup';
import { type Entity } from './world';

const run = (w: ReturnType<typeof createMatch>, seconds: number) => {
  for (let i = 0; i < ticks(seconds); i++) w.step([]);
};
const unit = (t: string) => DEFS[t] as UnitDef;

/** Adrien's mail of 20/12, the Dieux part. */
describe('Adrien 20/12, Dieux', () => {
  it('each god level its own table by class, time between blows and splash: Thor, Osiris', () => {
    const w = createMatch(['dieux', 'humains']);
    const thor = w.spawn('thor', 0, 30 * FP, 30 * FP);
    const at = (e: Entity, l: number) => ((e.lvl = l), w.weapon(e)!);
    expect([1, 2, 3].map((l) => [at(thor, l).vs, at(thor, l).cooldown, at(thor, l).splash ?? 0])).toEqual([
      [[32, 24, 32, 24, 16, 16], 2.5, 0],
      [[38, 28, 38, 28, 19, 19], 2.4, 0.5],
      [[50, 38, 50, 38, 25, 25], 2.3, 1],
    ]);
    const osiris = w.spawn('osiris', 0, 40 * FP, 30 * FP);
    expect([1, 2, 3].map((l) => [at(osiris, l).vs![5], at(osiris, l).cooldown, at(osiris, l).splash ?? 0])).toEqual([[30, 3.6, 0], [34, 3.5, 0.66], [42, 3.4, 1.25]]);
    const hades = w.spawn('hades', 0, 50 * FP, 30 * FP);
    expect([1, 2, 3].map((l) => [at(hades, l).damage, at(hades, l).range])).toEqual([[50, 7], [60, 8], [80, 9]]);
  });

  it('the plain numbers: Sphinx, Chouette, Temple primordial, Gaïa, Drake géant, Artefacterie', () => {
    expect([unit('sphinx').sight, ABILITIES.statue.cooldown]).toEqual([9, 40]);
    expect([1, 2, 3].map((l) => spell('chouette', l).mana)).toEqual([50, 49, 48]);
    expect((DEFS.primordial as BuildingDef).cost).toEqual({ minerals: 500, energy: 500 });
    expect(unit('gaia').supply).toBe(0);
    expect([ABILITIES.mutationdrake.minerals, ABILITIES.mutationdrake.energy]).toEqual([175, 225]);
    expect([ABILITIES.artvitesse.minerals, ABILITIES.artvitesse.energy, BALANCE.rules.upgrades.artefacts.vitesse]).toEqual([200, 200, 10]);
    expect((DEFS.artefacterie as BuildingDef).unique).toBeFalsy();
  });

  it('the Fontaine du Nil heals the Titan and the Yggdrasill too', () => {
    noRegen();
    const w = createMatch(['dieux', 'humains']);
    const f = w.spawn('fontaine', 0, 40 * FP, 40 * FP);
    f.buildLeft = 0;
    const titan = w.spawn('titan', 0, 42 * FP, 40 * FP);
    const tree = w.spawn('protecteur', 0, 40 * FP, 43 * FP);
    tree.buildLeft = 0;
    const golem = w.spawn('golem', 0, 38 * FP, 40 * FP);
    for (const e of [titan, tree, golem]) e.hp = 100;
    run(w, 3);
    expect(titan.hp).toBeGreaterThan(100);
    expect(tree.hp).toBeGreaterThan(100);
    expect(golem.hp).toBe(100);
  });

  it('the Artefacterie: Intelligence, Endurance, Perception, Puissance', () => {
    const w = createMatch(['dieux', 'humains']);
    const p = w.players[0];
    p.minerals = p.energy = 5000;
    const arte = w.spawn('artefacterie', 0, 30 * FP, 30 * FP);
    const give = (g: Entity, t: string) => {
      arte.abilityCd = 0;
      w.step([{ player: 0, kind: 'ability', ids: [arte.id], name: t, x: g.x, y: g.y }]);
    };
    const thor = w.spawn('thor', 0, 36 * FP, 30 * FP);
    const [hp, sight, regen] = [thor.maxHp, w.sightRadius(thor), w.manaOf(thor)![2]];
    give(thor, 'artendurance');
    give(thor, 'artperception');
    expect(thor.maxHp).toBe(hp + Math.floor(hp / 10));
    expect(w.sightRadius(thor)).toBe(sight + 4);
    w.ascend(thor);
    expect(thor.maxHp).toBe(hp + Math.floor(hp / 10) + Math.floor(((unit('thor').levels!.hp[1] - unit('thor').levels!.hp[0]) * 110) / 100));
    const odin = w.spawn('odin', 0, 36 * FP, 34 * FP);
    give(odin, 'artintelligence');
    give(odin, 'artpuissance');
    expect(w.manaOf(odin)![2]).toBe(regen + 1);
    expect(w.weapon(odin)!.splash).toBe(1);
    // Several Artefacteries now.
    expect(w.lacks(0, 'artefacterie')).not.toBe('Un seul par joueur.');
  });

  it('Levée de bouclier: +1 / +2 / +3 of armour for 40 / 50 / 60 s within 8 / 9 / 10 of Athéna; her aura and Cri de guerre gone', () => {
    expect(unit('athena').ability).toBe('levee');
    expect(unit('athena').passives ?? []).not.toContain('auraprotection');
    expect([1, 2, 3].map((l) => [spell('levee', l).damage, spell('levee', l).duration, spell('levee', l).radius, spell('levee', l).mana])).toEqual([[1, 40, 8, 80], [2, 50, 9, 79], [3, 60, 10, 78]]);
    const w = createMatch(['dieux', 'humains']);
    const athena = Object.assign(w.spawn('athena', 0, 30 * FP, 30 * FP), { mana: 1 << 30, lvl: 3 });
    const near = w.spawn('nain', 0, 39 * FP, 30 * FP);
    const far = w.spawn('nain', 0, 41 * FP, 30 * FP);
    const bare = w.armorBonus(near);
    w.step([{ player: 0, kind: 'ability', ids: [athena.id], name: 'levee' }]);
    expect([w.armorBonus(near), w.armorBonus(far)]).toEqual([bare + 3, bare]);
    run(w, 60);
    expect(w.armorBonus(near)).toBe(bare);
  });

  it('Osiris’s Nuée hurts machines too, never a god', () => {
    const w = createMatch(['dieux', 'humains']);
    const osiris = w.spawn('osiris', 0, 30 * FP, 30 * FP);
    const machine = w.spawn('pegase', 1, 32 * FP, 30 * FP);
    const god = w.spawn('thor', 1, 30 * FP, 32 * FP);
    // Against what his putrid aura alone does in the same second.
    const loss = (swarm: number) => {
      osiris.swarm = swarm;
      const [m, g] = [machine.hp, god.hp];
      w.pulse(osiris);
      return [m - machine.hp, g - god.hp];
    };
    const [bare, swarmed] = [loss(0), loss(ticks(5))];
    expect(swarmed[0]).toBeGreaterThan(bare[0]);
    expect(swarmed[1]).toBe(bare[1]);
  });

  it('Retour à la vie: Osiris up again where he fell with 200 / 300 / 400 hp, his energy and level; dead for good within its recharge', () => {
    const w = createMatch(['dieux', 'humains']);
    const osiris = Object.assign(w.spawn('osiris', 0, 30 * FP, 30 * FP), { mana: 77 * FP, lvl: 2 });
    osiris.hp = 0;
    w.step([]);
    expect(w.entities.get(osiris.id)).toBe(osiris);
    expect([osiris.hp, osiris.lvl, osiris.x]).toEqual([300, 2, 30 * FP]);
    expect(Math.floor(osiris.mana / FP)).toBe(77); // kept, a tick's regain over it
    expect(osiris.spellCd.retourvie).toBe(w.tick - 1 + ticks(290));
    osiris.hp = 0;
    w.step([]);
    expect(w.entities.has(osiris.id)).toBe(false);
  });
});
