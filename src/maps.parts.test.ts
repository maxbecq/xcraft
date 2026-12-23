import { describe, expect, it } from 'vitest';
import { checkMap } from './mapcheck';
import { unplayable } from './mapplay';
import { MAPS, type MapFile, buildMap } from './maps';

/** Carrefour - remastered (four quarter turns) with a slit in part 2 alone, and scenery: in the middle, in every part, in one. */
const broken = (): MapFile => {
  const m = structuredClone(MAPS['carrefour-remastered']);
  m.terrain.push({ shape: 'rect', from: [1, 45], to: [2, 45], chasm: true, part: 1 });
  m.decor = [
    { kind: 'octahedron', at: [55.5, 55.5], size: 2.6 },
    { kind: 'gate', at: [40.5, 30.5], dir: 'E' },
    { kind: 'gate', at: [30.5, 40.5], dir: 'S' },
    { kind: 'overflow', at: [5, 40], to: [11, 44], part: 0 },
    { kind: 'fall', at: [55.5, 0], dir: 'N', size: 6 },
  ];
  return m;
};
const read = (edit: (m: Record<string, unknown>) => void) => {
  const m = broken() as unknown as Record<string, unknown>;
  edit(m);
  return checkMap(m, false);
};

describe('une forme ou un décor limités à une part (« part »)', () => {
  it('la forme n’est que dans sa part : la fente de la part 2, pas ailleurs', () => {
    const m = buildMap(broken(), 4);
    const W = m.width;
    // Part 1 (tile 1, 45): the same spot in the other parts, by quarter turns (x, y) → (W-1-y, x).
    const spots = [[1, 45], [W - 1 - 45, 1], [W - 1 - 1, W - 1 - 45], [45, W - 1 - 1]];
    expect(spots.map(([x, y]) => m.chasm![y * W + x])).toEqual([0, 1, 0, 0]);
  });

  it('le décor est tourné pour chaque part, celui du milieu une seule fois, celui d’une part dans la sienne seulement', () => {
    const m = buildMap(broken(), 4);
    expect(m.decor!.filter((d) => d.kind === 'octahedron')).toEqual([{ kind: 'octahedron', at: [55.5, 55.5], size: 2.6 }]);
    expect(m.decor!.filter((d) => d.kind === 'gate')).toHaveLength(8);
    expect(m.decor!.filter((d) => d.kind === 'overflow')).toEqual([{ kind: 'overflow', at: [5, 40], to: [12, 45], size: 1 }]);
    // The fall at the top edge turned a quarter: on the right edge, flowing east.
    expect(m.decor!.filter((d) => d.kind === 'fall').map((d) => [d.at, d.dir])).toContainEqual([[111, 55.5], 'E']);
  });

  it('une brisure hors des trajets : chaque part à égalité de marche avec la première, à 2, 3 et 4 joueurs', () => {
    expect(unplayable(broken())).toBeNull();
  });

  it('refuse une brisure posée sur un trajet : les parts ne sont plus à égalité', () => {
    const m = broken();
    // A long narrow pool across the part 2's way out from its natural: a longer walk round it, no base cut off.
    m.terrain.push({ shape: 'rect', from: [36, 34], to: [37, 56], chasm: true, part: 1 });
    expect(unplayable(m)).toMatch(/plus à égalité/);
  });

  it('lit « part » et « decor », refuse ce qui n’en est pas', () => {
    expect(typeof read(() => {})).toBe('object');
    expect(read((m) => ((m.terrain as object[])[0] = { ...(m.terrain as object[])[0], part: 4 }))).toMatch(/part/);
    expect(read((m) => (m.terrain as object[]).push({ shape: 'ramp', at: [40, 40], up: 'N', width: 3, level: 0, part: 1 }))).toMatch(/rampe/);
    expect(read((m) => (m.decor as object[]).push({ kind: 'fontaine', at: [5, 5] }))).toMatch(/kind/);
    expect(read((m) => (m.decor as object[]).push({ kind: 'islet', at: [5, 5] }))).toMatch(/to/);
    expect(read((m) => (m.decor as object[]).push({ kind: 'arch', at: [5, 5], to: [6, 6] }))).toMatch(/to/);
    expect(read((m) => (m.decor as object[]).push({ kind: 'arch', at: [5, 5], dir: 'NE' }))).toMatch(/dir/);
    expect(read((m) => (m.decor as object[]).push({ kind: 'arch', at: [5, 5], couleur: 1 }))).toMatch(/champ inconnu/);
  });
});
