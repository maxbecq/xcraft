import { DataTexture, LinearFilter, LinearMipmapLinearFilter, type Material, RepeatWrapping, RGFormat, SRGBColorSpace, NoColorSpace, type Texture, TextureLoader } from 'three';
import { canvas2d } from './canvas';
import { KeptTexture } from './kept';

// Procedural textures, generated once at start: no image files to ship.

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Tileable value noise on a `period`-cell grid. */
function valueNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  // Each corner's hash once, no closure: this ran a good part of the loading (every procedural picture, pixel by pixel).
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (((xi + 1) % period) + period) % period;
  const y1 = (((yi + 1) % period) + period) % period;
  const h00 = hash(x0, y0, seed);
  const h01 = hash(x0, y1, seed);
  const a = h00 + (hash(x1, y0, seed) - h00) * u;
  const b = h01 + (hash(x1, y1, seed) - h01) * u;
  return a + (b - a) * v;
}

/** Tileable fractal noise over [0,1)², in 0..1. */
export function fbm(u: number, v: number, octaves: number, base: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const p = base << o;
    sum += valueNoise(u * p, v * p, p, seed + o) * amp;
    norm += amp;
    amp *= 0.5;
  }
  return sum / norm;
}

let lite = false;
/** The basse level's lighter shaders (src/quality.ts): set before any material is made. */
export function setLite(on: boolean): void {
  lite = on;
}
export const isLite = (): boolean => lite;

let noise: DataTexture | undefined;
/**
 * Noise read from a texture by the lighter shaders, instead of worked out for every pixel (the ground's slabs and
 * gravel took 16 sines a pixel, the weathering about 72): red, one octave of value noise, 64 cells across; green,
 * three octaves (16, 32 and 64 cells across, weighted 0.55, 0.3, 0.15 as the shaders' own). It repeats.
 */
export function noiseTexture(): DataTexture {
  if (noise) return noise;
  const size = 512;
  const data = new Uint8Array(size * size * 2);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [u, v] = [x / size, y / size];
      const i = (y * size + x) * 2;
      data[i] = valueNoise(u * 64, v * 64, 64, 301) * 255;
      data[i + 1] = (valueNoise(u * 16, v * 16, 16, 302) * 0.55 + valueNoise(u * 32, v * 32, 32, 303) * 0.3 + valueNoise(u * 64, v * 64, 64, 304) * 0.15) * 255;
    }
  }
  noise = new DataTexture(data, size, size, RGFormat);
  noise.wrapS = noise.wrapT = RepeatWrapping;
  noise.magFilter = LinearFilter;
  noise.minFilter = LinearMipmapLinearFilter;
  noise.generateMipmaps = true;
  noise.needsUpdate = true;
  return noise;
}

/** Albedo (greyscale, around 1) and normal map from a height function over a tileable square. */
function bake(size: number, height: (u: number, v: number) => number, shade: (h: number, u: number, v: number) => number, strength: number): [Texture, Texture] {
  const hmap = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) hmap[y * size + x] = height(x / size, y / size);
  const [albedo, ac] = canvas2d(size);
  const [normal, nc] = canvas2d(size);
  const a = ac.createImageData(size, size);
  const n = nc.createImageData(size, size);
  const at = (x: number, y: number) => hmap[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      // Half-posterized: flat painted patches instead of photographic grain.
      const raw = shade(at(x, y), x / size, y / size);
      const g = Math.max(0, Math.min(255, (raw * 0.45 + (Math.round(raw * 7) / 7) * 0.55) * 200));
      a.data[i] = a.data[i + 1] = a.data[i + 2] = g;
      a.data[i + 3] = 255;
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      n.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      n.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      n.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      n.data[i + 3] = 255;
    }
  }
  ac.putImageData(a, 0, 0);
  nc.putImageData(n, 0, 0);
  const tex = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new KeptTexture(c);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.minFilter = LinearMipmapLinearFilter;
    t.anisotropy = 8;
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    return t;
  };
  return [tex(albedo, true), tex(normal, false)];
}

/** Dry, cracked wasteland ground with pebbles. */
/** Metal deck plates for the city: a grid of panels with seams, rivets, dents and wear. */
function plateHeight(u: number, v: number): number {
  const cells = 8;
  const fx = (u * cells) % 1;
  const fy = (v * cells) % 1;
  const seam = Math.min(fx, 1 - fx, fy, 1 - fy) < 0.025 ? -0.45 : 0;
  const rivet = [0.08, 0.92].some((a) => [0.08, 0.92].some((b) => Math.hypot(fx - a, fy - b) < 0.025)) ? 0.35 : 0;
  // Every other panel is a tread plate; wear and dents everywhere.
  const tread = (Math.floor(u * cells) + Math.floor(v * cells)) % 3 === 0 && Math.sin((u + v) * 260) > 0.6 ? 0.08 : 0;
  return seam + rivet + tread + fbm(u, v, 4, 6, 11) * 0.25 - fbm(u, v, 2, 40, 37) * 0.08;
}

/** Dressed masonry for the sanctuary's walls: courses of blocks, sunk joints, some blocks gone or shifted. u along, v up. */
function masonryHeight(u: number, v: number): number {
  const rows = 8;
  const row = Math.floor(v * rows) % rows;
  const s = u * 4 + (row % 2) * 0.5 + hash(row, 0, 9) * 0.3;
  const col = ((Math.floor(s) % 4) + 4) % 4;
  const fx = s - Math.floor(s);
  const fy = v * rows - Math.floor(v * rows);
  const id = row * 8 + col;
  const edge = Math.min(Math.min(fx, 1 - fx) * 2, Math.min(fy, 1 - fy));
  const joint = edge < 0.07 ? -0.7 : 0;
  const gone = hash(id, 1, 9) < 0.07 ? -0.6 : 0;
  const bulge = (hash(id, 2, 9) - 0.5) * 0.3 + Math.sin(fx * Math.PI) * Math.sin(fy * Math.PI) * 0.15;
  return 0.3 + joint + gone + bulge + fbm(u, v, 4, 16, 13) * 0.2;
}
function masonryShade(h: number, u: number, v: number): number {
  const rows = 8;
  const row = Math.floor(v * rows) % rows;
  const s = u * 4 + (row % 2) * 0.5 + hash(row, 0, 9) * 0.3;
  const id = row * 8 + (((Math.floor(s) % 4) + 4) % 4);
  return 0.6 + (hash(id, 3, 9) - 0.5) * 0.3 + h * 0.5 + (fbm(u, v, 3, 6, 61) - 0.5) * 0.25;
}

export function groundTextures(style?: string): [Texture, Texture] {
  if (style === 'city') return bake(512, plateHeight, (h, u, v) => 0.7 + h * 0.35 + (fbm(u, v, 3, 5, 41) - 0.5) * 0.35, 5);
  const height = (u: number, v: number) => {
    const base = fbm(u, v, 5, 4, 11);
    const cracks = 1 - Math.min(1, Math.abs(fbm(u, v, 3, 6, 23) - 0.5) * 18);
    const pebble = fbm(u, v, 2, 48, 37);
    return base * 0.6 - cracks * 0.25 + (pebble > 0.72 ? (pebble - 0.72) * 3 : 0);
  };
  // Directional brush strokes on top of the relief.
  const shade = (h: number, u: number, v: number) => 0.84 + h * 0.3 + (fbm(u * 0.6 + v * 0.2, v * 2.2, 3, 8, 41) - 0.5) * 0.22;
  return bake(512, height, shade, 6);
}

/** A picture from public/textures, repeating; it shows once loaded (the ground is drawn plain until then). */
export function picture(name: string, colour: boolean, repeat = 1, ext = 'jpg'): Texture {
  const t = new TextureLoader().load(`${import.meta.env.BASE_URL}textures/${name}.${ext}`);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = colour ? SRGBColorSpace : NoColorSpace;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

/** Ground pictures of a planet (tools/biomes/textures.sh): colour and normal map, one picture over 8 tiles by default. */
export function groundImages(name: string, repeat = 0.62): [Texture, Texture] {
  return [picture(`${name}-sol`, true, repeat), picture(`${name}-sol-n`, false, repeat)];
}

/** Molten lava under a crust: dark plates, bright seams between them, brighter where the crust thins. */
export function lavaTexture(): Texture {
  const size = 512;
  const [c, ctx] = canvas2d(size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [u, v] = [x / size, y / size];
      const seam = 1 - Math.min(1, Math.abs(fbm(u, v, 3, 7, 83) - 0.5) * 9);
      const thin = Math.max(0, fbm(u, v, 3, 3, 89) - 0.45) * 2;
      const k = Math.min(1, 0.32 + seam * 0.8 + thin * 0.5 + fbm(u, v, 2, 24, 97) * 0.12);
      img.data.set([k * 255, k * 235, k * 200, 255], (y * size + x) * 4);
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new KeptTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** White where the ground texture has cracks: used to make glowing veins on strange worlds. */
export function crackMask(style?: string): Texture {
  const size = 512;
  const [c, ctx] = canvas2d(size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      if (style === 'city') {
        // Neon strips in some of the deck seams, flickering out in patches (an abandoned city).
        const fx = ((x / size) * 8) % 1;
        const fy = ((y / size) * 8) % 1;
        const seam = Math.min(fx, 1 - fx, fy, 1 - fy) < 0.012 ? 1 : 0;
        // Red: the seams. Green: broad patches where they are still lit (the shader samples it at another scale).
        img.data[i] = seam * 255;
        img.data[i + 1] = Math.min(1, Math.max(0, (fbm(x / size, y / size, 4, 2, 71) - 0.5) * 3)) * 255;
        img.data[i + 2] = 0;
        img.data[i + 3] = 255;
        continue;
      }
      const crack = 1 - Math.min(1, Math.abs(fbm(x / size, y / size, 3, 6, 23) - 0.5) * 30);
      // Red: thin cracks. Green: broad patches deciding where the cracks glow (sampled at another scale).
      img.data[i] = Math.pow(Math.max(0, crack), 2) * 255;
      img.data[i + 1] = fbm(x / size, y / size, 4, 2, 71) * 255;
      img.data[i + 2] = 0;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new KeptTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = NoColorSpace;
  return t;
}

/** Layered rock for cliff faces: horizontal strata broken by noise. u runs along the cliff, v up it. */
export function rockTextures(style?: string): [Texture, Texture] {
  if (style === 'masonry') return bake(512, masonryHeight, masonryShade, 8);
  if (style === 'city') {
    // Wall cladding: tall panels between ribs, with vents and grime streaks running down.
    const wall = (u: number, v: number) => {
      const fx = (u * 6) % 1;
      const fy = (v * 3) % 1;
      const rib = fx < 0.06 ? 0.5 : 0;
      const joint = fy < 0.03 ? -0.4 : 0;
      const vent = fx > 0.4 && fx < 0.75 && fy > 0.5 && fy < 0.8 && Math.sin(v * 3 * 40 * Math.PI) > 0 ? -0.25 : 0;
      return rib + joint + vent + fbm(u, v, 3, 8, 53) * 0.2;
    };
    return bake(512, wall, (h, u) => 0.6 + h * 0.4 - fbm(u, u * 0.3, 2, 20, 61) * 0.2, 6);
  }
  const height = (u: number, v: number) => {
    const n = fbm(u, v, 5, 4, 53);
    const strata = Math.sin((v + n * 0.15) * Math.PI * 2 * 6) * 0.5 + 0.5;
    return n * 0.7 + strata * 0.35 + fbm(u, v, 2, 32, 61) * 0.15;
  };
  const shade = (h: number) => 0.7 + h * 0.45;
  return bake(512, height, shade, 9);
}

const wearers = new WeakMap<Texture, Set<Material>>();
/** A picture a map's grounds share (the editor draws the terrain in pieces, each its own material): freed with the last of them. */
export function wornBy(m: Material, t: Texture): void {
  const by = wearers.get(t) ?? new Set<Material>();
  wearers.set(t, by.add(m));
  m.addEventListener('dispose', () => {
    if (by.delete(m) && !by.size) t.dispose();
  });
}

/** The same rock seen from above (a natural bridge's top): its grain without the strata, which only read on a wall. */
let rockTop: [Texture, Texture] | undefined;
export function rockTopTextures(): [Texture, Texture] {
  return (rockTop ??= bake(512, (u, v) => fbm(u, v, 5, 4, 53) * 0.7 + 0.175 + fbm(u, v, 2, 32, 61) * 0.15, (h) => 0.7 + h * 0.45, 9));
}
