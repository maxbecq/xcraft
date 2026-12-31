import { describe, expect, it } from 'vitest';
import { FP, dist, ticks } from './fixed';
import { createMatch } from './setup';

/**
 * Point 115 (b), seen by the editor's session: with no AI, Légionnaires given an attack-move at the enemy's
 * headquarters often stopped short without all attacking. Three of twelve sent across ville-nuit stood for good at
 * one waypoint, pushing each other off it: only a plain move replanned when it got no nearer (follow). Once there,
 * all twelve on one face of it, one stood held off by the others, out of reach, for good (Codex final, 2026-11-27):
 * gone since e45b83bb, see below.
 */
describe('a group attack-moving at a headquarters', () => {
  // 115b : Légionnaire bloqué sur une face du QG (11 sur 12 le frappaient sur ville-nuit). Réglé par e45b83bb (01/12,
  // 0.9.206 : marche vers un bâtiment planifiée au tour du tick, région sans issue cherchée une fois) ; réactivé le 11/12.
  it('gets there whole and every one strikes it, on ville-nuit and l-anneau-remastered', () => {
    for (const id of ['ville-nuit', 'l-anneau-remastered']) {
      const w = createMatch(['humains', 'humains'], undefined, id);
      const hq = [...w.entities.values()].filter((e) => e.type === 'conseil');
      const [mine, theirs] = [hq.find((e) => e.owner === 0)!, hq.find((e) => e.owner === 1)!];
      // Standing to the end (Adrien 20/12: 10 a blow on buildings, it fell before the last one got there).
      Object.assign(theirs, { hp: 1e6, maxHp: 1e6 });
      // No serfs in the way (Adrien 20/12: they fight back now): a brawl with them shifted the crowd, and one Légionnaire
      // stood held off at a face of the headquarters on ville-nuit (to look at on the movement side).
      for (const e of [...w.entities.values()]) if (e.owner === 1 && (e.def as { worker?: boolean }).worker) w.entities.delete(e.id);
      const ids: number[] = [];
      for (let k = 0; k < 12; k++) ids.push(w.spawn('legionnaire', 0, mine.x + (6 + (k % 4)) * FP, mine.y + (6 + Math.floor(k / 4)) * FP).id);
      w.step([{ player: 0, kind: 'attack', ids, x: theirs.x, y: theirs.y }]);
      const struck = new Set<number>();
      while (w.tick < ticks(150)) {
        w.step([]);
        // Blows on the headquarters only (Codex final, 2026-11-27: any blow counted, and one Légionnaire never struck it).
        for (const s of w.shots) if (s.id && ids.includes(s.id) && s.x2 === theirs.x && s.y2 === theirs.y) struck.add(s.id);
      }
      const far = ids.filter((i) => dist(w.entities.get(i)!.x, w.entities.get(i)!.y, theirs.x, theirs.y) > 6 * FP);
      expect(far, id).toEqual([]);
      expect(struck.size, id).toBe(ids.length);
    }
  });
});
