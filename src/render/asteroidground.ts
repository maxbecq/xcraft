import { DataTexture, DataUtils, HalfFloatType, LinearFilter, type MeshStandardMaterial, RGBAFormat, type Texture, Vector2 } from 'three';
import { type GameMap, tileAt } from '../map';
import { fbm, picture } from './textures';

/**
 * The asteroids' ground (the user, 24/12: « Travailler sur la variété des sols des asteroïdes »): their cracked slabs
 * under fine dust, fields of shards, veined rock, plates of dark bare rock, and impact craters. Where each one lies is
 * worked out once per map, by the land itself, and read from a picture: the shader lays pictures, it works out no pattern.
 */
const PER_TILE = 4;
/** From this radius on, a crater is wide: kept off the ground bases are built on, and drawn worn, or it read as a pit no unit could cross. */
const WIDE = 1.9;
export interface Crater { x: number; z: number; r: number; kind: number }
export interface AsteroidZones {
  w: number; h: number;
  /** Four a texel, 0..255: dust, shards, veins, dark rock. */
  mask: Uint8Array;
  craters: Crater[];
  /** Their picture (see craterPicture): once per map, the editor draws the terrain in many pieces. */
  pits: Uint16Array;
  /** At each tile corner, how far the void is, in tiles. */
  far: Float32Array;
}
const known = new WeakMap<GameMap, AsteroidZones>();
const noise = (x: number, z: number, scale: number, seed: number) => fbm((x / scale) / 1024, (z / scale) / 1024, 3, 1024, seed);
const step = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function asteroidZones(map: GameMap): AsteroidZones {
  const done = known.get(map);
  if (done) return done;
  const W = map.width + 1, H = map.height + 1;
  const land = (x: number, z: number) => !!tileAt(map, x, z) && !map.chasm?.[z * map.width + x];
  const far = new Float32Array(W * H).fill(99);
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) if (!land(x, z) || !land(x - 1, z) || !land(x, z - 1) || !land(x - 1, z - 1)) far[z * W + x] = 0;
  for (const s of [1, -1])
    for (let n = 0; n < W * H; n++) {
      const i = s > 0 ? n : W * H - 1 - n, x = i % W, z = (i / W) | 0;
      for (const [dx, dz] of [[-1, 0], [0, -1], [-1, -1], [1, -1]]) {
        const [a, b] = [x + dx * s, z + dz * s];
        if (a >= 0 && b >= 0 && a < W && b < H) far[i] = Math.min(far[i], far[b * W + a] + Math.hypot(dx, dz));
      }
    }
  const farAt = (x: number, z: number) => {
    const i = Math.min(W - 2, Math.floor(x)), j = Math.min(H - 2, Math.floor(z)), a = x - i, b = z - j, k = j * W + i;
    return (far[k] * (1 - a) + far[k + 1] * a) * (1 - b) + (far[k + W] * (1 - a) + far[k + W + 1] * a) * b;
  };
  const bases = (map.sites ?? []).map(({ hq, start }) => ({ x: hq[0] + 2.5, z: hq[1] + 2.5, r: start ? 8.5 : 6.5 }));

  // Craters out in the open, the wide ones first, clear of the bases' spots, the resources and one another.
  const craters: Crater[] = [];
  let seed = 71;
  const roll = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
  for (const [r0, r1, tries] of [[WIDE, 2.5, 1500], [1.1, 1.7, 1500], [0.55, 0.9, 1200]])
    for (let n = 0; n < tries; n++) {
      const [x, z, r, kind] = [roll() * map.width, roll() * map.height, r0 + roll() * (r1 - r0), Math.floor(roll() * 4)];
      if (farAt(x, z) < r * 1.4 + 1.6) continue;
      if (bases.some((b) => Math.hypot(b.x - x, b.z - z) < (r >= WIDE ? b.r + r : 3.6 + r * 1.3))) continue;
      if (map.fields?.some(([fx, fz, side]) => Math.hypot(fx + side / 2 - x, fz + side / 2 - z) < 1 + side / 2 + r)) continue;
      // Small ones gather round the wide ones; none stands alone in a crowd of equals.
      if (craters.some((c) => Math.hypot(c.x - x, c.z - z) < (c.r + r) * 1.45 + (r > 1 ? 5 : 0.4))) continue;
      if (r < 1 && noise(x, z, 7, 97) < 0.52) continue;
      craters.push({ x, z, r, kind });
    }
  // Fewer round the starting bases, where one builds the most: the three nearest filled in.
  for (const b of bases.filter((_, i) => map.sites![i].start)) {
    const from = (c: Crater) => Math.hypot(c.x - b.x, c.z - b.z);
    for (const c of craters.filter((o) => from(o) < 12).sort((o, q) => from(o) - from(q)).slice(0, 3)) craters.splice(craters.indexOf(c), 1);
  }

  const w = map.width * PER_TILE, h = map.height * PER_TILE, mask = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5) / PER_TILE, z = (j + 0.5) / PER_TILE, d = farAt(x, z);
      if (d < 1.2) continue;
      const inland = step(1.2, 3.2, d), wide = step(4, 8, d); // the cliffs' edge keeps its own rock (terrain.ts lipOver)
      const drift = noise(x, z, 8, 11), fine = noise(x, z, 2.6, 23) - 0.5;
      // Dust settles round the bases, trodden flat, and in the hollows of the open ground.
      let calm = 0;
      for (const b of bases) calm = Math.max(calm, 1 - Math.sqrt((b.x - x) ** 2 + (b.z - z) ** 2) / b.r);
      let ring = 0, thrown = 0, floor = 0;
      for (const c of craters) {
        const dx = x - c.x, dz = z - c.z, out = Math.sqrt(dx * dx + dz * dz) / c.r; // (not hypot: ten million of them, 0.2 s at each stroke in the editor)
        if (out > 2.4) continue;
        ring = Math.max(ring, 1 - Math.abs(out - 1.1) / 0.9);
        floor = Math.max(floor, step(1.05, 0.7, out));
        // Its debris thrown out on one side mostly, never an even ring of stones.
        const way = Math.cos(Math.atan2(dz, dx) - c.x * 2.3 - c.z);
        thrown = Math.max(thrown, step(0.85, 1.2, out) * step(2.3, 1.2, out) * (0.2 + 0.8 * step(-0.1, 0.8, way)));
      }
      const dust = step(0.4, 0.62, drift + 0.32 * Math.max(0, calm) + 0.2 * Math.max(0, ring) * wide + 0.35 * floor - 0.02 + fine * 0.35);
      // A fault or two across the open ground, its rock veined.
      const fault = Math.abs(noise(x, z, 19, 37) - 0.5) * 19;
      const veins = step(1.5, 0.6, fault + fine * 1.6) * step(3, 5.5, d) * (1 - step(0, 0.35, calm)) * (1 - floor);
      // What fell or broke off: short of the edges, and thrown out round the craters.
      const shards = Math.max(step(0.52, 0.66, noise(x, z, 5, 53) + fine * 0.3) * step(8, 4.5, d), step(0.45, 0.95, thrown + fine * 1.8)) * (1 - step(0.1, 0.5, calm));
      const dark = step(0.6, 0.7, noise(x, z, 6.5, 83) + fine * 0.25) * (1 - step(0, 0.4, calm));
      const o = (j * w + i) * 4;
      mask[o] = 255 * dust * inland;
      mask[o + 1] = 255 * shards * inland;
      mask[o + 2] = 255 * veins * inland;
      mask[o + 3] = 255 * dark * inland;
    }
  const zones = { w, h, mask, craters, pits: craterPicture(w, h, craters), far };
  known.set(map, zones);
  return zones;
}

/** Where each texel lies in the picture of craters (red, green), and how strongly it wears it (blue, 0 out of any). */
function craterPicture(w: number, h: number, craters: Crater[]): Uint16Array {
  const d = new Uint16Array(w * h * 4);
  const half = DataUtils.toHalfFloat;
  for (const c of craters) {
    const reach = c.r / 0.7, [i0, i1, j0, j1] = [c.x - reach * 1.5, c.x + reach * 1.5, c.z - reach * 1.5, c.z + reach * 1.5].map((v) => Math.round(v * PER_TILE));
    for (let j = Math.max(0, j0); j < Math.min(h, j1); j++)
      for (let i = Math.max(0, i0); i < Math.min(w, i1); i++) {
        const x = (i + 0.5) / PER_TILE - c.x, z = (j + 0.5) / PER_TILE - c.z;
        // On the screen's axes (45° yaw), so the painted light falls from where it was painted; as deep as wide on the ground.
        const u = ((x - z) * Math.SQRT1_2) / reach, v = (-(x + z) * Math.SQRT1_2) / reach, far = Math.hypot(u, v);
        // (A margin past its edge: the graphics chip blends neighbouring texels.)
        if (far > 1 + 1 / (reach * PER_TILE)) continue;
        const o = (j * w + i) * 4;
        d[o] = half(((c.kind % 2) + 0.5 + u / 2) / 2);
        d[o + 1] = half(((c.kind >> 1) + 0.5 + v / 2) / 2);
        // A wide one is worn: fainter, its rim gone in places.
        const worn = c.r < WIDE ? 0.85 : 0.3 + 0.4 * step(0.4, 0.6, noise(x + c.x, z + c.z, 1.7, 61));
        d[o + 2] = half(far < 1 ? worn : 0);
      }
  }
  return d;
}
const pictures = new Map<string, Texture>();
const pic = (name: string, colour = true) => pictures.get(name) ?? pictures.set(name, picture(`asteroides-${name}`, colour, 1, 'webp')).get(name)!;

/** `rock`, `shards`: the cliffs' own pictures (Biome.wall). */
export function asteroidGround(m: MeshStandardMaterial, map: GameMap, rock: Texture, shards: Texture): void {
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `asteroides-${key()}`;
  const zones = asteroidZones(map);
  const mask = new DataTexture(zones.mask, zones.w, zones.h);
  mask.magFilter = mask.minFilter = LinearFilter;
  mask.needsUpdate = true;
  const pits = new DataTexture(zones.pits, zones.w, zones.h, RGBAFormat, HalfFloatType);
  pits.magFilter = pits.minFilter = LinearFilter;
  pits.needsUpdate = true;
  m.addEventListener('dispose', () => (mask.dispose(), pits.dispose()));
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    Object.assign(shader.uniforms, {
      zoneMap: { value: mask }, pitMap: { value: pits }, pitPic: { value: pic('crateres', false) }, dustPic: { value: pic('poussiere') }, veinPic: { value: pic('veines') },
      darkPic: { value: rock }, shardPic: { value: shards }, landSize: { value: new Vector2(map.width, map.height) },
    });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
      uniform sampler2D zoneMap, pitMap, pitPic, dustPic, veinPic, darkPic, shardPic;
      uniform vec2 landSize;
      float gFlat = 0.0;`)
      .replace('diffuseColor *= texelColor;', `{
          vec4 zone = texture2D(zoneMap, vGround / landSize);
          vec2 sc = vec2(vGround.x - vGround.y, -(vGround.x + vGround.y)) * 0.70711; // screen axes (45° yaw): their light is painted
          float high = dot(texelColor.rgb, vec3(0.3333));
          // Each one gains on the slabs by its own picture's heights, never a smooth line between two.
          vec3 vein = texture2D(veinPic, sc / vec2(9.0, 6.75)).rgb;
          float k = smoothstep(0.35, 0.6, zone.b + (dot(vein, vec3(0.3333)) - 0.1) * 1.2 * zone.b);
          texelColor.rgb = mix(texelColor.rgb, vein, k);
          vec3 bare = texture2D(darkPic, vGround / vec2(5.0, 3.75) + 0.3).rgb;
          float up = dot(bare, vec3(0.3333));
          float dark = smoothstep(0.4, 0.6, zone.a + (up - 0.1) * 2.0 * zone.a * (1.0 - zone.a) * 2.0) * smoothstep(0.01, 0.05, up);
          texelColor.rgb = mix(texelColor.rgb, vec3(up) * vec3(0.4, 0.4, 0.43), dark);
          // Dust: in the cracks first, over everything last.
          vec3 dust = texture2D(dustPic, sc / vec2(11.0, 8.25)).rgb;
          float lies = smoothstep(0.3, 0.62, zone.r + (0.1 - high) * 1.6 * smoothstep(0.0, 0.3, zone.r));
          texelColor.rgb = mix(texelColor.rgb, dust * vec3(1.12, 1.08, 1.03), lies);
          // (Turned: along the screen, its repeat showed as rows from far off.)
          float shard = dot(texture2D(shardPic, mat2(0.899, 0.438, -0.438, 0.899) * sc / vec2(4.4, 3.3)).rgb, vec3(0.3333));
          float lain = smoothstep(0.42, 0.56, zone.g * 0.75 + (shard - 0.1) * 2.6 * smoothstep(0.0, 0.35, zone.g));
          texelColor.rgb = mix(texelColor.rgb * (1.0 - 0.3 * smoothstep(0.2, 0.5, zone.g) * (1.0 - lain)), vec3(shard) * 1.05, lain);
          vec3 pit = texture2D(pitMap, vGround / landSize).rgb;
          float lit = texture2D(pitPic, pit.rg, -0.5).g * 2.0;
          lit = lit * lit - 1.0;
          texelColor.rgb *= 1.0 + lit * (lit < 0.0 ? 0.65 : 0.8) * pit.b; // (its shade held back: a hollow, not a hole)
          gFlat = max(max(k, dark), max(lies, lain)) * 0.9;
        }
        diffuseColor *= texelColor;`)
      // Their relief is painted: the slabs' own would show through them.
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, gFlat));');
  };
}
