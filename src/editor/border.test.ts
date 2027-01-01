import { describe, expect, it } from 'vitest';
// terrain first: it and render/biome import each other (as in main.ts).
import { setBiome } from '../terrain';
import { BORDER_PIECES } from '../borderpieces';
import type { BorderPiece } from '../map';
import { checkMap, MAP_MAX_CHARS } from '../mapcheck';
import { buildMap, type MapFile, MAPS } from '../maps';
import { BIOMES } from '../render/biome';
import { borderScenery } from '../render/decor';
import { hidden, nearestPiece, scattered, turnPiece, withPieces } from './border';
import { fromGameFile, gameText, type MapFile2, parseMap, toGameFile, toGameMap } from './format2';

/** The game's own maps whose border's scenery the editor edits. */
const maps = Object.values(MAPS).filter((d) => d.border && BORDER_PIECES[d.biome]?.length && d.biome !== 'sanctuaire');
const bare = (d: MapFile): MapFile => ({ ...d, border: { width: d.border!.width, tiles: d.border!.tiles } });
const open = (d: MapFile) => parseMap(JSON.parse(JSON.stringify(fromGameFile(d)))) as MapFile2;

describe('éditeur : le décor de la bordure', () => {
  it.each(maps.map((d) => d.id))('%s : ce que l\'éditeur y sème, rouvert, exporté, importé : la même liste, dans la taille permise', (id) => {
    const def = bare(MAPS[id]);
    const f = open(def);
    const list = scattered(f);
    setBiome(BIOMES[def.biome]);
    const map = buildMap(def, 2, def.biome);
    const game = borderScenery({ ...map, border: def.border }, BIOMES[def.biome]).pieces().filter(([t]) => BORDER_PIECES[def.biome].includes(t));
    expect(list).toEqual(game); // on the game's own ground
    expect(toGameFile(withPieces(f)).map.border!.decor).toEqual(list); // (an export lists it: the game sows nothing)
    f.border!.decor = structuredClone(list);
    const again = parseMap(JSON.parse(JSON.stringify(f)));
    expect(again.border!.decor).toEqual(list);
    const text = gameText({ ...toGameFile(again).map, thumb: def.thumb });
    expect(text.length).toBeLessThan(MAP_MAX_CHARS);
    const back = checkMap(JSON.parse(text));
    expect(back).toMatchObject({ border: { decor: list } });
    expect(open(back as MapFile).border!.decor).toEqual(list);
  });

  it.each(['sanctuaire', 'sanctuaire-grand', 'sanctuaire-six'])('%s, ses ruines posées : enregistrées, rouvertes, exportées, importées, la même liste', (id) => {
    const def = MAPS[id];
    const list = def.border!.decor!;
    expect(list.length).toBeGreaterThan(20);
    const again = parseMap(JSON.parse(JSON.stringify(open(def))));
    expect(again.border!.decor).toEqual(list);
    const back = checkMap(JSON.parse(gameText({ ...toGameFile(again).map, thumb: def.thumb })));
    expect(open(back as MapFile).border!.decor).toEqual(list);
  });

  it('une planète changée : les pièces de l\'ancienne laissées à l\'export, en le disant ; une liste fausse refusée à l\'ouverture', () => {
    const f = open(bare(MAPS['l-anneau-remastered']));
    f.border!.decor = [['gres_tas', -3, 5, 0, 1], ['des_agave', -3, 9, 0, 1]];
    const { map, notes } = toGameFile(f);
    expect(map.border!.decor).toEqual([['gres_tas', -3, 5, 0, 1]]);
    expect(notes.join()).toContain('1 pièce(s) d\'une autre planète');
    f.border!.decor = [['gres_tas', 3, 5, 0, 1]];
    expect(() => open2(f)).toThrow('hors de la bordure');
  });
  const open2 = (f: MapFile2) => parseMap(JSON.parse(JSON.stringify(f)));

  it('une pièce recopiée selon la symétrie : d\'un bord à l\'autre, tournée avec sa part, sauf celles qui font face à la caméra', () => {
    const p: BorderPiece = ['gres_tas', -3, 5, 0.5, 1.2];
    expect(turnPiece(p, 96, 0)).toEqual(p);
    expect(turnPiece(p, 96, 1).slice(0, 3)).toEqual(['gres_tas', 91, -3]);
    expect(turnPiece(p, 96, 2)).toEqual(['gres_tas', 99, 91, -2.642, 1.2]);
    expect(turnPiece(['fern_tree1', -3, 5, 0.1, 1], 96, 2)).toEqual(['fern_tree1', 99, 91, 0.1, 1]);
  });

  it('la pièce la plus proche du clic, parmi celles que la planète dessine', () => {
    const list: BorderPiece[] = [['gres_tas', -3, 5, 0, 1], ['des_agave', -4, 5, 0, 1], ['gres_bloc', -5, 5, 0, 1]];
    expect(nearestPiece(list, 'desert', -4.1, 5, 1.5)).toBe(1);
    expect(nearestPiece(list, 'glace', -4.1, 5, 1.5)).toBe(2);
    expect(nearestPiece(list, 'glace', -9, 5, 1.5)).toBe(-1);
  });

  it('une grande pièce ne cache la zone jouable qu\'au sud et à l\'est', () => {
    const f = open(bare(MAPS['l-anneau-remastered']));
    const n = f.size;
    f.tiles = f.tiles.map((r) => '0'.repeat(r.length));
    f.ramps = [];
    f.border!.tiles = f.border!.tiles.map((r) => '0'.repeat(r.length));
    const map = toGameMap(f);
    setBiome(BIOMES[f.biome]);
    expect(hidden(map, n / 2, n + 1, 3)).toBeGreaterThan(2);
    expect(hidden(map, n + 1, n / 2, 3)).toBeGreaterThan(2);
    expect(hidden(map, n / 2, -1, 3)).toBe(0);
    expect(hidden(map, -1, n / 2, 3)).toBe(0);
    expect(hidden(map, n / 2, n + 1, 0.5)).toBe(0);
    expect(hidden(map, n / 2, n + 12, 3)).toBe(0);
  });
});
