// terrain first: it and render/biome import each other (as in main.ts).
import { setBiome, withBorder } from '../terrain';
import { BORDER_PIECES } from '../borderpieces';
import { PITCH, YAW } from '../camera';
import { type BorderPiece, type GameMap, heightAt, LEVEL_HEIGHT } from '../map';
import { BIOMES } from '../render/biome';
import { borderScenery } from '../render/decor';
import { Sanctuary } from '../render/sanctuary';
import { type MapFile2, toGameMap } from './format2';

/** The scenery of a map's border (map.ts Border `decor`), as the editor handles it. */

/** The sanctuary's border as the game builds it, all of it in sight: `map`'s listed pieces, or what it sows. */
export const ruins = (map: GameMap): Sanctuary => new Sanctuary(withBorder(map), null, -BIOMES.sanctuaire.chasm.depth * LEVEL_HEIGHT, map.border!.width, map);

let kept: { key: string; pieces: BorderPiece[] } | undefined;
/** What the game's own rules scatter on the border of `f`, whatever it lists: a border's start, to be edited. */
export function scattered(f: MapFile2): BorderPiece[] {
  if (!f.border || !BORDER_PIECES[f.biome]?.length) return [];
  const key = JSON.stringify([f.biome, f.symmetry, f.id, f.tiles, f.ramps, f.bases, f.players.map((p) => p.start), f.border.tiles]);
  if (kept?.key !== key) {
    const b = BIOMES[f.biome];
    setBiome(b);
    // The id: the Col's lava river keeps its own ground clear (toGameMap gives none: the editor does not draw the river).
    const map: GameMap = { ...toGameMap({ ...f, border: { width: f.border.width, tiles: f.border.tiles } }), id: f.id };
    kept = { key, pieces: b.sanctuary ? ruins(map).sown : borderScenery(map, b).pieces().filter(([type]) => BORDER_PIECES[f.biome].includes(type)) };
  }
  return kept.pieces;
}

/** `f` as it goes to the game, which scatters nothing: its border's list written out when it has none yet. */
export const withPieces = (f: MapFile2): MapFile2 => (f.border && !f.border.decor && BORDER_PIECES[f.biome]?.length ? { ...f, border: { ...f.border, decor: scattered(f) } } : f);

/** Pieces made to be seen from the fixed camera, with the turn they stand at: the sanctuary's buildings, palms, fern trees and pitcher plants face it, the bare trees spread across it. */
export const facing = (type: string): number | undefined => (/^(crystal_palm|fern_tree)|_urne|^san_(pyramide|basilique|temple|palais|nef|porte|ronde|bassin|arbre|bosquet)/.test(type) ? 0 : /_arbre/.test(type) ? Math.PI / 4 : undefined);

/** A piece's copy `q` quarter turns round the middle of a map `size` wide (map.ts rotateTile, for a point). */
export function turnPiece([type, x, y, yaw, s]: BorderPiece, size: number, q: number): BorderPiece {
  for (let k = 0; k < q % 4; k++) [x, y] = [size - y, x];
  const turned = facing(type) === undefined ? yaw - (q * Math.PI) / 2 : yaw;
  const cut = (v: number) => Math.round(v * 1000) / 1000;
  return [type, cut(x), cut(y), cut(Math.atan2(Math.sin(turned), Math.cos(turned))), s];
}

/** The place in `list` of the piece nearest (x, y), `within` tiles, among those the planet draws; -1 if none. */
export function nearestPiece(list: BorderPiece[], biome: string, x: number, y: number, within: number): number {
  let [best, d] = [-1, within];
  list.forEach(([type, px, py], i) => {
    const r = Math.hypot(px - x, py - y);
    if (r <= d && BORDER_PIECES[biome]?.includes(type)) [best, d] = [i, r];
  });
  return best;
}

/** The ground's height at (x, y) in the map's own tiles, on it or on its border. */
export function groundAt(map: GameMap, x: number, y: number): number {
  const by = map.border?.width ?? 0;
  return by && (x < 0 || y < 0 || x >= map.width || y >= map.height) ? heightAt(withBorder(map), x + by, y + by) : heightAt(map, x, y);
}

/** How much playable ground (tiles, along the view) a piece `rise` high at (x, y) hides from the game's camera, which looks from the south-east. */
export function hidden(map: GameMap, x: number, y: number, rise: number): number {
  const top = groundAt(map, x, y) + rise;
  let n = 0;
  for (let t = 0; t < 40; t += 0.25) {
    const [a, b] = [x - Math.sin(YAW) * t, y - Math.cos(YAW) * t];
    const line = top - t * Math.tan(PITCH);
    if (line < 0) break;
    if (a >= 0 && b >= 0 && a < map.width && b < map.height && line > heightAt(map, a, b)) n += 0.25;
  }
  return n;
}
