import { afterEach, expect, test, vi } from 'vitest';
import { KeptTexture } from './kept';

afterEach(() => vi.unstubAllGlobals());

// A texture left on its canvas comes back black after Chromium's graphics process crashes (points 586, 438).
test('a texture drawn once on a canvas is swapped for an image', async () => {
  class Img { src = ''; decode = () => Promise.resolve(); }
  vi.stubGlobal('Image', Img);
  const c = { toBlob: (done: (b: Blob) => void) => done(new Blob()) } as unknown as HTMLCanvasElement;
  const t = new KeptTexture(c);
  const copy = t.clone();
  await vi.waitFor(() => expect(t.image).toBeInstanceOf(Img));
  expect(copy.image).toBe(t.image);
});

// Left on a canvas: the two drawn again during play (zfx's screens, the particles' sheet).
test('no other texture of the renderer stays on a canvas', () => {
  const sources = import.meta.glob('./*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  const left = Object.entries(sources)
    .filter(([f]) => !f.endsWith('.test.ts') && f !== './kept.ts')
    .flatMap(([f, text]) => (text.match(/new CanvasTexture\(/g) ?? []).map(() => f));
  expect(left.sort()).toEqual(['./particles.ts', './zfx.ts']);
});
