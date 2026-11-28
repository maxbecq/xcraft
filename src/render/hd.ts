/**
 * « Graphismes HD (essai, Humains) »: 2K textures for the Humans' buildings, in KTX2 (Basis), swapped onto the
 * normal models when the option is ticked. Files in public/hd/ (made by tools/hd/build.py), fetched only when
 * the option is on, kept by the service worker in its own cache (xcraft-hd). Any failure keeps the normal texture.
 */
import { SRGBColorSpace, type Material, type MeshStandardMaterial, Mesh, type Object3D, type Texture, type WebGLRenderer } from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';

export const HD_KEY = 'xcraft.hd';
/** The buildings with a 2K source checked against the shipped texture (same image, same UVs). */
export const HD_TYPES = ['alchimisterie', 'caserne', 'creaturium', 'forge', 'fortin', 'grandealchimisterie', 'grenier', 'metallurgie', 'mine', 'tour'];

export function wantsHd(): boolean {
  try {
    return localStorage.getItem(HD_KEY) === '1';
  } catch {
    return false;
  }
}

let loader: KTX2Loader | null = null;

/** Readies the KTX2 loader for this renderer, if the option is on and the GPU reads a compressed format
 * (else the textures would be unpacked to full size: no HD). */
export function initHd(renderer: WebGLRenderer): void {
  if (!wantsHd()) return;
  try {
    const k = new KTX2Loader().setTranscoderPath(`${import.meta.env.BASE_URL}hd/basis/`).detectSupport(renderer);
    const c = k.workerConfig;
    if (c.astcSupported || c.bptcSupported || c.dxtSupported || c.etc2Supported || c.etc1Supported) loader = k;
    else k.dispose();
  } catch {
    loader = null;
  }
}

/** Puts the 2K texture on a building's Meshy material (before its team copies are made). */
export async function hdSkin(type: string, scene: Object3D): Promise<void> {
  if (!loader || !HD_TYPES.includes(type)) return;
  let tex: Texture;
  try {
    tex = await loader.loadAsync(`${import.meta.env.BASE_URL}hd/${type}.ktx2`);
  } catch {
    return; // not downloaded: the normal texture
  }
  tex.colorSpace = SRGBColorSpace;
  scene.traverse((o) => {
    const m = o instanceof Mesh ? (o.material as Material & Partial<MeshStandardMaterial>) : null;
    if (!m || m.name !== 'meshy' || !m.map) return;
    tex.wrapS = m.map.wrapS;
    tex.wrapT = m.map.wrapT;
    tex.channel = m.map.channel;
    tex.anisotropy = m.map.anisotropy;
    m.map.dispose();
    m.map = tex;
    m.needsUpdate = true;
  });
}
