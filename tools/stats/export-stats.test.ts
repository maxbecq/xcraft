import { describe, expect, it } from 'vitest';
import { inflateRawSync } from 'node:zlib';
import * as data from '../../src/data';
import balance from '../../src/balance.json';
// @ts-expect-error plain .mjs tool, no types
import { perClass, sheets, xlsx } from './export-stats.mjs';

const book: { name: string; rows: unknown[] }[] = sheets(data, balance, 'test');
const names = (camp: string) => new Set(book.find((s) => s.name === camp)!.rows.filter(Array.isArray).map((r) => (r as unknown[])[1]));

describe('export des stats', () => {
  it('un onglet par camp, plus les règles et la légende', () => {
    expect(book.map((s) => s.name)).toEqual(['Humains', 'Z', 'Isdaris', 'Dieux', 'Règles', 'Légende']);
  });
  it('chaque unité, chaque bâtiment et chaque amélioration de chaque camp', () => {
    const camp = { humains: 'Humains', z: 'Z', isdaris: 'Isdaris', dieux: 'Dieux' } as const;
    for (const [k, d] of Object.entries(data.DEFS)) {
      if (d.kind === 'resource') continue;
      expect(names(camp[d.faction]).has(k), k).toBe(true);
    }
  });
  it('dégâts par classe comme la sim : vs, sinon dégâts plus bonus machine et bâtiment', () => {
    expect(perClass({ damage: 10, vs: [1, 2, 3, 4, 5], range: 1, cooldown: 1 })).toEqual([1, 2, 3, 4, 5]);
    expect(perClass({ damage: 10, vsMechanical: 2, vsStructure: 5, range: 1, cooldown: 1 })).toEqual([10, 10, 12, 12, 17]);
  });
  it('un classeur zip lisible, une feuille par onglet', () => {
    const buf: Buffer = xlsx([{ name: 'A & B', rows: [{ title: 'T' }, { head: ['x'] }, ['<y>', 3]] }]);
    expect(buf.subarray(0, 2).toString()).toBe('PK');
    // first entry: [Content_Types].xml, deflated right after its 30-byte header and name
    const nameLen = buf.readUInt16LE(26);
    const xml = inflateRawSync(buf.subarray(30 + nameLen, 30 + nameLen + buf.readUInt32LE(18))).toString();
    expect(xml).toContain('/xl/worksheets/sheet1.xml');
  });
});
