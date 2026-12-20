import { type LoadingManager, type Material, type Mesh, type Object3D, type Texture, TextureLoader } from 'three';
import { GLTFLoader as Base, type GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** Safari and every browser on an iPhone or iPad (WebKit), not Chrome, Edge or Android's. */
const WEBKIT = typeof navigator !== 'undefined' && /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|Android/.test(navigator.userAgent);

/** Phones and tablets (touch): their graphics memory is the page's own, and a page that takes too much is killed. */
const SMALL = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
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
function shrink(scenes: Object3D[], max: number): void {
  const done = new Set<Texture>();
  for (const scene of scenes) scene.traverse((o) => {
    for (const m of [(o as Mesh).material].flat() as (Material | undefined)[]) for (const t of Object.values(m ?? {}) as (Texture | undefined)[]) {
      const image = t?.isTexture && !done.has(t) ? (t.image as (CanvasImageSource & { width: number; height: number }) | undefined) : undefined;
      if (!t || !image) continue;
      done.add(t);
      if (!(image.width > max || image.height > max) || (t as { isCompressedTexture?: boolean }).isCompressedTexture) continue;
      const c = document.createElement('canvas');
      [c.width, c.height] = fit(image.width, image.height, max);
      const ctx = c.getContext('2d');
      if (!ctx) continue;
      ctx.drawImage(image, 0, 0, c.width, c.height);
      (image as { close?: () => void }).close?.(); // an ImageBitmap's pixels go at once
      t.image = c;
      t.needsUpdate = true;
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
      (parser as unknown as { textureLoader: TextureLoader }).textureLoader = images;
      return { name: 'XCRAFT_images' };
    });
  }

  override parse(data: ArrayBuffer | string, path: string, onLoad: (gltf: GLTF) => void, onError?: (event: ErrorEvent) => void): void {
    super.parse(data, path, SMALL ? (gltf) => (shrink(gltf.scenes, smallTexture), onLoad(gltf)) : onLoad, onError);
  }
}
export type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
