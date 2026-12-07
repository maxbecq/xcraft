import { DEFS, FACTIONS, START } from '../data';
import type { GameMap } from '../map';
import { FP } from '../sim/fixed';
import { World } from '../sim/world';
import { rotateTile } from '../map';
import { type MapFile2, partsOf, seatPlace } from './format2';

/**
 * A still world for the editor's view: resources, each seat's headquarters and workers, and the units and buildings
 * placed by hand. Built through the simulation's own spawn (nothing in src/sim changes); never stepped.
 * Returns what could not be placed (an unknown type, a building off the map).
 */
export function previewWorld(f: MapFile2, map: GameMap): { world: World; skipped: string[] } {
  const world = new World(map, f.players.length);
  const skipped: string[] = [];
  const put = (type: string, owner: number, [tx, ty]: [number, number]) => {
    const def = DEFS[type];
    if (!def || def.kind === 'upgrade') return skipped.push(type);
    const size = def.kind === 'unit' ? 0 : def.size;
    if (tx + size > map.width || ty + size > map.height) return skipped.push(type);
    try {
      if (size) world.spawn(type, owner, tx * FP, ty * FP);
      else world.spawn(type, owner, tx * FP + FP / 2, ty * FP + FP / 2);
    } catch {
      skipped.push(type);
    }
  };
  for (const m of f.minerals) put('minerai', -1, m);
  for (const w of f.wells) put('puits', -1, w);
  f.players.forEach((p, i) => {
    const race = FACTIONS[p.race || 'humains']; // a race left to the player: shown as Humains
    world.players[i].faction = p.race || 'humains';
    world.players[i].minerals = p.minerals;
    world.players[i].energy = p.energy;
    put(race.hq, i, p.start);
    // Where the map puts them (`workers`, given in player 1's part: its start's, turned with the seat), as the game
    // does (setup.ts: 2 rows of two, a faction's own 3 tiles on); else east of the headquarters (hq slot + 5).
    const { turn, k: own } = seatPlace(f.symmetry, i);
    const first = f.players[own * partsOf(f.symmetry)];
    const at: (dx: number, dy: number) => [number, number] = first?.workers
      ? (dx, dy) => rotateTile(map.width, first.start[0] + first.workers![0] + dx, first.start[1] + first.workers![1] + dy, turn)
      : (dx, dy) => [p.start[0] + 5 + dx, p.start[1] + dy];
    for (let k = 0; k < START.serfs; k++) put(race.worker, i, at(k % 2, Math.floor(k / 2)));
    for (const [k, type] of (race.start ?? []).entries()) put(type, i, at(3 + k * 3, 1));
  });
  for (const u of f.units) put(u.type, u.owner, u.at);
  return { world, skipped };
}
