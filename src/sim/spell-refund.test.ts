import { describe, expect, it } from 'vitest';
import { ABILITIES, DEFS, spell, type UnitDef } from '../data';
import { createMap } from '../map';
import { FP } from './fixed';
import { World } from './world';

// Adrien 13/12 (point 360): a spell picked and aimed but not cast must cost nothing. Its energy is taken only when
// it goes off (castAt, spendMana): aimed out of reach, the caster walks to it, and another order before then leaves
// its energy whole, for every spell paid from a caster's own energy.
describe('a spell aimed then given up costs no energy', () => {
  const spells = Object.entries(DEFS).flatMap(([type, d]) =>
    d.kind === 'unit' ? [...new Set([...((d as UnitDef).abilities ?? []), ...((d as UnitDef).ability ? [(d as UnitDef).ability!] : [])])].filter((n) => ABILITIES[n]?.target === 'point').map((n) => [type, n] as const) : [],
  );

  it.each(spells)('%s: %s', (type, name) => {
    const w = new World(createMap());
    for (const p of w.players) p.minerals = p.energy = 99999;
    // every research done, so no spell is held back by one
    for (const a of Object.values(ABILITIES)) if (a.research) w.players[0].upgrades[(DEFS[a.research] as { line?: string }).line ?? a.research] = 9;
    const e = w.spawn(type, 0, 8 * FP, 8 * FP);
    if (!w.manaOf(e)) return; // paid otherwise (charges, cooldowns): nothing to give back
    if (name === 'couloir' || (spell(name, e.lvl).range ?? 0) >= 60) return; // reaches anywhere: it goes off at once
    e.mana = toFull(w, e);
    const before = e.mana;
    w.step([{ player: 0, kind: 'ability', ids: [e.id], name, x: 50 * FP, y: 50 * FP }]);
    w.step([{ player: 0, kind: 'move', ids: [e.id], x: 9 * FP, y: 8 * FP }]);
    for (let i = 0; i < 5; i++) w.step([]);
    expect(e.mana).toBeGreaterThanOrEqual(before);
  });

  it('covers the Pluie de feu', () => expect(spells.some(([t, n]) => t === 'apollon' && n === 'pluiedefeu')).toBe(true));
});

const toFull = (w: World, e: ReturnType<World['spawn']>) => w.manaOf(e)![0] * FP;
