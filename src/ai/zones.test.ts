import { describe, expect, it } from 'vitest';
import { dist, FP, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Entity, World } from '../sim/world';
import { AI } from './ai';

// Backlog 443 (Adrien, Discord 21/12): units caught in a damage zone or an enemy Tempête de sable step out of it
// instead of standing still inside, from the normal AI up.

function arena(level = 'normal'): { w: World; ai: AI; at: (type: string, owner: number, dx: number, dy: number) => Entity; cx: number; cy: number } {
  const w = createMatch(['humains', 'dieux']);
  for (const e of [...w.entities.values()]) if (e.owner >= 0 && e.def.kind === 'unit') w.entities.delete(e.id);
  const [cx, cy] = [(w.map.width * FP) / 2, (w.map.height * FP) / 2];
  const at = (type: string, owner: number, dx: number, dy: number) => w.spawn(type, owner, cx + dx * FP, cy + dy * FP);
  return { w, ai: new AI(w, 0, undefined, level), at, cx, cy };
}

function run(w: World, ai: AI, seconds: number): void {
  const end = w.tick + ticks(seconds);
  while (w.tick < end) w.step(ai.think());
}

/** Four Auxiliaires of the AI in a block, an enemy Nain held in their reach. */
function squad(at: ReturnType<typeof arena>['at']): Entity[] {
  const foe = at('nain', 1, 5, 0);
  foe.held = ticks(60);
  return [0, 1, 2, 3].map((i) => at('auxiliaire', 0, (i % 2) * 0.8, Math.floor(i / 2) * 0.8));
}

describe('the AI steps out of zones (backlog 443)', () => {
  it('out of an enemy toxic cloud', () => {
    const { w, ai, at, cx, cy } = arena();
    const mine = squad(at);
    w.clouds.push({ owner: 1, x: cx, y: cy, r: 3 * FP, damage: 1, hits: 30, next: w.tick + ticks(1) });
    run(w, ai, 4);
    for (const u of mine.filter((u) => u.hp > 0)) expect(dist(u.x, u.y, cx, cy)).toBeGreaterThan(3 * FP + u.radius);
  });

  it('out of a Pluie de feu, its own too', () => {
    const { w, ai, at, cx, cy } = arena();
    const mine = squad(at);
    w.rains.push({ owner: 0, x: cx, y: cy, r: 3 * FP, damage: 1, building: 0, hits: 5, next: w.tick + ticks(2), gap: ticks(1) });
    run(w, ai, 4);
    for (const u of mine.filter((u) => u.hp > 0)) expect(dist(u.x, u.y, cx, cy)).toBeGreaterThan(3 * FP);
  });

  it('ranged units out of an enemy Tempête de sable, where they cannot shoot', () => {
    const { w, ai, at, cx, cy } = arena();
    const mine = squad(at);
    w.storms.push({ owner: 1, x: cx, y: cy, r: 3 * FP, until: w.tick + ticks(30) });
    run(w, ai, 4);
    for (const u of mine.filter((u) => u.hp > 0)) expect(dist(u.x, u.y, cx, cy)).toBeGreaterThan(3 * FP);
  });

  it('not out of its own side\'s Tempête de sable, nor melee units out of the enemy\'s', () => {
    for (const [owner, type] of [[0, 'auxiliaire'], [1, 'legionnaire']] as const) {
      const { w, ai, at, cx, cy } = arena();
      const foe = at('nain', 1, 1.5, 0);
      foe.held = ticks(60);
      const u = at(type, 0, 0, 0);
      u.held = 0;
      w.storms.push({ owner, x: cx, y: cy, r: 3 * FP, until: w.tick + ticks(30) });
      run(w, ai, 2);
      if (u.hp > 0) expect(dist(u.x, u.y, cx, cy), `${owner} ${type}`).toBeLessThanOrEqual(3 * FP);
    }
  });

  it('not away from the zone into the enemy: sideways or towards home instead', () => {
    const { w, ai, at, cx, cy } = arena();
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.def.kind === 'building')!;
    // The unit between the centre and the enemies, the enemies on the far side from home.
    const side = Math.sign(cx - home.x) || 1;
    const u = at('auxiliaire', 0, side * 1, 0);
    for (let i = 0; i < 3; i++) at('nain', 1, side * 6, i - 1).held = ticks(60);
    w.clouds.push({ owner: 1, x: cx, y: cy, r: 3 * FP, damage: 1, hits: 30, next: w.tick + ticks(1) });
    // The enemies seen first (vision comes with a step).
    w.step([]);
    const cmds = ai.think().concat(...Array.from({ length: 10 }, () => (w.step([]), ai.think())));
    const move = cmds.find((c) => c.kind === 'move' && c.ids.includes(u.id)) as { x: number; y: number } | undefined;
    expect(move).toBeDefined();
    expect(Math.sign(move!.x - cx)).not.toBe(side);
  });

  it('out of two clouds side by side, not from one into the other', () => {
    const { w, ai, at, cx, cy } = arena();
    const mine = squad(at);
    const clouds = [0, 5].map((dx) => ({ owner: 1, x: cx + dx * FP, y: cy, r: 3 * FP, damage: 1, hits: 30, next: w.tick + ticks(1) }));
    w.clouds.push(...clouds);
    run(w, ai, 5);
    for (const u of mine.filter((u) => u.hp > 0)) for (const c of clouds) expect(dist(u.x, u.y, c.x, c.y)).toBeGreaterThan(c.r + u.radius);
  });

  it('one order to get out, not one each think', () => {
    const { w, ai, at, cx, cy } = arena();
    const u = at('auxiliaire', 0, 0, 0);
    w.clouds.push({ owner: 1, x: cx, y: cy, r: 6 * FP, damage: 1, hits: 30, next: w.tick + ticks(1) });
    let moves = 0;
    const end = w.tick + ticks(2);
    while (w.tick < end) {
      const cmds = ai.think();
      moves += cmds.filter((c) => c.kind === 'move' && c.ids.includes(u.id)).length;
      w.step(cmds);
    }
    expect(moves).toBe(1);
  });

  it('the easy AI does not', () => {
    const { w, ai, at, cx, cy } = arena('easy');
    const mine = squad(at);
    w.storms.push({ owner: 1, x: cx, y: cy, r: 3 * FP, until: w.tick + ticks(30) });
    run(w, ai, 4);
    expect(mine.some((u) => dist(u.x, u.y, cx, cy) <= 3 * FP)).toBe(true);
  });
});
