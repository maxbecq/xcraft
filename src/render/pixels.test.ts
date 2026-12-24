import { Texture, type WebGLRenderer } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { keepFile, type Pixels, readPixels, sendPixels, stopReading } from './pixels';

const picture = (side = 2048) => ({ naturalWidth: side, naturalHeight: side, src: 'blob:x' }) as HTMLImageElement;
const renderer = (sent?: number, initTexture: (t: Texture) => void = () => {}) => ({ properties: { get: () => ({ __version: sent }) }, initTexture }) as unknown as WebGLRenderer;
const bytes = (side = 2048): Pixels => ({ data: new Uint8Array(4), width: side, height: side });

/** A texture whose picture's file is kept, and a worker answering `answer`. */
async function ready(answer: Pixels | null, side = 2048): Promise<{ t: Texture; ended: () => number }> {
  let ended = 0;
  vi.stubGlobal('fetch', async () => new Response('x'));
  vi.stubGlobal('Worker', class {
    onmessage?: (e: { data: Pixels | null }) => void;
    postMessage() { queueMicrotask(() => this.onmessage?.({ data: answer })); }
    terminate() { ended++; }
  });
  const t = new Texture(picture(side));
  t.needsUpdate = true;
  keepFile(t.image as HTMLImageElement);
  await new Promise((r) => setTimeout(r, 5));
  return { t, ended: () => ended };
}

afterEach(() => {
  stopReading();
  vi.unstubAllGlobals();
});

describe('a big picture sent as its bytes (Safari)', () => {
  it('sends the bytes, the texture keeping its image for a graphics context given back', () => {
    const image = picture();
    const t = new Texture(image);
    const p = bytes();
    let seen: unknown[] = [];
    sendPixels(renderer(undefined, (x) => void (seen = [x.image, (x as { isDataTexture?: boolean }).isDataTexture])), t, p);
    expect(seen).toEqual([p, true]);
    expect(t.image).toBe(image);
    expect('isDataTexture' in t).toBe(false);
    expect(() => sendPixels(renderer(undefined, () => { throw new Error('lost'); }), t, p)).toThrow();
    expect(t.image).toBe(image);
    expect('isDataTexture' in t).toBe(false);
  });

  it('reads a big picture once, never a small one nor one already sent', async () => {
    const p = bytes();
    const { t } = await ready(p);
    expect(await readPixels(renderer(), t)).toBe(p);
    expect(readPixels(renderer(), t)).toBeNull(); // its file let go
    expect(readPixels(renderer(), (await ready(p, 1024)).t)).toBeNull();
    const sent = (await ready(p)).t;
    expect(readPixels(renderer(sent.source.version), sent)).toBeNull();
  });

  it('gives up on the worker once it fails, the pictures sent as they are', async () => {
    const { t, ended } = await ready(null);
    expect(await readPixels(renderer(), t)).toBeNull();
    expect(ended()).toBe(1);
    expect(readPixels(renderer(), (await ready(bytes())).t)).toBeNull();
  });
});
