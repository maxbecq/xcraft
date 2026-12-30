import { describe, expect, it } from 'vitest';
import { ABILITIES, type BuildingDef, DEFS, type UnitDef, type UpgradeDef } from '../data';
import { FP, speedPerTick, ticks, toFp } from './fixed';
import { createMatch } from './setup';

const match = () => {
  const w = createMatch(['humains', 'humains']);
  w.players[0].minerals = w.players[0].energy = 99999;
  return w;
};
const unit = (k: string) => DEFS[k] as UnitDef;

describe("Adrien's mail of 23/12, the Humains", () => {
  it('the numbers', () => {
    expect([unit('casernevol').speed, unit('belluaire').speed, unit('plesiosaure').speed]).toEqual([1.2, 3, 3.1]);
    expect(DEFS.grandealchimisterie).toMatchObject({ armor: 2, cost: { minerals: 250, energy: 350 }, buildTime: 60 }); // 60 s since his mail of 29/12
    expect(DEFS.helicoides).toMatchObject({ cost: { minerals: 250, energy: 250 }, buildTime: 50, requires: { grandconseil: 1 } });
    expect(DEFS.festin).toMatchObject({ cost: { minerals: 200, energy: 200 }, buildTime: 40 });
    expect(unit('allosaure').requires).toEqual({ grandconseil: 1 });
    expect((DEFS.charlourd as UpgradeDef).requires).toEqual({ grandconseil: 1 });
  });

  it('what is researched where: the Lunettes at the Forge (Adrien 29/12), no Dressage any more', () => {
    const at = (t: string) => Object.keys(DEFS).filter((b) => (DEFS[b] as BuildingDef).researches?.includes(t));
    expect(at('lunettes')).toEqual(['forge']);
    expect(at('helicoides')).toEqual(['forge']);
    expect(at('festin')).toEqual(['creaturium']);
    expect(at('dressageallosaures')).toEqual([]);
  });

  it('Hélicoïdes perfectionnés: the flying Caserne twice as fast, already aloft, taking off after or placed', () => {
    const w = match();
    const aloft = w.spawn('casernevol', 0, 30 * FP, 30 * FP);
    const foe = w.spawn('casernevol', 1, 50 * FP, 30 * FP);
    const down = w.spawn('casernevolante', 0, 40 * FP, 40 * FP);
    const forge = w.spawn('forge', 0, 60 * FP, 60 * FP);
    w.spawn('grandconseil', 0, 70 * FP, 60 * FP);
    expect(aloft.speed).toBe(speedPerTick(1.2));
    w.step([{ player: 0, kind: 'train', ids: [forge.id], type: 'helicoides' }]);
    expect(forge.queue).toEqual(['helicoides']);
    for (let i = 0; i < ticks(51); i++) w.step([]);
    expect(w.level(0, 'helicoides')).toBe(1);
    w.step([{ player: 0, kind: 'ability', ids: [down.id], name: 'envol' }]);
    expect(down.type).toBe('casernevol');
    for (const e of [aloft, down, w.spawn('casernevol', 0, 34 * FP, 30 * FP)]) expect(e.speed).toBe(speedPerTick(2.4));
    expect(foe.speed).toBe(speedPerTick(1.2));
  });

  it('the Festin waits for its research', () => {
    const w = match();
    const allo = w.spawn('allosaure', 0, 30 * FP, 30 * FP);
    const prey = w.spawn('auxiliaire', 1, 31 * FP, 30 * FP);
    w.step([]);
    expect(ABILITIES.festin.research).toBe('festin');
    expect(w.needs(0, 'festin')).toContain('Festin');
    w.step([{ player: 0, kind: 'ability', ids: [allo.id], name: 'festin', x: prey.x, y: prey.y }]);
    expect(allo.abilityCd).toBe(0);
    w.players[0].upgrades.festin = 1;
    w.step([{ player: 0, kind: 'ability', ids: [allo.id], name: 'festin', x: prey.x, y: prey.y }]);
    expect(prey.hp).toBe(0);
  });

  it('the Ankylosaure: once the Trébuchet is researched, 3.2 s between two blows at class S, building or unit (Q79), 2 s at the rest, gods included', () => {
    const pace = (target: string, trebuchet: number) => {
      const w = match();
      w.players[0].upgrades.trebuchet = trebuchet;
      const a = w.spawn('ankylosaure', 0, 43 * FP, 41.5 * FP); // against the Forge's side
      const t = Object.assign(w.spawn(target, 1, 44 * FP, target === 'forge' ? 40 * FP : 41.5 * FP), { hp: 99999, maxHp: 99999 });
      a.order = { kind: 'attack', target: t.id, auto: false, lx: a.x, ly: a.y };
      let most = 0;
      for (let i = 0; i < ticks(4); i++) (w.step([]), (most = Math.max(most, a.cooldown)));
      return most;
    };
    expect(pace('forge', 1)).toBe(ticks(3.2));
    expect(pace('forge', 0)).toBe(ticks(2));
    for (const tree of ['branchemob', 'protecteurmob', 'furieuxmob', 'orbemob']) {
      expect(pace(tree, 1)).toBe(ticks(3.2));
      expect(pace(tree, 0)).toBe(ticks(2));
    }
    expect(pace('allosaure', 1)).toBe(ticks(2));
    expect(pace('thor', 1)).toBe(ticks(2));
    expect(pace('vacarme', 1)).toBe(ticks(3.2)); // a building, though of class M
  });

  it("the Trébuchet's rock at class S on the move (Q86): 88 from 6 away, a shot; a god keeps the plain blow", () => {
    const blow = (target: string, trebuchet: number, gap: number) => {
      const w = match();
      w.players[0].upgrades.trebuchet = trebuchet;
      const a = w.spawn('ankylosaure', 0, 40 * FP, 40 * FP);
      a.stand = true;
      const prey = w.spawn(target, 1, 40 * FP, 40 * FP);
      Object.assign(prey, { x: a.x + a.radius + prey.radius + toFp(gap), hp: 5000, maxHp: 5000, shield: 0, maxShield: 0, held: 1e6 });
      Object.assign(prey, { px: prey.x });
      w.strike(a, prey);
      return { dealt: 5000 - prey.hp, kind: w.shots.at(-1)?.kind };
    };
    const through = (value: number, target: string) => value - Math.max(unit(target).armor, Math.floor((value * unit(target).armor * 5) / 100));
    for (const target of ['branchemob', 'protecteurmob', 'furieuxmob', 'orbemob']) {
      expect([target, blow(target, 1, 5.9)]).toEqual([target, { dealt: through(88, target), kind: 'ranged' }]);
      expect([target, blow(target, 1, 6.5).dealt]).toEqual([target, 0]);
      expect([target, blow(target, 0, 0)]).toEqual([target, { dealt: through(33, target), kind: 'melee' }]);
      expect([target, blow(target, 0, 5.9).dealt]).toEqual([target, 0]);
    }
    expect(blow('thor', 1, 0)).toEqual({ dealt: through(33, 'thor'), kind: 'melee' });
    expect(blow('thor', 1, 5.9).dealt).toBe(0);
  });
});
