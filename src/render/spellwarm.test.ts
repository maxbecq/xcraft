import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { spellSamples } from './effects';

beforeEach(() => {
  const picture = (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
  const ctx = new Proxy({ createImageData: picture, getImageData: (_x: number, _y: number, w: number, h: number) => picture(w, h) } as Record<string, unknown>, { get: (o: Record<string, unknown>, k: string) => (o[k] ??= () => ctx) });
  vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => ctx }), createElementNS: () => ({ style: {}, addEventListener() {}, removeEventListener() {} }) });
});
afterEach(() => vi.unstubAllGlobals());

it.each(['humains', 'isdaris', 'dieux', 'z'])("the warm-up gets what the spells of %s draw, kept and in no scene", (faction) => {
  const samples = spellSamples(faction);
  expect(samples.length).toBeGreaterThan(0);
  for (const o of samples) expect([o.parent, o.userData.keep]).toEqual([null, true]);
});
