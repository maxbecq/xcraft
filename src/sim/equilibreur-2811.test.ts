import { describe, expect, it } from 'vitest';
import { ABILITIES, type BuildingDef, DEFS, type UnitDef } from '../data';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';
import { cdOf, type World } from './world';

const run = (w: World, seconds: number) => {
  for (let i = 0; i < ticks(seconds); i++) w.step([]);
};

describe('équilibreur 28/11, Isdaris', () => {
  it('Créature: 12, normal (12 light, 9 armoured, 9 mechanical, 6 massive, 3 buildings)', () => {
    const a = (DEFS.creature as UnitDef).attack!;
    expect(a.damage).toBe(12);
    expect(a.vs!.slice(0, 5)).toEqual([12, 9, 9, 6, 3]);
  });

  it('Espion: 200 minerals, 100 energy', () => {
    expect((DEFS.espion as UnitDef).cost).toEqual({ minerals: 200, energy: 100 });
  });

  it("Trône: each power on its own cooldown; the Mur d'énergie free, 150 s", () => {
    const w = createMatch(['isdaris', 'humains']);
    const trone = w.spawn('trone', 0, 20 * FP, 30 * FP);
    trone.exts.push('concentrateur', 'porte');
    w.players[0].energy = 500;
    const at = { x: 29 * FP + FP / 2, y: 32 * FP + FP / 2 };
    w.step([{ player: 0, kind: 'ability', ids: [trone.id], name: 'murenergie', ...at }]);
    expect(w.walls).toHaveLength(1);
    expect(w.players[0].energy).toBe(500);
    expect(ABILITIES.murenergie.energy).toBe(0);
    // The wall waits its 150 s; the Porte de déphasage does not wait on it.
    expect(cdOf(trone, 'murenergie', w.tick)).toBeGreaterThan(ticks(149));
    expect(cdOf(trone, 'portedephasage', w.tick)).toBe(0);
    w.spawn('archer', 0, 40 * FP, 40 * FP);
    w.step([{ player: 0, kind: 'ability', ids: [trone.id], name: 'portedephasage', x: 40 * FP, y: 40 * FP }]);
    expect(w.phaseGroups).toHaveLength(1);
    expect(cdOf(trone, 'portedephasage', w.tick)).toBeGreaterThan(ticks(299));
    expect(cdOf(trone, 'canonorbital', w.tick)).toBe(0);
    // A second wall before its 150 s: refused; after them, raised.
    run(w, 20);
    w.step([{ player: 0, kind: 'ability', ids: [trone.id], name: 'murenergie', ...at }]);
    expect(w.walls).toHaveLength(0);
    run(w, 145); // équilibreur 05/12: the 150 s from the end of the wall's 15
    w.step([{ player: 0, kind: 'ability', ids: [trone.id], name: 'murenergie', ...at }]);
    expect(w.walls).toHaveLength(1);
    expect(w.players[0].energy).toBe(500);
  });

  it('Couloir temporel: both Espions picked, a click on the far one links them, from corner to corner of the map', () => {
    const w = createMatch(['isdaris', 'humains']);
    const a = Object.assign(w.spawn('espion', 0, 4 * FP, 4 * FP), { mana: 1 << 30 });
    const b = Object.assign(w.spawn('espion', 0, 90 * FP, 90 * FP), { mana: 1 << 30 });
    // A click on its drawing names it (Codex 29/11), wherever the ground under it lies.
    w.step([{ player: 0, kind: 'ability', ids: [a.id, b.id], name: 'couloir', target: b.id }]);
    run(w, 0.5);
    expect(w.tunnelOf(a)).toBeDefined();
    expect(w.tunnelOf(b)).toBe(w.tunnelOf(a));
    // It did not fly there: cast from where it stood.
    expect(a.x).toBe(4 * FP);
  });

  it('Disque tournoyant: no research left anywhere, the Chasseur discobole has it from the start', () => {
    expect(DEFS.disque).toBeUndefined();
    expect(ABILITIES.disquetournoyant.research).toBeUndefined();
    for (const d of Object.values(DEFS)) expect((d as BuildingDef).researches ?? []).not.toContain('disque');
    expect((DEFS.discobole as UnitDef).passives).toContain('disquetournoyant');
  });
});
