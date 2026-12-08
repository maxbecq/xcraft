import { type LoadingManager, TextureLoader } from 'three';
import { GLTFLoader as Base, type GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** Safari and every browser on an iPhone or iPad (WebKit), not Chrome, Edge or Android's. */
export const WEBKIT = typeof navigator !== 'undefined' && /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|Android/.test(navigator.userAgent);

/**
 * The game's glTF loader. On WebKit the models' pictures load as images, not ImageBitmaps (three's choice for Safari
 * 17 and later): an iPhone back from the background lost its graphics context and, given it back, uploads every
 * texture again from what the page holds; it had dropped the bitmaps' pixels meanwhile, so the models came out black
 * (the user, 0.9.253: the Porte d'Asgard, the Z egg, the Yggdrasill's trunk), while an image is decoded again from its
 * file. Elsewhere unchanged.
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
}
export type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
