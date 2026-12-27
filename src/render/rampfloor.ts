import { Color, DataTexture, LinearFilter, type MeshStandardMaterial, type Texture, Vector2 } from 'three';
import { cornerHeights, type GameMap, LEVEL_HEIGHT, tileAt } from '../map';
import { RAMP_REACH, rampEnds } from './mixedground';
import { fbm, picture } from './textures';

/**
 * The ramps' own floor, by planet, as the violet gardens' (mixedground.ts): whole on the ramp's tiles, winding and fading softly
 * into the ground past its two ends, nothing beside it (the user, 27/12). `tint` multiplies its picture: the ground's own, without
 * its slabs, or one drawn for it (public/textures/rampe-<planet>.webp, `size` tiles across and deep: drawn out in depth, half way to what the camera's slant takes from it).
 * `wave`: how much its ends wind; `narrow`: how fast they end sideways (mixedground.ts).
 * `high`: its tint on the ramps up to the top level, that of the ground up there (the user, 27/12: « pour la rampe haute, il faut un terrain plus sombre »).
 * All of it at the top, `foot` of it at the foot. The ice planet's multiplies the plateau's own picture (highground.ts), its cracks running on down.
 * `sides`: its two sides torn, half a tile at most, the cliffs' own rock and stones over them (the same day: « il faut travailler les jonctions latérales »).
 * `soft`: those sides wind more and fade over a third of a tile, on the strange world the walls with them (sideShape) (the user, 27/12: « très rectiligne et pas très doux »). `round`: its ends' corners rounded,
 * and the ground between a high ramp and the plateau's as dark as they are (« trop carré », « la continuité sombre avec le basalte fonctionnerait bien »).
 */
interface RampFloor { tint: Color; high?: Color; foot?: number; sides?: boolean; soft?: boolean; round?: boolean; size?: [number, number]; wave?: number; narrow?: number }
const RAMP_FLOORS: Record<string, RampFloor> = {
  lune: { tint: new Color(0x97999d) },
  glace: { tint: new Color(0xe6eef6), high: new Color(1.12, 1.12, 1.14), foot: 0.85, sides: true, wave: 1.7, narrow: 6 },
  // Worn slabs, paler than the gravel and the columns.
  volcan: { tint: new Color(0.31, 0.325, 0.345), high: new Color(0.066, 0.098, 0.135), foot: 0.74, sides: true, soft: true, round: true, size: [3.2, 4.6], wave: 1.7, narrow: 6 },
  // Pale lilac slabs, dark joints: told from the dust below and from the plum plateaus alike.
  alien: { tint: new Color(0.45, 0.5, 0.57), sides: true, soft: true, size: [3.2, 4.6], wave: 1.7, narrow: 6 },
};
export const rampFloorOf = (planet: string): RampFloor | undefined => (Object.hasOwn(RAMP_FLOORS, planet) ? RAMP_FLOORS[planet] : undefined);

const pictures = new Map<string, Texture>();
/** Loaded once each: the editor asks for each of its pieces of terrain. */
const floorPicture = (planet: string) => pictures.get(planet) ?? pictures.set(planet, picture(`rampe-${planet}`, true, 1, 'webp')).get(planet)!;

/**
 * The strange world: how far a ramp's side moves across its tile edge at a point of it, along x or z, and how high its crest stands there, rock over
 * the ground's edge (the user, 27/12: « très rectiligne et pas très doux »). None at the tile's corners, less where the wall is low (`tall`, in levels: a crest hung there over nothing). For the eye only: the game keeps its tiles.
 */
export function sideShape(gx: number, gz: number, t: number, tall: number): [number, number] {
  const n = (scale: number, seed: number) => fbm((gx / scale) % 1024 / 1024, (gz / scale) % 1024 / 1024, 3, 1024, seed);
  const held = Math.min(1, 4 * t, 4 * (1 - t)), high = Math.min(1, 3 * Math.abs(tall));
  return [0.3 * held * (0.4 + 0.6 * high) * Math.max(-1, Math.min(1, (n(0.6, 83) - 0.5) * 3.2)), 0.3 * held * high * Math.max(0, Math.min(1, (n(0.5, 87) - 0.36) * 3))];
}

const CORNER = 1.3;
/**
 * By the ramps, four texels to a tile. Red: how near a ramp's side, 1 on it to 0 a tile off, within or without. Green: how high the wall
 * stands there, 0.5 none, 1 a level down from the ramp, 0 a level up from it. Blue: 1 on and about the ramps up to the top level.
 * `shaped`: that side as sideShape moves it, nearer where its crest stands high. Alpha: how near the middle of a ramp's end, its two corners left out: 1 on it to 0 four tiles off.
 */
export function rampSides(map: GameMap, shaped = false): DataTexture {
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
    // Its edges at an end of the ramp, cut by CORNER at the ramp's own corners.
    const tips = [[0, -1], [1, 0], [0, 1], [-1, 0]].flatMap(([dx, dy], e) => {
      const beyond = tileAt(map, tx + dx, ty + dy);
      if (!beyond || beyond.ramp || [c[e], c[(e + 1) % 4]].some((y) => Math.abs(y / LEVEL_HEIGHT - beyond.level) > 1e-3)) return [];
      const cut = (s: number) => (tileAt(map, tx + dy * s, ty + dx * s)?.ramp ? 0 : CORNER);
      const [lo, hi] = [-0.5 + cut(-1), 0.5 - cut(1)];
      return [[dx, dy, (hi - lo) / 2, (hi + lo) / 2]];
    });
    for (let y = Math.max(0, (ty - R) * k); y < Math.min(h, (ty + 1 + R) * k); y++) for (let x = Math.max(0, (tx - R) * k); x < Math.min(w, (tx + 1 + R) * k); x++) {
      const i = y * w + x;
      const [px, py] = [(x + 0.5) / k - tx - 0.5, (y + 0.5) / k - ty - 0.5];
      const away = Math.hypot(Math.max(0, Math.abs(px) - 0.5), Math.max(0, Math.abs(py) - 0.5));
      if (away < nearest[i]) [nearest[i], d[i * 4 + 2]] = [away, t.level >= 1 ? 255 : 0];
      for (const [ex, ey, half, mid] of tips) {
        const far = ex ? Math.hypot(px - ex / 2, Math.max(0, Math.abs(py - mid) - half)) : Math.hypot(py - ey / 2, Math.max(0, Math.abs(px - mid) - half));
        d[i * 4 + 3] = Math.max(d[i * 4 + 3], Math.round((1 - far / R) * 255));
      }
      for (const { dx, dy, a, b } of walls) {
        const along = dx ? py : px;
        const on = Math.max(0, Math.min(1, along + 0.5));
        const [jag, crest] = shaped ? sideShape(tx + (dx ? (dx + 1) / 2 : on), ty + (dy ? (dy + 1) / 2 : on), on, a + (b - a) * on) : [0, 0];
        const far = Math.hypot(px * dx + py * dy - 0.5 - jag * (dx + dy), Math.max(0, Math.abs(along) - 0.5));
        const near = Math.round((1 - Math.max(0, far - crest * 0.6)) * 255);
        if (near <= d[i * 4]) continue;
        d[i * 4] = near;
        d[i * 4 + 1] = Math.round(127.5 * (1 + Math.max(-1, Math.min(1, a + (b - a) * on))));
      }
    }
  }
  const t = new DataTexture(d, w, h);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** How high the wall by a ramp stands (rampSides' green), read either way too: between a wall up and a wall down it went through none, a pale thread. */
export const sideTall = (size: string) => `float sideTall(vec2 at, float g) {
  return max(abs(g - 0.5), max(abs(texture2D(rampSides, (at + 0.3) / ${size}).g - 0.5), abs(texture2D(rampSides, (at - 0.3) / ${size}).g - 0.5)));
}
`;

/** A ramp's sides (RampFloor.soft): one winding line, by sines, that the floor fades out along and the wall's rock fades in; half a tile at most. */
const softSides = (strange: boolean) => `if (side.r > 0.0) {
          float along = vGround.x + vGround.y;
          float line = ${strange ? '0.46 + 0.12' : '0.35 + 0.1'} * sin(along * 3.4 + 1.2 * sin(along * 0.9)) + 0.05 * sin(along * 7.3 + 1.1 * sin(along * 2.1));
          float in_ = max(0.0, 0.94 - side.r) + ((gNoise(vGround * 3.1 + 7.0) - 0.5) * 0.22 + (gNoise(vGround * 8.3) - 0.5) * 0.12) * smoothstep(1.0, 0.8, side.r);
          // The top of the wall, the ground past the ramp's upper end included: it changed there from rock to stones along a ruled line.
          float over = max(step(0.5, vWay), step(0.9 + side.b, vRamp));
          float bare = 1.0 - smoothstep(max(0.0, line - ${strange ? '0.4' : '0.32'}), line, in_);
          float stands = side.g * 2.0 - 1.0, tall = ${strange ? 'smoothstep(0.0, 0.08, 2.0 * sideTall(vGround, side.g))' : 'smoothstep(0.02, 0.2, abs(stands))'};
          zq *= 1.0 - bare * over;
          if (${strange ? 'vWay > 0.5' : 'over > 0.5'} == stands > 0.0) { gLipK = bare * tall * (vWay > 0.5${strange ? ' || stands < 0.0' : ''} ? 1.0 : 1.0 - smoothstep(0.0, 0.35, texture2D(rampEnds, vGround / rampSize).r * 4.0)); gLip = gLipK > 0.0 ? 0.35 + 0.6 * bare : 0.0; } else gScree = clamp(1.0 - in_ / 0.5, 0.0, 1.0) * tall;${strange ? `
          // Its rock fallen on the way, in places.
          if (vWay > 0.5) gScree = max(gScree, smoothstep(0.5, 0.62, gNoise(vGround * 0.9 + 11.0)) * clamp(1.15 - in_ / 0.75, 0.0, 1.0) * tall);` : ''}
        }`;

/** That floor over the ground. Chained after the planet's own ground and before rubbleEdge, whose stones lie over it. Needs the ground's `way` (terrain.ts markWays). */
export function rampFloor(m: MeshStandardMaterial, map: GameMap, planet: string): void {
  const floor = rampFloorOf(planet);
  if (!floor || !map.ramp.some(Boolean)) return;
  const ends = rampEnds(map, floor.narrow);
  const sides = floor.sides ? rampSides(map, planet === 'alien') : null;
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
      .replace('#include <common>', `#include <common>\nvarying float vWay;\nvarying float vRamp;\nuniform sampler2D rampEnds;\nuniform vec2 rampSize;\nuniform vec3 rampTint;\n${floor.size ? 'uniform sampler2D rampPic;\n' : ''}${sides ? `uniform sampler2D rampSides;\nuniform vec3 rampHigh;\n${planet === 'alien' ? sideTall('rampSize') : ''}` : ''}float gWay = 0.0, gWayHigh = 0.0${floor.round ? ', gCold = 0.0' : ''};\n${RAMP_REACH}`)
      .replace('diffuseColor *= texelColor;', `float zq = max(smoothstep(0.25, 0.75, vWay), rampReach(vGround, ${(floor.wave ?? 1).toFixed(1)}));
        ${sides ? `vec4 side = texture2D(rampSides, vGround / rampSize);
        ${floor.high ? `// Up to the heights' own ground, no strip of the lower one between them.
        if (side.b > 0.0 && vRamp > 1.9) zq = max(zq, rampReach(vGround, 3.6) * (1.0 - gHigh));` : ''}
        ${floor.round ? `// Its corners rounded, within the ramp and past its end alike: the further out, the further in from its side line it starts.
        float past = texture2D(rampEnds, vGround / rampSize).r * 4.0, mid = (1.0 - side.a) * 4.0;
        float inside = step(0.5, vWay), aside = mix(${CORNER.toFixed(1)} - sqrt(max(0.0, mid * mid - past * past)), 1.0 - side.r, inside);
        float out_ = mix(past, -sqrt(max(0.0, mid * mid - pow(max(0.0, ${CORNER.toFixed(1)} - aside), 2.0))), inside);
        float corner = inside < 0.5 || side.r > 0.0 ? smoothstep(0.0, 0.5, aside + 0.25 - 1.05 * smoothstep(-0.7, 1.2, out_) + (gNoise(vGround * 2.9 + 3.0) - 0.5) * 0.25) : 1.0;
        // A high ramp's own floor stays whole up to its end: cut, it showed the pale ash between two dark grounds.
        zq *= mix(corner, inside > 0.5 ? 1.0 : 1.0 - smoothstep(0.1, 0.8, (mid - past) * min(1.0, past / 0.7)), side.b);
        // A low ramp's ends frayed over a tile and a half, across what lies there (hexagons, gravel).
        zq *= 1.0 - (1.0 - side.b) * smoothstep(0.25, 1.9, out_ + (gNoise(vGround * 1.6 + 21.0) - 0.5) * 1.1 + (gNoise(vGround * 4.7) - 0.5) * 0.4);
        float apron = side.b * smoothstep(1.35, 1.75, vRamp) * (1.0 - smoothstep(2.7, 3.9, mid + 0.6 * (gNoise(vGround * 1.7) - 0.5)));
        gBank *= 1.0 - apron;
        gApron = apron;
        gCold = apron * (1.0 - gHigh); // no light in the cracks there
` : ''}
${floor.soft ? softSides(planet === 'alien') : `if (side.r > 0.0) {
          // Torn along its sides: a line that winds, broken by small stones; the wall's own rock on the brink, its stones at the foot.
          float torn = min(0.4, 0.04 + 0.4 * gNoise(vGround * 1.3 + 5.0) + 0.16 * (gNoise(vGround * 5.7) - 0.5)); // half a tile at most, its fade included
          float within = step(0.5, vWay);
          zq *= mix(1.0, smoothstep(torn - 0.14, torn + 0.1, 1.0 - side.r), within);
          float stands = side.g * 2.0 - 1.0, by = clamp(1.0 - (0.88 - side.r) / 0.38, 0.0, 1.0) * smoothstep(${planet === 'alien' ? '0.02, 0.12' : '0.05, 0.4'}, abs(stands));
          if (within > 0.5 == stands > 0.0) gLip = by; else gScree = by;
        }`}` : ''}
        if (zq > 0.0) {
          ${floor.high ? `float climb = side.b * mix(${floor.foot!.toFixed(2)}, 1.0, smoothstep(1.05, 1.85, vRamp));` : ''}
          vec3 way = ${floor.size ? `texture2D(rampPic, vec2(vGround.x - vGround.y, -vGround.x - vGround.y) * 0.70711 / vec2(${floor.size.map((n) => n.toFixed(2)).join(', ')})).rgb` : 'mix(texture2D(map, vMapUv), texture2D(map, uv2), 0.45).rgb'} * ${floor.high && planet !== 'glace' ? 'mix(rampTint, rampHigh, climb)' : 'rampTint'};
          ${planet === 'glace' ? 'way = mix(way, max(high, vec3(0.062, 0.09, 0.118)) * rampHigh, climb); // its cracks half as dark: black across the way, they read as a step' : ''}
          way /= max(vColor.rgb, vec3(0.05));
          float stand = dot(way - texelColor.rgb, vec3(0.3, 0.59, 0.11)) * 2.0 * zq * (1.0 - zq);
          gWay = smoothstep(0.1, 0.9, zq + stand);
          texelColor.rgb = mix(texelColor.rgb, way, gWay);
          ${floor.high ? 'gWayHigh = gWay * side.b;' : ''}
          ${floor.round ? 'gApron *= 1.0 - gWay; // the way itself wears its own dark' : ''}
          ${planet === 'volcan' ? 'gBank *= 1.0 - gWay; // no broken pieces of the heights\' basalt on it' : ''}
        }
        diffuseColor *= texelColor;`)
      // No light in its cracks.
      .replace('totalEmissiveRadiance *= g', `totalEmissiveRadiance *= 1.0 - max(${floor.round ? 'max(gWay, gCold)' : 'gWay'}, smoothstep(0.0, 0.3, max(gLip, gScree)));\n        totalEmissiveRadiance *= g`);
    // Matte as the ground up there (basalt, highGround), or a pale veil lay over it.
    if (floor.high) shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\nfloat matte = 1.0 - ${floor.round ? 'max(gWayHigh, gApron)' : 'gWayHigh'};\nmaterial.specularColor *= matte;\nmaterial.specularColorBlended *= matte;`);
    // Its relief is painted.
    if (floor.size) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, gWay * 0.85));');
  };
}
