import { describe, expect, it } from 'vitest';
import { FP } from './fixed';
import { createMatch } from './setup';

/** A unit out of a building beside it: the same tile, turned, for the same building turned with the map (Origine, turned half round). */
describe('besideTile', () => {
  it('rend la case tournée pour le bâtiment tourné, même à égalité de distance', () => {
    const w = createMatch(['dieux', 'z'], undefined, 'origine-remastered');
    const S = w.map.width * FP;
    const n = w.map.width - 1;
    // The Assimilateur of mirror-game.test (tick 11806): its two tiles nearest the map's middle at the same distance.
    // Placed by their top-left tile (48, 85), and that tile turned: (96 - 48 - 3, 96 - 85 - 3).
    const a = w.spawn('assimilateur', 1, 48 * FP, 85 * FP);
    const b = w.spawn('assimilateur', 1, (w.map.width - 48 - 3) * FP, (w.map.height - 85 - 3) * FP);
    expect([b.tx, b.ty]).toEqual([w.map.width - a.tx - 3, w.map.height - a.ty - 3]);
    const turn = ([x, y]: [number, number]): [number, number] => [n - x, n - y];
    // The middle; a point on the building's axis half a tile aside (two tiles even on distance and side); others.
    for (const [dx, dy] of [[0, 0], [FP / 2, 0], [0, FP / 2], [FP / 2, -6 * FP], [-7 * FP, 3 * FP]]) {
      const to = dx === 0 && dy === 0 ? { x: S / 2, y: S / 2 } : { x: a.x + dx, y: a.y + dy };
      expect(w.besideTile(b, { x: S - to.x, y: S - to.y }), `${dx},${dy}`).toEqual(turn(w.besideTile(a, to)));
    }
  });
});
