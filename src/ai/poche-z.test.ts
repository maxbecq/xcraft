import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS } from '../data';
import { addonSlots } from '../sim/buildings';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Entity, World } from '../sim/world';
import { AI } from './ai';

/** The open tiles a walk leads to from (x, y), counted up to 150. */
const ground = (w: World, x: number, y: number): number => {
  const seen = new Set([`${x},${y}`]);
  const todo = [[x, y]];
  while (todo.length && seen.size < 150) {
    const [cx, cy] = todo.pop()!;
    for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
      if (seen.has(`${nx},${ny}`) || !w.grid.inside(nx, ny) || !w.grid.open(nx, ny)) continue;
      seen.add(`${nx},${ny}`);
      todo.push([nx, ny]);
    }
  }
  return Math.min(seen.size, 150);
};

/**
 * Backlog 555: the add-ons come out of a Pod where the sim puts them, never through the AI's pocket check; a Tourelle
 * or a Plate-forme shut the ground between two Pods, and the Z army trained there stood in it to the end of the game.
 */
describe('Z add-ons shut no pocket of ground', () => {
  for (const [corner, me] of [['top left', 0], ['bottom right', 1]] as const) {
    it(`a Pod whose own choice of place would close one takes another (${corner})`, () => {
      const w = createMatch(['z', 'z']);
      const hq = [...w.entities.values()].find((e) => e.owner === me && e.type === 'intelligence')!;
      const away = me ? -1 : 1;
      const [cx, cy] = [Math.floor(hq.x / FP) + 9 * away, Math.floor(hq.y / FP) + 9 * away];
      const pod = w.spawn('pod', me, cx * FP, cy * FP);
      for (let i = 0; i < 600; i++) w.step([]); // creep
      const [sx, sy] = w.addonSpot(pod, 'plateforme')!;
      const size = (DEFS.plateforme as BuildingDef).size;
      // A court of two by two on the far side of that place, its other sides walled: the place is its only way out.
      const horizontal = sy + size > pod.ty && sy < pod.ty + 2;
      const out = horizontal ? Math.sign(sx - pod.tx) : Math.sign(sy - pod.ty);
      const court = new Set<string>();
      const wall = new Set<string>();
      for (let d = 0; d < 3; d++) for (let a = -1; a <= size; a++) {
        const along = out > 0 ? size + d : -1 - d;
        const [x, y] = horizontal ? [sx + along, sy + a] : [sx + a, sy + along];
        (d < 2 && a >= 0 && a < size ? court : wall).add(`${x},${y}`);
      }
      for (const t of wall) {
        const [x, y] = t.split(',').map(Number);
        expect(w.grid.open(x, y), `bare ground at ${t}`).toBe(true);
        w.grid.blocked[y * w.grid.width + x]++;
      }
      w.grid.changes++;
      const [kx, ky] = [...court][0].split(',').map(Number);
      expect(w.addonSpot(pod, 'plateforme'), 'still what the sim takes by itself').toEqual([sx, sy]);
      expect(ground(w, kx, ky), 'open before').toBe(150);
      w.players[me].minerals = 3000;
      w.players[me].energy = 1000;
      const ai = new AI(w, me);
      const mine = () => [...w.entities.values()].filter((e) => e.host === pod.id);
      for (let i = 0; i < 400 && !mine().length; i++) w.step(ai.think().filter((c) => c.kind === 'train' && c.ids.includes(pod.id)));
      expect(mine().length, 'an add-on all the same').toBeGreaterThan(0);
      expect(ground(w, kx, ky), 'and the court still open').toBe(150);
    });
  }

  it('nor against a cliff: the ground beyond it is no way out', () => {
    // The Z base of a six-player game at 13:38: a Plate-forme at (5, 47) shut 35 tiles between it and the cliff.
    const w = createMatch(['humains', 'isdaris', 'z', 'dieux', 'humains', 'z'], [0, 1, 0, 1, 0, 1], 'sanctuaire-six');
    const base: [string, number, number][] = [['pod', 15, 53], ['plateforme', 15, 50], ['centresocles', 13, 42], ['plateforme', 12, 53], ['pod', 17, 41], ['pod', 13, 46], ['armement', 16, 46], ['plateforme', 17, 43], ['pod', 12, 50], ['plateforme', 9, 50], ['tourelle', 19, 41], ['tourelle', 12, 48], ['pod', 5, 50], ['centrerecherche', 1, 48], ['plateforme', 5, 52], ['pod', 6, 42], ['plateforme', 8, 42], ['pod', 5, 45]];
    for (const [type, tx, ty] of base) w.spawn(type, 2, tx * FP, ty * FP);
    const pod = [...w.entities.values()].find((e) => e.type === 'pod' && e.tx === 5 && e.ty === 50)!;
    const ai = new AI(w, 2) as unknown as { pockets(t: string, x: number, y: number, kept: Set<number>, cliffs?: boolean): boolean; addonPlace(p: unknown, t: string, kept: Set<number>): { at: [number, number] } | undefined };
    expect(w.addonSpot(pod, 'plateforme')).toEqual([5, 47]);
    expect(ai.pockets('plateforme', 5, 47, new Set(), true)).toBe(true);
    expect(ai.addonPlace(pod, 'plateforme', new Set())?.at).not.toEqual([5, 47]);
  });
});

describe('a Pod with no place for an add-on (review of 555)', () => {
  type Inner = { addonPlace(p: Entity, t: string, kept: Set<number>): { at: [number, number] } | undefined };

  it('two bare Pods without one: no third for want of a place; and each is looked over once a turn', () => {
    for (const [bare, wanted] of [[1, true], [2, false]] as const) {
      const w = createMatch(['z', 'humains']);
      const hq = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'intelligence')!;
      for (let i = 0; i < bare; i++) w.spawn('pod', 0, hq.x + 9 * FP, hq.y + (i * 7 - 3) * FP);
      for (let i = 0; i < 600; i++) w.step([]); // creep
      Object.assign(w.players[0], { minerals: 3000, energy: 1000 });
      const ai = new AI(w, 0);
      let asked: string[] = [];
      (ai as unknown as Inner).addonPlace = (p, t) => void asked.push(`${p.id}:${t}`);
      let pods = 0;
      for (let i = 0; i < 40; i++) {
        asked = [];
        // Its orders are not carried out: the same base at each turn.
        for (const c of ai.think()) if (c.kind === 'build' && c.type === 'pod') pods++;
        expect(new Set(asked).size).toBe(asked.length);
        w.step([]);
      }
      expect([bare, pods > 0]).toEqual([bare, wanted]);
    }
  });

  it('places as far from the middle as each other: opposite bases take opposite ones', () => {
    const w = createMatch(['z', 'z']);
    const [W, H] = [w.map.width, w.map.height];
    const size = (DEFS.pod as BuildingDef).size;
    const own = (DEFS.tourelle as BuildingDef).size;
    // On the diagonal, the two sides and the corner facing the middle kept, the two next corners are as near it as each other.
    let tried = 0;
    for (let t = 10; t < Math.min(W, H) / 2 - 12; t += 3) {
      const at: [number, number][] = [[t, t], [W - t - size, H - t - size]];
      if (!at.every(([x, y]) => w.canPlace('pod', x, y))) continue;
      const pods = at.map(([x, y], me) => w.spawn('pod', me, x * FP, y * FP));
      const got = pods.map((pod, me) => {
        const kept = new Set<number>();
        const slots = addonSlots(pod.tx, pod.ty, size, own);
        for (const [sx, sy] of (me ? [0, 1, 3] : [4, 6, 7]).map((i) => slots[i])) for (let y = sy; y < sy + own; y++) for (let x = sx; x < sx + own; x++) kept.add(y * W + x);
        return (new AI(w, me) as unknown as Inner).addonPlace(pod, 'tourelle', kept)?.at;
      });
      for (const p of pods) w.remove(p);
      if (!got[0] || !got[1]) continue;
      tried++;
      expect(got[1]).toEqual([W - got[0][0] - own, H - got[0][1] - own]);
    }
    expect(tried).toBeGreaterThan(0);
  });
});
