import { describe, expect, it } from 'vitest';
import { MODULES } from '../data';
import { FP, ticks } from '../sim/fixed';
import { MODULES_FULL } from '../sim/buildings';
import { createMatch } from '../sim/setup';
import type { Entity, World } from '../sim/world';
import { AI } from './ai';

// hud-card.ts listens for keys as it loads.
(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { Hud } = await import('../game/hud');
const { buttonsFor } = await import('../game/hud-card');

// Adrien 28/12 (backlog 708): « limiter le nombre de modules constructibles par bâtiment Isdaris (portail,
// psycho-assembleur, orbe de commandement, trône) à deux sur les trois possibles ».
const spawn = (w: World, type: string) => {
  // Where the AI would set it: its modules' places open.
  const hq = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'obelisque')!;
  const [tx, ty] = (new AI(w, 0) as unknown as { spot(t: string, home: Entity): [number, number] | null }).spot(type, hq)!;
  return w.spawn(type, 0, tx * FP, ty * FP);
};
const setup = (type: string) => {
  const w = createMatch(['isdaris', 'humains']);
  w.players[0].minerals = w.players[0].energy = 99999;
  return { w, b: spawn(w, type) };
};
const order = (w: World, ids: number[], type: string) => w.step([{ player: 0, kind: 'train', ids, type }]);
const raise = (w: World, b: Entity, ext: string) => {
  order(w, [b.id], ext);
  for (let i = 0; i < ticks(300) && !b.exts.includes(ext); i++) w.step([]);
  expect(b.exts).toContain(ext);
};
const modules = (w: World, b: Entity) => [...w.entities.values()].filter((m) => m.host === b.id && MODULES[b.type].some(([, t]) => t === m.type));
const button = (w: World, b: Entity[], type: string) =>
  buttonsFor(Object.assign(Object.create(Hud.prototype), { world: w, player: 0, input: { own: () => b }, activeType: null, buildMenu: false, placing: null, targeting: false, weaponMenu: null, issue: () => {}, selKey: 'k', subMenu: undefined })).find((x: { type?: string }) => x.type === type);

it('the four buildings with modules, three possible on each', () => {
  expect(Object.keys(MODULES).sort()).toEqual(['nanoassembleur', 'orbecommandement', 'portail', 'trone']);
  for (const m of Object.values(MODULES)) expect(m.length).toBe(3);
});

describe.each(Object.keys(MODULES))('%s: two modules at most', (type) => {
  const exts = MODULES[type].map(([x]) => x);

  it.each(exts)('the player: %s refused as the third, unpaid, told why, its button greyed', (third) => {
    const { w, b } = setup(type);
    expect(button(w, [b], third)?.reason).not.toBe(MODULES_FULL);
    for (const x of exts) if (x !== third) raise(w, b, x);
    const bank = [w.players[0].minerals, w.players[0].energy];
    order(w, [b.id], third);
    expect(w.events.map((e) => e.text)).toContain(MODULES_FULL);
    expect([w.players[0].minerals, w.players[0].energy]).toEqual(bank);
    expect(b.queue).toEqual([]);
    expect(modules(w, b).length).toBe(2);
    expect(button(w, [b], third)?.reason).toBe(MODULES_FULL);
  });

  it('those rising or queued count; one cancelled, or destroyed, gives its place back', () => {
    const { w, b } = setup(type);
    w.step(exts.map((x) => ({ player: 0, kind: 'train', ids: [b.id], type: x }) as const));
    expect(b.queue).toEqual(exts.slice(0, 2));
    expect(modules(w, b).length).toBe(2);
    w.step([{ player: 0, kind: 'cancel', ids: [b.id], slot: 1 }]);
    raise(w, b, exts[2]);
    for (let i = 0; i < ticks(300) && b.queue.length; i++) w.step([]);
    order(w, [b.id], exts[1]);
    expect(b.queue).toEqual([]);
    modules(w, b)[0].hp = 0;
    w.step([]);
    w.step([]);
    order(w, [b.id], exts[1]);
    expect(b.queue).toEqual([exts[1]]);
  });
});

it('two Portails selected, one with its two modules: the third goes on the other', () => {
  const { w, b } = setup('portail');
  const c = spawn(w, 'portail');
  raise(w, b, 'miniportail');
  raise(w, b, 'laboratoire');
  expect(button(w, [b, c], 'cuvegenetique')?.reason).toBeUndefined();
  order(w, [b.id, c.id], 'cuvegenetique');
  expect([b.queue, c.queue]).toEqual([[], ['cuvegenetique']]);
});

it('the AI, rich, with one of each: never a third module, its two of each raised, no module price kept for good', () => {
  const w = createMatch(['isdaris', 'humains']);
  const ai = new AI(w, 0);
  const hosts = Object.keys(MODULES).map((t) => spawn(w, t));
  w.tick = ticks(60 * 11);
  for (let t = 0; t < ticks(60 * 12); t++) {
    w.players[0].minerals = w.players[0].energy = 5000;
    for (const e of w.entities.values()) if (e.owner === 1) e.hp = e.maxHp; // the match goes on
    w.step(ai.think());
    if (t % 20 === 0) for (const b of w.entities.values()) if (b.owner === 0 && MODULES[b.type]) expect(modules(w, b).length, b.type).toBeLessThanOrEqual(2);
  }
  const of = (t: string) => [...hosts.find((b) => b.type === t)!.exts].sort();
  expect(of('portail')).toContain('laboratoire');
  expect(of('portail').length).toBe(2);
  expect(of('nanoassembleur')).toEqual(['balise', 'totem']);
  expect(of('orbecommandement')).toEqual(['autel', 'pyramide']);
  expect(of('trone')).toEqual(['concentrateur', 'relais']);
  // What went through a third module before: still researched and trained.
  expect(w.level(0, 'assembleuratk')).toBeGreaterThan(0);
  expect(w.level(0, 'portailatk')).toBeGreaterThan(0);
}, 120_000);
