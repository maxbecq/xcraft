import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS } from '../data';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';
import type { Entity, World } from './world';

// Backlog 553 (the user 23/12): an order refused tells nothing of what stands in the fog.

const errors = (w: World) => w.events.filter((e) => e.kind === 'error' && e.player === 0).map((e) => e.text);
const look = (w: World) => { for (let i = 0; i < 4; i++) w.step([]); };
/** Free ground for `type`, by the simulation's own full check, under the test `ok`. */
const find = (w: World, type: string, ok: (tx: number, ty: number) => boolean, player = -1): [number, number] => {
  for (let ty = 6; ty < w.map.height - 10; ty++) for (let tx = 6; tx < w.map.width - 10; tx++) if (ok(tx, ty) && w.canPlace(type, tx, ty, player)) return [tx, ty];
  throw new Error('no spot');
};
const dark = (w: World, n: number, m = 3) => (tx: number, ty: number) => {
  for (let y = ty - m; y < ty + n + m; y++) for (let x = tx - m; x < tx + n + m; x++) if (w.vision[0].visible(x, y)) return false;
  return true;
};
const foe = (w: World, type: string, tx: number, ty: number) => {
  const b = w.spawn(type, 1, tx * FP, ty * FP);
  expect([b.tx, b.ty]).toEqual([tx, ty]);
  look(w);
  expect(w.sees(0, b)).toBe(false);
  return b;
};

describe('553: an order refused tells nothing of the fog', () => {
  const humans = () => {
    const w = createMatch(['humains', 'humains']);
    w.players[0].minerals = 10000;
    w.players[0].energy = 10000;
    look(w);
    return { w, serf: [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'serf')! };
  };
  const build = (w: World, ids: number[], type: string, tx: number, ty: number) => (w.step([{ player: 0, kind: 'build', ids, type, tx, ty }]), errors(w));

  it('a worker sent on a building never seen goes, and finds out on the spot, nothing paid; once seen, refused at once', () => {
    const { w } = humans();
    const [tx, ty] = find(w, 'grenier', (x, y) => x > 30 && x < 60 && y > 30 && y < 60 && dark(w, 3)(x, y));
    const enemy = foe(w, 'grenier', tx, ty);
    const serf = w.spawn('serf', 0, (tx - 12) * FP, ty * FP);
    look(w);
    expect(w.sees(0, enemy)).toBe(false);
    expect(build(w, [serf.id], 'grenier', tx, ty)).toEqual([]);
    expect(serf.order?.kind).toBe('build');
    const said: string[] = [];
    for (let i = 0; i < ticks(40) && serf.order; i++) (w.step([]), said.push(...errors(w)));
    expect(said).toEqual(['Emplacement invalide.']);
    expect([...w.entities.values()].filter((e) => e.owner === 0 && e.type === 'grenier')).toHaveLength(0);
    expect(w.sees(0, enemy)).toBe(true);
    expect(build(w, [serf.id], 'grenier', tx, ty)).toEqual(['Emplacement invalide.']);
    expect(serf.order).toBeNull();
  });

  it('nor does an extractor on a well taken out of sight, nor an energy wall; the cliffs are still told at once', () => {
    const { w, serf } = humans();
    const well = [...w.entities.values()].find((e) => e.type === 'puits' && dark(w, 3)(e.tx, e.ty))!;
    foe(w, 'mine', well.tx, well.ty);
    expect(build(w, [serf.id], 'mine', well.tx, well.ty)).toEqual([]);
    expect(serf.order?.kind).toBe('build');
    const [tx, ty] = find(w, 'grenier', dark(w, 3));
    w.forbid(1, [ty * w.map.width + tx], ticks(60));
    expect(build(w, [serf.id], 'grenier', tx, ty)).toEqual([]);
    expect(serf.order).toMatchObject({ kind: 'build', tx, ty });
    let cliff: [number, number] | undefined;
    for (let y = 6; !cliff && y < w.map.height - 10; y++) for (let x = 6; !cliff && x < w.map.width - 10; x++) if (dark(w, 3)(x, y) && w.grid.flatLevel(x, y) < 0) cliff = [x, y];
    expect(build(w, [serf.id], 'grenier', ...cliff!)).toHaveLength(1);
  });

  const isdaris = () => {
    const w = createMatch(['isdaris', 'humains']);
    w.players[0].minerals = 10000;
    w.players[0].energy = 10000;
    look(w);
    return { w, ob: [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'obelisque')! };
  };

  it('the Projection says the same on unseen ground, free or taken', () => {
    const { w } = isdaris();
    const [tx, ty] = find(w, 'obelisque', dark(w, 4));
    const free = build(w, [], 'obelisque', tx, ty);
    foe(w, 'conseil', tx, ty);
    expect(build(w, [], 'obelisque', tx, ty)).toEqual(free);
    expect(free).toEqual(['Il faut voir l’emplacement.']);
  });

  /** A spot of the Obélisque's zone the player does not see: its own sight cut down. */
  const inZone = (w: World, ob: Entity, type: string) => {
    for (const e of [...w.entities.values()]) if (e.owner === 0 && e !== ob) w.remove(e);
    ob.blind = 1e9;
    look(w);
    w.vision[0].begin();
    return find(w, type, (x, y) => dark(w, 2, 1)(x, y), 0);
  };

  it('so does the materialisation, in the zone', () => {
    const { w, ob } = isdaris();
    const [tx, ty] = inZone(w, ob, 'emetteur');
    const free = build(w, [ob.id], 'emetteur', tx, ty);
    foe(w, 'grenier', tx, ty);
    expect(build(w, [ob.id], 'emetteur', tx, ty)).toEqual(free);
    expect(free).toEqual(['Il faut voir l’emplacement.']);
  });

  it('the Redéploiement starts on a spot taken out of sight, and is called off at its end', () => {
    const { w, ob } = isdaris();
    const [tx, ty] = inZone(w, ob, 'emetteur');
    foe(w, 'grenier', tx, ty);
    for (const type of ['orbe', 'orbemob']) {
      const orbe = w.spawn(type, 0, ob.x, ob.y - 5 * FP);
      orbe.blind = 1e9;
      const from = [orbe.x, orbe.y];
      const before = w.players[0].minerals;
      w.vision[0].begin();
      w.step([{ player: 0, kind: 'ability', ids: [orbe.id], name: 'redeploiement', x: (tx + 1) * FP, y: (ty + 1) * FP }]);
      expect([type, errors(w), before - w.players[0].minerals]).toEqual([type, [], 50]);
      const said: string[] = [];
      // Its 50 minerals back (Adrien 23/12, Q87) with the word of it, not a tick before.
      for (let i = 0; i < ticks(18); i++) {
        w.players[0].minerals = before - 50;
        w.step([]);
        const now = errors(w);
        expect(w.players[0].minerals >= before).toBe(now.length > 0);
        said.push(...now);
      }
      expect(said).toEqual(['Redéploiement annulé : emplacement occupé.']);
      expect([orbe.x, orbe.y]).toEqual(from);
      w.remove(orbe);
    }
  });

  it('the Redéploiement gives its 50 minerals back when a building in sight took the spot meanwhile, not when the zone is gone (Q87)', () => {
    for (const type of ['orbe', 'orbemob'])
      for (const lost of ['spot', 'zone', 'both']) {
        const { w, ob } = isdaris();
        const orbe = w.spawn(type, 0, ob.x, ob.y - 5 * FP);
        look(w);
        const [tx, ty] = find(w, 'emetteur', (x, y) => w.vision[0].visible(x, y) && w.vision[0].visible(x + 1, y + 1) && Math.hypot(x * FP - orbe.x, y * FP - orbe.y) > 4 * FP, 0);
        const from = [orbe.x, orbe.y];
        w.step([{ player: 0, kind: 'ability', ids: [orbe.id], name: 'redeploiement', x: (tx + 1) * FP, y: (ty + 1) * FP }]);
        expect([type, lost, errors(w)]).toEqual([type, lost, []]);
        if (lost !== 'zone') expect(w.sees(0, w.spawn('grenier', 1, tx * FP, ty * FP))).toBe(true);
        if (lost !== 'spot') for (const e of [...w.entities.values()]) if (e.owner === 0 && e !== orbe && (e.def as BuildingDef).power) w.remove(e);
        const said: string[] = [];
        let back = 0;
        for (let i = 0; i < ticks(18); i++) {
          const had = w.players[0].minerals;
          w.step([]);
          back += Math.max(0, w.players[0].minerals - had);
          said.push(...errors(w));
        }
        expect([type, lost, said.filter((s) => s.startsWith('Redéploiement'))]).toEqual([type, lost, [`Redéploiement annulé : ${lost === 'spot' ? 'emplacement occupé' : 'zone de construction perdue'}.`]]);
        expect([type, lost, back]).toEqual([type, lost, lost === 'spot' ? 50 : 0]);
        expect([orbe.x, orbe.y]).toEqual(from);
      }
  });

  it("the Porte temporelle refused on another side's creep says so, nothing spent", () => {
    const w = createMatch(['isdaris', 'z']);
    Object.assign(w.players[0], { minerals: 1000, energy: 1000 });
    w.players[0].upgrades.couloir = 1;
    const pod = w.spawn('podsup', 1, 40 * FP, 60 * FP);
    const r = (DEFS.podsup as BuildingDef).power!;
    const o = Object.assign(w.spawn('espion', 0, (40 + r + 3) * FP, 60 * FP), { mana: 120 * FP });
    look(w);
    const mana = o.mana;
    const said: string[] = [];
    w.step([{ player: 0, kind: 'ability', ids: [o.id], name: 'couloir', x: (40 + r - 1) * FP, y: 60 * FP }]);
    said.push(...errors(w));
    for (let i = 0; i < ticks(5); i++) (w.step([]), said.push(...errors(w)));
    expect(said).toEqual(['Porte temporelle : creep d’un autre camp.']);
    expect([o.mana >= mana, w.players[0].minerals, pod.hp > 0]).toEqual([true, 1000, true]);
  });

  it('a point off the map is never open ground, whatever stands hidden on the tile of the same number', () => {
    const { w } = humans();
    const W = w.map.width;
    const y = [...Array(w.map.height - 4).keys()].find((t) => t > 2 && dark(w, 2, 1)(W - 2, t) && !w.map.chasm?.[t * W + W - 1])!;
    foe(w, 'grenier', W - (DEFS.grenier as BuildingDef).size, y);
    const free = w.asSeen(0);
    expect(w.grid.blocked[y * W + W - 1]).toBeGreaterThan(0);
    expect(free(-1, y + 1)).toBe(false);
  });
});
