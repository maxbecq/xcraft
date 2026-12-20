import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS, MODULES, raises, type UnitDef } from '../data';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';
import type { Command, Entity, World } from './world';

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

  it('the building destroyed: its finished modules stay, unplugged (backlog 385)', () => {
    const { w, b } = setup();
    research(w, b.id, 'balise');
    step(w, w.trainTime(b, 'balise') + 2);
    const m = mod(w, 'modbalise')!;
    b.hp = 0;
    step(w, 2);
    expect(w.entities.has(m.id)).toBe(true);
    expect(w.unplugged(m)).toBe(true);
    expect(w.hasExt(0, 'balise')).toBe(false);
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
  it('the building destroyed: a module still rising goes with it, among the dead of that tick (point 298)', () => {
    const { w, b } = setup();
    research(w, b.id, 'balise');
    step(w, 3);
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

  // The Discobole needs no extension since point 321 (équilibreur 12/12): it stays in the queue.
  it('the Assembleur lost: its Baliste queued goes, paid back, the rest of the queue stays (point 298)', () => {
    const { w, b } = setup();
    research(w, b.id, 'assembleur');
    step(w, w.trainTime(b, 'assembleur') + 2);
    const before = w.players[0].minerals;
    for (const type of ['baliste', 'droneprotecteur', 'discobole']) w.step([{ player: 0, kind: 'train', ids: [b.id], type }]);
    expect(b.queue).toEqual(['baliste', 'droneprotecteur', 'discobole']);
    mod(w, 'modassembleur')!.hp = 0;
    step(w, 2);
    expect(b.exts).toEqual([]);
    expect(b.queue).toEqual(['droneprotecteur', 'discobole']);
    const price = (t: string) => (DEFS[t] as { cost: { minerals: number } }).cost.minerals;
    expect(w.players[0].minerals).toBe(before - price('droneprotecteur') - price('discobole'));
    step(w, w.trainTime(b, 'droneprotecteur') + w.trainTime(b, 'discobole') + 5);
    expect([...w.entities.values()].some((e) => e.type === 'baliste')).toBe(false);
    expect([...w.entities.values()].filter((e) => e.type === 'droneprotecteur' || e.type === 'discobole').length).toBe(2);
  });

  // The second line's time kept when its head falls with a module, or frozen while it cannot run (Fable review 19/12).
  it('the Balise lost under a Chimère: the Drone of the second line comes first with its time left', () => {
    const { w, b } = setup();
    for (const ext of ['assembleur', 'balise']) {
      research(w, b.id, ext);
      step(w, w.trainTime(b, ext) + 2);
    }
    expect(b.exts).toEqual(['assembleur', 'balise']);
    w.step([{ player: 0, kind: 'train', ids: [b.id], type: 'chimere' }, { player: 0, kind: 'train', ids: [b.id], type: 'droneprotecteur' }]);
    step(w, 10);
    const left = b.trainLeft2;
    expect(left).toBeGreaterThan(0);
    mod(w, 'modbalise')!.hp = 0;
    w.step([]);
    expect(b.queue).toEqual(['droneprotecteur']);
    expect(b.trainLeft2).toBe(0);
    expect(Math.abs(b.trainLeft - left)).toBeLessThanOrEqual(2);
  });

  it('the Assembleur lost under two units: the second line waits with its time left, then comes first with it', () => {
    const { w, b } = setup();
    research(w, b.id, 'assembleur');
    step(w, w.trainTime(b, 'assembleur') + 2);
    w.step([{ player: 0, kind: 'train', ids: [b.id], type: 'droneprotecteur' }, { player: 0, kind: 'train', ids: [b.id], type: 'discobole' }]);
    step(w, 10);
    mod(w, 'modassembleur')!.hp = 0;
    step(w, 2);
    expect(b.queue).toEqual(['droneprotecteur', 'discobole']);
    const frozen = b.trainLeft2;
    expect(frozen).toBeGreaterThan(0);
    step(w, 5);
    expect(b.trainLeft2).toBe(frozen);
    for (let i = 0; i < 10000 && b.queue.length > 1; i++) w.step([]);
    expect(b.queue).toEqual(['discobole']);
    expect(Math.abs(b.trainLeft - frozen)).toBeLessThanOrEqual(1);
  });

  it('the Assembleur inférieur: the Psycho-assembleur makes two units at once (point 321, équilibreur 12/12)', () => {
    const { w, b } = setup();
    w.step([{ player: 0, kind: 'train', ids: [b.id], type: 'droneprotecteur' }, { player: 0, kind: 'train', ids: [b.id], type: 'droneprotecteur' }]);
    step(w, 3);
    expect(b.trainLeft2).toBe(0); // none without it
    const { w: w2, b: b2 } = setup();
    research(w2, b2.id, 'assembleur');
    step(w2, w2.trainTime(b2, 'assembleur') + 2);
    for (let i = 0; i < 2; i++) w2.step([{ player: 0, kind: 'train', ids: [b2.id], type: 'droneprotecteur' }]);
    step(w2, 3);
    expect(b2.trainLeft2).toBeGreaterThan(0);
    step(w2, w2.trainTime(b2, 'droneprotecteur') + 2);
    expect([...w2.entities.values()].filter((e) => e.type === 'droneprotecteur').length).toBe(2);
  });

  it('fills both lines at the supply cap and keeps the third unit waiting', () => {
    const { w, b } = setup();
    research(w, b.id, 'assembleur');
    step(w, b.trainLeft);
    const type = 'discobole';
    const { used, max } = w.supply(0);
    const workers = max - used - 2 * w.supplyOf(0, type);
    for (let i = 0; i < workers; i++) w.spawn('moissonneur', 0, (12 + i) * FP, 30 * FP);
    const rally = { x: 26 * FP, y: 24 * FP };
    const train: Command = { player: 0, kind: 'train', ids: [b.id], type };
    w.step([{ player: 0, kind: 'rally', ids: [b.id], ...rally }, ...Array.from({ length: 5 }, () => train)]);
    expect(b.queue).toEqual(Array(5).fill(type));
    expect(b.trainLeft2).toBe(b.trainLeft);
    expect(w.supply(0)).toEqual({ used: max, max });

    const p = w.players[0];
    const paid = [p.minerals, p.energy];
    w.step([train]);
    expect(b.queue).toHaveLength(5);
    expect(w.events).toContainEqual(expect.objectContaining({ text: "File d'attente pleine." }));
    expect([p.minerals, p.energy]).toEqual(paid);

    const delivered = () => [...w.entities.values()].filter((e) => e.owner === 0 && e.type === type);
    step(w, b.trainLeft - 1);
    expect(delivered()).toHaveLength(0);
    expect(w.supply(0)).toEqual({ used: max, max });
    w.step([]);
    expect(delivered()).toHaveLength(2);
    for (const u of delivered()) expect(u.order).toMatchObject({ kind: 'move', ...rally });
    expect(w.supply(0)).toEqual({ used: max, max });
    expect([b.queue, b.stalled, b.trainLeft2]).toEqual([[type, type, type], true, 0]);
    const left = b.trainLeft;
    step(w, 10);
    expect([b.queue.length, b.trainLeft]).toEqual([3, left]);
    expect(w.supply(0)).toEqual({ used: max, max });
  });

  it('rallies both Discoboles to the last seen position of an enemy Serf in the fog', () => {
    const { w, b } = setup();
    research(w, b.id, 'assembleur');
    step(w, b.trainLeft);
    const foe = w.spawn('serf', 1, b.x + 3 * FP, b.y);
    step(w, 4); // refresh vision
    expect(w.sees(0, foe)).toBe(true);
    const train: Command = { player: 0, kind: 'train', ids: [b.id], type: 'discobole' };
    w.step([{ player: 0, kind: 'rally', ids: [b.id], x: foe.x, y: foe.y, target: foe.id }, train, train]);
    expect(b.rallyTarget).toBe(foe.id);
    expect(b.trainLeft2).toBe(b.trainLeft);
    w.step([{ player: 1, kind: 'move', ids: [foe.id], x: b.x + 20 * FP, y: b.y }]);
    const delivered = () => [...w.entities.values()].filter((e) => e.owner === 0 && e.type === 'discobole');
    step(w, b.trainLeft - 1);
    expect(delivered()).toHaveLength(0);
    expect(w.sees(0, foe)).toBe(false);
    expect(b.rally).not.toBeNull();
    const lastSeen = { ...b.rally! };
    expect(lastSeen).not.toEqual({ x: foe.x, y: foe.y });
    w.step([]);
    expect(delivered()).toHaveLength(2);
    for (const u of delivered()) expect(u.order).toMatchObject({ kind: 'move', ...lastSeen });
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

  // Point 321 (équilibreur 12/12): the research is the Totem's own, not the Psycho-assembleur's.
  it('the Totem researches, the Psycho-assembleur trains alongside; the Totem lost takes its research with it', () => {
    const { w, b } = setup();
    research(w, b.id, 'totem');
    step(w, w.trainTime(b, 'totem') + 2);
    const totem = mod(w, 'modtotem')!;
    research(w, b.id, 'assembleuratk1');
    expect(b.queue).toEqual([]); // not the building's any more
    research(w, totem.id, 'assembleuratk1');
    research(w, b.id, 'droneprotecteur');
    expect([totem.queue, b.queue]).toEqual([['assembleuratk1'], ['droneprotecteur']]);
    step(w, 5);
    totem.hp = 0;
    step(w, 2);
    expect(b.exts).toEqual([]);
    expect(b.queue).toEqual(['droneprotecteur']);
    expect(w.level(0, 'assembleuratk')).toBe(0);
    expect(w.researchable(0, 'assembleuratk1')).toBe(true);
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
  it('the Totem lost under a unit: the Psycho-assembleur trains on (Codex 13/12; its research is the Totem\'s since point 321)', () => {
    const { w, b } = setup();
    for (const ext of ['totem', 'assembleur']) {
      research(w, b.id, ext);
      step(w, w.trainTime(b, ext) + 2);
    }
    research(w, b.id, 'baliste');
    research(w, mod(w, 'modtotem')!.id, 'assembleuratk1');
    step(w, 20);
    const left = b.trainLeft;
    mod(w, 'modtotem')!.hp = 0;
    step(w, 2);
    expect([b.queue, b.trainLeft]).toEqual([['baliste'], left - 2]);
    expect(mod(w, 'modtotem')).toBeUndefined();
    expect(w.researchable(0, 'assembleuratk1')).toBe(true);
  });
  it('a module fallen this tick, not yet buried: no research that needs it begins, nor is its own paid back (Codex 13/12)', () => {
    const { w, b } = setup();
    research(w, b.id, 'totem');
    step(w, w.trainTime(b, 'totem') + 2);
    const totem = mod(w, 'modtotem')!;
    totem.hp = 0;
    research(w, totem.id, 'assembleuratk1');
    expect(totem.queue).toEqual([]);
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

  it('pauses the Totem on the last tick of research when an orbital strike destroys its host', () => {
    const { w, b } = setup();
    research(w, b.id, 'totem');
    step(w, b.trainLeft);
    const totem = mod(w, 'modtotem')!;
    research(w, totem.id, 'assembleuratk1');
    step(w, totem.trainLeft - 1);
    expect(totem.trainLeft).toBe(1);

    const p = w.players[0];
    const paid = [p.minerals, p.energy];
    b.hp = 1;
    b.shield = 0;
    w.strikes.push({ owner: 1, x: b.x, y: b.y, left: 1 });
    w.step([]);
    expect(w.deaths).toContainEqual(expect.objectContaining({ id: b.id, hitBy: 1 }));
    expect(w.entities.has(totem.id)).toBe(true);
    expect(w.unplugged(totem)).toBe(true);
    step(w, 10);
    expect(w.level(0, 'assembleuratk')).toBe(0);
    expect([totem.queue, totem.trainLeft]).toEqual([['assembleuratk1'], 1]);
    expect([p.minerals, p.energy]).toEqual(paid);

    w.spawn('portail', 0, 30 * FP, 12 * FP);
    const obelisk = mod(w, 'obelisque')!;
    w.step([{ player: 0, kind: 'build', ids: [obelisk.id], type: b.type, tx: b.tx, ty: b.ty }]);
    const again = mod(w, 'nanoassembleur')!;
    expect(again.buildLeft).toBeGreaterThan(0);
    step(w, again.buildLeft);
    expect(totem.host).toBe(again.id);
    expect(w.unplugged(totem)).toBe(false);
    expect([w.level(0, 'assembleuratk'), totem.trainLeft]).toEqual([0, 1]);
    w.step([]);
    expect(w.level(0, 'assembleuratk')).toBe(1);
    expect(totem.queue).toEqual([]);
  });

  it("the Psycho-assembleur fallen: the Totem's queue paused, nothing added, a cancel paid back in full, going on once raised again in its place (backlog 385, Adrien 19/12, Q21)", () => {
    const { w, b } = setup();
    research(w, b.id, 'totem');
    step(w, w.trainTime(b, 'totem') + 2);
    const totem = mod(w, 'modtotem')!;
    research(w, totem.id, 'assembleuratk1');
    research(w, totem.id, 'assembleurarmor1');
    step(w, 40);
    const [tx, ty] = [b.tx, b.ty];
    b.hp = 0;
    step(w, 2);
    // Kept, unplugged: its queue waits with its time left.
    expect(w.entities.has(totem.id)).toBe(true);
    expect(w.unplugged(totem)).toBe(true);
    expect(totem.queue).toEqual(['assembleuratk1', 'assembleurarmor1']);
    const left = totem.trainLeft;
    step(w, 100);
    expect(totem.trainLeft).toBe(left);
    // Nothing added while unplugged.
    research(w, totem.id, 'manteau');
    expect(totem.queue).toEqual(['assembleuratk1', 'assembleurarmor1']);
    // A research taken out: all it cost back.
    const before = [w.players[0].minerals, w.players[0].energy];
    w.step([{ player: 0, kind: 'cancel', ids: [totem.id], slot: 1 }]);
    const cost = (DEFS.assembleurarmor1 as { cost: { minerals: number; energy: number } }).cost;
    expect([w.players[0].minerals, w.players[0].energy]).toEqual([before[0] + cost.minerals, before[1] + cost.energy]);
    expect(totem.queue).toEqual(['assembleuratk1']);
    // A Psycho-assembleur raised in its place by the Obélisque, as a player would: hooked again, the research goes on
    // from where it stopped.
    w.spawn('portail', 0, 30 * FP, 12 * FP); // its requirement
    expect(w.canPlace('nanoassembleur', tx, ty, 0)).toBe(true);
    const obelisk = [...w.entities.values()].find((e) => e.owner === 0 && raises(e.def as UnitDef, 'nanoassembleur'))!;
    w.step([{ player: 0, kind: 'build', ids: [obelisk.id], type: 'nanoassembleur', tx, ty }]);
    let again: Entity | undefined;
    for (let i = 0; i < ticks(120) && !(again && again.buildLeft === 0); i++) {
      again = [...w.entities.values()].find((e) => e.type === 'nanoassembleur' && e.owner === 0);
      if (!(again && again.buildLeft === 0)) w.step([]);
    }
    expect([again!.tx, again!.ty, again!.buildLeft]).toEqual([tx, ty, 0]);
    expect([totem.host, again!.exts]).toEqual([again!.id, ['totem']]);
    expect(w.unplugged(totem)).toBe(false);
    step(w, 1);
    expect(totem.trainLeft).toBe(left - 1);
    step(w, left + 1);
    expect(w.level(0, 'assembleuratk')).toBe(1);
  });
  it('a research paused in an unplugged Totem holds its line: not researched elsewhere till taken out, paid back, started over (Adrien 20/12, Q27 B, backlog 395)', () => {
    const { w, b } = setup();
    research(w, b.id, 'totem');
    step(w, w.trainTime(b, 'totem') + 2);
    const totem = mod(w, 'modtotem')!;
    research(w, totem.id, 'manteau');
    step(w, 20);
    b.hp = 0;
    step(w, 2);
    expect([w.unplugged(totem), totem.queue]).toEqual([true, ['manteau']]);
    // A second Psycho-assembleur and its Totem: Manteau out of its reach while it waits in the first.
    const other = w.spawn('nanoassembleur', 0, 30 * FP, 24 * FP);
    research(w, other.id, 'totem');
    step(w, w.trainTime(other, 'totem') + 2);
    const second = [...w.entities.values()].find((e) => e.type === 'modtotem' && e.host === other.id)!;
    expect(w.researchable(0, 'manteau')).toBe(false);
    research(w, second.id, 'manteau');
    expect(second.queue).toEqual([]);
    // Taken out of the first: all it cost back, the line free; done again from the start in the second.
    const before = [w.players[0].minerals, w.players[0].energy];
    w.step([{ player: 0, kind: 'cancel', ids: [totem.id], slot: 0 }]);
    const cost = (DEFS.manteau as { cost: { minerals: number; energy: number } }).cost;
    expect([w.players[0].minerals - before[0], w.players[0].energy - before[1]]).toEqual([cost.minerals, cost.energy]);
    research(w, second.id, 'manteau');
    // From the start: its full time, less the tick it began on.
    expect([second.queue, second.trainLeft]).toEqual([['manteau'], w.trainTime(second, 'manteau') - 1]);
    step(w, w.trainTime(second, 'manteau') + 2);
    expect(w.level(0, 'manteau')).toBe(1);
  });

  it('a player left with nothing but an unplugged module is defeated (Adrien 20/12, Q26 B, backlog 395)', () => {
    const { w, b } = setup();
    research(w, b.id, 'totem');
    step(w, w.trainTime(b, 'totem') + 2);
    const totem = mod(w, 'modtotem')!;
    for (const e of w.entities.values()) if (e.owner === 0 && e.def.kind === 'building' && e !== totem) e.hp = 0;
    step(w, 21); // judged every 20 ticks
    expect([w.entities.has(totem.id), w.unplugged(totem)]).toEqual([true, true]);
    expect(w.winner).toBe(1);
  });

  it('a Psycho-assembleur\'s place taken by another building: its Totem hooked again once the place is free and it is raised there (Adrien 20/12, Q25 B, backlog 395)', () => {
    const { w, b } = setup();
    research(w, b.id, 'totem');
    step(w, w.trainTime(b, 'totem') + 2);
    const totem = mod(w, 'modtotem')!;
    const [tx, ty] = [b.tx, b.ty];
    b.hp = 0;
    step(w, 2);
    const other = w.spawn('reservepsy', 0, (tx + 1) * FP, (ty + 1) * FP);
    expect(w.canPlace('nanoassembleur', tx, ty, 0)).toBe(false);
    other.hp = 0;
    step(w, 2);
    expect(w.canPlace('nanoassembleur', tx, ty, 0)).toBe(true);
    const again = w.site('nanoassembleur', 0, tx, ty);
    (w as unknown as { hurry(e: unknown): void }).hurry(again);
    expect([totem.host, again.exts, w.unplugged(totem)]).toEqual([again.id, ['totem'], false]);
  });
});
