import { Color, DataTexture, LinearFilter, type MeshStandardMaterial, type Texture, Vector2 } from 'three';
import { cornerHeights, type GameMap, LEVEL_HEIGHT, tileAt } from '../map';
import { RAMP_REACH, rampEnds } from './mixedground';
import { picture } from './textures';

/**
 * The ramps' own floor, by planet, as the violet gardens' (mixedground.ts): whole on the ramp's tiles, winding and fading softly
 * into the ground past its two ends, nothing beside it (the user, 27/12). `tint` multiplies its picture: the ground's own, without
 * its slabs, or one drawn for it (public/textures/rampe-<planet>.webp, `size` tiles across and deep: drawn out in depth, half way to what the camera's slant takes from it).
 * `wave`: how much its ends wind; `narrow`: how fast they end sideways (mixedground.ts).
 * `high`: its tint on the ramps up to the top level, that of the ground up there (the user, 27/12: « pour la rampe haute, il faut un terrain plus sombre »).
 * All of it at the top, `foot` of it at the foot. The ice planet's multiplies the plateau's own picture (highground.ts), its cracks running on down.
 * `sides`: its two sides torn, half a tile at most, the cliffs' own rock and stones over them (the same day: « il faut travailler les jonctions latérales »).
 */
interface RampFloor { tint: Color; high?: Color; foot?: number; sides?: boolean; size?: [number, number]; wave?: number; narrow?: number }
const RAMP_FLOORS: Record<string, RampFloor> = {
  lune: { tint: new Color(0x97999d) },
  glace: { tint: new Color(0xe6eef6), high: new Color(1.12, 1.12, 1.14), foot: 0.85, sides: true, wave: 1.7, narrow: 6 },
  // Worn slabs, paler than the gravel and the columns.
  volcan: { tint: new Color(0.31, 0.325, 0.345), high: new Color(0.066, 0.098, 0.135), foot: 0.74, sides: true, size: [3.2, 4.6], wave: 1.7, narrow: 6 },
  // Pale lilac slabs, dark joints: told from the dust below and from the plum plateaus alike.
  alien: { tint: new Color(0.45, 0.5, 0.57), sides: true, size: [3.2, 4.6], wave: 1.7, narrow: 6 },
};
export const rampFloorOf = (planet: string): RampFloor | undefined => (Object.hasOwn(RAMP_FLOORS, planet) ? RAMP_FLOORS[planet] : undefined);

const pictures = new Map<string, Texture>();
/** Loaded once each: the editor asks for each of its pieces of terrain. */
const floorPicture = (planet: string) => pictures.get(planet) ?? pictures.set(planet, picture(`rampe-${planet}`, true, 1, 'webp')).get(planet)!;

/**
 * By the ramps, four texels to a tile. Red: how near a ramp's side, 1 on it to 0 a tile off, within or without. Green: how high the wall
 * stands there, 0.5 none, 1 a level down from the ramp, 0 a level up from it. Blue: 1 on and about the ramps up to the top level.
 */
export function rampSides(map: GameMap): DataTexture {
  const [k, R] = [4, 4];
  const [w, h] = [map.width * k, map.height * k];
  const d = new Uint8Array(w * h * 4).fill(0);
  const nearest = new Float32Array(w * h).fill(Infinity);
  for (let ty = 0; ty < map.height; ty++) for (let tx = 0; tx < map.width; tx++) {
    const t = tileAt(map, tx, ty)!;
    if (!t.ramp) continue;
    const c = cornerHeights(map, tx, ty);
    const walls = [[0, -1], [1, 0], [0, 1], [-1, 0]].flatMap(([dx, dy], e) => {
      const beyond = tileAt(map, tx + dx, ty + dy);
      const [a, b] = [c[e], c[(e + 1) % 4]].map((y) => y / LEVEL_HEIGHT - (beyond?.level ?? 0));
      return !beyond || beyond.ramp || (Math.abs(a) < 1e-3 && Math.abs(b) < 1e-3) ? [] : [{ dx, dy, a: e < 2 ? a : b, b: e < 2 ? b : a }]; // a at the low end of x or y
    });
    for (let y = Math.max(0, (ty - R) * k); y < Math.min(h, (ty + 1 + R) * k); y++) for (let x = Math.max(0, (tx - R) * k); x < Math.min(w, (tx + 1 + R) * k); x++) {
      const i = y * w + x;
      const [px, py] = [(x + 0.5) / k - tx - 0.5, (y + 0.5) / k - ty - 0.5];
      const away = Math.hypot(Math.max(0, Math.abs(px) - 0.5), Math.max(0, Math.abs(py) - 0.5));
      if (away < nearest[i]) [nearest[i], d[i * 4 + 2]] = [away, t.level >= 1 ? 255 : 0];
      for (const { dx, dy, a, b } of walls) {
        const along = dx ? py : px;
        const far = Math.hypot(px * dx + py * dy - 0.5, Math.max(0, Math.abs(along) - 0.5));
        const near = Math.round((1 - far) * 255);
        if (near <= d[i * 4]) continue;
        d[i * 4] = near;
        d[i * 4 + 1] = Math.round(127.5 * (1 + Math.max(-1, Math.min(1, a + (b - a) * Math.max(0, Math.min(1, along + 0.5))))));
      }
    }
  }
  const t = new DataTexture(d, w, h);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** That floor over the ground. Chained after the planet's own ground and before rubbleEdge, whose stones lie over it. Needs the ground's `way` (terrain.ts markWays). */
export function rampFloor(m: MeshStandardMaterial, map: GameMap, planet: string): void {
  const floor = rampFloorOf(planet);
  if (!floor || !map.ramp.some(Boolean)) return;
  const ends = rampEnds(map, floor.narrow);
  const sides = floor.sides ? rampSides(map) : null;
  m.addEventListener('dispose', () => { ends.dispose(); sides?.dispose(); });
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `rampe-${planet}-${key()}`;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    Object.assign(shader.uniforms, { rampEnds: { value: ends }, rampSize: { value: new Vector2(map.width, map.height) }, rampTint: { value: floor.tint } });
    if (sides) Object.assign(shader.uniforms, { rampSides: { value: sides }, rampHigh: { value: floor.high ?? floor.tint } });
    if (floor.size) shader.uniforms.rampPic = { value: floorPicture(planet) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float way;\nvarying float vWay;\nvarying float vRamp;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvWay = way;\nvRamp = position.y / ${LEVEL_HEIGHT.toFixed(3)};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vWay;\nvarying float vRamp;\nuniform sampler2D rampEnds;\nuniform vec2 rampSize;\nuniform vec3 rampTint;\n${floor.size ? 'uniform sampler2D rampPic;\n' : ''}${sides ? 'uniform sampler2D rampSides;\nuniform vec3 rampHigh;\n' : ''}float gWay = 0.0, gWayHigh = 0.0;\n${RAMP_REACH}`)
      .replace('diffuseColor *= texelColor;', `float zq = max(smoothstep(0.25, 0.75, vWay), rampReach(vGround, ${(floor.wave ?? 1).toFixed(1)}));
        ${sides ? `vec3 side = texture2D(rampSides, vGround / rampSize).rgb;
        ${floor.high ? `// Up to the heights' own ground, no strip of the lower one between them.
        if (side.b > 0.0 && vRamp > 1.9) zq = max(zq, rampReach(vGround, 3.6) * (1.0 - gHigh));` : ''}
        if (side.r > 0.0) {
          // Torn along its sides: a line that winds, broken by small stones; the wall's own rock on the brink, its stones at the foot.
          float torn = min(0.4, 0.04 + 0.4 * gNoise(vGround * 1.3 + 5.0) + 0.16 * (gNoise(vGround * 5.7) - 0.5)); // half a tile at most, its fade included
          float within = step(0.5, vWay);
          zq *= mix(1.0, smoothstep(torn - 0.14, torn + 0.1, 1.0 - side.r), within);
          float stands = side.g * 2.0 - 1.0, by = clamp(1.0 - (0.88 - side.r) / 0.38, 0.0, 1.0) * smoothstep(${planet === 'alien' ? '0.02, 0.12' : '0.05, 0.4'}, abs(stands));
          if (within > 0.5 == stands > 0.0) gLip = by; else gScree = by;
        }` : ''}
        if (zq > 0.0) {
          ${floor.high ? `float climb = side.b * mix(${floor.foot!.toFixed(2)}, 1.0, smoothstep(1.05, 1.85, vRamp));` : ''}
          vec3 way = ${floor.size ? `texture2D(rampPic, vec2(vGround.x - vGround.y, -vGround.x - vGround.y) * 0.70711 / vec2(${floor.size.map((n) => n.toFixed(2)).join(', ')})).rgb` : 'mix(texture2D(map, vMapUv), texture2D(map, uv2), 0.45).rgb'} * ${floor.high && planet !== 'glace' ? 'mix(rampTint, rampHigh, climb)' : 'rampTint'};
          ${planet === 'glace' ? 'way = mix(way, max(high, vec3(0.062, 0.09, 0.118)) * rampHigh, climb); // its cracks half as dark: black across the way, they read as a step' : ''}
          way /= max(vColor.rgb, vec3(0.05));
          float stand = dot(way - texelColor.rgb, vec3(0.3, 0.59, 0.11)) * 2.0 * zq * (1.0 - zq);
          gWay = smoothstep(0.1, 0.9, zq + stand);
          texelColor.rgb = mix(texelColor.rgb, way, gWay);
          ${floor.high ? 'gWayHigh = gWay * side.b;' : ''}
          ${planet === 'volcan' ? 'gBank *= 1.0 - gWay; // no broken pieces of the heights\' basalt on it' : ''}
        }
        diffuseColor *= texelColor;`)
      // No light in its cracks.
      .replace('totalEmissiveRadiance *= g', 'totalEmissiveRadiance *= 1.0 - max(gWay, smoothstep(0.0, 0.3, max(gLip, gScree)));\n        totalEmissiveRadiance *= g');
    // Matte as the ground up there (basalt, highGround), or a pale veil lay over it.
    if (floor.high) shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 1.0 - gWayHigh;\nmaterial.specularColorBlended *= 1.0 - gWayHigh;');
    // Its relief is painted.
    if (floor.size) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, gWay * 0.85));');
  };
}
