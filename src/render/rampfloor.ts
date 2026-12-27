import { Color, type MeshStandardMaterial, type Texture, Vector2 } from 'three';
import type { GameMap } from '../map';
import { RAMP_REACH, rampEnds } from './mixedground';
import { picture } from './textures';

/**
 * The ramps' own floor, by planet, as the violet gardens' (mixedground.ts): whole on the ramp's tiles, winding and fading softly
 * into the ground past its two ends, nothing beside it (the user, 27/12). `tint` multiplies its picture: the ground's own, without
 * its slabs, or one drawn for it (public/textures/rampe-<planet>.webp, `size` tiles across and deep: drawn out in depth, half way to what the camera's slant takes from it).
 * `wave`: how much its ends wind; `narrow`: how fast they end sideways (mixedground.ts).
 */
interface RampFloor { tint: Color; size?: [number, number]; wave?: number; narrow?: number }
const RAMP_FLOORS: Record<string, RampFloor> = {
  lune: { tint: new Color(0x97999d) },
  glace: { tint: new Color(0xe6eef6), wave: 1.7, narrow: 6 },
  // Worn slabs, paler than the gravel and the columns.
  volcan: { tint: new Color(0.31, 0.325, 0.345), size: [3.2, 4.6], wave: 1.7, narrow: 6 },
  // Pale lilac slabs, dark joints: told from the dust below and from the plum plateaus alike.
  alien: { tint: new Color(0.45, 0.5, 0.57), size: [3.2, 4.6], wave: 1.7, narrow: 6 },
};
export const rampFloorOf = (planet: string): RampFloor | undefined => (Object.hasOwn(RAMP_FLOORS, planet) ? RAMP_FLOORS[planet] : undefined);

const pictures = new Map<string, Texture>();
/** Loaded once each: the editor asks for each of its pieces of terrain. */
const floorPicture = (planet: string) => pictures.get(planet) ?? pictures.set(planet, picture(`rampe-${planet}`, true, 1, 'webp')).get(planet)!;

/** That floor over the ground. Chained after the planet's own ground and before rubbleEdge, whose stones lie over it. Needs the ground's `way` (terrain.ts markWays). */
export function rampFloor(m: MeshStandardMaterial, map: GameMap, planet: string): void {
  const floor = rampFloorOf(planet);
  if (!floor || !map.ramp.some(Boolean)) return;
  const ends = rampEnds(map, floor.narrow);
  m.addEventListener('dispose', () => ends.dispose());
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `rampe-${planet}-${key()}`;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    Object.assign(shader.uniforms, { rampEnds: { value: ends }, rampSize: { value: new Vector2(map.width, map.height) }, rampTint: { value: floor.tint } });
    if (floor.size) shader.uniforms.rampPic = { value: floorPicture(planet) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float way;\nvarying float vWay;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWay = way;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vWay;\nuniform sampler2D rampEnds;\nuniform vec2 rampSize;\nuniform vec3 rampTint;\n${floor.size ? 'uniform sampler2D rampPic;\n' : ''}float gWay = 0.0;\n${RAMP_REACH}`)
      .replace('diffuseColor *= texelColor;', `float zq = max(smoothstep(0.25, 0.75, vWay), rampReach(vGround, ${(floor.wave ?? 1).toFixed(1)}));
        if (zq > 0.0) {
          vec3 way = ${floor.size ? `texture2D(rampPic, vec2(vGround.x - vGround.y, -vGround.x - vGround.y) * 0.70711 / vec2(${floor.size.map((n) => n.toFixed(2)).join(', ')})).rgb` : 'mix(texture2D(map, vMapUv), texture2D(map, uv2), 0.45).rgb'} * rampTint / max(vColor.rgb, vec3(0.05));
          float stand = dot(way - texelColor.rgb, vec3(0.3, 0.59, 0.11)) * 2.0 * zq * (1.0 - zq);
          gWay = smoothstep(0.1, 0.9, zq + stand);
          texelColor.rgb = mix(texelColor.rgb, way, gWay);
          ${planet === 'volcan' ? 'gBank *= 1.0 - gWay; // no broken pieces of the heights\' basalt on it' : ''}
        }
        diffuseColor *= texelColor;`)
      // No light in its cracks.
      .replace('totalEmissiveRadiance *= g', 'totalEmissiveRadiance *= 1.0 - gWay;\n        totalEmissiveRadiance *= g');
    // Its relief is painted.
    if (floor.size) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, gWay * 0.85));');
  };
}
