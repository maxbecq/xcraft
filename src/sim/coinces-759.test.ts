import { describe, expect, it } from 'vitest';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';
import type { Entity, World } from './world';

// Point 759 (control games of the 0.9.313): five units stood three minutes before a passage one tile wide, a worker two
// minutes against a god at rest. The longest anyone may stand: 10 s.
const MOST = ticks(10);

const empty = (map: string, camps: Parameters<typeof createMatch>[0]) => {
  const w = createMatch(camps, undefined, map);
  for (const e of [...w.entities.values()]) if (e.def.kind === 'unit') w.entities.delete(e.id);
  return w;
};

/** Steps till every order is done; how long the one held longest took to get a tile further, at the worst. */
const walk = (w: World, us: Entity[], most: number) => {
  const at = new Map<Entity, [number, number, number]>();
  let worst = 0;
  for (let t = 0; t < most && us.some((u) => u.order && !u.inside); t++) {
    w.step([]);
    for (const u of us) {
      const s = at.get(u);
      if (!s || !u.order || Math.hypot(u.x - s[0], u.y - s[1]) > FP) at.set(u, [u.x, u.y, t]);
      else worst = Math.max(worst, t - s[2]);
    }
  }
  return worst;
};

// A passage one tile wide, a drop on one side and a plateau on the other: [map, one end, the other end].
const PASSES: [string, [number, number], [number, number]][] = [
  ['sanctuaire', [68, 37], [62, 52]],
  ['sanctuaire-grand', [124, 89], [113, 97]],
];
const block = (w: World, types: string[], n: number, [x, y]: [number, number], turned = false) =>
  Array.from({ length: n }, (_, i) => {
    const [tx, ty] = w.grid.nearestOpen(x + (i % 3) - 1, y + Math.floor(i / 3) - 1, w.grid.level(x, y));
    const [px, py] = [tx * FP + FP / 2, ty * FP + FP / 2];
    return turned ? w.spawn(types[i % types.length], 0, w.map.width * FP - px, w.map.height * FP - py) : w.spawn(types[i % types.length], 0, px, py);
  });
const near = (us: Entity[], [x, y]: [number, number]) => us.filter((u) => Math.hypot(u.x / FP - x, u.y / FP - y) < 7).length;

describe('a passage one tile wide between a drop and a plateau', () => {
  for (const [map, p, q] of PASSES) {
    const camps: Parameters<typeof createMatch>[0] = map === 'sanctuaire' ? ['z', 'z'] : ['z', 'z', 'z', 'z'];
    it.each(['dronecombat', 'quadripode', 'ankylosaure'])(`${map}: a %s, then eight, walk through it either way`, (type) => {
      for (const [from, to] of [[p, q], [q, p]]) {
        for (const n of [1, 8]) {
          const w = empty(map, camps);
          const us = block(w, [type], n, from);
          w.step([{ player: 0, kind: 'move', ids: us.map((u) => u.id), x: to[0] * FP, y: to[1] * FP }]);
          expect(walk(w, us, ticks(60))).toBeLessThan(MOST);
          expect(near(us, to)).toBe(n);
        }
      }
    });

    it(`${map}: two groups that meet in it both get through`, () => {
      for (const types of [['quadripode'], ['dronecombat'], ['quadripode', 'hexapode', 'dronecombat']]) {
        for (const n of [1, 4, 8]) {
          const w = empty(map, camps);
          const [a, b] = [block(w, types, n, p), block(w, types, n, q)];
          w.step([
            { player: 0, kind: 'move', ids: a.map((u) => u.id), x: q[0] * FP, y: q[1] * FP },
            { player: 0, kind: 'move', ids: b.map((u) => u.id), x: p[0] * FP, y: p[1] * FP },
          ]);
          // (sixteen: the last wait their turn a little longer)
          expect(walk(w, [...a, ...b], ticks(90)), `${types} ${n}`).toBeLessThan(n === 8 ? ticks(15) : MOST);
          expect(near(a, q) + near(b, p), `${types} ${n}`).toBe(2 * n);
        }
      }
    });
  }

  it('Sanctuaire: the one giving way shut in behind (an ally told to hold, a building), the other never goes through it', () => {
    for (const shut of ['quadripode', 'intelligence'])
      for (const elder of [0, 1]) {
        const w = empty('sanctuaire', ['z', 'z']);
        const at = [[65.05, 45], [65.05, 46.6]].map(([x, y]) => [Math.round(x * FP), Math.round(y * FP)]);
        const us: Entity[] = [];
        for (const i of [elder, 1 - elder]) us[i] = w.spawn('quadripode', 0, at[i][0], at[i][1]);
        if (shut === 'quadripode') w.spawn(shut, 0, Math.round(65.05 * FP), 49 * FP).stand = true;
        else w.spawn(shut, 0, 63 * FP, 48 * FP);
        w.step([{ player: 0, kind: 'move', ids: [us[0].id], x: 62 * FP, y: 52 * FP }, { player: 0, kind: 'move', ids: [us[1].id], x: 68 * FP, y: 37 * FP }]);
        let least = Infinity;
        for (let i = 0; i < ticks(40); i++) {
          w.step([]);
          least = Math.min(least, Math.hypot(us[0].x - us[1].x, us[0].y - us[1].y));
        }
        expect(least, `${shut} ${elder}`).toBeGreaterThan(0.75 * 2 * us[0].radius);
        // The one that could not back out goes first in the end.
        expect(near([us[1]], [68, 37]), `${shut} ${elder}`).toBe(1);
      }
  });

  it('Sanctuaire: the same meeting in the passage across the map ends turned round', () => {
    const run = (turned: boolean) => {
      const w = empty('sanctuaire', ['z', 'z']);
      const [, p, q] = PASSES[0];
      const [a, b] = [block(w, ['quadripode'], 4, p, turned), block(w, ['quadripode'], 4, q, turned)];
      const [W, H] = [w.map.width * FP, w.map.height * FP];
      const to = ([x, y]: [number, number]) => (turned ? { x: W - x * FP, y: H - y * FP } : { x: x * FP, y: y * FP });
      w.step([{ player: 0, kind: 'move', ids: a.map((u) => u.id), ...to(q) }, { player: 0, kind: 'move', ids: b.map((u) => u.id), ...to(p) }]);
      walk(w, [...a, ...b], ticks(90));
      return [...a, ...b].map((u) => (turned ? [W - u.x, H - u.y] : [u.x, u.y]));
    };
    expect(run(true)).toEqual(run(false));
  });
});

it('Thermes: an Esprit sent into a Puits divin gets past Gaïa at rest at the foot of its ramp', () => {
  for (const [gx, gy, x, y] of [[19.25, 26, 18.35, 24.45], [19.01, 26.15, 18.35, 24.45], [20, 25.5, 19.5, 23.5], [19.5, 26, 19.5, 23.5]]) {
    const w = empty('thermes', ['dieux', 'z']);
    w.spawn('gaia', 0, Math.round(gx * FP), Math.round(gy * FP));
    const well = w.spawn('puitsdivin', 0, 14 * FP, 42 * FP);
    const e = w.spawn('esprit', 0, Math.round(x * FP), Math.round(y * FP));
    w.setOrder(e, { kind: 'enter', target: well.id });
    expect(walk(w, [e], ticks(60)), `Gaïa at ${gx},${gy}`).toBeLessThan(MOST);
    expect(e.inside).toBe(well.id);
  }
});
