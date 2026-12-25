import { CanvasTexture } from 'three';

/** Safari and every browser on an iPhone or iPad (WebKit), not Chrome, Edge or Android's. */
export const WEBKIT = typeof navigator !== 'undefined' && /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|Android/.test(navigator.userAgent);

/**
 * A canvas made an image (lossless PNG); null if it could not be, the canvas stays. When Chromium's graphics process
 * crashes, canvases and ImageBitmaps drawn from them come back empty for good: black ground, black models on a phone
 * (points 586 and 438). An image keeps its own bytes and is decoded again. It is lighter on WebKit too, where a
 * canvas's pixels stay on the graphics side (point 434).
 */
export function asImage(c: HTMLCanvasElement): Promise<HTMLImageElement | null> {
  return new Promise<Blob | null>((done) => c.toBlob(done, 'image/png'))
    .then(async (blob) => {
      if (!blob) return null;
      const url = URL.createObjectURL(blob);
      const im = new Image();
      im.src = url;
      try {
        await im.decode();
      } finally {
        URL.revokeObjectURL(url); // the image keeps its own bytes
      }
      return im;
    })
    .catch(() => null);
}

/**
 * The texture of a canvas drawn once: its picture swapped for an image as soon as it is drawn (asImage), so that it
 * outlives a crash of the graphics process. A canvas drawn again and again during play keeps CanvasTexture. Left as it is on
 * WebKit (no such report there, and a second copy of each picture is memory an iPhone lacks).
 */
export class KeptTexture extends CanvasTexture {
  constructor(c?: HTMLCanvasElement) {
    super(c!); // none when three clones it: the clone shares the picture
    if (c) this.keep();
  }

  /** Swaps the canvas now held for its image; again after a new canvas was given to `image`. */
  keep(): void {
    const c = this.image as HTMLCanvasElement;
    if (!c?.toBlob || WEBKIT) return;
    // After the caller's own turn: what it still draws on the canvas is in.
    queueMicrotask(() => void asImage(c).then((im) => void (im && this.image === c && (this.image = im as unknown as HTMLCanvasElement))));
  }
}
