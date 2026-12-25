import { ImageBitmapLoader, ImageLoader, type LoadingManager, type Material, Mesh, MeshStandardMaterial, type Object3D, SRGBColorSpace, Texture, TextureLoader } from 'three';
import { GLTFLoader as Base, type GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { keepFile } from './pixels';
import { keep, WEBKIT } from './kept';

/** Phones and tablets (touch): their graphics memory is the page's own, and a page that takes too much is killed. */
export const SMALL = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
/** A model's picture is no wider or taller than this on a phone or tablet (pixels): see setSmallTexture. */
let smallTexture = 1024;
/**
 * The cap for the levels below haute (main.ts, before any model loads): 512. 0.9.284 on an iPhone restarted by
 * itself twice (the user, 20/12): Les Ponts held about 870 MB of pictures on the graphics chip after 30 s, the
 * models' 1024 ones taken twice (the game's and the portrait's) and a decoded copy of each kept by the page.
 */
export function setSmallTexture(max: number): void {
  smallTexture = max;
}

/** A picture of `w` by `h` brought within `max` a side, its shape kept. */
export function fit(w: number, h: number, max: number): [number, number] {
  const k = Math.min(1, max / Math.max(w, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

/**
 * The models' pictures over `max` a side, drawn smaller. Thor's is 4096 by 4352: 91 MB on the graphics chip with its
 * smaller copies, in the game's picture and again in the portrait's own, where a 1024 one is 5 MB; on a phone he
 * stands a hundred pixels tall. On an iPhone a long game with the gods on the map loaded again by itself (the user,
 * 08/12): the page killed for want of memory.
 */
function shrink(scenes: Object3D[], max: number): Promise<unknown> {
  const done = new Set<Texture>();
  const later: Promise<void>[] = [];
  const bitmaps = new Map<ImageBitmap, Promise<ImageBitmap>>(); // a picture two textures share is resized once
  for (const scene of scenes) scene.traverse((o) => {
    for (const m of [(o as Mesh).material].flat() as (Material | undefined)[]) for (const t of Object.values(m ?? {}) as (Texture | undefined)[]) {
      const image = t?.isTexture && !done.has(t) ? (t.image as (CanvasImageSource & { width: number; height: number }) | undefined) : undefined;
      if (!t || !image) continue;
      done.add(t);
      if (!(image.width > max || image.height > max) || (t as { isCompressedTexture?: boolean }).isCompressedTexture) continue;
      // Chromium, a model's own picture: resized as it is read, no canvas to be emptied by a crash of the graphics
      // process (kept.ts), and none kept in memory.
      if (!WEBKIT && typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) {
        const [resizeWidth, resizeHeight] = fit(image.width, image.height, max);
        let small = bitmaps.get(image);
        if (!small) bitmaps.set(image, (small = createImageBitmap(image, { resizeWidth, resizeHeight, resizeQuality: 'medium', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })));
        later.push(small.then((b) => void (image.close(), (t.image = b), (t.needsUpdate = true))));
        continue;
      }
      const c = document.createElement('canvas');
      [c.width, c.height] = fit(image.width, image.height, max);
      const ctx = c.getContext('2d');
      if (!ctx) continue;
      ctx.drawImage(image, 0, 0, c.width, c.height);
      (image as { close?: () => void }).close?.(); // an ImageBitmap's pixels go at once
      t.image = c;
      t.needsUpdate = true;
      if (WEBKIT) later.push(asImage(c).then((im) => void (im && ((t.image = im), (t.needsUpdate = true)))));
      else keep(t);
    }
  });
  return Promise.all(later);
}

/**
 * A smaller copy made an image (lossless PNG), its canvas let go. On WebKit a canvas's pixels stay for good, on the
 * graphics side (IOSurface): 51 MB on a four-player Sanctuaire, the iPhone's page killed for want of memory (point 434,
 * 0.9.287). An image's decoded pixels may be dropped once on the graphics chip and decoded again if ever needed (a lost
 * context given back), as the models' own pictures (WEBKIT above). Null if it could not be made: the canvas stays.
 */
function asImage(c: HTMLCanvasElement): Promise<HTMLImageElement | null> {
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
      c.width = c.height = 0; // the canvas's pixels go at once
      return im;
    })
    .catch(() => null);
}

/** `t`, its picture in, within smallTexture a side on phones and tablets as the models' are. */
export async function capped(t: Texture): Promise<Texture> {
  if (SMALL) await shrink([new Mesh(undefined, new MeshStandardMaterial({ map: t }))], smallTexture);
  return t;
}

/** A picture apart from the models into `t`, by their rules: off the main thread, but on WebKit an image; within
 * smallTexture on phones and tablets; a colour one sent as plain bytes whatever its size, so its shader is known before it is in (see quick). */
export function loadPicture(url: string, colour: boolean): Texture {
  const t = new Texture();
  t.flipY = false;
  if (colour) Object.assign(t, { colorSpace: SRGBColorSpace, isVideoTexture: true, update: () => {} });
  void (async () => {
    t.image = WEBKIT ? await new ImageLoader().loadAsync(url) : await new ImageBitmapLoader().setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).loadAsync(url);
    await capped(t);
    t.needsUpdate = true;
  })().catch((e) => console.warn(url, e));
  return t;
}

/** Over this many pixels a model's colour picture is sent to the graphics chip as plain bytes (see quick); ?srgb8 keeps the sRGB upload. */
const BIG = typeof location !== 'undefined' && new URLSearchParams(location.search).has('srgb8') ? Infinity : 1536 * 1536;

/**
 * The models' big colour pictures sent as plain bytes and read back to linear in the shader, the way three already
 * does for videos (isVideoTexture: an RGBA8 upload and sRGBTransferEOTF where the map or emissive map is sampled).
 * On Chrome's Metal back end an sRGB upload of a god's 2048 by 2560 picture held the page 30 to 46 ms, the same in
 * plain bytes 4.5 (xcraft-revues/perf-152/nuit/upl.mjs): the early game's hitches as the late warm-up readied the
 * other camps' gods. Below BIG nothing changes (1024 a side, under a millisecond).
 */
export function quick(scenes: Object3D[]): void {
  for (const scene of scenes) scene.traverse((o) => {
    for (const m of [(o as Mesh).material].flat() as ({ map?: Texture | null; emissiveMap?: Texture | null } | undefined)[]) for (const t of [m?.map, m?.emissiveMap]) {
      const image = t?.isTexture ? (t.image as { width?: number; height?: number } | undefined) : undefined;
      if (!t || !image || t.colorSpace !== SRGBColorSpace || (image.width ?? 0) * (image.height ?? 0) <= BIG) continue;
      // three calls a video's update() before each use: nothing to refresh here
      Object.assign(t, { isVideoTexture: true, update: () => {} });
    }
  });
}

/**
 * The game's glTF loader. On WebKit the models' pictures load as images, not ImageBitmaps (three's choice for Safari
 * 17 and later): an iPhone back from the background lost its graphics context and, given it back, uploads every
 * texture again from what the page holds; it had dropped the bitmaps' pixels meanwhile, so the models came out black
 * (the user, 0.9.253: the Porte d'Asgard, the Z egg, the Yggdrasill's trunk), while an image is decoded again from its
 * file. Elsewhere unchanged. On phones and tablets the pictures are also kept within smallTexture a side (shrink).
 */
export class GLTFLoader extends Base {
  constructor(manager?: LoadingManager) {
    super(manager);
    if (WEBKIT) this.register((parser: GLTFParser) => {
      const o = parser.options as { manager?: LoadingManager; crossOrigin?: string; requestHeader?: Record<string, string> };
      const images = new TextureLoader(o.manager);
      images.setCrossOrigin(o.crossOrigin ?? 'anonymous');
      images.setRequestHeader(o.requestHeader ?? {});
      // The big ones' files kept for the late warm-up, their addresses let go right after; phones and tablets shrink theirs.
      const load = images.load.bind(images);
      if (!SMALL) images.load = (url, onLoad, onProgress, onError) => load(url, (t) => (keepFile(t.image as HTMLImageElement), onLoad?.(t)), onProgress, onError);
      (parser as unknown as { textureLoader: TextureLoader }).textureLoader = images;
      return { name: 'XCRAFT_images' };
    });
  }

  override parse(data: ArrayBuffer | string, path: string, onLoad: (gltf: GLTF) => void, onError?: (event: ErrorEvent) => void): void {
    // The smaller copies made images first (WebKit), the model handed over then.
    super.parse(data, path, (gltf) => void (SMALL ? shrink(gltf.scenes, smallTexture) : Promise.resolve()).then(() => (quick(gltf.scenes), onLoad(gltf))).catch((e) => onError?.(e)), onError);
  }
}
export type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
