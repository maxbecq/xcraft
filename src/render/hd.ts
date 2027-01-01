/**
 * « Graphismes HD »: 2K textures for the models, in KTX2 (Basis), swapped onto the
 * normal models. On by default on a computer strong enough (hdOn, backlog 473), else ticked in the Options. Files in
 * public/hd/ (made by tools/hd/build.py), fetched behind the home menu only (fetchHd) and kept by the service worker in
 * its own cache (xcraft-hd). A match takes those kept on the device and never waits for the network: any other keeps its
 * normal texture until the next match.
 */
import { SRGBColorSpace, type Material, type MeshStandardMaterial, Mesh, type Object3D, type Texture, type WebGLRenderer } from 'three';
import type { Quality } from '../quality';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';

export const HD_KEY = 'xcraft.hd';
/** The launch offer's answer (game/hdoffer.ts): 'never', 'done', or the time of the last « Plus tard ». */
export const OFFER_KEY = 'xcraft.hdoffer';
/** The Humans' models (and their units' staff and shield), and the neutral minerals and wells, with a 2K source checked against the shipped texture
 * (same image, same UVs): tools/hd/build.py. A model redone or repainted needs its file made again, or its type taken out
 * (the Belluaire on his raptor has no 2K source). */
const HD_TYPES = [
  'alchimisterie', 'caserne', 'conseil', 'creaturium', 'forge', 'fortin', 'grandealchimisterie', 'grandconseil', 'grenier', 'metallurgie', 'mine', 'tour',
  'alchimiste', 'allosaure', 'ankylosaure', 'auxiliaire', 'bourdon', 'legionnaire', 'minealchimique', 'minechimique', 'pegase',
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
  // Druide and its staff redone from their v3 boards (14/12) have no 2K source yet, the Chimère built in Blender no texture
  'archer', 'creature', 'rayon', 'marbre-isdaris',
  // Z: the two with a source above the shipped texture (1024 px, twice the 512 shipped); the Barge ships its 2048 px bake
  'tourelle', 'zespion',
  // the Z units whose shipped colour is 1024 px: their 2048 px bake on the same UVs
  'coleoptere', 'drone',
  // Z buildings repainted from their painted picture: the 2048 px image the shipped 1024 one was cut from
  'intelligence', 'supreme', 'plateforme', 'assimilateur', 'podsup',
  // the Centre de recherche built in Blender (09/12): its 2048 px bake
  'centrerecherche',
  // the Pod and the other Z buildings built in Blender (19-20/12): their bakes
  'pod', 'centresocles', 'armement', 'optimisation', 'centrek', 'vacarme',
  // the Tanière's and the Centre A's evolutions (745)
  'grandetaniere', 'armementplus',
];

/** The option as it stands: the player's own choice (`stored`, or the offer refused for good), else on for a computer both
 * found strong and playing at the haute level (the user 22/12: « sauf si l'ordinateur détecte un niveau de performance
 * faible »). A phone or tablet keeps the normal textures (its memory, point 434), and so does a browser asked to save
 * data: nothing downloaded that the player did not tick. */
export function hdOn(stored: string | null, offer: string | null, detected: Quality, level: Quality, touch: boolean, saving: boolean): boolean {
  if (stored === '1' || stored === '0') return stored === '1';
  return offer !== 'never' && detected === 'haute' && level === 'haute' && !touch && !saving;
}

/** The browser's data saver (Chromium tells it, the others do not). */
export const savesData = () => (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;

/** This computer: known once initHd has run. */
let machine: [detected: Quality, level: Quality, touch: boolean] | null = null;

export function wantsHd(): boolean {
  try {
    const stored = localStorage.getItem(HD_KEY);
    return machine ? hdOn(stored, localStorage.getItem(OFFER_KEY), ...machine, savesData()) : stored === '1';
  } catch {
    return false;
  }
}

type Manifest = { build?: string; files?: Record<string, string> };

/** The manifest of this page's build as the service worker keeps it (public/sw.js manifestKey), or null. */
async function keptManifest(): Promise<Manifest | null> {
  const build = document.querySelector<HTMLMetaElement>('meta[name="xcraft-build"]')?.content;
  const r = await caches.match(`${import.meta.env.BASE_URL}asset-manifest.json?build=${build}`, { cacheName: 'xcraft-meta' });
  return r ? r.json() : null;
}

/** The pack's file `path` as this build has it, if the device keeps it (public/sw.js keyOf). */
const kept = (m: Manifest, path: string) => caches.match(`${import.meta.env.BASE_URL}${path}?v=${m.files?.[path]}`, { cacheName: 'xcraft-hd' });

let fetching = false;
/**
 * Downloads what the device lacks of the pack, one file after another, for the next matches. Called from the home menu:
 * leaving it (a match loads another page) stops it there, the next visit goes on. It stops at the first file that cannot
 * be had or kept (offline, storage full, no service worker): never the whole pack again at each launch for nothing.
 */
export async function fetchHd(): Promise<void> {
  if (fetching || !wantsHd() || !import.meta.env.PROD || !('serviceWorker' in navigator) || !('caches' in window)) return;
  fetching = true;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  try {
    // First visit: the worker comes a moment after the page, and the page's manifest after it.
    if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
    let m = await keptManifest();
    for (let i = 0; !m && i < 20; i++) m = (await wait(500), await keptManifest());
    if (!m) return;
    for (const path of Object.keys(m.files ?? {}).filter((f) => f.startsWith('hd/'))) {
      if (!wantsHd()) break;
      if (await kept(m, path)) continue;
      const r = await fetch(`${import.meta.env.BASE_URL}${path}`, { priority: 'low' });
      if (!r.ok) return;
      await r.arrayBuffer();
      // Written by the worker just after.
      let there = await kept(m, path);
      for (let i = 0; !there && i < 20; i++) there = (await wait(250), await kept(m, path));
      if (!there) return;
    }
  } catch {
    // offline, or storage blocked: the next visit
  } finally {
    fetching = false;
    // Unticked meanwhile (Options): what was kept goes.
    if (!wantsHd()) await caches.delete('xcraft-hd').catch(() => false);
  }
}

let loader: KTX2Loader | null = null;
/** The kept pack's manifest once the transcoder is ready, or null: no HD this time. */
let pack: Promise<Manifest | null> = Promise.resolve(null);
/** The transcoder comes from the disk too: longer than this, it is not there. */
const READY_MS = 3000;

async function openPack(k: KTX2Loader): Promise<Manifest | null> {
  // The dev server keeps nothing: its files are local.
  if (import.meta.env.DEV) return {};
  const m = await keptManifest();
  const basis = Object.keys(m?.files ?? {}).filter((f) => f.startsWith('hd/basis/'));
  if (!m || !basis.length || !(await Promise.all(basis.map((f) => kept(m, f)))).every(Boolean)) return null;
  return Promise.race([k.init().then(() => m), new Promise<null>((r) => setTimeout(() => r(null), READY_MS))]);
}

/** Readies the KTX2 loader for this renderer, if the option is on and the GPU reads a compressed format
 * (else the textures would be unpacked to full size: no HD). */
export function initHd(renderer: WebGLRenderer, detected: Quality, level: Quality, touch: boolean): void {
  machine = [detected, level, touch];
  if (!wantsHd()) return;
  try {
    const k = new KTX2Loader().setTranscoderPath(`${import.meta.env.BASE_URL}hd/basis/`).detectSupport(renderer);
    const c = k.workerConfig;
    if (c.astcSupported || c.bptcSupported || c.dxtSupported || c.etc2Supported || c.etc1Supported) {
      loader = k;
      pack = openPack(k).catch(() => null);
    } else k.dispose();
  } catch {
    loader = null;
  }
}

/** Once the match's models are loaded: the transcoder's workers and memory let go (the textures stay). */
export function doneHd(): void {
  loader?.dispose();
  loader = null;
}

/** The 2K texture `name` of the pack (sRGB), or null: HD off, not in the pack, or not kept on this device yet. */
export async function hdTexture(name: string): Promise<Texture | null> {
  if (!loader || !HD_TYPES.includes(name)) return null;
  let blob = '';
  try {
    const m = await pack;
    if (!m || !loader) return null;
    let url = `${import.meta.env.BASE_URL}hd/${name}.ktx2`;
    if (!import.meta.env.DEV) {
      // Read from the disk here, not asked of the worker, which would go to the network for a file it lacks.
      const r = await kept(m, `hd/${name}.ktx2`);
      if (!r) return null;
      url = blob = URL.createObjectURL(await r.blob());
    }
    const tex = await loader.loadAsync(url);
    tex.colorSpace = SRGBColorSpace;
    return tex;
  } catch {
    return null; // unreadable: the normal texture
  } finally {
    if (blob) URL.revokeObjectURL(blob);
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
    if (m.name.startsWith('decal_') || m.name === 'cristal_glow') return; // a Blender model's own pictures (the Pod's screen and portholes, the Centre K's crystal) keep theirs
    if (type === 'ankylosaure' && m.name === 'Material_0') return; // its catapult's own picture, not in the pack
    tex.wrapS = old.wrapS;
    tex.wrapT = old.wrapT;
    tex.channel = old.channel;
    tex.anisotropy = old.anisotropy;
    old.dispose();
    m[slot] = tex;
    m.needsUpdate = true;
  });
}
