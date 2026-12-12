import { describe, expect, it } from 'vitest';
import BALANCE from '../balance.json';
import { type BuildingDef, DEFS, MODULES } from '../data';
import { FP } from './fixed';
import { createMatch } from './setup';
import type { World } from './world';

// The Psycho-assembleur's extensions as modules (the user, 12/12): buildings of their own beside it.
const setup = () => {
  const w = createMatch(['isdaris', 'humains']);
  w.players[0].minerals = w.players[0].energy = 99999;
  const b = w.spawn('nanoassembleur', 0, 18 * FP, 24 * FP);
  return { w, b };
};
const step = (w: World, n: number) => {
  for (let i = 0; i < n; i++) w.step([]);
};
const mod = (w: World, type: string) => [...w.entities.values()].find((e) => e.type === type);
const research = (w: World, id: number, type: string) => w.step([{ player: 0, kind: 'train', ids: [id], type }]);

describe("the Psycho-assembleur's modules", () => {
  it('a research raises its module beside the building, shut ground, done with the research, with its own hit points', () => {
    const { w, b } = setup();
    const [hp, shield] = [b.maxHp, b.maxShield];
    research(w, b.id, 'balise');
    const m = mod(w, 'modbalise')!;
    expect([m.tx, m.ty, m.host]).toEqual([b.tx + 3, b.ty, b.id]);
    expect(m.buildLeft).toBeGreaterThan(0);
    expect(w.grid.open(m.tx, m.ty)).toBe(false);
    step(w, 20);
    expect(m.buildLeft).toBeLessThan(w.buildTicks(m)); // rising with the research
    step(w, w.trainTime(b, 'balise'));
    expect(b.exts).toEqual(['balise']);
    expect([m.buildLeft, m.hp, m.shield]).toEqual([0, BALANCE.rules.upgrades.extension.hp, BALANCE.rules.upgrades.extension.shield]);
    expect([b.maxHp, b.maxShield]).toEqual([hp, shield]); // no longer added to the building
  });

  it('the module destroyed: the building loses the extension and may research it again', () => {
    const { w, b } = setup();
    research(w, b.id, 'totem');
    step(w, w.trainTime(b, 'totem') + 2);
    const m = mod(w, 'modtotem')!;
    m.hp = 0;
    step(w, 2);
    expect(b.exts).toEqual([]);
    expect(w.grid.open(b.tx + 2, b.ty - 1)).toBe(true);
    research(w, b.id, 'totem');
    expect(b.queue).toEqual(['totem']);
  });

  it('the module destroyed while rising ends its research; the research cancelled takes the module away', () => {
    const { w, b } = setup();
    research(w, b.id, 'assembleur');
    mod(w, 'modassembleur')!.hp = 0;
    step(w, 2);
    expect(b.queue).toEqual([]);
    research(w, b.id, 'assembleur');
    w.step([{ player: 0, kind: 'cancel', ids: [b.id], slot: 0 }]);
    expect(b.queue).toEqual([]);
    expect(mod(w, 'modassembleur')).toBeUndefined();
  });

  it('the building destroyed takes its modules with it', () => {
    const { w, b } = setup();
    research(w, b.id, 'balise');
    step(w, w.trainTime(b, 'balise') + 2);
    b.hp = 0;
    step(w, 2);
    expect(mod(w, 'modbalise')).toBeUndefined();
  });

  it('nothing else is built on a module place; a place taken refuses the research', () => {
    const { w, b } = setup();
    for (const [, type, [dx, dy]] of MODULES.nanoassembleur) expect(w.canPlace('emetteur', b.tx + dx, b.ty + dy), type).toBe(false);
    const c = w.spawn('nanoassembleur', 0, 40 * FP, 24 * FP);
    w.spawn('rocher' in DEFS ? 'rocher' : 'emetteur', 0, (c.tx + 3) * FP, c.ty * FP);
    research(w, c.id, 'balise');
    expect(c.queue).toEqual([]);
    expect((DEFS.modbalise as BuildingDef).moduleOf).toBe('balise');
  });
});
