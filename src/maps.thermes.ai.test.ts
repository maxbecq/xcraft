import { describe, expect, it } from 'vitest';
import { AI } from './ai/ai';
import { type Faction, FACTIONS } from './data';
import { MAPS } from './maps';
import { TICK_RATE } from './sim/fixed';
import { createMatch } from './sim/setup';
import { SLOW_OFF } from './slow-tests';

/**
 * The computer alone on Thermes (two players: round its basins and up its stairs) and, for four, on Carrefour - remastered
 * (quarter turns): the AIs take more bases than their start and their armies meet (someone hurt).
 */
function play(map: string, factions: Faction[], minutes: number) {
  const w = createMatch(factions, undefined, MAPS[map], MAPS[map].biome);
  const ais = factions.map((_, i) => new AI(w, i));
  const hit = new Set<number>(); // players that lost life to someone (a hurt or dead unit or building)
  let was = new Map<number, [number, number]>();
  // The most headquarters each held at once: a base taken counts, even if the game later took it (a player beaten).
  const bases = factions.map(() => 0);
  while (w.tick < minutes * 60 * TICK_RATE && w.winner === null) {
    w.step(ais.flatMap((a) => a.think()));
    if (w.tick % 40) continue;
    const now = new Map([...w.entities.values()].filter((e) => e.owner >= 0 && e.buildLeft === 0).map((e) => [e.id, [e.owner, e.hp]] as [number, [number, number]]));
    for (const [id, [owner, hp]] of was) if ((now.get(id)?.[1] ?? hp) < hp) hit.add(owner); // a hurt one still standing: a morph or a recycled one is not a blow
    was = now;
    factions.forEach((f, p) => (bases[p] = Math.max(bases[p], [...w.entities.values()].filter((e) => e.owner === p && e.type === FACTIONS[f].hq && e.buildLeft === 0).length)));
  }
  return { w, bases, hit };
}

describe.skipIf(SLOW_OFF)('Thermes, et une carte à quatre, jouées par l’IA', () => {
  // Every army meets another, the Humains take their natural. Not every race: the Dieux' AI takes none in 16 minutes
  // on any map (Carrefour, Sanctuaire grand alike).
  it('à 4 : les armées se rencontrent et les Humains s’étendent', () => {
    const { w, bases, hit } = play('carrefour-remastered', ['humains', 'z', 'dieux', 'isdaris'], 16);
    console.log('4 joueurs', { minute: Math.round(w.tick / TICK_RATE / 60), bases, hit: [...hit], winner: w.winner });
    expect(bases[0]).toBeGreaterThanOrEqual(2);
    expect(hit.size).toBe(4);
  }, 600_000);

  // The natural within reach of the Émetteurs round the main: every Isdaris Obélisque raises it, at every seat.
  it('à 4 Isdaris : chacun prend sa naturelle', () => {
    const { bases } = play('carrefour-remastered', ['isdaris', 'isdaris', 'isdaris', 'isdaris'], 12);
    for (const b of bases) expect(b).toBeGreaterThanOrEqual(2);
  }, 600_000);

  it('à 2, sur Thermes : chacun s’étend et la partie se joue', () => {
    const { w, bases, hit } = play('thermes', ['humains', 'z'], 20);
    console.log('2 joueurs', { minute: Math.round(w.tick / TICK_RATE / 60), bases, hit: [...hit], winner: w.winner });
    for (const b of bases) expect(b).toBeGreaterThanOrEqual(2);
    expect(hit.size).toBeGreaterThan(0);
  }, 600_000);
});
