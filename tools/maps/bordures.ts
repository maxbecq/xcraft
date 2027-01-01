// What tools/maps/bordures.mjs writes: the pieces the editor scatters on a map's border (the game scatters none).
import '../../src/terrain'; // first: it and render/biome import each other (as in main.ts)
import { type BorderPiece } from '../../src/map';
import { type MapFile } from '../../src/maps';
import { scattered } from '../../src/editor/border';
import { fromGameFile } from '../../src/editor/format2';

/** The pieces of a map's border as the editor scatters them; none where the planet has none. */
export const piecesOf = (def: MapFile): BorderPiece[] => scattered(fromGameFile(def));
