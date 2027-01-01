import { CanvasTexture, type Texture } from 'three';

/** Safari and every browser on an iPhone or iPad (WebKit), not Chrome, Edge or Android's. */
export const WEBKIT = typeof navigator !== 'undefined' && /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|Android/.test(navigator.userAgent);

/*
 * When Chromium's graphics process crashes, canvases (and the ImageBitmaps made from them) come back empty for good:
 * black ground, black models on a phone (points 586 and 438). A texture drawn once on a canvas keeps its picture
 * compressed (PNG, a few per cent of its pixels) and gets it back only after a lost context. On WebKit no such report,
 * and an iPhone has no memory to spare: a canvas's pixels stay there on the graphics side, beside the texture's own, for
 * as long as it is held (backlog 646: 27 MB with four camps). The texture is given the same picture as an image, whose
 * decoded pixels may be dropped and decoded again after a lost context (gltf.ts asImage), and lets its canvas go.
 */
const pictures = new Map<Texture, Blob>();
/** What a canvas waits for before it is read: reading it holds the page for all the graphics chip has under way, up to
 * 600 ms in the menu (764), whose preparation sets this (menuwarm.ts). Otherwise only the caller's own turn. */
export const reading = { turn: (): Promise<void> => Promise.resolve() };

/** A picture from its PNG bytes. */
async function decoded(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  const im = new Image();
  im.src = url;
  try {
    await im.decode();
  } finally {
    URL.revokeObjectURL(url); // the image keeps its own bytes
  }
  return im;
}

/** Keeps the picture now on `t`'s canvas: once when it is made, again if the canvas is drawn anew. */
export function keep(t: Texture): void {
  const c = t.image as HTMLCanvasElement | undefined;
  if (!c?.toBlob) return;
  // After the caller's own turn: what it still draws on the canvas is in.
  void reading.turn().then(() => c.toBlob((blob) => {
    if (!blob || t.image !== c) return; // given another picture meanwhile
    if (WEBKIT) return void decoded(blob).then((im) => void (t.image === c && (t.image = im)), () => {}); // (not sent again: the same pixels)
    if (!pictures.has(t)) t.addEventListener('dispose', () => pictures.delete(t));
    pictures.set(t, blob);
  }, 'image/png'));
}

/** Every kept texture given its picture back, its clones too (they share it, but are each sent again on their own). */
export async function restore(): Promise<void> {
  await Promise.all([...pictures].map(async ([t, blob]) => {
    const im = await decoded(blob).catch(() => null);
    if (!im) return;
    t.image = im;
    for (const twin of t instanceof KeptTexture ? t.twins : [t]) twin.needsUpdate = true;
  }));
}
// The event does not bubble: caught on its way down, whichever canvas lost its context.
if (typeof document !== 'undefined') document.addEventListener?.('webglcontextrestored', () => void restore(), true);

/** The texture of a canvas drawn once, kept. A canvas drawn again and again during play keeps CanvasTexture. */
export class KeptTexture extends CanvasTexture {
  /** This texture and its clones. */
  twins = new Set<Texture>([this]);

  constructor(c?: HTMLCanvasElement) {
    super(c!); // none when three clones it: the clone shares the picture
    if (c) keep(this);
  }

  override copy(source: this): this {
    super.copy(source);
    this.twins = source.twins.add(this);
    return this;
  }
}
