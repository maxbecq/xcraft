import { describe, expect, it } from 'vitest';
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
  it.each([
    ['assembleur', 'modassembleur', -1, 3],
    ['balise', 'modbalise', 3, 0],
    ['totem', 'modtotem', 2, -1],
  ] as const)('%s raises its module beside the building, with growing hit points', (ext, type, dx, dy) => {
    const { w, b } = setup();
    const [hp, shield] = [b.maxHp, b.maxShield];
    research(w, b.id, ext);
    const m = mod(w, type)!;
    const total = w.trainTime(b, ext);
    const halfway = Math.floor(total / 2);
    expect([m.tx, m.ty, m.host]).toEqual([b.tx + dx, b.ty + dy, b.id]);
    expect(w.grid.open(m.tx, m.ty)).toBe(false);
    expect([m.buildLeft, m.hp, m.shield]).toEqual([total - 1, 80 + Math.floor(720 / total), 0]);
    step(w, halfway - 1);
    expect([m.buildLeft, m.hp, m.shield]).toEqual([total - halfway, 80 + Math.floor(720 * halfway / total), 0]);
    step(w, m.buildLeft);
    expect(b.exts).toEqual([ext]);
    expect([m.buildLeft, m.hp, m.shield, m.maxHp, m.maxShield]).toEqual([0, 800, 800, 800, 800]);
    expect([b.maxHp, b.maxShield]).toEqual([hp, shield]); // no longer added to the building
  });

  it('keeps damage taken during construction when the module finishes', () => {
    const { w, b } = setup();
    research(w, b.id, 'balise');
    const m = mod(w, 'modbalise')!;
    m.hp -= 20;
    step(w, m.buildLeft);
    expect([m.buildLeft, m.hp, m.shield]).toEqual([0, 780, 800]);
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
  it('the building destroyed: its modules among the dead of that tick (point 298)', () => {
    const { w, b } = setup();
    research(w, b.id, 'balise');
    step(w, w.trainTime(b, 'balise') + 2);
    const m = mod(w, 'modbalise')!;
    b.hp = 0;
    w.step([]);
    expect(w.deaths.map((d) => d.id)).toEqual(expect.arrayContaining([b.id, m.id]));
    expect(w.deaths.find((d) => d.id === m.id)).toMatchObject({ type: 'modbalise', owner: 0, air: false });
  });

  it('two buildings never keep the same module place (point 298)', () => {
    const { w, b } = setup();
    // Another Psycho-assembleur whose Balise place (3, 0) would be the first one's Assembleur place (-1, 3).
    const [tx, ty] = [b.tx - 4, b.ty + 3];
    expect(w.sharesModulePlace('nanoassembleur', tx, ty)).toBe(true);
    expect(w.canPlace('nanoassembleur', tx, ty)).toBe(false);
    expect(w.misplaced(DEFS.nanoassembleur as BuildingDef, tx, ty, 0)).toContain('réservée');
    expect(w.sharesModulePlace('nanoassembleur', b.tx + 20, b.ty)).toBe(false);
  });

  it('the Assembleur lost: its Baliste and Discobole queued go, paid back, the rest of the queue stays (point 298)', () => {
    const { w, b } = setup();
    research(w, b.id, 'assembleur');
    step(w, w.trainTime(b, 'assembleur') + 2);
    const before = w.players[0].minerals;
    for (const type of ['baliste', 'droneprotecteur', 'discobole']) w.step([{ player: 0, kind: 'train', ids: [b.id], type }]);
    expect(b.queue).toEqual(['baliste', 'droneprotecteur', 'discobole']);
    mod(w, 'modassembleur')!.hp = 0;
    step(w, 2);
    expect(b.exts).toEqual([]);
    expect(b.queue).toEqual(['droneprotecteur']);
    expect(w.players[0].minerals).toBe(before - (DEFS.droneprotecteur as { cost: { minerals: number } }).cost.minerals);
    step(w, w.trainTime(b, 'baliste') + w.trainTime(b, 'droneprotecteur') + 5);
    expect([...w.entities.values()].some((e) => e.type === 'baliste' || e.type === 'discobole')).toBe(false);
    expect([...w.entities.values()].some((e) => e.type === 'droneprotecteur')).toBe(true);
  });
  it('a module fallen the tick a unit that needs it would come out: none comes, paid back (Codex 13/12)', () => {
    const { w, b } = setup();
    research(w, b.id, 'balise');
    step(w, w.trainTime(b, 'balise') + 2);
    w.step([{ player: 0, kind: 'train', ids: [b.id], type: 'chimere' }]);
    const before = w.players[0].minerals;
    b.trainLeft = 1;
    mod(w, 'modbalise')!.hp = 0;
    w.step([]);
    expect([...w.entities.values()].some((e) => e.type === 'chimere')).toBe(false);
    expect(b.queue).toEqual([]);
    expect(w.players[0].minerals).toBe(before + (DEFS.chimere as { cost: { minerals: number } }).cost.minerals);
  });

  it('the Totem lost: its research under way stays (Codex 13/12)', () => {
    const { w, b } = setup();
    research(w, b.id, 'totem');
    step(w, w.trainTime(b, 'totem') + 2);
    research(w, b.id, 'assembleuratk1');
    expect(b.queue).toEqual(['assembleuratk1']);
    mod(w, 'modtotem')!.hp = 0;
    step(w, 2);
    expect(b.exts).toEqual([]);
    expect(b.queue).toEqual(['assembleuratk1']);
  });

  it("a module place across the map edge is no other side's (Codex 13/12)", () => {
    const { w } = setup();
    const n = w.grid.width;
    // A Psycho-assembleur on the east edge: its Balise place on the last column.
    const east = w.spawn('nanoassembleur', 0, (n - 3.5) * FP, 40.5 * FP);
    expect(east.tx).toBe(n - 4);
    // One on the west edge whose Assembleur place (-1, 3) would wrap onto that column a row up.
    expect(w.sharesModulePlace('nanoassembleur', 0, east.ty - 2)).toBe(false);
  });
  it('the Balise lost with a Chimère first: the research on the second line goes on with its time left (Codex 13/12)', () => {
    const { w, b } = setup();
    for (const ext of ['balise', 'totem']) {
      research(w, b.id, ext);
      step(w, w.trainTime(b, ext) + 2);
    }
    for (const type of ['chimere', 'assembleuratk1', 'assembleurarmor1']) w.step([{ player: 0, kind: 'train', ids: [b.id], type }]);
    step(w, 60);
    expect(b.trainLeft2).toBeGreaterThan(0);
    const left = b.trainLeft2;
    mod(w, 'modbalise')!.hp = 0;
    w.step([]);
    expect(b.queue.slice(0, 2)).toEqual(['assembleuratk1', 'assembleurarmor1']);
    expect(b.trainLeft).toBeLessThanOrEqual(left);
    expect(b.trainLeft).toBeGreaterThanOrEqual(left - 2);
  });
  it('the Balise and the Totem lost the same tick, in either order: the research keeps its time left (Codex 13/12)', () => {
    const lefts = (['balise', 'totem'] as const).map((firstBuilt) => {
      const { w, b } = setup();
      for (const ext of firstBuilt === 'balise' ? ['balise', 'totem'] : ['totem', 'balise']) {
        research(w, b.id, ext);
        step(w, w.trainTime(b, ext) + 2);
      }
      for (const type of ['chimere', 'assembleuratk1', 'assembleurarmor1']) w.step([{ player: 0, kind: 'train', ids: [b.id], type }]);
      step(w, 60);
      const left = b.trainLeft2;
      expect(left).toBeGreaterThan(0);
      mod(w, 'modbalise')!.hp = 0;
      mod(w, 'modtotem')!.hp = 0;
      w.step([]);
      expect(b.queue.slice(0, 2)).toEqual(['assembleuratk1', 'assembleurarmor1']);
      return left - b.trainLeft;
    });
    expect(lefts[0]).toBe(lefts[1]);
    expect(lefts[0]).toBeLessThanOrEqual(2);
  });

  it('the Totem lost under a unit: the research on the second line waits with its time left (Codex 13/12)', () => {
    const { w, b } = setup();
    for (const ext of ['totem', 'assembleur']) {
      research(w, b.id, ext);
      step(w, w.trainTime(b, ext) + 2);
    }
    for (const type of ['baliste', 'assembleuratk1']) w.step([{ player: 0, kind: 'train', ids: [b.id], type }]);
    step(w, 20);
    mod(w, 'modtotem')!.hp = 0;
    step(w, 2);
    const left = b.trainLeft2;
    expect(left).toBeGreaterThan(0);
    step(w, 20);
    expect(b.trainLeft2).toBe(left);
  });
  it('a module fallen this tick, not yet buried: no research that needs it begins, nor is its own paid back (Codex 13/12)', () => {
    const { w, b } = setup();
    research(w, b.id, 'totem');
    step(w, w.trainTime(b, 'totem') + 2);
    mod(w, 'modtotem')!.hp = 0;
    expect(w.hasExt(0, 'totem', b)).toBe(false);
    research(w, b.id, 'assembleuratk1');
    expect(b.queue).toEqual([]);
    research(w, b.id, 'balise');
    step(w, 3);
    const before = { ...w.players[0] };
    mod(w, 'modbalise')!.hp = 0;
    w.step([{ player: 0, kind: 'cancel', ids: [b.id], slot: 0 }]);
    expect([w.players[0].minerals, w.players[0].energy]).toEqual([before.minerals, before.energy]);
    expect(b.queue).toEqual([]);
    expect(mod(w, 'modbalise')).toBeUndefined();
  });
  it('the building fallen this tick, not yet buried: no order taken, no cancel paid back (Codex 13/12)', () => {
    const { w, b } = setup();
    research(w, b.id, 'balise');
    step(w, 3);
    const before = [w.players[0].minerals, w.players[0].energy];
    b.hp = 0;
    w.step([{ player: 0, kind: 'cancel', ids: [b.id], slot: 0 }, { player: 0, kind: 'train', ids: [b.id], type: 'droneprotecteur' }]);
    expect([w.players[0].minerals, w.players[0].energy]).toEqual(before);
    expect(w.entities.has(b.id)).toBe(false);
    expect(mod(w, 'modbalise')).toBeUndefined();
    expect(w.deaths.map((d) => d.type)).toEqual(expect.arrayContaining(['nanoassembleur', 'modbalise']));
  });
});
