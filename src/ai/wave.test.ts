import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../data';
import { dist, FP, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Command, Entity, World } from '../sim/world';
import { AI } from './ai';

// The wave's body, its stragglers and the escorts of far miners (backlog 136; quality review of 0.9.205, point 6).
type Inner = { body(a: Entity[]): { x: number; y: number } | undefined; wave: Set<number>; guards: Set<number>; danger: unknown };
const inner = (ai: AI) => ai as unknown as Inner;

function duel(): { w: World; ai: AI; home: Entity } {
  const w = createMatch(['humains', 'humains'], undefined, 'carrefour');
  const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === FACTIONS.humains.hq)!;
  return { w, ai: new AI(w, 0), home };
}

const spawnAt = (w: World, owner: number, tx: number, ty: number) => w.spawn('phalangiste', owner, tx * FP, ty * FP);

describe('AI, the wave body and its stragglers', () => {
  it('finds the body where most of the wave stands, none when too few stand together', () => {
    const { w, ai } = duel();
    const pack = [0, 1, 2, 3, 4].map((i) => spawnAt(w, 0, 60 + (i % 3), 60 + Math.floor(i / 3)));
    const far = spawnAt(w, 0, 80, 80);
    const b = inner(ai).body([...pack, far])!;
    expect(dist(b.x, b.y, 61 * FP, 60.4 * FP)).toBeLessThan(FP);
    expect(inner(ai).body([...pack.slice(0, 2), far])).toBeUndefined();
  });

  it('sends a straggler far behind the wave to its body, not on alone to the target', () => {
    const { w, ai, home } = duel();
    const hx = home.x / FP;
    const hy = home.y / FP;
    const enemy = [...w.entities.values()].find((e) => e.owner === 1 && e.type === FACTIONS.humains.hq)!;
    // The body halfway to the enemy, the straggler near home (behind it).
    const mx = (hx + enemy.x / FP) / 2;
    const my = (hy + enemy.y / FP) / 2;
    const pack = [0, 1, 2, 3, 4, 5].map((i) => spawnAt(w, 0, mx + (i % 3), my + Math.floor(i / 3)));
    const straggler = spawnAt(w, 0, hx + 6, hy + 6);
    for (const u of [...pack, straggler]) inner(ai).wave.add(u.id);
    let sent: Command | undefined;
    while (!sent && w.tick < ticks(5)) {
      const cmds = ai.think();
      sent = cmds.find((c) => 'ids' in c && c.ids.includes(straggler.id) && (c.kind === 'attack' || c.kind === 'move'));
      w.step(cmds);
    }
    expect(sent?.kind).toBe('attack');
    const at = sent as { x: number; y: number };
    expect(dist(at.x, at.y, mx * FP, my * FP)).toBeLessThan(4 * FP);
  });
});

describe('AI, the escorts of far miners and the defence at home', () => {
  it('counts no escort in the home defence: neither as strength against a raid, nor among the defenders sent at it', () => {
    const { w, ai, home } = duel();
    const mine = [...w.entities.values()].filter((e) => e.type === 'minerai' && dist(e.x, e.y, home.x, home.y) < 14 * FP);
    for (const e of mine) w.remove(e);
    while (w.tick < ticks(10)) w.step(ai.think());
    for (let i = 0; i < 6; i++) w.spawn('phalangiste', 0, home.x + (6 + (i % 3)) * FP, home.y + 6 * FP + Math.floor(i / 3) * FP);
    while (w.tick < ticks(75)) w.step(ai.think());
    const guards = [...inner(ai).guards];
    expect(guards.length).toBeGreaterThan(0);
    // Every other soldier away in a wave, far from home; a raid at home as strong as the escorts.
    const enemy = [...w.entities.values()].find((e) => e.owner === 1 && e.type === FACTIONS.humains.hq)!;
    for (const u of [...w.entities.values()]) if (u.owner === 0 && u.type === 'phalangiste' && !guards.includes(u.id)) w.remove(u);
    const away = [0, 1, 2, 3].map((i) => spawnAt(w, 0, enemy.x / FP - 12 + i, enemy.y / FP - 12));
    for (const u of away) inner(ai).wave.add(u.id);
    for (let i = 0; i < guards.length; i++) w.spawn('phalangiste', 1, home.x + (3 + i) * FP, home.y + 3 * FP);
    const orders: Command[] = [];
    while (!inner(ai).danger && w.tick < ticks(80)) {
      const cmds = ai.think();
      orders.push(...cmds);
      w.step(cmds);
    }
    expect(inner(ai).danger).toBeTruthy();
    // No escort sent at the raid (attack or attack-move on it) while still an escort.
    const raid = { x: home.x + 3 * FP, y: home.y + 3 * FP };
    const atRaid = orders.filter((c) => c.kind === 'attack' && 'ids' in c && c.ids.some((id) => guards.includes(id)) && dist((c as { x: number }).x, (c as { y: number }).y, raid.x, raid.y) < 8 * FP);
    expect(atRaid).toEqual([]);
  }, 60_000);
});
