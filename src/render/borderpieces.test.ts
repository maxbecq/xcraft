import { describe, expect, it } from 'vitest';
import { BORDER_PIECES, MAX_BORDER_PIECES, onBorder, readPieces } from '../borderpieces';
import { checkMap } from '../mapcheck';
import type { BorderPiece } from '../map';
import { buildMap, MAPS } from '../maps';
import { setBiome } from '../terrain';
import { BIOMES } from './biome';
import { borderScenery, leftOut } from './decor';
// Node's file system, reached at run time (the project carries no Node types), as in pivots.test.ts.
const fs = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fs)) as { readFileSync(path: string): Uint8Array };
/** The names at the top of a model's scene. */
const names = (file: string): string[] => {
  const b = readFileSync(`public/models/${file}.glb`);
  const json = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + new DataView(b.buffer, b.byteOffset).getUint32(12, true))));
  return json.scenes[0].nodes.map((i: number) => json.nodes[i].name);
};
/** The maps with a border, and those whose scenery render/decor.ts draws (the sanctuaries': render/sanctuary.ts). */
const bordered = Object.values(MAPS).filter((d) => d.border);
const listed = bordered.filter((d) => d.biome !== 'sanctuaire');
const placed = (d: object) => (d as { placed: { type: string; tx: number; ty: number; matrix: { elements: number[] } }[] }).placed;

describe('the scenery of a map\'s border', () => {
  it('every piece a planet offers is drawn there, from a model it loads', () => {
    for (const [id, pieces] of Object.entries(BORDER_PIECES)) {
      const b = BIOMES[id];
      if (b.sanctuary) continue; // built, not loaded: ruins.test.ts
      const files = ['doodads', `rochers-${b.decorAdd?.rocks ?? 'paroi'}`, 'cheminees-gres', 'plantes-etrange', ...(b.decorAdd?.flora ? [`vegetation-${b.decorAdd.flora}`] : []), ...(b.decorAdd?.flora === 'volcan' ? ['arbres-volcan'] : [])];
      const known = new Set([...files.flatMap(names), 'planter', 'planterlong', 'glowtree', ...[0, 1, 2].flatMap((k) => [`crystal_palm${k}`, `fern_tree${k}`])]);
      expect(pieces.filter((t) => !known.has(t)), id).toEqual([]);
      expect(pieces.filter((t) => leftOut(t, { skip: b.decorSkip ?? [], greyStones: !!b.greyStones, city: false })), id).toEqual([]);
      expect(new Set(pieces).size, id).toBe(pieces.length);
    }
  });

  it.each(listed.map((d) => d.id))('%s: scattered as the editor starts it, then listed: the same pieces in the same places and order', (id) => {
    const def = MAPS[id];
    const b = BIOMES[def.biome];
    setBiome(b);
    const seen = (t: string) => !leftOut(t, { skip: b.decorSkip ?? [], greyStones: !!b.greyStones, city: false });
    const map = buildMap(def, 2, def.biome);
    map.border = { ...map.border!, decor: undefined };
    const old = borderScenery(map, b);
    const list = old.pieces().filter(([t]) => BORDER_PIECES[def.biome].includes(t));
    expect(list.length).toBeGreaterThan(100);
    expect(checkMap({ ...def, border: { ...def.border, decor: list } })).toMatchObject({ border: { decor: list } });
    const [was, now] = [placed(old).filter((p) => seen(p.type)), placed(borderScenery(map, b, list))];
    expect(now.map((p) => [p.type, p.tx, p.ty])).toEqual(was.map((p) => [p.type, p.tx, p.ty])); // (a piece's tint is drawn from its tile and its place in the list)
    let off = 0;
    now.forEach((p, i) => p.matrix.elements.forEach((v, k) => (off = Math.max(off, Math.abs(v - was[i].matrix.elements[k])))));
    expect(off).toBeLessThan(0.01);
  });

  it('every map with a border lists its scenery, each piece on the border and one its planet draws (tools/maps/bordures.mjs)', () => {
    for (const d of bordered) {
      expect(d.border!.decor?.length, d.id).toBeGreaterThan(0);
      expect(checkMap(d), d.id).toMatchObject({ border: { decor: d.border!.decor } });
    }
  });

  it('an empty list is a bare border; on another planet the list is not read', () => {
    const def = structuredClone(MAPS['l-anneau-remastered']);
    def.border!.decor = [['gres_tas', -3, 5, 0, 1]];
    setBiome(BIOMES[def.biome]);
    expect(placed(borderScenery(buildMap(def, 2, def.biome), BIOMES[def.biome])).map((p) => [p.type, p.tx, p.ty])).toEqual([['gres_tas', 13, 21]]);
    expect(placed(borderScenery(buildMap(def, 2, def.biome), BIOMES[def.biome], []))).toEqual([]);
    expect(buildMap(def, 2, 'lune').border!.decor).toEqual([]);
    delete def.border!.decor;
    expect(buildMap(def, 2, def.biome).border!.decor).toEqual([]);
  });

  it('a wrong list is refused at the import, saying why', () => {
    const def = MAPS['l-anneau-remastered'];
    const why = (decor: unknown) => checkMap({ ...def, border: { ...def.border, decor } });
    const ok: BorderPiece = ['gres_tas', -3.5, def.size + 2.25, -1.2, 1.4];
    expect(why([ok])).toMatchObject({ border: { decor: [ok] } });
    for (const [bad, said] of [
      ['gres_tas', 'une liste'], [Array(MAX_BORDER_PIECES + 1).fill(ok), 'une liste'], [[['nain', -3, 5, 0, 1]], 'pièce inconnue'], [[['des_agave', -3, 5, 0, 1]], 'pièce inconnue sur cette planète'], [[['__proto__', -3, 5, 0, 1]], 'pièce inconnue'],
      [[['gres_tas', 5, 5, 0, 1]], 'hors de la bordure'], [[['gres_tas', -16.1, 5, 0, 1]], 'hors de la bordure'], [[['gres_tas', -3, 5, 9, 1]], 'orientation'], [[['gres_tas', -3, 5, 0, 50]], 'taille'],
      [[['gres_tas', -3, 5, 0]], '[pièce'], [[['gres_tas', '-3', 5, 0, 1]], '[pièce'], [[['gres_tas', NaN, 5, 0, 1]], '[pièce'], [[ok, null], 'pièce 2'],
    ] as [unknown, string][]) expect(why(bad), said).toContain(said);
    expect(readPieces([['des_agave', -3, 5, 0, 1]], def.size)).toHaveLength(1); // the editor's own file: any planet's
    expect(onBorder(-0.001, 5, 96) && !onBorder(0, 5, 96) && onBorder(96, 5, 96) && !onBorder(112, 5, 96)).toBe(true);
  });
});
