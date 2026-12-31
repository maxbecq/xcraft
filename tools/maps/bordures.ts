// What tools/maps/bordures.mjs writes: the pieces the game scatters on a map's border.
import '../../src/terrain'; // first: it and render/biome import each other (as in main.ts)
import { BORDER_PIECES } from '../../src/borderpieces';
import { type BorderPiece } from '../../src/map';
import { buildMap, type MapFile } from '../../src/maps';
import { BIOMES } from '../../src/render/biome';
import { borderScenery } from '../../src/render/decor';
import { setBiome } from '../../src/terrain';

/** The pieces of a map's border as the game scatters them; none where the planet's are not listed (the sanctuaries). */
export function piecesOf(def: MapFile): BorderPiece[] {
  const own = BORDER_PIECES[def.biome];
  if (!def.border || !own?.length) return [];
  const b = BIOMES[def.biome];
  setBiome(b);
  const { decor: _, ...bare } = def.border;
  return borderScenery(buildMap({ ...def, border: bare }, def.players[0], def.biome), b).pieces().filter(([type]) => own.includes(type));
}
