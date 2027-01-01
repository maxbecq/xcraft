import { BORDER_WIDTH, type BorderPiece } from './map';

/**
 * The scenery a map's border may hold (map.ts Border `decor`), planet by planet: names only, so that a file's check needs
 * nothing of the renderer. A planet's own pieces first. All of them are drawn there (render/decor.ts leaves some out on some
 * planets), and all that the game used to scatter there is among them: src/render/borderpieces.test.ts holds both.
 */

/** The pieces of public/models/doodads.glb, but the wind-carved ridge, taken off the desert (backlog 600). */
export const DOODADS = ['barrier', 'billboard', 'bones', 'cables', 'crates', 'dead_tree', 'dry_bush', 'fossil', 'hoodoos', 'hovercar', 'mesa', 'pebbles', 'pillars', 'rocks_a', 'rocks_b', 'rubble', 'shopfront', 'streetlamp', 'techbox', 'terminal', 'trash', 'vending', 'vent', 'walldoor', 'wallpanel', 'wallpipe'];
const ROUND = ['rocks_a', 'rocks_b', 'pebbles'];
const ANGULAR = ['gres_groupe', 'gres_tas', 'gres_bloc', 'gres_pointes', 'gres_ronds', 'gres_pierres'];
const CHIMNEYS = ['cheminee_grande', 'cheminee_moyenne', 'cheminee_trapue'];
const PALMS = ['crystal_palm0', 'crystal_palm1', 'crystal_palm2', 'fern_tree0', 'fern_tree1', 'fern_tree2'];

/** The sanctuary's own, built by render/sanctuary.ts. */
export const SANCTUARY_PIECES = ['san_pyramide', 'san_pyramide_basse', 'san_basilique', 'san_temple_racines', 'san_temple_porte', 'san_temple', 'san_palais', 'san_nef', 'san_porte', 'san_ronde', 'san_ruine', 'san_bassin', 'san_canal', 'san_portique', 'san_pilier', 'san_pilier_brise', 'san_pilier_tombe', 'san_statue', 'san_brasero', 'san_bosquet', 'san_arbre0', 'san_arbre1', 'san_arbre2', 'san_arbre3', 'san_arbre4', 'san_arbre5', 'san_arbre6', 'san_arbre7', 'san_fougere', 'san_rocher', 'san_bloc', 'san_chapiteau', 'san_socle', 'san_tambour', 'san_tambours', 'san_fut', 'san_fut_brise'];

/** None on the planets with a border of their own making (the night city's painting) or with none. */
export const BORDER_PIECES: Record<string, string[]> = {
  desert: ['des_epineux', 'des_herbe', 'des_agave', ...PALMS, ...ANGULAR, ...CHIMNEYS, ...DOODADS],
  lune: [...ANGULAR, ...CHIMNEYS, ...ROUND],
  alien: ['etr_crosse', 'etr_meduse', 'etr_liane', 'etr_urne', 'etr_urnette', ...PALMS, ...ANGULAR, ...CHIMNEYS, ...DOODADS],
  glace: [...ANGULAR, ...CHIMNEYS, ...ROUND],
  volcan: ['vol_arbre0', 'vol_arbre1', 'vol_arbre2', 'vol_lames', 'vol_cloques', 'gres_debris', ...ANGULAR, ...CHIMNEYS, ...ROUND],
  violet: ['glowtree', 'planter', 'planterlong', 'vio_urne', 'vio_urnette', ...ANGULAR, ...CHIMNEYS, ...ROUND],
  sanctuaire: SANCTUARY_PIECES,
  ville: DOODADS,
};
/** Pieces a border may hold at most (the game's own hold 145 to 1 000). */
export const MAX_BORDER_PIECES = 2000;
/** The sizes a piece may have (1: its model's own; the game's own go from 0.4 to 2). */
export const PIECE_SIZE = [0.2, 4] as const;

/** Whether (x, y), in the map's own tiles, is on the border of a map `size` wide. */
export const onBorder = (x: number, y: number, size: number): boolean =>
  x >= -BORDER_WIDTH && y >= -BORDER_WIDTH && x < size + BORDER_WIDTH && y < size + BORDER_WIDTH && (x < 0 || y < 0 || x >= size || y >= size);

/** The border's side (x, y) is on, a map `size` wide: 0 north (its corners with it), 1 south, 2 west, 3 east. */
export const borderSide = (x: number, y: number, size: number): number => (y < 0 ? 0 : y >= size ? 1 : x < 0 ? 2 : x >= size ? 3 : -1);

/**
 * A border's scenery, checked (a file read in): a copy, or why it is refused, in French. `biome`: the pieces must be that
 * planet's; none given, any planet's (the editor's own file, whose planet may have been changed since).
 */
export function readPieces(v: unknown, size: number, biome?: string): BorderPiece[] | string {
  if (!Array.isArray(v) || v.length > MAX_BORDER_PIECES) return `« border.decor » : une liste de ${MAX_BORDER_PIECES} pièces au plus.`;
  const kinds = new Set(biome === undefined ? Object.values(BORDER_PIECES).flat() : BORDER_PIECES[biome] ?? []);
  const out: BorderPiece[] = [];
  for (const [i, p] of v.entries()) {
    const of = `« border.decor », pièce ${i + 1}`;
    if (!Array.isArray(p) || p.length !== 5 || !p.slice(1).every((n) => typeof n === 'number' && Number.isFinite(n))) return `${of} : [pièce, x, y, orientation, taille].`;
    const [type, x, y, yaw, scale] = p as BorderPiece;
    if (!kinds.has(type)) return `${of} : pièce inconnue${biome === undefined ? '' : ' sur cette planète'}.`;
    if (!onBorder(x, y, size)) return `${of} : hors de la bordure.`;
    if (Math.abs(yaw) > 7) return `${of} : orientation en radians, de -7 à 7.`;
    if (scale < PIECE_SIZE[0] || scale > PIECE_SIZE[1]) return `${of} : taille de ${PIECE_SIZE[0]} à ${PIECE_SIZE[1]}.`;
    out.push([type, x, y, yaw, scale]);
  }
  return out;
}
