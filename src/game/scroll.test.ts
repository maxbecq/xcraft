import { describe, expect, it, vi } from 'vitest';
import { edgeBottom, pressedEdge } from './scroll';

// The settings read the page's address and saved options as they load.
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.location ??= { search: '', hash: '', hostname: 'localhost' };
  g.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  g.matchMedia ??= () => ({ matches: false, addEventListener() {} });
});

describe('edgeBottom', () => {
  it('runs along the console top in the classic interface', () => expect(edgeBottom(false, 800, 1080)).toBe(800));
  it('is the screen bottom without a console', () => expect(edgeBottom(false, undefined, 1080)).toBe(1080));
  // body.alt .console covers the whole screen, so its top is 0: the bottom band must not end there.
  it('is the screen bottom in the alternative interface', () => expect(edgeBottom(true, 0, 1080)).toBe(1080));
});

describe('pressedEdge (fullscreen, or the pointer held)', () => {
  const at = (x: number, y: number) => pressedEdge(x, y, 1920, 1080, 3);
  it('scrolls only against the edge, at full speed', () => {
    expect(at(960, 540)).toEqual([0, 0]);
    expect(at(40, 540)).toEqual([0, 0]); // no band any more
    expect(at(0, 540)).toEqual([-1, 0]);
    expect(at(1919, 540)).toEqual([1, 0]);
    expect(at(960, 0)).toEqual([0, 1]);
    expect(at(960, 1079)).toEqual([0, -1]);
  });
  it('scrolls diagonally in a corner', () => expect(at(1919, 1079)).toEqual([1, -1]));
});
