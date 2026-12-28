import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS, type Faction, FACTIONS, MODULES } from '../data';
import { turnFootprint } from '../map';
import { MAPS, mirrored } from '../maps';
import { createMatch } from '../sim/setup';
import { AI } from './ai';

/**
 * Where the AI puts a building round its base: the base in the opposite corner, of the same faction, gets the mirror
 * of the spot, and every spot lies on the base's own plateau. Before, an even-sized building stood one tile off
 * between the corners, and once the plateau was full a spot on the low ground outside the base passed.
 */
describe('AI building spots', () => {
  for (const faction of ['humains', 'isdaris', 'z', 'dieux'] as Faction[]) {
    it(`mirror between the corners, on the base's plateau, for ${faction}`, () => {
      for (const map of Object.keys(MAPS)) {
        const w = createMatch([faction, faction], undefined, map);
        const W = w.map.width;
        const hq = [0, 1].map((p) => [...w.entities.values()].find((e) => e.owner === p && e.type === FACTIONS[faction].hq)!);
        const level = w.grid.level(Math.floor(hq[0].x / 1024), Math.floor(hq[0].y / 1024));
        for (const type of FACTIONS[faction].buildable) {
          const def = DEFS[type] as BuildingDef;
          if (type === FACTIONS[faction].hq || def.energyRate || def.morphOnly || def.addon) continue;
          const [a, b] = [0, 1].map((p) => (new AI(w, p) as unknown as { spot: (t: string, h: unknown) => [number, number] | null }).spot(type, hq[p]));
          // A building with modules (MODULES): their places stand at a fixed side, not mirrored, so its spot may not be.
          if (!MODULES[type]) expect([map, type, b], 'mirrored').toEqual([map, type, a && turnFootprint(W, a[0], a[1], def.size, 2, mirrored(MAPS[map]))]);
          // Its modules' places are free on its level, or its extensions never rise (moduleRoom).
          for (const [p, s] of [[0, a], [1, b]] as const) {
            // On an empty base it finds one (a null spot passed the loop below unseen).
            if (MODULES[type]) expect([map, type, p, s !== null]).toEqual([map, type, p, true]);
            for (const [ext] of (s && MODULES[type]) || []) expect([map, type, p, ext, w.moduleRoom({ tx: s![0], ty: s![1] } as never, ext)]).toEqual([map, type, p, ext, true]);
          }
          // An outpost goes to an expansion site, off the base by design.
          if (a && type !== FACTIONS[faction].outpost) for (let y = a[1]; y < a[1] + def.size; y++) for (let x = a[0]; x < a[0] + def.size; x++) expect([map, type, x, y, w.grid.level(x, y)]).toEqual([map, type, x, y, level]);
        }
      }
    });
  }
});

/**
 * Review of point 321: a base filled the AI's way, the Orbe de commandement and the Trône still get a spot whenever the
 * building alone fits, the one with the most module places open (their extensions rise where there is room).
 */
describe('AI spots for the hosts of the grid (point 321)', () => {
  for (const map of ['ville-nuit', 'sanctuaire-six']) {
    it(`a full base on ${map}: the modules never take the spot away`, () => {
      const w = createMatch(['isdaris', 'isdaris'], undefined, map);
      const hq = [...w.entities.values()].find((e) => e.owner === 0 && e.type === FACTIONS.isdaris.hq)!;
      const ai = new AI(w, 0) as unknown as { spot: (t: string, h: unknown) => [number, number] | null; pockets: (t: string, x: number, y: number, kept: unknown) => boolean };
      // Fill the plateau with the faction's other buildings in turn, as many as the AI's own spots take.
      const kinds = ['emetteur', 'reservepsy', 'recepteur', 'obelisque', 'nanoassembleur', 'emetteur', 'recepteur'];
      for (let n = 0, misses = 0; n < 80 && misses < kinds.length; n++) {
        const t = kinds[n % kinds.length];
        const s = ai.spot(t, hq);
        misses = s ? 0 : misses + 1;
        if (!s) continue;
        w.site(t, 0, s[0], s[1]);
        for (const type of ['orbecommandement', 'trone']) {
          const bare = MODULES[type];
          delete MODULES[type];
          const alone = ai.spot(type, hq);
          const shut = !!alone && !ai.pockets(type, alone[0], alone[1], w.reservedTiles());
          MODULES[type] = bare;
          // One refusal let through, the pockets' rule (AI.pockets, ai.ts): the spot the building alone would take closes a
          // pocket of ground once its modules' places count as built, and not without them. Ville de nuit's plateau, 27
          // buildings on it: the Trône's last spot, its three module places open, is refused for that alone.
          const pocket = shut && ai.pockets(type, alone![0], alone![1], w.reservedTiles());
          const found = ai.spot(type, hq) !== null; // with another spot left, it still takes one
          expect([map, n, type, found]).toEqual([map, n, type, alone !== null && (found || !pocket)]);
        }
      }
    });
  }

  it('no spot with every module place open: the one with the most, not none', () => {
    const w = createMatch(['isdaris', 'isdaris'], undefined, 'ville-nuit');
    const hq = [...w.entities.values()].find((e) => e.owner === 0 && e.type === FACTIONS.isdaris.hq)!;
    const ai = new AI(w, 0) as unknown as { spot: (t: string, h: unknown) => [number, number] | null; moduleSpots: (t: string, x: number, y: number) => number };
    const full = ai.spot('trone', hq);
    // Every spot one place short, the one at (full) two short: the first of the others wins.
    ai.moduleSpots = (_t, x, y) => (full && x === full[0] && y === full[1] ? 1 : 2);
    const s = ai.spot('trone', hq);
    expect(s).not.toBeNull();
    expect(s).not.toEqual(full);
  });

  it('the Trône where the AI puts it: room for its three modules, on its own corners (backlog 702)', () => {
    for (const map of ['ville-nuit', 'sanctuaire-six']) {
      const w = createMatch(['isdaris', 'isdaris'], undefined, map);
      const hq = [...w.entities.values()].find((e) => e.owner === 0 && e.type === FACTIONS.isdaris.hq)!;
      const ai = new AI(w, 0) as unknown as { spot: (t: string, h: unknown) => [number, number] | null };
      const at = ai.spot('trone', hq)!;
      const b = w.site('trone', 0, at[0], at[1]);
      expect([map, ...MODULES.trone.map(([ext]) => w.moduleRoom(b, ext))]).toEqual([map, true, true, true]);
    }
  });
});
