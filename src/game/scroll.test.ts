import { describe, expect, it, vi } from 'vitest';
import { edgeBottom } from './scroll';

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
