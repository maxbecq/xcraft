import type { Texture, WebGLRenderer } from 'three';

/**
 * A big picture's bytes read off the main thread, on WebKit, where the models' pictures are images (gltf.ts): sent as
 * an image, one of 2048 a side is decoded and converted by the send itself, 12 to 48 ms of a frame; as an ImageBitmap
 * 17 to 23; as plain bytes 1 to 3, the same bytes to the last (xcraft-revues/perf-152/safari-2412/envoi-worker.mjs).
 * The texture keeps its image: a graphics context lost and given back is filled from it again, as before.
 */

/** The pictures' files, for the worker; let go once sent, or all at once by stopReading. */
let files = new WeakMap<object, Blob>();

/** Below this many pixels a picture is sent as it is: decoded quickly enough. */
const BIG = 1536 * 1536;

/** Keeps a picture's file, its address (`image.src`) still good: called as soon as it is loaded. */
export function keepFile(image: HTMLImageElement): void {
  if (image.naturalWidth * image.naturalHeight <= BIG) return;
  void fetch(image.src).then((r) => r.blob()).then((b) => void files.set(image, b), () => {});
}

/** A picture's bytes, four a pixel, rows from the top. */
export interface Pixels { data: Uint8Array; width: number; height: number }

// Decoded without any conversion, then read back through a graphics context of the worker's own (a 2D canvas would
// round the colours of see-through pixels).
const WORKER = `let g;
onmessage = async ({ data: file }) => {
  try {
    const image = await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const { width, height } = image;
    g ??= new OffscreenCanvas(1, 1).getContext('webgl2');
    g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE);
    const t = g.createTexture(), f = g.createFramebuffer(), data = new Uint8Array(width * height * 4);
    g.bindTexture(g.TEXTURE_2D, t);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, image);
    g.bindFramebuffer(g.FRAMEBUFFER, f);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0);
    g.readPixels(0, 0, width, height, g.RGBA, g.UNSIGNED_BYTE, data);
    const bad = g.getError() || g.isContextLost();
    g.deleteFramebuffer(f);
    g.deleteTexture(t);
    image.close();
    if (bad) postMessage(null);
    else postMessage({ data, width, height }, [data.buffer]);
  } catch { postMessage(null); }
};`;

/** undefined: not started yet; null: it cannot, or it failed once: the pictures are sent as they are from then on. */
let worker: Worker | null | undefined;
/** A picture not read by then is sent as it is (ms). */
const PATIENCE_MS = 3000;

/** The bytes of a texture's picture, asked for one at a time; null when it has to be sent as it is (or already was). */
export function readPixels(renderer: WebGLRenderer, t: Texture): Promise<Pixels | null> | null {
  const image = t.image as HTMLImageElement;
  const file = files.get(image);
  if (!file || worker === null) return null;
  files.delete(image);
  if ((renderer.properties.get(t.source) as { __version?: number }).__version === t.source.version) return null;
  try {
    if (!worker) {
      const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
      worker = new Worker(url);
      URL.revokeObjectURL(url);
    }
  } catch {
    worker = null;
    return null;
  }
  const w = worker;
  return new Promise<Pixels | null>((done) => {
    const end = (p: Pixels | null) => {
      clearTimeout(late);
      if (!p || p.width !== image.naturalWidth || p.height !== image.naturalHeight) {
        w.terminate();
        worker = p = null;
      }
      done(p);
    };
    const late = setTimeout(() => end(null), PATIENCE_MS);
    w.onmessage = (e: MessageEvent<Pixels | null>) => end(e.data);
    w.onerror = () => end(null);
    w.postMessage(file);
  });
}

/** Sends a texture's picture to the graphics chip as these bytes, its image back in its place at once. */
export function sendPixels(renderer: WebGLRenderer, t: Texture, pixels: Pixels): void {
  const image: unknown = t.image;
  const data = t as Texture & { isDataTexture?: boolean };
  t.image = pixels;
  data.isDataTexture = true;
  try {
    renderer.initTexture(t);
  } finally {
    t.image = image;
    delete data.isDataTexture;
  }
}

/** The warm-up over: the worker and the files left let go. */
export function stopReading(): void {
  files = new WeakMap();
  worker?.terminate();
  worker = undefined;
}
