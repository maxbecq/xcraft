import { describe, expect, it, vi } from 'vitest';
import { Mesh, Texture } from 'three';
import { GARDEN, gardenPiece } from './garden';

// No DOM here: a canvas whose 2D context takes every drawing call and does nothing.
vi.mock('./canvas', () => {
  const noop = (): unknown => new Proxy(() => undefined, { get: (_, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : noop()), set: () => true });
  return { canvas2d: (w: number, h = w) => [{ width: w, height: h }, noop()] };
});

// Nor any image loading: the planters' stone picture an empty texture.
vi.mock('./textures', () => ({ picture: () => new Texture() }));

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
