import { SLOW_OFF } from '../slow-tests';
import { describe, expect, it } from 'vitest';
import type { Faction } from '../data';
import { dist, FP } from '../sim/fixed';
import { Grid } from '../sim/grid';
import { createMatch } from '../sim/setup';
import type { Entity, World } from '../sim/world';
import { AI } from './ai';

// Review of 01/12: an AI with no finished base asked its road test (a path search) of every field on the map, for each
// idle worker: 470 path searches and 420 ms in one tick on Origine. The fields are now tried nearest first.

type Private = { closestField(s: Entity, bases: Entity[], ok: (e: Entity) => boolean): Entity | undefined; isBase(e: Entity): boolean };

/** closestField as it was (0.9.206): `ok` asked of every field, then the pick. */
function before(w: World, s: Entity, bases: Entity[], ok: (e: Entity) => boolean, byBase: (e: Entity) => boolean): Entity | undefined {
  if (!bases.length) {
    let best: Entity | undefined;
    let bestD = Infinity;
    for (const e of w.entities.values()) {
      if (!(e.type === 'minerai' && ok(e))) continue;
      const d = dist(s.x, s.y, e.x, e.y);
      if (d < bestD) [best, bestD] = [e, d];
    }
    return best;
  }
  const g = w.grid;
  const near = [...w.entities.values()]
    .filter((e) => e.type === 'minerai' && e.amount > 0 && byBase(e) && ok(e))
    .sort((a, b) => dist(s.x, s.y, a.x, a.y) - dist(s.x, s.y, b.x, b.y) || a.id - b.id)
    .slice(0, 6);
  if (near.length < 2) return near[0];
  const [sx, sy] = g.nearestOpen(Math.floor(s.x / FP), Math.floor(s.y / FP), -1, [(g.width - 1) / 2, (g.height - 1) / 2]);
  let best = near[0];
  let bestD = Infinity;
  for (const e of near) {
    const [fx, fy] = g.nearestOpen(Math.floor(e.x / FP), Math.floor(e.y / FP), -1, [sx, sy]);
    const path = sx === fx && sy === fy ? [] : g.findPath(sx, sy, fx, fy);
    const d = sx === fx && sy === fy ? 0 : path.length && path[path.length - 1] === fy * g.width + fx ? path.length : Infinity;
    if (d < bestD) [best, bestD] = [e, d];
  }
  return best;
}

const play = (camps: Faction[], map: string, until: number) => {
  const w = createMatch(camps, undefined, map);
  const ais = w.players.map((p) => new AI(w, p.id, undefined, 'normal', { seed: 1 }));
  while (w.tick < until) w.step(ais.flatMap((a) => a.think()));
  return { w, ais };
};

describe('AI, field for a worker (review 01/12)', () => {
  it('picks the same field as before, with and without a finished base', () => {
    const { w, ais } = play(['humains', 'isdaris', 'z', 'dieux'], 'carrefour-remastered', 6000);
    let checked = 0;
    for (const ai of ais) {
      const p = ai as unknown as Private;
      const bases = [...w.entities.values()].filter((e) => e.owner === ai.player && e.def.kind === 'building' && p.isBase(e) && e.buildLeft === 0);
      const byBase = (e: Entity) => bases.some((b) => dist(b.x, b.y, e.x, e.y) < 12 * FP);
      const workers = [...w.entities.values()].filter((e) => e.owner === ai.player && e.def.kind === 'unit').slice(0, 8);
      // Filters of every kind: none, half the fields, most of them, all but the farthest few.
      const oks: ((e: Entity) => boolean)[] = [() => true, (e) => e.id % 2 === 0, (e) => e.id % 7 !== 3, (e) => e.x % 3 === 0, () => false];
      for (const s of workers)
        for (const ok of oks)
          for (const b of [[], bases]) {
            expect(p.closestField(s, b, ok)?.id).toBe(before(w, s, b, ok, byBase)?.id);
            checked++;
          }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it.skipIf(SLOW_OFF)('costs a few path searches, not hundreds, for an AI with no finished base (Origine, tick 16991)', () => {
    const { w, ais } = play(['z', 'dieux', 'humains', 'isdaris'], 'origine-remastered', 16990);
    const g = Grid.prototype as unknown as { findPath: (...a: number[]) => number[] };
    const find = g.findPath;
    let searches = 0;
    g.findPath = function (this: Grid, ...a: number[]) {
      searches++;
      return find.apply(this, a);
    };
    try {
      // 0.9.206: 469 searches and 420 ms in the Dieux AI's think at this tick.
      for (const ai of ais) {
        searches = 0;
        ai.think();
        expect(searches, `player ${ai.player}`).toBeLessThan(100);
      }
    } finally {
      g.findPath = find;
    }
    expect(w.tick).toBe(16990);
  }, 120_000);
});
