import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS, depthOf, MODULES } from '../data';
import { whyNot } from '../game/ergo';
import { FP } from './fixed';
import { createMatch } from './setup';
import type { Entity, World } from './world';

// Point 321 (équilibreur 12/12): the Orbe de commandement's, the Trône's and the Portail's extensions as modules at fixed
// places round them, on the tiles they are drawn on (data.ts, MODULES).
// `round`: so many tiles of open ground all round it too.
const setup = (type = 'orbecommandement', round = 0) => {
  const w = createMatch(['isdaris', 'humains']);
  w.players[0].minerals = w.players[0].energy = 99999;
  // A spot whose module places are all open ground on its level (the map has rocks and cliffs about).
  const g = w.grid;
  const size = (DEFS[type] as BuildingDef).size;
  const clear = (tx: number, ty: number) => {
    for (let y = ty - round; y < ty + size + round; y++) for (let x = tx - round; x < tx + size + round; x++) if (!g.open(x, y) || g.flatLevel(x, y) !== g.flatLevel(tx, ty)) return false;
    return true;
  };
  const fits = (tx: number, ty: number) =>
    (!round || clear(tx, ty)) &&
    w.canPlace(type, tx, ty) &&
    MODULES[type].every(([, m, [dx, dy]]) => {
      const def = DEFS[m] as BuildingDef;
      for (let y = ty + dy; y < ty + dy + depthOf(def); y++) for (let x = tx + dx; x < tx + dx + def.size; x++) if (!g.open(x, y) || g.flatLevel(x, y) !== g.flatLevel(tx, ty) || !def.moduleOf) return false;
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

describe('the Orbe de commandement and the Trône: extensions on the grid (point 321)', () => {
  it.each([
    // The Orbe's as the Portail's, on its hexagonal platforms (backlog 698, the user 29/12).
    ['orbecommandement', 'observatoire', 'modobservatoire', 1, -1, 600],
    ['orbecommandement', 'pyramide', 'modpyramide', -1, 1, 800],
    ['orbecommandement', 'autel', 'modautel', 3, 1, 800],
    ['trone', 'concentrateur', 'modconcentrateur', 3, 0, 700],
    ['trone', 'porte', 'modporte', 0, 3, 700],
    ['trone', 'relais', 'modrelais', 3, 3, 700],
    // The Portail's, on its hexagonal platforms (backlog 459, the user 22/12).
    ['portail', 'miniportail', 'modminiportail', 3, 1, 800],
    ['portail', 'cuvegenetique', 'modcuvegenetique', -1, 1, 600],
    ['portail', 'laboratoire', 'modlaboratoire', 1, -1, 800],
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
    // (An Émetteur, 2 by 2, over a place of 1 tile may not fit beforehand: the ground about there, a cliff's foot, minerals.)
    expect(free.some(Boolean)).toBe(true);
    const site = w.site(type, 0, tx, ty);
    expect(site.buildLeft).toBeGreaterThan(0);
    for (const [, , [dx, dy]] of MODULES[type]) expect(w.canPlace('emetteur', tx + dx, ty + dy)).toBe(false);
  });

  it('a module place taken refuses the extension, with a message', () => {
    const { w, b } = setup('trone');
    w.spawn('emetteur', 1, (b.tx + 3) * FP, (b.ty + 3) * FP);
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

  it('a level 2 refused while its level 1 is researched or paused, so a level 1 taken out leaves no level 2 paid alone (the user 20/12)', () => {
    const { w, b } = setup('portail');
    raise(w, b, 'laboratoire');
    const lab = mod(w, 'modlaboratoire')!;
    const other = w.spawn('portail', 0, (b.tx + 10) * FP, b.ty * FP);
    raise(w, other, 'laboratoire');
    const lab2 = [...w.entities.values()].find((e) => e.type === 'modlaboratoire' && e.host === other.id)!;
    research(w, lab.id, 'portailatk1');
    research(w, lab2.id, 'portailatk2');
    expect([lab.queue, lab2.queue]).toEqual([['portailatk1'], []]);
    b.hp = 0;
    step(w, 2);
    research(w, lab2.id, 'portailatk2');
    expect(lab2.queue).toEqual([]);
    // Level 1 taken out, paid back: the line starts over from level 1, level 2 still out of reach.
    const before = w.players[0].minerals;
    w.step([{ player: 0, kind: 'cancel', ids: [lab.id], slot: 0 }]);
    expect(w.players[0].minerals - before).toBe((DEFS.portailatk1 as { cost: { minerals: number } }).cost.minerals);
    expect([w.researchable(0, 'portailatk1'), w.researchable(0, 'portailatk2'), w.level(0, 'portailatk')]).toEqual([true, false, 0]);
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

  it.each([
    ['portail', ['miniportail', 'cuvegenetique'], 'phalangiste'],
    ['nanoassembleur', ['balise', 'assembleur'], 'discobole'], // backlog 698: 6 tiles kept before
    ['orbecommandement', ['autel', 'pyramide'], 'phalangiste'], // backlog 698: 12 tiles kept before
  ] as const)('the %s and the places of its three modules: 14 tiles, no more shut to walkers (backlog 459), two raised at most (708)', (host, exts, unit) => {
    const { w, b } = setup(host);
    const before = w.grid.blocked.slice();
    for (const ext of exts) raise(w, b, ext);
    const shut: string[] = [];
    for (let y = b.ty - 3; y < b.ty + 6; y++) for (let x = b.tx - 3; x < b.tx + 6; x++) if (w.grid.blocked[y * w.grid.width + x] > before[y * w.grid.width + x]) shut.push(`${x - b.tx},${y - b.ty}`);
    expect(shut.sort()).toEqual(['-1,1', '-1,2', '3,1', '3,2'].sort());
    expect(w.reservedTiles().size + (b.def as BuildingDef).size ** 2).toBe(14);
    // The tiles kept for them, the same.
    expect(w.reservedTiles().size).toBe(5);
    // Its units come out on open ground beside it, whichever side they are called to, and walk off.
    for (const [dx, dy] of [[-9, 1], [9, 1], [1, -9], [1, 9]]) {
      b.rally = { x: b.x + dx * FP, y: b.y + dy * FP };
      const u = w.spawnBeside(unit, b);
      const [x, y] = [Math.floor(u.x / FP), Math.floor(u.y / FP)];
      expect(w.grid.open(x, y)).toBe(true);
      expect(Math.max(Math.abs(x - b.tx - 1), Math.abs(y - b.ty - 1))).toBe(2);
    }
  });

  it.each([
    ['portail', 'miniportail', 'modminiportail'],
    ['nanoassembleur', 'balise', 'modbalise'],
    ['orbecommandement', 'autel', 'modautel'],
  ] as const)('%s, a module 1 tile by 2: walked round, reached and struck by its own footprint (backlog 459, 698)', (host, ext, type) => {
    const { w, b } = setup(host);
    raise(w, b, ext);
    const m = mod(w, type)!;
    expect([m.x - m.tx * FP, m.y - m.ty * FP, m.radius]).toEqual([FP / 2, FP, 0.75 * FP]);
    // Edge to edge: from the east and from the south, half a tile off either side.
    const u = w.spawn('legionnaire', 1, m.x + FP + FP / 2, m.y);
    expect(w.gap(u, m)).toBe(FP - u.radius);
    [u.x, u.y] = [m.x, m.y + 2 * FP];
    expect(w.gap(u, m)).toBe(FP - u.radius);
    // Sent at it from afar, it comes up to it and strikes.
    [u.x, u.y] = [m.x + 5 * FP, m.y + FP / 2];
    [u.px, u.py] = [u.x, u.y];
    const life = () => m.hp + m.shield;
    const full = life();
    w.step([{ player: 1, kind: 'attack', ids: [u.id], x: m.x, y: m.y, target: m.id }]);
    step(w, 300);
    expect(life()).toBeLessThan(full);
    expect(w.grid.open(Math.floor(u.x / FP), Math.floor(u.y / FP))).toBe(true);
  });

  it.each([
    ['portail', ['cuvegenetique', 'laboratoire']],
    ['nanoassembleur', ['assembleur', 'totem']],
    ['orbecommandement', ['observatoire', 'pyramide']],
  ] as const)('the %s rebuilt in its place takes back its modules of 1 tile and 1 by 2 (backlog 459, 698)', (host, exts) => {
    const { w, b } = setup(host);
    for (const ext of exts) raise(w, b, ext);
    const [tx, ty] = [b.tx, b.ty];
    b.hp = 0;
    step(w, 2);
    expect(w.canPlace(host, tx, ty, 0)).toBe(true);
    const again = w.site(host, 0, tx, ty);
    (w as unknown as { hurry(e: Entity): void }).hurry(again);
    expect([...again.exts].sort()).toEqual([...exts]);
  });

  // Backlog 702 (Adrien 28/12, Q123 A): each module blocks the corner tile it is drawn on, the Trône no longer does.
  const CORNERS = [[0, 3], [3, 0], [3, 3]];
  const state = (w: World, tx: number, ty: number) => {
    const shut: string[] = [];
    for (let y = -1; y <= 4; y++) for (let x = -1; x <= 4; x++) if (!w.grid.open(tx + x, ty + y)) shut.push(`${x},${y}`);
    return shut;
  };
  const square = (without: number[][]) => {
    const out: string[] = [];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (!without.some(([a, b]) => a === x && b === y)) out.push(`${x},${y}`);
    return out;
  };

  it('the Trône leaves its three corners open, rising or raised, kept for its modules; each module shuts its own', () => {
    const { w, b } = setup('trone', 5);
    const kept = [...w.reservedTiles()].map((i) => [(i % w.map.width) - b.tx, Math.floor(i / w.map.width) - b.ty]);
    expect(kept.sort((a, c) => a[0] - c[0] || a[1] - c[1])).toEqual(CORNERS);
    expect(state(w, b.tx, b.ty)).toEqual(square(CORNERS));
    const site = w.site('trone', 0, b.tx + 10, b.ty);
    expect(site.buildLeft).toBeGreaterThan(0);
    expect(state(w, site.tx, site.ty)).toEqual(square(CORNERS));
    // Nothing else goes there, one tile wide or more (provisional: kept for the modules).
    for (const [x, y] of CORNERS) for (const t of ['tourelle', 'fortin']) expect(w.canPlace(t, b.tx + x, b.ty + y)).toBe(false);
    // The Relais: shut as soon as its site rises, open again once it falls.
    research(w, b.id, 'relais');
    expect(mod(w, 'modrelais')!.buildLeft).toBeGreaterThan(0);
    expect(state(w, b.tx, b.ty)).toEqual(square([[0, 3], [3, 0]]));
    step(w, w.trainTime(b, 'relais') + 2);
    const m = mod(w, 'modrelais')!;
    expect(m.buildLeft).toBe(0);
    m.hp = 0;
    step(w, 2);
    expect(state(w, b.tx, b.ty)).toEqual(square(CORNERS));
    // Taken out of the queue while rising: open too.
    research(w, b.id, 'porte');
    expect(state(w, b.tx, b.ty)).toEqual(square([[3, 0], [3, 3]]));
    w.step([{ player: 0, kind: 'cancel', ids: [b.id], slot: 0 }]);
    expect(state(w, b.tx, b.ty)).toEqual(square(CORNERS));
  });

  it('a unit walks onto a free corner of the Trône, and off it when the module rises', () => {
    const { w, b } = setup('trone', 5);
    const u = w.spawn('legionnaire', 0, b.x + 5 * FP, b.y + 5 * FP);
    const spot = [b.tx * FP + 3.5 * FP, b.ty * FP + 3.5 * FP];
    w.step([{ player: 0, kind: 'move', ids: [u.id], x: spot[0], y: spot[1] }]);
    step(w, 200);
    expect([Math.floor(u.x / FP) - b.tx, Math.floor(u.y / FP) - b.ty]).toEqual([3, 3]);
    research(w, b.id, 'relais');
    step(w, 40);
    expect(mod(w, 'modrelais')).toBeDefined();
    expect(w.grid.open(Math.floor(u.x / FP), Math.floor(u.y / FP))).toBe(true);
  });

  it('a module in its corner is reached and struck from outside', () => {
    const { w, b } = setup('trone', 5);
    raise(w, b, 'relais');
    const m = mod(w, 'modrelais')!;
    const u = w.spawn('legionnaire', 1, m.x + 4 * FP, m.y + 4 * FP);
    step(w, 5); // seen by its side: an order on what it does not see is a walk there
    const full = m.hp + m.shield;
    w.step([{ player: 1, kind: 'attack', ids: [u.id], x: m.x, y: m.y, target: m.id }]);
    step(w, 300);
    expect(m.hp + m.shield).toBeLessThan(full);
  });

  it('the Trône fallen: its square open but for its modules; raised again there, by its owner alone, it takes them back', () => {
    const { w, b } = setup('trone', 5);
    for (const ext of ['relais', 'porte']) raise(w, b, ext); // two modules at most (Adrien 28/12): the Concentrateur's corner stays open
    expect(state(w, b.tx, b.ty)).toEqual(square([[3, 0]]));
    const [tx, ty] = [b.tx, b.ty];
    b.hp = 0;
    step(w, 2);
    expect(state(w, tx, ty)).toEqual(['0,3', '3,3']);
    const zone = w.spawn('obelisque', 0, (tx - 5) * FP, ty * FP); // back in a field
    expect(w.powered(0, (tx + 2) * FP, (ty + 2) * FP)).toBe(true);
    expect([w.canPlace('trone', tx, ty, 0), w.canPlace('trone', tx + 1, ty, 0), w.canPlace('orbecommandement', tx + 1, ty + 1, 0)]).toEqual([true, false, false]);
    expect(w.hooksAt('trone', tx, ty, tx + 3, ty + 3, 1)).toBe(false);
    expect([whyNot(w, 'trone', tx, ty, 0), whyNot(w, 'trone', tx + 1, ty, 0)]).toEqual(['', 'Emplacement occupé']); // the screen says the same
    zone.hp = 0;
    const again = w.site('trone', 0, tx, ty);
    (w as unknown as { hurry(e: Entity): void }).hurry(again);
    expect([...again.exts].sort()).toEqual(['porte', 'relais']);
    expect(state(w, tx, ty)).toEqual(square([[3, 0]]));
  });
});
