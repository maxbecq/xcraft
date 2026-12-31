import { describe, expect, it } from 'vitest';
import { abilitiesOf, DEFS, spell, type UnitDef } from '../data';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';
import { noRegen } from './noregen';
import { type Entity, type World } from './world';

const of = (w: World, owner: number, type: string): Entity[] => [...w.entities.values()].filter((e) => e.owner === owner && e.type === type);
const run = (w: World, seconds: number) => {
  for (let i = 0; i < ticks(seconds); i++) w.step([]);
};
const unit = (t: string) => DEFS[t] as UnitDef;

/** Adrien's answers of 06/12 to the questions on his mail of 05/12, the Dieux part (29 to 41, and Gaïa's two spells). */
describe('Adrien 06/12, Dieux', () => {
  it('31: the Jeune Drake takes 2 of supply, the Drake géant 3, the extra taken as soon as the mutation starts', () => {
    expect([unit('drake').supply, unit('drakegeant').supply]).toEqual([2, 3]);
    const w = createMatch(['dieux', 'humains']);
    const p = w.players[0];
    [p.minerals, p.energy] = [1000, 1000];
    const drake = w.spawn('drake', 0, 60 * FP, 60 * FP);
    const used = w.supply(0).used;
    w.step([{ player: 0, kind: 'ability', ids: [drake.id], name: 'mutationdrake' }]);
    expect(drake.evolving).toBeGreaterThan(0);
    expect(w.supply(0).used).toBe(used + 1);
    run(w, 41);
    expect(drake.type).toBe('drakegeant');
    expect(w.supply(0).used).toBe(used + 1);
  });

  it('31: no room for the extra supply, no mutation and nothing paid', () => {
    const w = createMatch(['dieux', 'humains']);
    const p = w.players[0];
    [p.minerals, p.energy] = [1000, 1000];
    const drake = w.spawn('drake', 0, 60 * FP, 60 * FP);
    const s = w.supply(0);
    for (let i = s.used; i < s.max; i++) w.spawn('esprit', 0, 40 * FP, 40 * FP);
    w.step([{ player: 0, kind: 'ability', ids: [drake.id], name: 'mutationdrake' }]);
    expect(drake.evolving).toBe(0);
    expect([p.minerals, p.energy]).toEqual([1000, 1000]);
  });

  it('33: Isis heals no more on her own, her reach 6 / 7 / 8 since Adrien 20/12; her Soins divins back since 22/12', () => {
    expect(abilitiesOf(unit('isis'))).toEqual(['soinsdivins', 'resurrection', 'amonra', 'retourasgaard']);
    expect(unit('isis').heal).toBeUndefined();
    expect(unit('isis').levels!.range).toEqual([6, 7, 8]);
  });

  it('38: Gaïa keeps her artefacts when she rises again', () => {
    const w = createMatch(['dieux', 'humains']);
    const [gaia] = of(w, 0, 'gaia');
    gaia.arts = ['artforce', 'artvitesse'];
    gaia.hp = 0;
    run(w, 51);
    const [back] = of(w, 0, 'gaia');
    expect(back.arts).toEqual(['artforce', 'artvitesse']);
    expect(back.speed).toBe(w.baseSpeed(back));
  });

  it('Transfusion: all of Gaïa’s energy to another god as hp, reach 6 / 7 / 8; never herself nor a common unit', () => {
    expect([1, 2, 3].map((l) => spell('transfusion', l).range)).toEqual([6, 7, 8]);
    const w = createMatch(['dieux', 'humains']);
    const [gaia] = of(w, 0, 'gaia');
    gaia.mana = 40 * FP;
    const nain = w.spawn('nain', 0, gaia.x + 2 * FP, gaia.y);
    nain.hp = 10;
    expect(w.castAt(gaia, 'transfusion', nain.x, nain.y)).toBe(false);
    const thor = w.spawn('thor', 0, gaia.x + 3 * FP, gaia.y);
    thor.hp = 100;
    expect(w.castAt(gaia, 'transfusion', thor.x, thor.y)).toBe(true);
    expect([thor.hp, gaia.mana]).toEqual([140, 0]);
    expect(nain.hp).toBe(10);
    // Clicked on the body's edge; a god already whole takes nothing and Gaïa keeps her energy.
    gaia.mana = 40 * FP;
    thor.hp = 100;
    expect(w.castAt(gaia, 'transfusion', thor.x + thor.radius, thor.y)).toBe(true);
    expect(thor.hp).toBe(140);
    gaia.mana = 40 * FP;
    thor.hp = thor.maxHp;
    w.castAt(gaia, 'transfusion', thor.x, thor.y);
    expect(gaia.mana).toBe(40 * FP);
  });

  it('Communion avec les Esprits: own Esprits round Gaïa +0.5 / 1 / 1.5 hp a second within 8 / 10 / 12', () => {
    noRegen();
    const w = createMatch(['dieux', 'humains'], undefined, 'origine-remastered');
    const [gaia] = of(w, 0, 'gaia');
    expect(unit('gaia').passives).toContain('communion');
    const near = w.spawn('esprit', 0, gaia.x + 7 * FP, gaia.y);
    const far = w.spawn('esprit', 0, gaia.x + 9 * FP, gaia.y);
    const foe = w.spawn('esprit', 1, gaia.x + 3 * FP, gaia.y);
    run(w, 1); // between two of Gaïa's beats, which fall by her id
    for (const e of [near, far, foe]) e.hp = 10;
    run(w, 10);
    expect(near.hp).toBe(15);
    expect([far.hp, foe.hp]).toEqual([10, 10]);
    gaia.lvl = 3;
    run(w, 10);
    expect([near.hp, far.hp]).toEqual([30, 25]);
  });

  it('the statue (Fable 06/12): a walk waiting in its list is skipped, never followed in stone', () => {
    const w = createMatch(['dieux', 'humains']);
    w.players[0].upgrades.peauroc = 1;
    const sphinx = w.spawn('sphinx', 0, 60 * FP, 60 * FP);
    w.step([{ player: 0, kind: 'ability', ids: [sphinx.id], name: 'statue' }]);
    sphinx.next.push({ kind: 'move', x: 70 * FP, y: 60 * FP, arrive: 0 });
    w.setOrder(sphinx, null);
    expect(sphinx.order).toBeNull();
    run(w, 3);
    expect([sphinx.x, sphinx.y]).toEqual([60 * FP, 60 * FP]);
  });

  it('the statue (Adrien 06/12 19 h 52, Q3): its cooldown (40 s since 20/12) counts only from its return to flesh', () => {
    const w = createMatch(['dieux', 'humains']);
    w.players[0].upgrades.peauroc = 1;
    const sphinx = w.spawn('sphinx', 0, 60 * FP, 60 * FP);
    w.step([{ player: 0, kind: 'ability', ids: [sphinx.id], name: 'statue' }]);
    while (sphinx.statue > 0) {
      expect(sphinx.abilityCd).toBe(0);
      w.step([]);
    }
    expect(sphinx.abilityCd).toBe(ticks(40));
    for (let i = 1; i < ticks(40); i++) w.step([]);
    w.step([{ player: 0, kind: 'ability', ids: [sphinx.id], name: 'statue' }]);
    expect(sphinx.statue).toBe(0); // 40 s after its return, less one tick: still recharging
    w.step([{ player: 0, kind: 'ability', ids: [sphinx.id], name: 'statue' }]);
    expect(sphinx.statue).toBeGreaterThan(0);
  });
});
