import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS, GRID_MODULE_SIZE, MODULES } from '../data';
import { FP } from './fixed';
import { createMatch } from './setup';
import type { Entity, World } from './world';

// Point 321 (équilibreur 12/12): the Orbe de commandement's and the Trône's extensions as modules at 3, 7 and 9 of a
// tic-tac-toe grid round them (1-2-3 north, modules 2 by 2: provisional, data.ts GRID_MODULE_SIZE).
const setup = (type = 'orbecommandement') => {
  const w = createMatch(['isdaris', 'humains']);
  w.players[0].minerals = w.players[0].energy = 99999;
  // A spot whose module places are all open ground on its level (the map has rocks and cliffs about).
  const g = w.grid;
  const size = (DEFS[type] as BuildingDef).size;
  const fits = (tx: number, ty: number) =>
    w.canPlace(type, tx, ty) &&
    MODULES[type].every(([, m, [dx, dy]]) => {
      for (let y = ty + dy; y < ty + dy + S; y++) for (let x = tx + dx; x < tx + dx + S; x++) if (!g.open(x, y) || g.flatLevel(x, y) !== g.flatLevel(tx, ty) || !(DEFS[m] as BuildingDef).moduleOf) return false;
      return true;
    });
  let at: [number, number] | undefined;
  for (let ty = 20; !at && ty < g.height - 20; ty++) for (let tx = 20; !at && tx < g.width - 20 - size; tx++) if (fits(tx, ty) && fits(tx + 10, ty)) at = [tx, ty];
  const b = w.spawn(type, 0, at![0] * FP, at![1] * FP);
  return { w, b };
};
const step = (w: World, n: number) => {
  for (let i = 0; i < n; i++) w.step([]);
};
const mod = (w: World, type: string) => [...w.entities.values()].find((e) => e.type === type);
const research = (w: World, id: number, type: string) => w.step([{ player: 0, kind: 'train', ids: [id], type }]);
const raise = (w: World, b: Entity, ext: string) => {
  research(w, b.id, ext);
  step(w, w.trainTime(b, ext) + 2);
};
const S = GRID_MODULE_SIZE;

describe('the Orbe de commandement and the Trône: extensions on the grid (point 321)', () => {
  it.each([
    // The Orbe's at 2, 6 and 8 (the user 14/12), the half tile left over round the building the same way.
    ['orbecommandement', 'observatoire', 'modobservatoire', 1, -S, 600],
    ['orbecommandement', 'pyramide', 'modpyramide', 0, 3, 800],
    ['orbecommandement', 'autel', 'modautel', 3, 1, 800],
    ['trone', 'concentrateur', 'modconcentrateur', 4, -S, 700],
    ['trone', 'porte', 'modporte', -S, 4, 700],
    ['trone', 'relais', 'modrelais', 4, 4, 700],
    // The Portail's (the user 15/12, off the mail's 7 and 9): Miniportail at 4, Cuve génétique at 6, Laboratoire at 3.
    ['portail', 'miniportail', 'modminiportail', -S, 0, 800],
    ['portail', 'cuvegenetique', 'modcuvegenetique', 3, 1, 600],
    ['portail', 'laboratoire', 'modlaboratoire', 3, -S, 800],
  ] as const)('%s: %s at its place, with the mail hit points and shield, nothing added to the building', (host, ext, type, dx, dy, hp) => {
    const { w, b } = setup(host);
    const [bhp, bshield] = [b.maxHp, b.maxShield];
    raise(w, b, ext);
    const m = mod(w, type)!;
    expect([m.tx, m.ty, m.host]).toEqual([b.tx + dx, b.ty + dy, b.id]);
    expect([m.buildLeft, m.maxHp, m.maxShield, m.hp, m.shield]).toEqual([0, hp, hp, hp, hp]);
    expect(b.exts).toEqual([ext]);
    expect([b.maxHp, b.maxShield]).toEqual([bhp, bshield]);
    expect(MODULES[host].map(([e]) => e)).toContain(ext);
  });

  it('the Béhémoth needs the Balise, the Pyramide and the Trône', () => {
    const { w } = setup();
    expect(w.lacks(0, 'behemoth')).toContain('Pyramide');
  });

  it('the building destroyed: its finished modules stay, idle and out of the requirements; the rising one goes', () => {
    const { w, b } = setup();
    raise(w, b, 'pyramide');
    research(w, b.id, 'observatoire');
    const pyr = mod(w, 'modpyramide')!;
    expect(w.hasExt(0, 'pyramide')).toBe(true);
    b.hp = 0;
    step(w, 2);
    expect(w.entities.has(pyr.id)).toBe(true);
    expect(mod(w, 'modobservatoire')).toBeUndefined();
    expect(w.hasExt(0, 'pyramide')).toBe(false);
    expect(w.lacks(0, 'dragon')).toContain('Pyramide');
  });

  it('the same type raised in the same place hooks onto its modules again; elsewhere, not', () => {
    const { w, b } = setup();
    raise(w, b, 'pyramide');
    const [tx, ty] = [b.tx, b.ty];
    const pyr = mod(w, 'modpyramide')!;
    b.hp = 0;
    step(w, 2);
    const hurry = (e: Entity) => (w as unknown as { hurry(e: Entity): void }).hurry(e);
    const away = w.site('orbecommandement', 0, tx + 10, ty);
    hurry(away);
    expect(away.exts).toEqual([]);
    const again = w.site('orbecommandement', 0, tx, ty);
    expect(again.exts).toEqual([]); // not while rising
    hurry(again);
    expect([again.exts, pyr.host]).toEqual([['pyramide'], again.id]);
    expect(w.hasExt(0, 'pyramide')).toBe(true);
  });

  it.each(['orbecommandement', 'trone', 'portail'])('%s: its module places shut to other buildings as soon as its site is laid (Adrien, Discord 14/12)', (type) => {
    const { w, b } = setup(type);
    const [tx, ty] = [b.tx + 10, b.ty];
    const free = MODULES[type].map(([, , [dx, dy]]) => w.canPlace('emetteur', tx + dx, ty + dy));
    // (A Portail's place may be shut beforehand by the ground about there: a cliff's foot, minerals.)
    expect(type === 'portail' ? free.some(Boolean) : free.every(Boolean)).toBe(true);
    const site = w.site(type, 0, tx, ty);
    expect(site.buildLeft).toBeGreaterThan(0);
    for (const [, , [dx, dy]] of MODULES[type]) expect(w.canPlace('emetteur', tx + dx, ty + dy)).toBe(false);
  });

  it('a module place taken refuses the extension, with a message', () => {
    const { w, b } = setup('trone');
    w.spawn('emetteur', 1, (b.tx + 4) * FP, (b.ty + 4) * FP);
    research(w, b.id, 'relais');
    expect(b.queue).toEqual([]);
    expect(mod(w, 'modrelais')).toBeUndefined();
    expect(w.events.some((e) => e.player === 0 && e.text.includes('Pas de place'))).toBe(true);
  });

  it('a Bouclier de plasma on a module covers the building and all its modules', () => {
    const { w, b } = setup('trone');
    raise(w, b, 'porte');
    raise(w, b, 'relais');
    const [porte, relais] = [mod(w, 'modporte')!, mod(w, 'modrelais')!];
    const group = w.moduleGroup(porte).map((e) => e.id).sort();
    expect(group).toEqual([b.id, porte.id, relais.id].sort());
    expect(w.moduleGroup(b).map((e) => e.id).sort()).toEqual(group);
    // Cast on the Porte by an Obélisque whose zone holds it: all three phased.
    const ob = w.spawn('obelisque', 0, porte.x - 6 * FP, porte.y);
    w.step([{ player: 0, kind: 'ability', ids: [ob.id], name: 'bouclierplasma', x: porte.x, y: porte.y }]);
    expect([b.phased, porte.phased, relais.phased].every((p) => p > 0)).toBe(true);
  });

  it('the Portail: its research in its Laboratoire, beside a unit; no Unités nor Recherches of its own (the mail)', () => {
    const { w, b } = setup('portail');
    expect((DEFS.portail as BuildingDef).researches).toEqual(['miniportail', 'cuvegenetique', 'laboratoire']);
    raise(w, b, 'laboratoire');
    const lab = mod(w, 'modlaboratoire')!;
    expect(w.lacks(0, 'druide', undefined, b)).toBe('');
    research(w, lab.id, 'portailatk1');
    w.step([{ player: 0, kind: 'train', ids: [b.id], type: 'creature' }]);
    expect([lab.queue, b.queue]).toEqual([['portailatk1'], ['creature']]);
    step(w, w.trainTime(lab, 'portailatk1') + 2);
    expect(w.level(0, 'portailatk')).toBe(1);
  });

  it('the Portail fallen: its Laboratoire keeps its research waiting, takes no more, and goes on once a Portail is back', () => {
    const { w, b } = setup('portail');
    raise(w, b, 'laboratoire');
    const lab = mod(w, 'modlaboratoire')!;
    const [tx, ty] = [b.tx, b.ty];
    research(w, lab.id, 'portailatk1');
    step(w, 5);
    b.hp = 0;
    step(w, 2);
    const left = lab.trainLeft;
    step(w, 20);
    expect([lab.queue, lab.trainLeft]).toEqual([['portailatk1'], left]);
    expect(w.lacks(0, 'portailarmor1', undefined, lab)).toContain('Laboratoire');
    const again = w.site('portail', 0, tx, ty);
    (w as unknown as { hurry(e: Entity): void }).hurry(again);
    step(w, 2);
    expect(lab.trainLeft).toBeLessThan(left);
  });

  it('a level waiting in a fallen Portail\'s Laboratoire holds its line till taken out, and never brings it down (Adrien 20/12, Q27 B)', () => {
    const { w, b } = setup('portail');
    raise(w, b, 'laboratoire');
    const lab = mod(w, 'modlaboratoire')!;
    research(w, lab.id, 'portailatk1');
    b.hp = 0;
    step(w, 2);
    // Neither it nor the next level elsewhere while it waits; taken out, the line free again.
    expect([w.researchable(0, 'portailatk1'), w.researchable(0, 'portailatk2')]).toEqual([false, false]);
    w.step([{ player: 0, kind: 'cancel', ids: [lab.id], slot: 0 }]);
    expect([lab.queue, w.researchable(0, 'portailatk1')]).toEqual([[], true]);
    lab.queue.push('portailatk1');
    w.players[0].upgrades.portailatk = 2;
    // Ending once had: nothing given twice, all it cost paid back (backlog 385).
    const before = [w.players[0].minerals, w.players[0].energy];
    w.finish(lab, 'portailatk1');
    expect(w.level(0, 'portailatk')).toBe(2);
    const cost = (DEFS.portailatk1 as { cost: { minerals: number; energy: number } }).cost;
    expect([w.players[0].minerals - before[0], w.players[0].energy - before[1]]).toEqual([cost.minerals, cost.energy]);
  });

  it('a level whose one below is paused waits for it, never had for its price alone (Adrien 20/12, Q27 B; Fable)', () => {
    const { w, b } = setup('portail');
    raise(w, b, 'laboratoire');
    const lab = mod(w, 'modlaboratoire')!;
    const other = w.spawn('portail', 0, (b.tx + 10) * FP, b.ty * FP);
    raise(w, other, 'laboratoire');
    const lab2 = [...w.entities.values()].find((e) => e.type === 'modlaboratoire' && e.host === other.id)!;
    research(w, lab.id, 'portailatk1');
    research(w, lab2.id, 'portailatk2');
    expect([lab.queue, lab2.queue]).toEqual([['portailatk1'], ['portailatk2']]);
    const [tx, ty] = [b.tx, b.ty];
    b.hp = 0;
    step(w, w.trainTime(lab2, 'portailatk2') + 5);
    // The 2 waits at its last tick, the line not had.
    expect([lab2.queue, lab2.trainLeft, w.level(0, 'portailatk')]).toEqual([['portailatk2'], 1, 0]);
    // The 1 never queued behind the 2 that waits for it.
    research(w, lab2.id, 'portailatk1');
    expect(lab2.queue).toEqual(['portailatk2']);
    // The Portail raised again in its place: the 1 goes on, then the 2.
    const again = w.site('portail', 0, tx, ty);
    (w as unknown as { hurry(e: unknown): void }).hurry(again);
    expect(w.unplugged(lab)).toBe(false);
    step(w, lab.trainLeft + 3);
    expect([w.level(0, 'portailatk'), lab.queue, lab2.queue]).toEqual([2, [], []]);
  });

  it('a level waiting in a fallen Portail\'s Laboratoire, had meanwhile, gives nothing twice; no level skipped', () => {
    const { w, b } = setup('portail');
    raise(w, b, 'laboratoire');
    const lab = mod(w, 'modlaboratoire')!;
    research(w, lab.id, 'portailatk1');
    b.hp = 0;
    step(w, 2);
    // Its 1 waiting, then had (as by a level that ended before the fall): no level of the line elsewhere while it waits
    // (Adrien 20/12, Q27 B), never 3.
    w.players[0].upgrades.portailatk = 1;
    expect([w.researchable(0, 'portailatk2'), w.researchable(0, 'portailatk3')]).toEqual([false, false]);
    // Boost génétique had elsewhere, then the waiting one ends: the Créature's life is not raised again.
    const c = w.spawn('creature', 0, b.x + 8 * FP, b.y);
    w.players[0].upgrades.boostgenetique = 1;
    const hp = c.maxHp;
    w.finish(lab, 'boostgenetique');
    expect(c.maxHp).toBe(hp);
  });

  it('a module still rising is not in the group (« tous ses addons construits »)', () => {
    const { w, b } = setup('trone');
    raise(w, b, 'porte');
    research(w, b.id, 'relais');
    step(w, 2);
    const [porte, relais] = [mod(w, 'modporte')!, mod(w, 'modrelais')!];
    expect(relais.buildLeft).toBeGreaterThan(0);
    expect(w.moduleGroup(porte).map((e) => e.id).sort()).toEqual([b.id, porte.id].sort());
  });
});
