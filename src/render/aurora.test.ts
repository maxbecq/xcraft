import { DataTexture, type ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { createMatch } from '../sim/setup';
import { Aurora } from './aurora';

describe('aurora over mineral fields', () => {
  it('builds one mesh for all fields and tracks what each has left', () => {
    const w = createMatch(['humains', 'humains']);
    const fields = [...w.entities.values()].filter((e) => e.type === 'minerai');
    const a = new Aurora(w.map, w, new DataTexture(new Uint8Array(w.map.width * w.map.height), w.map.width, w.map.height));
    expect(a.mesh.geometry.index!.count).toBe(fields.length * 3 * 10 * 6);
    const left = () => ((a.mesh.material as ShaderMaterial).uniforms.left.value as DataTexture).image.data as Uint8Array;
    a.update(0.1);
    expect(left()[0]).toBe(255);
    fields[0].amount = Math.round((fields[0].def as { amount: number }).amount / 2);
    w.entities.delete(fields[1].id);
    a.update(0.1);
    expect(left()[0]).toBeGreaterThan(120);
    expect(left()[0]).toBeLessThan(135);
    expect(left()[1]).toBe(0);
  });
});
