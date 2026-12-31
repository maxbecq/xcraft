/**
 * What the editor's parts share: the file being edited, the tool and its settings, what is shown, what is selected.
 * The view (main.ts) and the panels (shell.ts, panels.ts) read it; a change is announced with `changed`, and each
 * part draws itself again.
 */
import type { BorderPiece, Dir } from '../map';
import { ICON_LOOKS, LOOKS } from '../data';
import { DEFAULT_MAP, MAPS } from '../maps';
import { fromGameFile, type MapFile2 } from './format2';
import type { Triggers } from '../sim/triggers';

export type Tool = 'select' | 'relief' | 'ramp' | 'minerai' | 'puits' | 'base' | 'depart' | 'decor' | 'bordure' | 'unite' | 'region';
export const TOOL_NAMES: Record<Tool, string> = {
  select: 'Sélection', relief: 'Relief', ramp: 'Rampe', minerai: 'Minerai', puits: 'Puits', base: 'Base libre', depart: 'Départ', decor: 'Décor', bordure: 'Bordure', unite: 'Unités', region: 'Régions',
};
export const TOOL_HELP: Record<Tool, string> = {
  select: 'Clic : choisir un objet (unité, décor, pièce de la bordure, départ, base, puits, rampe, minerai). Suppr : l\'enlever.',
  relief: 'Clic : peindre. Clic droit : remettre au niveau 0. Touches 0, 1, 2, X : niveau ou gouffre ; [ ] : taille.',
  ramp: 'Clic : rampe dont la tuile du haut est sous le curseur. Clic droit : l\'enlever.',
  minerai: 'Glisser : poser des gisements un par un (taille 1 à 4). Clic droit ou gomme : en enlever. [ ] : taille.',
  puits: 'Clic : puits d\'énergie 3×3 centré sur le curseur. Clic droit : l\'enlever.',
  base: 'Clic : emplacement de base libre (QG 4×4). Clic droit : l\'enlever.',
  depart: 'Clic : départ du joueur choisi (QG 4×4). Avec une symétrie, le départ du joueur 1 place les autres.',
  decor: 'Clic : poser l\'objet. Clic droit : enlever le plus proche.',
  bordure: 'Clic hors du repère jaune : poser la pièce choisie (recopiée selon la symétrie), puis la tourner et l\'agrandir dans Propriétés. Clic droit : enlever la plus proche.',
  unite: 'Clic : poser pour le propriétaire choisi. Clic droit : enlever le plus proche.',
  region: 'Glisser : dessiner une région, pour les déclencheurs. Clic droit : enlever la région sous le curseur.',
};

/** What can be shown or hidden, locked or not (the « Calques » panel). */
export type Layer = 'relief' | 'ramps' | 'resources' | 'decorPlaced' | 'decorSeeded' | 'decorBorder' | 'units' | 'starts' | 'regions' | 'grid';
export const LAYERS: { id: Layer; name: string; hide: boolean; lock: boolean }[] = [
  { id: 'relief', name: 'Relief et gouffres', hide: false, lock: true },
  { id: 'ramps', name: 'Rampes', hide: false, lock: true },
  { id: 'resources', name: 'Ressources', hide: true, lock: true },
  { id: 'decorPlaced', name: 'Décor posé', hide: true, lock: true },
  { id: 'decorSeeded', name: 'Décor semé par le biome', hide: true, lock: false },
  { id: 'decorBorder', name: 'Décor de la bordure', hide: true, lock: true },
  { id: 'units', name: 'Unités et bâtiments placés', hide: true, lock: true },
  { id: 'starts', name: 'Départs et bases libres', hide: true, lock: true },
  { id: 'regions', name: 'Régions (déclencheurs)', hide: true, lock: true },
  { id: 'grid', name: 'Grille', hide: true, lock: false },
];
/** The layer a tool writes to. */
export const TOOL_LAYER: Record<Tool, Layer | null> = {
  select: null, relief: 'relief', ramp: 'ramps', minerai: 'resources', puits: 'resources', base: 'starts', depart: 'starts', decor: 'decorPlaced', bordure: 'decorBorder', unite: 'units', region: 'regions',
};

/** One thing picked with the selection tool, by its place in the file's lists. */
export type Selection =
  | { kind: 'unit' | 'decor' | 'base' | 'well' | 'ramp' | 'mineral' | 'region' | 'border'; i: number }
  | { kind: 'start'; i: number };

export const ed = {
  f: fromGameFile(MAPS[DEFAULT_MAP], MAPS[DEFAULT_MAP].biome, 2) as MapFile2,
  tool: 'relief' as Tool,
  brush: 3,
  /** The mineral brush: a square of 1 to 4 tiles a side, one field per tile; `mineErase`: the eraser. */
  mineBrush: 1,
  mineErase: false,
  round: true,
  /** '0', '1', '2', 'x', 'v' (a chasm, one with no floor), or 'up' / 'down' (one level). */
  paint: '1',
  rampDir: 'N' as Dir,
  rampWidth: 3,
  /** The player the « Départ » tool and the players' table work on. */
  seat: 0,
  unitType: 'caserne',
  unitOwner: 0,
  decorType: 'rocks_a',
  /** The piece the « Bordure » tool places (borderpieces.ts), one of the planet's. */
  borderType: 'gres_groupe',
  view: '3d' as '3d' | 'top',
  hidden: new Set<Layer>(['grid']),
  locked: new Set<Layer>(),
  selection: null as Selection | null,
  /** Under the pointer: tile and what it is. */
  hover: '',
  /** Whether the game would play the map, and why not (checked a moment after each change). */
  playable: null as null | true | string,
  file: 'sans-titre',
  saved: true,
  undo: [] as string[],
  redo: [] as string[],
};

const listeners: (() => void)[] = [];
/** Calls `fn` after each change of the state (the panels draw themselves again). */
export const onChanged = (fn: () => void) => listeners.push(fn);
let queued = false;
/** Something changed: the panels draw again, once, on the next frame. */
export function changed(): void {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    for (const fn of listeners) fn();
  });
}

/** What the view offers the panels (filled by main.ts). */
interface Actions {
  /** Keeps the file as it is now for « Annuler »; call before changing it. */
  snapshot(): void;
  undo(): void;
  redo(): void;
  /** The whole file changed (or a part the view cannot follow): everything drawn again. */
  redrawAll(): void;
  /** Units, scenery, markers drawn again (not the terrain). */
  redrawThings(): void;
  /** The border's scenery and the selection drawn again, nothing else. */
  redrawBorder(): void;
  /** The border's scenery as the game draws it: listed, or scattered by the game. To read. */
  borderPieces(): BorderPiece[];
  /** The same, to change: from then on the file lists it (and has a border). After `snapshot`. */
  borderList(): BorderPiece[];
  /** Whether a piece may stand at (x, y): on the border, not in a chasm. */
  borderFree(x: number, y: number): boolean;
  /** How much playable ground the border's piece `i` hides from the game's camera, in tiles. */
  borderHides(i: number): number;
  /** The border's scenery scattered once by the game's rules, in the place of what it had. */
  fillBorder(): void;
  /** A new file: new camera, everything drawn again. */
  open(f: MapFile2, name?: string): void;
  lookAt(x: number, y: number): void;
  /** Takes the selected thing out of the file. */
  removeSelected(): void;
  /** The map seen from above, one pixel per tile. */
  picture(): HTMLCanvasElement;
  say(text: string): void;
}
export const act = {} as Actions;

/** Starts in a fixed order (top to bottom, then left to right): « Départ 1 » is the first. */
export function startNumbers(f: MapFile2): number[] {
  const order = f.players.map((p, i) => [p.start[1], p.start[0], i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((a) => a[2]);
  const num: number[] = [];
  order.forEach((player, k) => (num[player] = k + 1));
  return num;
}

/** The file's triggers table, made when first needed. */
export function triggersOf(f: MapFile2): Triggers {
  f.triggers ??= { regions: [], vars: [], triggers: [] };
  return f.triggers;
}
/** Regions' colours, by their place in the list. */
export const REGION_COLORS = [0x6fb3ff, 0xd9534f, 0x5fbf6a, 0xe3a33b, 0xb05fd6, 0x3fc7c7, 0xd6d65f, 0xd67fa8];

/** Types with no picture of their own in public/icons: they show the one of the type they look like (LOOKS). */
const NO_ICON = new Set(['casernevol', 'cadavre', 'orbemob', 'podsup', 'elembase', 'fantome', 'furieux', 'branchemob', 'protecteurmob', 'furieuxmob', 'drakegeant', 'transporteur', 'portetemporelle', 'balisecreep', 'hautsfourneaux', 'conseilitinerant']);
/** The icon file's name for a type (no request for a file that is not there: QA, 2026-11-27, three 404 online). */
export function iconOf(type: string): string {
  while (NO_ICON.has(type) && (LOOKS[type] ?? ICON_LOOKS[type])) type = LOOKS[type] ?? ICON_LOOKS[type];
  return type;
}
