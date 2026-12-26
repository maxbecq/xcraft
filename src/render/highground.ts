import type { MeshStandardMaterial, Texture } from 'three';
import { isLite, picture } from './textures';

/**
 * The upper plateaus' own ground on the moon (a dark plain), the ice planet (old blue ice) and the strange world (plum
 * slate), by planet (the user, 26/12): a painted picture (public/textures/sol-haut-<planet>.webp), its size in tiles,
 * its mean light and what it is multiplied by in play. The volcano's is its basalt (terrain.ts).
 */
interface HighGround { size: [number, number]; mean: number; gain: number }
export const HIGH_GROUNDS: Record<string, HighGround> = {
  lune: { size: [20, 15], mean: 0.05, gain: 0.91 },
  glace: { size: [20, 15], mean: 0.14, gain: 1.25 },
  alien: { size: [20, 15], mean: 0.06, gain: 1.05 },
};

const pictures = new Map<string, Texture>();
/** Loaded once each: the editor asks for each of its pieces of terrain. */
const highPicture = (planet: string) => pictures.get(planet) ?? pictures.set(planet, picture(`sol-haut-${planet}`, true, 1, 'webp')).get(planet)!;

/**
 * That picture over the upper plateaus. Chained after the planet's own ground and before rubbleEdge, which gives
 * `vStone`: towards the edge the planet's ground stays, as the cliffs' tops wear it. Its light is painted, from the
 * screen's upper left: laid along the screen's axes (45° yaw), two samples by patches, never turned.
 */
export function highGround(m: MeshStandardMaterial, planet: string, levelHeight: number): void {
  if (!Object.hasOwn(HIGH_GROUNDS, planet)) return;
  const { size, mean, gain } = HIGH_GROUNDS[planet];
  // The moon's is painted cold: warmed to its dunes' grey-brown, more so without the haute level's warm grade.
  const tint = `vec3(${(planet !== 'lune' ? [1, 1, 1] : isLite() ? [1.15, 1, 0.85] : [1.06, 1, 0.93]).map((k) => (k * gain).toFixed(3)).join(', ')})`;
  // The moon's dust thins out over about a tile, in grains, its hollows levelled there: no dark cut-out line on the pale rock.
  const edge = planet !== 'lune' ? 'gHigh *= smoothstep(-0.12, 0.3, open + relief * 0.22);'
    : `float dust = smoothstep(-0.5, 0.6, open + relief * 0.3 + (gFbm(vGround * 3.1 + 29.0) - 0.5) * 0.55);
        high = mix(max(high, vec3(${mean.toFixed(3)})), high, smoothstep(0.5, 1.0, dust));
        gHigh *= dust;`;
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `haut-${planet}-${key()}`;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    shader.uniforms.highMap = { value: highPicture(planet) };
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
        ${edge}
        // Its own colours, whatever the level's tint under it.
        texelColor.rgb = mix(texelColor.rgb, high * ${tint} / max(vColor.rgb, vec3(0.05)), gHigh);
        diffuseColor *= texelColor;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n        normal = normalize(mix(normal, nonPerturbedNormal, gHigh * 0.85));')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 1.0 - gHigh;\nmaterial.specularColorBlended *= 1.0 - gHigh;')
      .replace('totalEmissiveRadiance *= g', 'totalEmissiveRadiance *= 1.0 - gHigh;\n        totalEmissiveRadiance *= g');
  };
}
