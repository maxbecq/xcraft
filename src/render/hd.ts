/**
 * « Graphismes HD »: 2K textures for the models, in KTX2 (Basis), swapped onto the
 * normal models when the option is ticked. Files in public/hd/ (made by tools/hd/build.py), fetched only when
 * the option is on, kept by the service worker in its own cache (xcraft-hd). Any failure keeps the normal texture.
 */
import { SRGBColorSpace, type Material, type MeshStandardMaterial, Mesh, type Object3D, type Texture, type WebGLRenderer } from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';

export const HD_KEY = 'xcraft.hd';
/** The Humans' models (and their units' staff and shield), and the neutral minerals and wells, with a 2K source checked against the shipped texture
 * (same image, same UVs): tools/hd/build.py. Each has a single texture, the base colour. */
const HD_TYPES = [
  'alchimisterie', 'caserne', 'creaturium', 'cuve', 'forge', 'fortin', 'grandealchimisterie', 'grenier', 'metallurgie', 'mine', 'tour',
  'alchimiste', 'allosaure', 'ankylosaure', 'auxiliaire', 'belluaire', 'bourdon', 'legionnaire', 'minealchimique', 'minechimique', 'pegase',
  'phalangiste', 'plesiosaure', 'scarabee', 'serf', 'soigneur', 'cristal', 'scutum',
  // neutral: the mineral fields' and energy wells' rock (Blender bakes, tools/blender/models.py rock_texture)
  'minerai', 'minerai_1', 'minerai_2', 'minerai_3', 'puits',
  // neutral scenery: the stones of doodads.glb (render/decor.ts)
  'rocks_a', 'rocks_b', 'pebbles',
  // the Martian desert's pieces (one shared atlas) and the alien tree (render/decor.ts)
  'mars', 'dead_tree',
  // the Humans' weapons
  'fusil', 'piqueur', 'scie',
  // Isdaris: units, their rifle, and the marble of every building and unit (models.ts marble()); the Assassin, the
  // Druide and its staff redone from their v3 boards (14/12) have no 2K source yet
  'archer', 'chimere', 'creature', 'rayon', 'marbre-isdaris',
  // Z: the three with a source above the shipped texture (1024 px, twice the 512 shipped)
  'barge', 'tourelle', 'zespion',
  // Z buildings repainted from their painted picture: the 2048 px image the shipped 1024 one was cut from
  'intelligence', 'supreme', 'plateforme', 'assimilateur', 'podsup',
  // the Centre de recherche built in Blender (09/12): its 2048 px bake
  'centrerecherche',
  // the Pod and the other Z buildings built in Blender (19-20/12): their bakes
  'pod', 'centresocles', 'armement', 'optimisation', 'centrek', 'vacarme',
];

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

/** Once the match's models are loaded: the transcoder's workers and memory let go (the textures stay). */
export function doneHd(): void {
  loader?.dispose();
  loader = null;
}

/** The 2K texture `name` of the pack (sRGB), or null: HD off, not in the pack, or not downloaded. */
export async function hdTexture(name: string): Promise<Texture | null> {
  if (!loader || !HD_TYPES.includes(name)) return null;
  try {
    const tex = await loader.loadAsync(`${import.meta.env.BASE_URL}hd/${name}.ktx2`);
    tex.colorSpace = SRGBColorSpace;
    return tex;
  } catch {
    return null; // not downloaded: the normal texture
  }
}

/** Puts the 2K texture on a model's textured material (before its team copies are made). */
export async function hdSkin(type: string, scene: Object3D): Promise<void> {
  const tex = await hdTexture(type);
  if (!tex) return;
  scene.traverse((o) => {
    const m = o instanceof Mesh ? (o.material as Material & Partial<MeshStandardMaterial>) : null;
    // The colour map; on a prop that has only a glow map (the soigneur's crystal, the scutum: litProp() turns it
    // into their colour later), that one.
    const slot = m?.map ? 'map' : m?.emissiveMap ? 'emissiveMap' : null;
    const old = slot && m![slot];
    if (!m || !slot || !old || old === tex) return; // a material shared by several parts: once
    if (m.name.startsWith('decal_')) return; // a Blender model's own pictures (the Pod's screen and portholes) keep theirs
    tex.wrapS = old.wrapS;
    tex.wrapT = old.wrapT;
    tex.channel = old.channel;
    tex.anisotropy = old.anisotropy;
    old.dispose();
    m[slot] = tex;
    m.needsUpdate = true;
  });
}
