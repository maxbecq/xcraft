import { describe, expect, it } from 'vitest';
import { Mesh } from 'three';
import { GARDEN, gardenPiece } from './garden';

describe('the violet gardens', () => {
  it('draws each of its pieces, marked so decor.ts leaves their colours alone, and nothing else', () => {
    for (const type of GARDEN) {
      const meshes: Mesh[] = [];
      gardenPiece(type)!.traverse((o) => o instanceof Mesh && meshes.push(o));
      expect(meshes.length).toBeGreaterThan(1);
      for (const m of meshes) expect((m.material as { userData: { garden?: boolean } }).userData.garden).toBe(true);
    }
    expect(gardenPiece('rocks_a')).toBeNull();
  });
});
