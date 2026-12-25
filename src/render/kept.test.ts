import { afterEach, expect, test, vi } from 'vitest';
import { KeptTexture, restore } from './kept';

afterEach(() => vi.unstubAllGlobals());

// A texture left to its canvas comes back black after Chromium's graphics process crashes (points 586, 438).
test('a kept texture and its clone get their picture back after a lost context', async () => {
  class Img { src = ''; decode = () => Promise.resolve(); }
  vi.stubGlobal('Image', Img);
  const c = { toBlob: (done: (b: Blob) => void) => done(new Blob()) } as unknown as HTMLCanvasElement;
  const t = new KeptTexture(c);
  const copy = t.clone();
  await Promise.resolve();
  expect(t.image).toBe(c); // nothing swapped, nothing decoded, until a context is lost
  const [v, w] = [t.version, copy.version];
  await restore();
  expect(t.image).toBeInstanceOf(Img);
  expect(copy.image).toBe(t.image);
  expect(t.version).toBeGreaterThan(v);
  expect(copy.version).toBeGreaterThan(w);
});

// Left on a canvas: zfx's screens, drawn again and again while they show.
test('no other texture of the renderer stays on a canvas', () => {
  const sources = import.meta.glob('./*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  const left = Object.entries(sources)
    .filter(([f]) => !f.endsWith('.test.ts') && f !== './kept.ts')
    .flatMap(([f, text]) => (text.match(/new CanvasTexture\(/g) ?? []).map(() => f));
  expect(left.sort()).toEqual(['./zfx.ts']);
});
