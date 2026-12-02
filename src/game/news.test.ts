import { describe, expect, it } from 'vitest';
import LOG from '../../public/changelog.json';
import { compareVersions, type Release, releasesSince } from './news';

describe('Nouveautés', () => {
  it('compare les versions nombre par nombre', () => {
    expect(compareVersions('0.9.99', '0.9.100')).toBeLessThan(0);
    expect(compareVersions('0.9.100', '0.9.99')).toBeGreaterThan(0);
    expect(compareVersions('0.9.214', '0.9.214')).toBe(0);
    expect(compareVersions('1.0', '0.9.300')).toBeGreaterThan(0);
  });

  it('montre les versions après la dernière vue jusqu’à l’actuelle, la plus récente en haut', () => {
    const log = ['0.9.98', '0.9.100', '0.9.99', '0.9.101', '0.9.102'].map((version) => ({ version, date: '2026-12-01', sections: [] }));
    expect(releasesSince(log, '0.9.98', '0.9.101').map((r) => r.version)).toEqual(['0.9.101', '0.9.100', '0.9.99']);
    expect(releasesSince(log, '0.9.101', '0.9.101')).toEqual([]);
    expect(releasesSince(log, null, '0.9.100').map((r) => r.version)).toEqual(['0.9.100', '0.9.99', '0.9.98']);
  });

  it('le journal : une entrée par version, au plus 8 lignes chacune', () => {
    const log = LOG as Release[];
    expect(new Set(log.map((r) => r.version)).size).toBe(log.length);
    for (const r of log) {
      expect(r.date, r.version).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const lines = r.sections.flatMap((s) => s.lines);
      expect(lines.length, r.version).toBeGreaterThan(0);
      expect(lines.length, r.version).toBeLessThanOrEqual(8);
    }
  });
});
