import type { MeshStandardMaterial, Texture } from 'three';
import { isLite } from './textures';

/**
 * Trial grounds for the upper plateaus of the moon, the ice planet and the strange world, three each, none on by default:
 * localStorage `xcraft.essai.solhaut` = one of these names. Each a painted picture (public/textures/sol-haut-<name>.webp),
 * its size in tiles, its mean light and what it is multiplied by in play.
 */
export interface HighGround { biome: string; size: [number, number]; mean: number; gain: number }
export const HIGH_GROUNDS: Record<string, HighGround> = {
  'lune-mer': { biome: 'lune', size: [20, 15], mean: 0.05, gain: 0.58 },
  'lune-ejectas': { biome: 'lune', size: [20, 15], mean: 0.4, gain: 0.42 },
  'lune-roche': { biome: 'lune', size: [20, 15], mean: 0.1, gain: 1.1 },
  'glace-bleue': { biome: 'glace', size: [20, 15], mean: 0.14, gain: 0.85 },
  'glace-ardoise': { biome: 'glace', size: [20, 15], mean: 0.1, gain: 1.05 },
  'glace-givre': { biome: 'glace', size: [20, 15], mean: 0.3, gain: 0.38 },
  'etrange-schiste': { biome: 'alien', size: [20, 15], mean: 0.06, gain: 1.05 },
  'etrange-sels': { biome: 'alien', size: [20, 15], mean: 0.35, gain: 0.55 },
  'etrange-tapis': { biome: 'alien', size: [20, 15], mean: 0.07, gain: 1 },
};

/** The trial's name when it is one of this planet's, else null. */
export function highTrial(biome: string): string | null {
  try {
    const name = localStorage.getItem('xcraft.essai.solhaut') ?? '';
    return Object.hasOwn(HIGH_GROUNDS, name) && HIGH_GROUNDS[name].biome === biome ? name : null;
  } catch {
    return null; // no storage: tests, private browsing
  }
}

/**
 * The trial's picture over the upper plateaus. Chained after the planet's own ground and before rubbleEdge, which gives
 * `vStone`: towards the edge the planet's ground stays, as the cliffs' tops wear it. Its light is painted, from the
 * screen's upper left: laid along the screen's axes (45° yaw), two samples by patches, never turned.
 */
export function highGround(m: MeshStandardMaterial, name: string, pic: Texture, levelHeight: number): void {
  const { size, mean, gain } = HIGH_GROUNDS[name];
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `haut-${name}-${key()}`;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    shader.uniforms.highMap = { value: pic };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vHigh;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvHigh = position.y / ${levelHeight.toFixed(3)};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHigh;\nuniform sampler2D highMap;\nfloat gHigh = 0.0;')
      .replace('diffuseColor *= texelColor;', `vec2 sc = vec2(vGround.x - vGround.y, -vGround.x - vGround.y) * 0.70711 / vec2(${size.map((n) => n.toFixed(2)).join(', ')});
        vec3 hi = texture2D(highMap, sc).rgb, lo = texture2D(highMap, sc * 1.18 + vec2(0.37, 0.61)).rgb;
        vec3 high = mix(hi, lo, smoothstep(0.42, 0.58, gFbm(vGround * 0.19 + 53.0) + dot(hi - lo, vec3(0.3333)) * ${(0.02 / mean).toFixed(3)}));
        float relief = clamp(dot(high, vec3(0.3333)) / ${mean.toFixed(3)} - 1.0, -1.0, 1.0);
        // The plateau alone: its ramps keep the planet's ground up to their top.
        gHigh = smoothstep(1.92, 1.985, vHigh);
        // The planet's own ground stays in broad stretches over a quarter of it, and comes in from the map's edge (the land
        // beyond wears it) and from the cliffs' brink, in tongues and lone patches: the picture's hollows fill first.
        // (The basse level's noise spreads wider: a higher bar for as many stretches.)
        vec2 toEdge = min(vGround, mapSize - vGround);
        float tongues = (gFbm(vGround * 0.33 + 17.0) - 0.5) * 1.7 + (gFbm(vGround * 1.3 + 5.0) - 0.5) * 0.7;
        float open = min((${isLite() ? '0.68' : '0.6'} - gFbm(vGround * 0.16 + 83.0)) * 5.0 + tongues * 0.35,
          min((min(toEdge.x, toEdge.y) - 1.9) * 0.6 + tongues, (0.34 - max(vStone, 0.0)) * 2.2 + tongues * 1.3));
        gHigh *= smoothstep(-0.12, 0.3, open + relief * 0.22);
        // Its own colours, whatever the level's tint under it.
        texelColor.rgb = mix(texelColor.rgb, high * ${gain.toFixed(3)} / max(vColor.rgb, vec3(0.05)), gHigh);
        diffuseColor *= texelColor;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n        normal = normalize(mix(normal, nonPerturbedNormal, gHigh * 0.85));')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 1.0 - gHigh;\nmaterial.specularColorBlended *= 1.0 - gHigh;')
      .replace('totalEmissiveRadiance *= g', 'totalEmissiveRadiance *= 1.0 - gHigh;\n        totalEmissiveRadiance *= g');
  };
}
