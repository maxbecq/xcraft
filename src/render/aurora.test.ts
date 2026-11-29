import { DataTexture, type Mesh, type ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { createMatch } from '../sim/setup';
import { Aurora, openings } from './aurora';

describe('aurora over mineral fields', () => {
  it('finds each geode opening on the field, above the ground, looking up', () => {
    for (let id = 0; id < 8; id++) {
      const list = openings(id);
      expect(list.length).toBeGreaterThanOrEqual(4);
      expect(list.filter((o) => o.part >= 0).map((o) => o.part)).toEqual([0, 1, 2]);
      for (const o of list) {
        expect(Math.hypot(o.at.x, o.at.z)).toBeLessThan(0.9);
        expect(o.at.y).toBeGreaterThan(0);
        expect(o.axis.y).toBeGreaterThan(0.8);
      }
    }
  });

  it('draws every field and well in one mesh and tracks what each has left', () => {
    const w = createMatch(['humains', 'humains']);
    const fields = [...w.entities.values()].filter((e) => e.type === 'minerai');
    const wells = [...w.entities.values()].filter((e) => e.type === 'puits');
    const a = new Aurora(w.map, w, new DataTexture(new Uint8Array(w.map.width * w.map.height), w.map.width, w.map.height));
    expect(a.root.children.length).toBe(1);
    const geodes = fields.reduce((n, e) => n + openings(e.id).length, 0);
    expect((a.root.children[0] as Mesh).geometry.index!.count).toBe((geodes * (8 + 3) + wells.length * (48 * 3 + 7 * 8 + 14)) * 6);
    const left = () => ((a.root.children[0] as Mesh).material as ShaderMaterial).uniforms.left.value.image.data as Uint8Array;
    a.update(0.1, () => true);
    expect(left()[0]).toBe(240);
    fields[0].amount = Math.round((fields[0].def as { amount: number }).amount / 2);
    w.entities.delete(fields[1].id);
    a.update(0.1, () => false);
    expect(left()[0]).toBe(120);
    expect(left()[1]).toBe(0);
    // A field just above a small geode's threshold (as units.ts shows it) stays above it once quantised.
    const def = (fields[0].def as { amount: number }).amount;
    for (const t of [0.25, 0.5, 0.75]) {
      fields[0].amount = Math.floor(def * t) + 1;
      a.update(0.1, () => false);
      expect(left()[0]).toBeGreaterThan(t * 240);
      fields[0].amount = Math.floor(def * t);
      a.update(0.1, () => false);
      expect(left()[0]).toBeLessThanOrEqual(t * 240);
    }
    if (wells.length) expect(left()[fields.length]).toBe(0); // a taken or unknown well: no light
    a.update(0.1, () => true);
    if (wells.length) expect(left()[fields.length]).toBe(240);
  });
});
