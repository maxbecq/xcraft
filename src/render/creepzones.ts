import { type GameMap, heightAt } from '../map';

/** A building's creep: whose, about (x, z), how far, in tiles. */
export interface Zone { owner: number; x: number; z: number; r: number }

/** How much of a zone's creep lies at (px, pz), 0 to 1: gone at its ragged rim, on cliffs, over the void and off the map. */
export function creepRim(map: GameMap, zone: Zone, px: number, pz: number): number {
  return creepReach(map, zone, px, pz) * creepFlat(map, px, pz);
}

/** The same without the cliffs. */
export function creepReach(map: GameMap, { x, z, r }: Zone, px: number, pz: number): number {
  const d = Math.hypot(px - x, pz - z) / r;
  const ragged = 0.12 * Math.sin(px * 1.7 + pz * 0.6) * Math.sin(pz * 1.3 - px * 0.4);
  // Not over the void or off the map either (équilibreur 05/12): only where it could lie on ground.
  const [tx, tz] = [Math.floor(px), Math.floor(pz)];
  const ground = tx >= 0 && tz >= 0 && tx < map.width && tz < map.height && !map.chasm?.[tz * map.width + tx] ? 1 : 0;
  return Math.min(1, Math.max(0, (1 - d + ragged) / 0.35)) * ground;
}

/** 1 on ground flat enough for the creep, 0 on a cliff's wall. */
export function creepFlat(map: GameMap, px: number, pz: number): number {
  // Not on cliff walls: there the world-space pattern smears into streaks running up the screen.
  // Sampled as far as the next vertex, so a face spanning a cliff edge counts as steep at both ends.
  const slope = Math.max(...[[0.55, 0], [-0.55, 0], [0, 0.55], [0, -0.55]].map(([dx, dz]) => Math.abs(heightAt(map, px + dx, pz + dz) - heightAt(map, px, pz)) / 0.55));
  return 1 - Math.min(1, Math.max(0, (slope - 0.5) / 0.4));
}

/** The creep drawn now, told by power.ts to what is plugged into it (zfoot.ts). */
export const creep: { zones: Zone[]; version: number } = { zones: [], version: 0 };

/** How brightly the creep's tracks show at a point, 0 to 1 (its board is cut where the rim is at .75, or less along a ribbon: creepmat.ts). */
export function creepLight(map: GameMap, zones: Zone[], px: number, pz: number): number {
  let rim = 0;
  for (const q of zones) if (Math.hypot(px - q.x, pz - q.z) < q.r * 1.12) rim = Math.max(rim, creepRim(map, q, px, pz));
  const k = Math.min(1, Math.max(0, (rim - 0.7) / 0.1));
  return k * k * (3 - 2 * k);
}
