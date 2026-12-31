import {
  BufferGeometry, Color, DataTexture, DoubleSide, type Texture, Float32BufferAttribute, Group, LinearFilter, type Material, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshStandardMaterial, PlaneGeometry,
  type Object3D, RedFormat, RGBAFormat, RGFormat, SRGBColorSpace, Vector2, Vector3, Vector4,
  Uint32BufferAttribute,
} from 'three';
import { DA } from './da';
import { type GameMap, LEVEL_HEIGHT, cornerHeights, cutCorner, cutLevel, pitAt, reliefAt, setLip, setRelief, tileAt, CLIFF_FOOT } from './map';
import { type Steps, whole } from './render/slices';
import { weldSteps } from './render/weld';
import { BRIDGE_FLANK_DEPTH, BRIDGE_JOINT_FUSE, bridgeWingSteps, forgetBridgeWings, type Wing } from './render/bridgewing';
export { BRIDGE_FLANK_DEPTH };
import { type Biome, BIOMES, hasFloor } from './render/biome';
import { across, cragPicture, type Crags, crags, up as upView } from './render/crags';
import { bridgeEdges, bridgeShade } from './render/bridgeslab';
import { hasLavaRiver, lavaBed, lavaMesh, lavaSlide, lavaTile, RIVER_FADE, RIVER_LAND } from './render/lavariver';
import { faultMesh, lowLight, streamMesh } from './render/streams';
import { weather } from './render/weathering';
import { asteroidGround } from './render/asteroidground';
import { tornGround } from './render/volcan-holes';
import { layeredRock, platedRock, layeredWalls, mixedGround } from './render/mixedground';
import { highGround } from './render/highground';
import { rampFloor, rampFloorOf, rampSides, sideShape, sideTall } from './render/rampfloor';
import { crackMask, fbm, groundImages, groundTextures, isLite, lavaTexture, noiseTexture, picture, rockTextures, rockTopTextures, wornBy } from './render/textures';
import { EXPLORED, VISIBLE } from './sim/vision';

// Wasteland palette per cliff level, plus darker patches blended in by noise.
/** Current planet look; set before building the terrain. */
let B: Biome = BIOMES.desert;
/**
 * Painted dunes (desert, moon): a seamless « sand only » picture painted by Codex after the chosen mock-ups (moon C,
 * desert A; public/textures/dunes-*.jpg), laid as the ground's own colour and light. Its axes follow the screen (45° yaw),
 * so the crests keep the direction they have in the painting. Moon: only in some flattened zones; desert: everywhere.
 * Never on a ramp nor close to one. size: tiles covered by one picture; mean: its average colour; contrast: how much
 * of its shading is kept; tint: undoes the game light, so the lit ground matches the painting.
 */
const DUNES: Record<string, { size: string; mean: string; contrast: string; tint: string }> = {
  lune: { size: '20.0', mean: 'vec3(0.482, 0.461, 0.460)', contrast: '2.3', tint: 'vec3(0.68, 0.663, 0.645)' },
  desert: { size: '28.0', mean: 'vec3(0.745, 0.519, 0.192)', contrast: '2.0', tint: 'vec3(0.93, 0.976, 1.97)' },
};
/** Moon: share (0..1) of the flattened zones that take the dune picture, large patches. */
const zoneAt = (x: number, z: number) => smooth01((noise(x, z, 16, 29) - 0.55) / 0.08 + 0.5);
/** Where the dune picture goes, one texel per tile corner. Moon: the flattened zones; desert: everywhere.
 * Never on a ramp nor close to one: the edge of a zone falls on the flat before the ramp. The desert's banks of ripples in
 * green, its stony flats in blue (desertZones). */
function sandTexture(map: GameMap, id: string): DataTexture {
  const w = map.width + 1, h = map.height + 1, d = new Uint8Array(w * h * 4);
  // Distance from each tile corner to the nearest ramp tile centre (within 4), stamped from the ramps only.
  const near = new Float32Array(w * h).fill(Infinity);
  for (let ty = 0; ty < map.height; ty++)
    for (let tx = 0; tx < map.width; tx++) {
      if (!tileAt(map, tx, ty)?.ramp) continue;
      for (let z = Math.max(0, ty - 3); z <= Math.min(h - 1, ty + 4); z++)
        for (let x = Math.max(0, tx - 3); x <= Math.min(w - 1, tx + 4); x++)
          near[z * w + x] = Math.min(near[z * w + x], Math.hypot(tx + 0.5 - x, ty + 0.5 - z));
    }
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++) d[(z * w + x) * 4] = Math.round((id === 'lune' ? zoneAt(x, z) : 1) * smooth01((near[z * w + x] - 1.5) / 2) * 255);
  if (id === 'desert') {
    const { ripples, stones, scree, flank } = desertZones(map);
    for (let i = 0; i < w * h; i++) {
      for (const [k, zone] of [ripples, stones, scree].entries()) d[i * 4 + 1 + k] = Math.round(zone[i] * d[i * 4]);
      // A ramp: trodden earth showing through the sand, broken stones down both sides.
      const ramp = smooth01((3 - near[i]) / 1.6), side = ramp * smooth01((2.2 - flank[i]) / 2.2);
      d[i * 4 + 2] = Math.max(d[i * 4 + 2], 255 * Math.max(0.85 * ramp, side));
      d[i * 4 + 3] = Math.max(d[i * 4 + 3], 255 * side);
    }
  }
  const t = new DataTexture(d, w, h);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}
/** `flank`: how far a ramp's sides are, in tiles. */
type Zones = { ripples: Float32Array; stones: Float32Array; scree: Float32Array; flank: Float32Array };
const zonesOf = new WeakMap<GameMap, Zones>();
/**
 * The desert's two other grounds, 0..1 at each tile corner, laid by the land itself (the user, 23/12: « des zones avec
 * bancs de sable ridulés », « des parties plus pierreuses désertiques »): stones the wind leaves bare at the cliffs' feet
 * and on the heights, ripples out in the open, plain sand between the two.
 * Worked out once per map: the editor makes a new one at each stroke, and asks for each of its pieces.
 */
export function desertZones(map: GameMap): Zones {
  const known = zonesOf.get(map);
  if (known) return known;
  const w = map.width + 1, h = map.height + 1;
  const foot = new Float32Array(w * h).fill(99), any = new Float32Array(w * h).fill(99), flank = new Float32Array(w * h).fill(99), high = new Float32Array(w * h);
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++) {
      const i = z * w + x;
      const around = [[x - 1, z - 1], [x, z - 1], [x - 1, z], [x, z]].filter(([tx, tz]) => tileAt(map, tx, tz));
      const levels = around.map(([tx, tz]) => (map.chasm?.[tz * map.width + tx] ? -1 : tileAt(map, tx, tz)!.level));
      high[i] = Math.max(...levels);
      if (around.some(([tx, tz]) => tileAt(map, tx, tz)!.ramp)) {
        // The ground breaks there: the ramp's side, not one of its ends.
        const heights = around.map(([tx, tz]) => cornerHeights(map, tx, tz)[z > tz ? (x > tx ? 2 : 3) : x > tx ? 1 : 0]);
        if (Math.max(...heights) - Math.min(...heights) > 0.2 * LEVEL_HEIGHT) flank[i] = 0;
      }
      if (Math.min(...levels) === high[i] || around.some(([tx, tz]) => tileAt(map, tx, tz)!.ramp)) continue;
      any[i] = 0;
      if (Math.min(...levels) >= 0) foot[i] = 0;
    }
  // Distances to those corners, over the whole map in two sweeps.
  for (const d of [foot, any, flank])
    for (const s of [1, -1])
      for (let n = 0; n < w * h; n++) {
        const i = s > 0 ? n : w * h - 1 - n, x = i % w, z = (i / w) | 0;
        for (const [dx, dz] of [[-1, 0], [0, -1], [-1, -1], [1, -1]]) {
          const [a, b] = [x + dx * s, z + dz * s];
          if (a >= 0 && b >= 0 && a < w && b < h) d[i] = Math.min(d[i], d[b * w + a] + Math.hypot(dx, dz));
        }
      }
  const ripples = new Float32Array(w * h), stones = new Float32Array(w * h), scree = new Float32Array(w * h);
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++) {
      const i = z * w + x;
      // A broad apron of stones along some cliffs, next to none along others; the heights bare in wide patches; broken stones near the walls.
      const apron = foot[i] < 8 ? 8 * smooth01((noise(x, z, 14, 53) - 0.38) / 0.24) : 0;
      const bare = high[i] >= 2 ? smooth01((noise(x, z, 17, 59) - 0.46) / 0.12) : 0;
      stones[i] = Math.max(smooth01((apron - foot[i]) / 4), bare);
      scree[i] = stones[i] * smooth01((3.4 - foot[i]) / 2);
      ripples[i] = any[i] <= 2 ? 0 : (1 - stones[i]) * smooth01((any[i] - 2) / 3) * smooth01((noise(x, z, 16, 47) - 0.46) / 0.1);
    }
  const zones = { ripples, stones, scree, flank };
  zonesOf.set(map, zones);
  return zones;
}
const tones = new WeakMap<GameMap, { biome: Biome; texture: DataTexture }>();
/** How light the ground's patches are, one texel per tile corner (half: the level's plain colour), for the cliffs' foot (red) and lip (green: at the plateau's own level, as groundVertex) (Biome.wall.follow).
 * Worked out once per map, as desertZones: the editor asks for each of its pieces. */
function toneTexture(map: GameMap): DataTexture {
  const known = tones.get(map);
  if (known?.biome === B) return known.texture;
  const w = map.width + 1, h = map.height + 1, d = new Uint8Array(w * h * 4);
  const near = B.ground === 'etrange' ? lipNear(map) : null; // blue: how much of the bare rock's band the ground wears there, for the wall's lip to wear as much
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++) {
      const top = Math.max(...levelsAround(map, x, z)), up = Math.max(0, Math.min(2, top));
      d[(z * w + x) * 4] = Math.min(255, (groundTone(x, z, 1).g / B.levels[1].g) * 127.5);
      d[(z * w + x) * 4 + 1] = Math.min(255, (groundTone(x, z, up).g / B.levels[up].g) * footShade(map, x, z, top) * 127.5);
      if (near) {
        // Below a brink, that brink's own: the wall bulges out over the lower ground, or the void.
        let k = near[z * w + x];
        for (let j = Math.max(0, z - 1); j <= Math.min(h - 1, z + 1); j++)
          for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) if (Math.max(...levelsAround(map, i, j)) > top) k = Math.max(k, near[j * w + i]);
        d[(z * w + x) * 4 + 2] = k * 255;
      }
    }
  const t = new DataTexture(d, w, h);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  tones.set(map, { biome: B, texture: t });
  return t;
}
/** The dune painting at a place of the ground (`at`), as `paint`: with its own colour and light (see DUNES). */
const dunePaint = (id: string, at: string, mean: string) => `vec2 sc = vec2(${at}.x - ${at}.y, -(${at}.x + ${at}.y)) * 0.70711; // screen axes (45° yaw)
          vec3 paint = texture2D(dunePic, sc / ${DUNES[id].size}, -1.0).rgb;
          vec3 pm = ${DUNES[id].mean};
          paint = pm + (paint - pm) * ${DUNES[id].contrast};
          // The painting holds its light already: brought to the ground's mean brightness, then lit by the game as is.
          paint *= dot(${mean}, vec3(0.3333)) / dot(pm, vec3(0.3333)) * ${DUNES[id].tint};
          vec3 calm = pm * dot(${mean}, vec3(0.3333)) / dot(pm, vec3(0.3333)) * ${DUNES[id].tint}; // the same sand, no dune`;
/** One dune picture per planet, shared by every ground material (the editor makes one per chunk). */
const dunePictures = new Map<string, Texture>();
const dunePicture = (id: string) => dunePictures.get(id) ?? dunePictures.set(id, picture(`dunes-${id}`, false)).get(id)!;
const desertPicture = (name: 'rides' | 'reg' | 'rocaille') => dunePictures.get(name) ?? dunePictures.set(name, picture(`desert-${name}`, false, 1, name === 'reg' ? 'jpg' : 'webp')).get(name)!;
/**
 * The desert's banks of ripples and its stony flats over the dunes (see desertZones; pictures: tools/biomes/desert.py).
 * The ripples are a relief across the wind, lit by the game's sun: bent as they go, wide here and close there, gone in
 * places. The sand runs over the stones in long tongues down the wind, its dust thicker and thicker on them over the last
 * tiles, their cracks filled first.
 */
const DESERT_LAY = `uniform sampler2D ridesPic;
      uniform sampler2D regPic;
      uniform sampler2D screePic;
      vec3 sandN; // the sand's slope (x, z), and how much of the ground's own pitted relief is left
      // Crests rising a little to the screen's right (RA), the wind across them (RC).
      const vec2 RA = vec2(0.5, -0.866), RC = vec2(0.866, 0.5);
      // How deep the sand lies over the stones: 0 at its edge. Long tongues down the wind, a few streaks between them.
      float sandOver(vec2 p) {
        float stones = texture2D(sandMap, (p + 0.5) / (mapSize + 1.0)).b;
        vec2 w = vec2(dot(p, RA), dot(p, RC));
        float tongue = (gFbm(w * vec2(0.8, 0.15) + 5.0) - 0.5) * 1.9 + (gFbm(w * vec2(2.6, 0.4) + 31.0) - 0.5) * 0.45;
        return 0.5 - stones + tongue * smoothstep(0.0, 0.25, stones);
      }
      // The stony flats' relief: fine gravel, thick here and thin there, wide cracks in some places, fine ones in others.
      vec4 stoneMix;
      float stoneRise(vec2 p) {
        vec3 r = texture2D(regPic, p / vec2(8.0, 6.0) + (stoneMix.w - 0.5) * 0.07).rgb;
        return (r.r - 0.5) * stoneMix.x - max(r.g * stoneMix.y, r.b * stoneMix.z);
      }
      float windBend(vec2 p) { return (gNoise(p * 0.11 + 3.0) - 0.5) * 2.4 + (gNoise(p * 0.29 + 9.0) - 0.5) * 0.6; }`;
const DESERT_GROUND = `{
          const float E = 0.1;
          float over = sandOver(vGround);
          vec2 rise = vec2(sandOver(vGround + vec2(E, 0.0)), sandOver(vGround + vec2(0.0, E))) - over;
          // Ripples, dying out before the sand's edge.
          float bend = windBend(vGround);
          vec2 turn = RC + (vec2(windBend(vGround + vec2(E, 0.0)), windBend(vGround + vec2(0.0, E))) - bend) / E;
          vec2 ru = vec2(dot(vGround, RA), -dot(vGround, RC) - bend);
          float force = gFbm(vGround * 0.13 + 20.0);
          float broad = smoothstep(0.53, 0.43, force);
          float bank = smoothstep(0.1, 0.8, texture2D(sandMap, (vGround + 0.5) / (mapSize + 1.0)).g) * smoothstep(0.1, 0.85, over + (gNoise(vGround * 0.9 + 70.0) - 0.5) * 0.5);
          vec3 rip = (mix(texture2D(ridesPic, ru / 13.0).rgb, texture2D(ridesPic, ru / 17.0 + 0.4).rgb, broad) - 0.5) * bank * (0.1 + 0.9 * smoothstep(0.34, 0.52, gFbm(vGround * 0.16 + 50.0)));
          float mean = dot(texture2D(map, vMapUv, 6.0).rgb, vec3(0.3333));
          float glow = mean / max(dot(texelColor.rgb, vec3(0.3333)), 0.01);
          texelColor.rgb *= mix(1.0, glow, 0.35 * bank) * (1.0 + rip.b * (rip.b > 0.0 ? 0.8 : 0.35) + (gNoise(vGround * 34.0) + gNoise(vGround * 71.0) - 1.0) * 0.11 * bank); // an even sand, its crests pale, its grain
          vec3 plain = texelColor.rgb;
          float open = gFbm(vGround * 0.23 + 40.0);
          stoneMix = vec4(max(0.6 + 1.2 * smoothstep(0.35, 0.65, gFbm(vGround * 0.5 + 60.0)), 1.7 * smoothstep(-0.45, 0.0, over)), smoothstep(0.5, 0.62, open), smoothstep(0.46, 0.34, open) * 0.7, gNoise(vGround * 0.4));
          // (washed out by the wind along the sand's edge: gravel there everywhere)
          float high = stoneRise(vGround);
          vec2 pits = vec2(stoneRise(vGround + vec2(0.012, 0.0)), stoneRise(vGround + vec2(0.0, 0.012))) - high;
          vec3 reg = mean * vec3(1.14, 0.87, 0.76) * (0.9 + 0.22 * gFbm(vGround * 0.35 + 80.0));
          reg *= mix(1.0, dot(plain, vec3(0.3333)) / mean, 0.7); // the dunes' light runs on over them
          reg *= 1.0 + max(high, 0.0) * (gNoise(vGround * 17.0) - 0.48) * 2.6 + min(high, 0.0) * 0.5; // grains paler and darker than the ground
          // Broken stones fallen from the cliffs, thinning out into the clay a few tiles away.
          vec3 fallen = texture2D(screePic, mat2(0.866, -0.5, 0.5, 0.866) * vGround / 5.5).rgb;
          float near = texture2D(sandMap, (vGround + 0.5) / (mapSize + 1.0)).a;
          float onRamp = 1.0 - sandAt(); // on a ramp the stones lie in heaps, wide here and gone there: a band of even width drew its rectangle
          near += ((gFbm(vGround * 0.55 + 90.0) - 0.5) * mix(0.9, 0.5, onRamp) + ((gFbm(vGround * 1.3 + 70.0) - 0.5) * 2.2 - 0.12) * onRamp) * smoothstep(0.15, 0.7, near); // no stray trail out on the sand
          near = near * 1.25 - 0.05;
          float scree = smoothstep(0.35, mix(0.6, 1.1, onRamp), near + (fallen.b - 0.35) * 0.8) * (1.0 - 0.3 * onRamp);
          reg = mix(reg, mean * mix(1.0, dot(plain, vec3(0.3333)) / mean, 0.7) * mix(vec3(1.27, 0.78, 0.55), vec3(1.2, 0.88, 0.7), smoothstep(0.33, 0.48, fallen.b)) * (0.2 + 1.7 * fallen.b), scree);
          high *= 1.0 - scree;
          pits *= 1.0 - scree;
          // Sand dust on the stones, denser towards the bank: in the cracks and between the grains first.
          float dust = smoothstep(-0.6, -0.03, over + (gNoise(vGround * 2.3) - 0.5) * 0.25);
          reg = mix(reg, plain, dust * (1.0 - 0.6 * scree * smoothstep(0.33, 0.42, fallen.b)) * clamp(1.0 - max(high, 0.0) * 1.2 - min(high, 0.0) * 0.5, 0.0, 1.0));
          float sandy = smoothstep(-0.05, 0.12, over - max(high, 0.0) * 0.3 * smoothstep(0.5, 0.2, over) - min(high, 0.0) * 0.3);
          texelColor.rgb = mix(reg, plain, sandy);
          // The way up a ramp, between its stony sides: trodden, a little paler, its edges ragged.
          float trod = smoothstep(0.3, 1.15, onRamp - 0.6 * scree + (gFbm(vGround * 0.7 + 15.0) - 0.5) * 0.9);
          texelColor.rgb = mix(texelColor.rgb, vec3(dot(texelColor.rgb, vec3(0.3333))), 0.12 * trod) * (1.0 + 0.38 * trod);
          float lip = (1.0 - smoothstep(0.0, 0.35, over)) * smoothstep(-0.03, 0.03, over);
          vec2 broken = mat2(0.866, 0.5, -0.5, 0.866) * ((fallen.rg - 0.5) * vec2(1.0, -1.0)) * scree * (1.0 - sandy) * (1.0 - 0.35 * dust) * 9.0;
          vec2 slope = broken + 5.0 * (rip.r * RA + rip.g * turn) + rise / E * lip * 0.14 + pits * (1.0 - sandy) * (1.0 - 0.5 * dust) * 3.2;
          sandN = vec3(slope, 0.1);
        }`;
/** The current planet look (render: the colour of dust blown off the ground). */
export const currentBiome = (): Biome => B;
export function setBiome(b: Biome): void {
  B = b;
  // Dunes: long asymmetric ridges across the wind, bent by noise, with smaller ripples on top.
  const a = b.dunes ?? 0;
  setRelief(
    a
      ? (x, z) => {
          [x, z] = [x - noiseOff, z - noiseOff]; // (a map drawn with its border: the map's own dunes)
          const off = noiseOff;
          noiseOff = 0;
          const phase = ((x * 0.8 + z * 0.6) / 7) * Math.PI * 2 + noise(x, z, 11, 13) * 5;
          const ridge = Math.pow(0.5 + 0.5 * Math.sin(phase), 2.2);
          const h = a * (ridge + noise(x, z, 3, 17) * 0.35 - 0.3) * (b.id === 'lune' ? 1 - zoneAt(x, z) : 1); // the moon's dune zones are flattened
          noiseOff = off;
          return h;
        }
      : null,
  );
  // Units and decor stand on the worn lips the ground is drawn with (see rimDrop).
  setLip((m, vx, vz) => rimDrop(vx, vz, m));
}
/** How much of the lava's glow a cliff's foot takes (see Biome.cliff). */
const EMBER = 0.3;
/** How far a cliff-top corner sinks at most on a biome with painted cliffs (Biome.cliff): a worn lip, sharp in places. */
const LIP = 0.28;
/** How far a cliff's foot leans out from its top, in tiles. */
const SLANT = 0.32;
/** City map: height of the lower city's deck, seen through the chasms. */
export const UNDER_DECK = -6;
/** City map: thickness of the playable deck's slab, seen at the edge of the chasms. */
export const DECK_SLAB = 0.45;
const WALL_SEGMENTS = 7;
/** A wall's columns and rows as it is being cut: fewer far out in a map's border (farOut), seen only at the screen's edge. */
let [wallSegs, wallRows] = [WALL_SEGMENTS, 0];
/** The top of the wall last built (cliffWall), a point a column: ground laid to a wall no tile's rim follows starts from it. */
let lastCrest: Vector3[] = [];
/** A border's tile not next to the map (a map drawn with its border, noiseOff): its walls cut about twice as coarse
 *  (the user 29/12, on the border's cost: « 2) OK »). shortcut: where such a wall meets a fine one their points differ by a hair, cut the two alike if a slit ever shows. */
const farOut = (map: GameMap, x: number, y: number): boolean => noiseOff > 0 && (x < noiseOff - 1 || y < noiseOff - 1 || x > map.width - noiseOff || y > map.height - noiseOff);
/** Each level a little brighter than the one below, the hue unchanged: which way is up reads at a glance (StarCraft II). */
const LEVEL_LIGHT = [0.9, 1, 1.1, 1.18];
/** Natural ground: tile edges along walls are moved off the grid, the walls with them (edgeJag); built ground keeps its lines. */
const jaggy = (): boolean => !B.style && !B.sanctuary && !B.space;
const WALL_ROWS = 6;
/** The violet gardens on the minimap: their sand's grey, a little violet, and their ramps' tint. */
const VIOLET_MINIMAP = new Color(0x8d86a3);
const VIOLET_RAMP = new Color(0xb592e6);

/** Smooth noise over world positions (not tileable), 0..1. */
/** How far the map being drawn stands from its own tiles' numbers, each way: a map and its border together (withBorder)
 * are numbered from the border's corner, and take the map's own noise, or the two would not meet. */
let noiseOff = 0;
const noise = (x: number, z: number, scale: number, seed: number) => fbm(((x - noiseOff) / scale) % 1024 / 1024, ((z - noiseOff) / scale) % 1024 / 1024, 3, 1024, seed);
/** The same, of a place given in the map's own tiles already (one worked out from a point's place: `(x - noiseOff) * k`). */
const rawNoise = (x: number, z: number, scale: number, seed: number) => fbm((x / scale) % 1024 / 1024, (z / scale) % 1024 / 1024, 3, 1024, seed);

/** Colour of a tile for the minimap, in the loaded planet's colours or another's (a map picker's thumbnail). */
export function tileColor(map: GameMap, x: number, y: number, b: Biome = B): Color {
  if (map.bottomless?.[y * map.width + x] && hasFloor(b)) return new Color(0);
  if (map.chasm?.[y * map.width + x]) return b.chasm.floor.clone().lerp(new Color(0), b.chasm.glossy ? 0 : 0.4);
  const t = tileAt(map, x, y)!;
  if (b.mixed) {
    // The violet gardens draw one grey for all levels (their pictures carry the colours): the minimap shows each level
    // brighter than the one below, its ramps tinted.
    const level = (l: number) => VIOLET_MINIMAP.clone().multiplyScalar(LEVEL_LIGHT[Math.min(2, l)] ** 3);
    const v = level(t.level);
    if (t.ramp) v.lerp(level(t.level + 1), 0.5).lerp(VIOLET_RAMP, 0.45);
    return v.multiplyScalar(0.94 + noise(x, y, 9, 3) * 0.12);
  }
  // A planet has three ground colours: the fourth level (MAX_LEVEL) takes the highest's.
  const c = b.levels[Math.min(2, t.level)].clone();
  if (t.ramp) c.lerp(b.levels[Math.min(2, t.level + 1)], 0.5);
  return c.lerp(b.patch, noise(x, y, 9, 3) * 0.5);
}

/**
 * Colour of a tile on the map picker's picture: the minimap's, but the ground as it looks in game on a planet whose
 * picture carries the colour (Biome.thumb), its glowing cracks in scattered clusters, the city's dark roofs with a few
 * lights along the streets (`glow`: how strong both are).
 */
export function thumbColor(map: GameMap, x: number, y: number, b: Biome, glow = 1): Color {
  const c = tileColor(map, x, y, b);
  const at = y * map.width + x;
  if (b.thumb?.roofs && map.block?.[at]) {
    const street = [[1, 0], [0, 1], [-1, 0], [0, -1]].some(([dx, dy]) => tileAt(map, x + dx, y + dy) && !map.chasm?.[(y + dy) * map.width + x + dx]);
    const { roofs, lights } = b.thumb;
    if (!street || !lights || noise(x, y, 0.37, 21) < 0.58) return roofs.clone();
    return lights[Math.floor(noise(x, y, 0.61, 8) * 97) % lights.length].clone().lerp(roofs, 1 - 0.75 * glow ** 2); // squared: a unit is no bigger on the minimap
  }
  if (!b.thumb || map.chasm?.[at]) return c;
  // The planet's three levels are almost one grey (the walls part them in game): told apart here by their light.
  const level = Math.min(3, map.level[at]);
  c.multiply(b.thumb.ground).multiplyScalar(LEVEL_LIGHT[level] ** 2.5);
  if (map.ramp[at] || !b.thumb.glow) return c;
  // Thin lines (where a noise crosses its middle), in some places only.
  const line = 1 - Math.abs(noise(x, y, 6, 11) - 0.5) / 0.035;
  const here = (noise(x, y, 16, 5) - 0.44) * 8;
  return c.lerp(b.thumb.glow, 0.8 * glow * Math.max(0, Math.min(1, line)) * Math.max(0, Math.min(1, here)));
}

/** How strong the glowing cracks and the city's lights are on the minimap: embers, for the players, minerals and alerts to stand out. */
const MINIMAP_GLOW = 0.125;

/**
 * Colour of a tile on the minimap of the loaded planet, as its canvas takes it: the ground as the map picker shows it
 * where a picture carries the colour, else the levels' own.
 */
export function minimapColor(map: GameMap, x: number, y: number): Color {
  const at = y * map.width + x;
  if (map.chasm?.[at] && B.chasm.minimap) return B.chasm.minimap.clone();
  if (!B.thumb || (map.chasm?.[at] && !(B.thumb.roofs && map.block?.[at]))) return tileColor(map, x, y);
  return thumbColor(map, x, y, B, MINIMAP_GLOW).convertLinearToSRGB().multiplyScalar(B.thumb.minimap ?? 1);
}

/** How much lighter than the usual the loaded planet's minimap is out of sight. */
export const minimapFog = (): number => B.thumb?.fog ?? 1;

/** A picture's mean colour, as the shader reads it (linear when it is an sRGB picture); grey until it is loaded. */
const means = new WeakMap<Texture, Color>();
function pictureMean(t: Texture): Color {
  let m = means.get(t);
  if (m) return m;
  const img = t.image as CanvasImageSource & { width?: number; complete?: boolean } | undefined;
  if (!img || (img as HTMLImageElement).complete === false || !img.width || typeof document === 'undefined') return new Color(0.55, 0.55, 0.55);
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d');
  if (!g) return new Color(0.55, 0.55, 0.55);
  g.drawImage(img, 0, 0, 16, 16);
  const d = g.getImageData(0, 0, 16, 16).data;
  const sum = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += d[i + k] / 255;
  m = new Color().setRGB(sum[0] / 256, sum[1] / 256, sum[2] / 256, t.colorSpace === SRGBColorSpace ? SRGBColorSpace : undefined);
  means.set(t, m);
  return m;
}

/**
 * The ground's colour as it is drawn at a tile, before light: its level's colour times its picture's mean, the
 * desert's dune painting as the shader brings it (DUNES). For what is thrown up from it (the Branche's earth, the vigie
 * 23/12: « La matière projetée doit prendre la teinte réelle du sol affiché »).
 */
export function groundAlbedo(map: GameMap, x: number, y: number): Color {
  const c = tileColor(map, x, y);
  const mean = pictureMean(terrainPictures()[0]);
  if (B.id !== 'desert') return c.multiply(mean);
  const [pm, tint] = [[0.745, 0.519, 0.192], [0.93, 0.976, 1.97]];
  const k = (mean.r + mean.g + mean.b) / (pm[0] + pm[1] + pm[2]);
  return c.multiply(new Color(pm[0] * k * tint[0], pm[1] * k * tint[1], pm[2] * k * tint[2]));
}

/** Corner order [nw, ne, se, sw]; each edge lists its two corners going clockwise, and its outward direction. */
const EDGES = [
  { dx: 0, dy: -1, c: [0, 1] },
  { dx: 1, dy: 0, c: [1, 2] },
  { dx: 0, dy: 1, c: [2, 3] },
  { dx: -1, dy: 0, c: [3, 0] },
];
const CORNER_POS: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** Corner heights as drawn: a cut tile's removed corner and its two edges sit at the lower level. */
function drawnEdge(map: GameMap, x: number, y: number, edge: number): [number, number] {
  const h = cornerHeights(map, x, y);
  const [a, b] = EDGES[edge].c;
  const cut = cutCorner(map, x, y);
  if (cut >= 0 && (a === cut || b === cut)) {
    const low = cutLevel(map, x, y, cut) * LEVEL_HEIGHT;
    return [low, low];
  }
  return [h[a], h[b]];
}

/** Whether a wall stands on this tile edge, seen from either side (the violet gardens' jagged edges, see edgeJag). */
function walled(map: GameMap, x: number, y: number, e: number): boolean {
  const { dx, dy } = EDGES[e];
  const pit = (tx: number, ty: number) => pitAt(map, ty * map.width + tx);
  if (!tileAt(map, x, y) || !tileAt(map, x + dx, y + dy) || pit(x, y)) return false;
  if (cutCorner(map, x, y) >= 0 || cutCorner(map, x + dx, y + dy) >= 0) return false; // a diagonal cliff keeps its plain tile (its ground keeps a straight edge: so does the wall, even down a chasm)
  if (pit(x + dx, y + dy)) return B.style !== 'city'; // the wall down into a natural chasm
  const [ta, tb] = drawnEdge(map, x, y, e);
  const [bb, ba] = drawnEdge(map, x + dx, y + dy, (e + 2) % 4);
  return Math.abs(ta - ba) > 0.01 || Math.abs(tb - bb) > 0.01;
}

/**
 * The violet gardens: how far a point of a walled tile edge moves across it (along x for an edge running along z, and
 * the other way), by its grid place only, so the ground on both sides and the wall between move alike; none at the
 * tile's corners (`t` along the edge). A cliff's top and foot, a ramp's sides, never a ruled line (StarCraft II).
 */
function edgeJag(gx: number, gz: number, t: number): number {
  return (noise(gx, gz, 0.8, 81) - 0.5) * 0.5 * Math.sin(Math.PI * t); // within the foot's no-walk band (Fable)
}

/** Whether that wall is a ramp's side on the strange world, its line and its crest its own (render/rampfloor.ts sideShape). */
const rampSide = (map: GameMap, x: number, y: number, e: number): boolean => B.ground === 'etrange' && (!!tileAt(map, x, y)?.ramp || !!tileAt(map, x + EDGES[e].dx, y + EDGES[e].dy)?.ramp);
/** How far this tile stands over the next across an edge, in levels, at the low end of x or y and at the other; below 0, under it. */
function wallHeights(map: GameMap, x: number, y: number, e: number): [number, number] {
  const [ta, tb] = drawnEdge(map, x, y, e);
  const [bb, ba] = drawnEdge(map, x + EDGES[e].dx, y + EDGES[e].dy, (e + 2) % 4);
  const [a, b] = [(ta - ba) / LEVEL_HEIGHT, (tb - bb) / LEVEL_HEIGHT];
  return e < 2 ? [a, b] : [b, a];
}

/**
 * A part of the terrain (the map editor rebuilds only what a stroke touched): `area` the tiles [x0, y0, x1, y1)
 * drawn, each exactly as in a whole build (every tile reads the whole map), so parts meet without a seam;
 * `outskirts` the land beyond the edges (default: with a whole build only).
 */
interface TerrainPart {
  area?: [number, number, number, number];
  outskirts?: boolean;
}

/** The planet's ground and rock pictures, made once per planet (they take a while to draw). */
const pictures = new Map<string, Texture[]>();
function terrainPictures(): Texture[] {
  const key = `${B.id}:${B.style ?? ''}:${B.ground ?? ''}`;
  let p = pictures.get(key);
  if (!p) pictures.set(key, (p = [...(B.ground ? groundImages(B.ground) : B.sanctuary ? groundImages('sanctuaire', 0.4) : groundTextures(B.style)), ...rockTextures(B.style), ...(B.veins ? [crackMask(B.style)] : [])]));
  return p;
}

/** The drawn levels of the four tiles around a tile corner (the map's edge counts as more of the same). */
function levelsAround(map: GameMap, vx: number, vz: number): number[] {
  const at = (x: number, y: number) => drawnLevel(map, Math.min(map.width - 1, Math.max(0, x)), Math.min(map.height - 1, Math.max(0, y)));
  return [at(vx, vz), at(vx - 1, vz), at(vx, vz - 1), at(vx - 1, vz - 1)];
}

/**
 * The ground darkened at the foot of a wall, fading out over two tiles (StarCraft II's mappers paint it, a false
 * occlusion): 0.7 against the wall, 1 two tiles off. By the distance from the corner to the nearest higher tile.
 */
const footCache = new Map<number, number>();
function footShade(map: GameMap, vx: number, vz: number, level: number): number {
  const key = (vz * (map.width + 1) + vx) * 8 + level;
  let k = footCache.get(key);
  if (k !== undefined) return k;
  const reach = level < 0 ? 3.5 : 2; // the land in the chasms (landed): a deep shade all round, it tells how far down it lies
  let d = reach;
  for (let y = Math.floor(vz - reach); y < vz + reach; y++)
    for (let x = Math.floor(vx - reach); x < vx + reach; x++) {
      const t = tileAt(map, x, y);
      if (!t || map.chasm?.[y * map.width + x] || t.level <= level || (level < 0 && map.arch?.[y * map.width + x])) continue; // (under a bridge: bridgeShade)
      d = Math.min(d, Math.hypot(Math.max(0, x - vx, vx - x - 1), Math.max(0, y - vz, vz - y - 1)));
    }
  const f = d / reach;
  footCache.set(key, (k = 1 - (level < 0 ? 0.8 : B.wall ? 0.55 : 0.3) * (1 - f * f * (3 - 2 * f))));
  return k;
}

/** The ground's own colour at a tile corner of a level: patches, sand and a fine grain over the level's. */
const groundTone = (vx: number, vz: number, level: number): Color =>
  B.levels[level].clone()
    .lerp(B.patch, Math.max(0, noise(vx, vz, 9, 3) - 0.3) * 1.6 * (B.id === 'desert' ? 0.25 : 1))
    .lerp(B.sand, Math.max(0, noise(vx, vz, 14, 9) - 0.55) * 1.8 * (B.id === 'desert' ? 0.25 : 1))
    .multiplyScalar(0.94 + noise(vx, vz, 2, 5) * 0.12);

/** How much of the cliffs' rubble (Biome.wall) the ground wears at a tile corner: 1 along a cliff's top, -1 along its foot, none by a ramp. */
function stoneAt(map: GameMap, vx: number, vz: number, edge: boolean, top: boolean): number {
  if (!edge) return 0;
  for (let y = vz - 1; y <= vz; y++) for (let x = vx - 1; x <= vx; x++) if (tileAt(map, x, y)?.ramp) return 0;
  return top ? 1 : -1;
}

/** How far in from the cliffs the ground still wears their rock, in tiles (Biome.wall.follow). */
const LIP_REACH = 3;
const lips = new WeakMap<GameMap, Float32Array>();
/** How wide the strange world's bare rock runs along its brinks at a tile corner, 0 (a thin torn edging, broken here and there) to 1 (a broad advance): of one width all along, it framed the hills. */
const bareWide = (x: number, z: number): number => smooth01((noise(x, z, 7, 29) * 0.7 + noise(x, z, 3, 61) * 0.3 - 0.34) / 0.32);
/**
 * How near the top of a cliff each tile corner is, on the ground above it: 1 at the edge, 0 from LIP_REACH tiles in (the strange world: bareWide), and
 * nothing by a ramp. Once per map: the editor makes a new one at each stroke.
 */
function lipNear(map: GameMap): Float32Array {
  const known = lips.get(map);
  if (known) return known;
  const w = map.width + 1, h = map.height + 1;
  const far = new Float32Array(w * h).fill(99), ramp = new Float32Array(w * h).fill(99), level = new Float32Array(w * h);
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++) {
      const i = z * w + x, ls = levelsAround(map, x, z);
      level[i] = Math.max(...ls);
      if ([[x - 1, z - 1], [x, z - 1], [x - 1, z], [x, z]].some(([tx, tz]) => tileAt(map, tx, tz)?.ramp)) ramp[i] = 0;
      else if (Math.min(...ls) < level[i]) far[i] = 0;
    }
  // Distances to those corners in two sweeps, the cliffs' along their own plateau only.
  for (const d of [far, ramp])
    for (const s of [1, -1])
      for (let n = 0; n < w * h; n++) {
        const i = s > 0 ? n : w * h - 1 - n, x = i % w, z = (i / w) | 0;
        for (const [dx, dz] of [[-1, 0], [0, -1], [-1, -1], [1, -1]]) {
          const [a, b] = [x + dx * s, z + dz * s];
          if (a >= 0 && b >= 0 && a < w && b < h && (d === ramp || level[b * w + a] === level[i])) d[i] = Math.min(d[i], d[b * w + a] + Math.hypot(dx, dz));
        }
      }
  const upper = brokenCrest();
  const near = far.map((d, i) => {
    // The upper cliffs' edge whole up to the ramps, the band only narrower there: gone from the ground, not from the wall, it
    // left the wall's rock cut off in a ruled line.
    if (upper && level[i] >= 2) return Math.max(0, 1 - d / (2.4 + (LIP_REACH - 2.4) * smooth01(ramp[i] / 3)));
    if (B.ground !== 'etrange') return Math.max(0, 1 - d / LIP_REACH) * smooth01(ramp[i] / 2.5);
    const wide = bareWide(i % w, (i / w) | 0);
    return Math.max(0, 1 - d / (1.6 + 4.4 * wide)) * (0.8 + 0.2 * smooth01(wide / 0.4)) * smooth01(ramp[i] / 1.4);
  });
  lips.set(map, near);
  return near;
}

/** Small bumps of the ground at a tile corner, none along cliffs. The skirt and the outskirts follow them too. */
export function bumpAt(map: GameMap, vx: number, vz: number): number {
  const ls = levelsAround(map, vx, vz);
  return Math.min(...ls) !== Math.max(...ls) ? 0 : (noise(vx, vz, 3, 7) - 0.5) * 0.14;
}

/** The same anywhere, along the two triangles each tile is drawn as (groundTriangles). */
export function bumpsAt(map: GameMap, x: number, z: number): number {
  const [i, k] = [Math.floor(x), Math.floor(z)], [u, v] = [x - i, z - k];
  const nw = bumpAt(map, i, k), se = bumpAt(map, i + 1, k + 1);
  return u > v ? nw * (1 - u) + bumpAt(map, i + 1, k) * (u - v) + se * v : nw * (1 - v) + bumpAt(map, i, k + 1) * (v - u) + se * u;
}

/** Where the ground is drawn at a tile corner whose own height is `h`, for a tile of this level: its bumps and dunes on. */
function groundPoint(map: GameMap, vx: number, h: number, vz: number, level: number): Vector3 {
  const ls = levelsAround(map, vx, vz);
  // On a cliff top, the corner is pushed out or in a little, so the plateau's edge is not a ruled line.
  const top = Math.min(...ls) !== Math.max(...ls) && level >= Math.max(...ls);
  const shift = top ? rimShift(vx, vz) : null;
  return new Vector3(vx + (shift?.x ?? 0), h + bumpAt(map, vx, vz) + reliefAt(map, vx, vz) - (top ? rimDrop(vx, vz) : 0), vz + (shift?.y ?? 0));
}

/** A tile's ground as last drawn (terrainSteps), in triangles: two, or the high half of one a cliff cuts. (Not the jags of its walled edges.) */
export function groundTriangles(map: GameMap, x: number, y: number): Vector3[][] {
  const t = tileAt(map, x, y)!;
  const h = cornerHeights(map, x, y);
  const v = CORNER_POS.map(([cx, cy], i) => groundPoint(map, x + cx, h[i], y + cy, t.level + (t.ramp && h[i] > t.level * LEVEL_HEIGHT ? 1 : 0)));
  const cut = cutCorner(map, x, y);
  return cut < 0 ? [[v[0], v[1], v[2]], [v[0], v[2], v[3]]] : [[v[(cut + 1) % 4], v[(cut + 2) % 4], v[(cut + 3) % 4]]];
}

/** The same on a map drawn with its border (withBorder), in `map`'s own tiles: a tile of the map's or of its border's; none in a chasm. */
export function drawnTriangles(map: GameMap, x: number, y: number): Vector3[][] {
  const by = map.border?.width ?? 0;
  const whole = by ? withBorder(map) : map;
  const [X, Y] = [x + by, y + by];
  if (!tileAt(whole, X, Y) || whole.chasm?.[Y * whole.width + X]) return [];
  noiseOff = by || (innerOf(map)?.by ?? 0);
  const t = groundTriangles(whole, X, Y);
  noiseOff = 0;
  return by ? t.map((tri) => tri.map((p) => new Vector3(p.x - by, p.y, p.z - by))) : t;
}

const landedOf = new WeakMap<GameMap, GameMap>();
/**
 * The map as drawn where the chasms' floor is land (Biome.chasm.land): its chasms plain ground a level under the lowest,
 * with its cliffs, its grounds and its scenery (decor.ts) as any level's; those with no floor (map.bottomless) stay chasms.
 * For the eye only: the game keeps its chasms.
 */
export function landed(map: GameMap): GameMap {
  if (!B.chasm.land || !map.chasm) return map;
  let m = landedOf.get(map);
  if (!m) landedOf.set(map, (m = { ...map, chasm: map.bottomless?.includes(1) ? map.bottomless : undefined, level: Int8Array.from(map.level, (l, i) => (map.chasm![i] && !map.bottomless?.[i] ? -1 : l)) as unknown as Uint8Array }));
  return m;
}
/** The dark a map's chasms (as drawn, landed) sink into, none where they have a floor: the planet's own, or that of the few with none among its low land. */
export const voidOf = (map: GameMap): Color | undefined => B.chasm.void ?? (B.chasm.land && map.chasm ? BLACK : undefined);
const BLACK = new Color(0);
/** How deep they lie, in levels. */
const depthOf = (map: GameMap): number => (B.chasm.land && map.chasm ? 6 : B.chasm.depth);

const noFloorOf = new WeakMap<Uint8Array, Uint8Array>();
/** Whether tile `i` is a chasm with no floor (map.bottomless), or a natural bridge's over one: as the chasm tile nearest under it. */
export function noFloor(map: GameMap, i: number): boolean {
  if (!map.bottomless) return false;
  let on = noFloorOf.get(map.bottomless);
  if (!on) {
    noFloorOf.set(map.bottomless, (on = map.bottomless.slice()));
    const { width: W, height: H } = map;
    const known = Uint8Array.from(on, (v, k) => (v || (map.arch && !map.arch[k] && (map.chasm?.[k] || map.level[k] < 0)) ? 1 : 0));
    const queue = [...known.keys()].filter((k) => known[k]);
    for (const k of queue)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [x, y] = [(k % W) + dx, Math.floor(k / W) + dy];
        const j = y * W + x;
        if (x < 0 || y < 0 || x >= W || y >= H || known[j] || !map.arch?.[j]) continue;
        [known[j], on[j]] = [1, on[k]];
        queue.push(j);
      }
  }
  return !!on[i];
}
/** How thick a natural bridge is over a chasm that is land: open underneath. */
const LAND_SLAB = 0.42;
/** How much darker that land is than the lowest ground. */
const LAND_LIGHT = 0.29;

/** `roads`: streets to paint on the ground, a texture over the whole map (see cityRoads). */
export const buildTerrain = (map: GameMap, roads?: Texture, part: TerrainPart = {}): Group => whole(terrainSteps(map, roads, part));
/** A map's border alone (the editor draws the map piece by piece): its four sides, and the land beyond. */
export function buildBorder(map: GameMap): Group {
  const w = map.border!.width;
  const [W, H] = [map.width, map.height];
  const g = new Group();
  for (const area of [[-w, -w, W + w, 0], [-w, H, W + w, H + w], [-w, 0, 0, H], [W, 0, W + w, H]] as [number, number, number, number][]) g.add(buildTerrain(map, undefined, { area, outskirts: false }));
  g.add(buildTerrain(map, undefined, { area: [0, 0, 0, 0], outskirts: true }));
  return g;
}

/** A map drawn with its border, set back in the map's own tiles: its points moved (a shader reads them: the ground's
 *  stains, its cracks, the walls' pictures fall where they do on the map alone), and what a shader reads of the whole
 *  drawing (a picture a texel a tile, by `mapSize`) read that much further in. */
function inMapTiles(g: Group, w: number, map: GameMap): void {
  const moved = new Set<unknown>();
  g.traverse((o) => {
    const m = o as Mesh;
    if (!m.geometry) return; // (a group: its own pieces are moved)
    if ((m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) (m.position.x -= w, m.position.z -= w);
    else if (!moved.has(m.geometry)) { moved.add(m.geometry); m.geometry.translate(-w, 0, -w); }
    if (!m.material) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      if (moved.has(mat)) continue;
      moved.add(mat);
      const [prev, key] = [mat.onBeforeCompile, mat.customProgramCacheKey];
      mat.customProgramCacheKey = () => `${key.call(mat)}bord${w}`;
      mat.onBeforeCompile = (shader, r) => {
        prev.call(mat, shader, r);
        if (shader.uniforms.mapSize) shader.uniforms.mapSize = { value: new Vector2(map.width, map.height) };
        for (const k of ['vertexShader', 'fragmentShader'] as const)
          shader[k] = shader[k]
            .replaceAll('+ 0.5) / (mapSize + 1.0)', `+ ${w}.5) / (mapSize + ${2 * w + 1}.0)`)
            .replace(/([\w.]+) \/ mapSize\)/g, `($1 + ${w}.0) / (mapSize + ${2 * w}.0))`)
            .replace(/([\w.]+) \/ (rampSize|landSize)\)/g, `($1 + ${w}.0) / $2)`) // (these two are the drawing's own size already)
            .replace(/\(at ([+-]) 0\.3\) \/ mapSize\)/g, `(at $1 0.3 + ${w}.0) / (mapSize + ${2 * w}.0))`) // (render/rampfloor.ts sideTall, by either size)
            .replace(/\(at ([+-]) 0\.3\) \/ rampSize\)/g, `(at $1 0.3 + ${w}.0) / rampSize)`)
            .replace('(c + 0.5) / quakeFadeSize', `(c + ${w}.5) / quakeFadeSize`) // (a corner each, as a bridge's roots)
            .replace('vec2 p = (at + 0.5 + w', `vec2 p = (at + ${w}.5 + w`);
      };
    }
  });
}

/** The same, a row of tiles or so at a time (render/slices.ts): done in one go it held the page two seconds. One at a time. */
export function* terrainSteps(map: GameMap, roads?: Texture, part: TerrainPart = {}): Steps<Group> {
  quakeOff = map.border?.width ?? 0;
  if (!map.border) return yield* terrainOf(map, roads, part);
  // A map with a border (map.ts Border): the two drawn as one map, numbered from the border's corner and set back by
  // its width, so they meet without a seam (the ground's pictures, its bumps, the cliffs' rims read the tiles around).
  // Each step with the map's own noise (noiseOff), and none of it left between two.
  const w = map.border.width;
  const [x0, y0, x1, y1] = part.area ?? [-w, -w, map.width + w, map.height + w];
  noiseOff = w;
  reliefAt(withBorder(map), 0, 0); // its dunes worked out now, with the map's own noise (kept per map)
  noiseOff = 0;
  const steps = terrainOf(withBorder(map), roads, { area: [x0 + w, y0 + w, x1 + w, y1 + w], outskirts: part.outskirts ?? !part.area });
  for (;;) {
    noiseOff = w;
    const r = steps.next();
    noiseOff = 0;
    if (r.done) {
      inMapTiles(r.value, w, map);
      return r.value;
    }
    yield;
  }
}

function* terrainOf(map: GameMap, roads?: Texture, part: TerrainPart = {}): Steps<Group> {
  map = landed(map);
  const [x0, y0, x1, y1] = part.area ?? [0, 0, map.width, map.height];
  leanMap = map;
  rimCache.clear();
  notchCache.clear();
  thinCache.clear();
  footCache.clear();
  // Space: every coast over its own underside; a bottomless chasm: only its natural arches (Les Ponts), vaulted the same way.
  // Once per map and planet (the editor draws a map in pieces, each read the whole of it).
  if (bridges?.map !== map || bridges.b !== B || bridges.lite !== isLite()) {
    const u = B.space || (B.chasm.void && map.arch?.includes(1)) ? undersides(map) : null;
    yield;
    // Low quality: a coarser grid under the bridges (about a third of the triangles, a third of the time).
    const wings = u && !B.space ? yield* bridgeWingSteps(map, WING_DEPTH, WING_ROCK, WING_ROCK_DARK, isLite() ? 0.8 : 0.52) : [];
    if (!(u && !B.space)) forgetBridgeWings();
    let winged: Uint8Array | null = null;
    if (wings.length) {
      winged = new Uint8Array(map.width * map.height);
      for (const w of wings) for (const i of w.tiles) winged[i] = 1;
    }
    const arches = map.arch?.includes(1) ? Uint8Array.from(map.arch, (a, i) => (a && tileAt(map, i % map.width, Math.floor(i / map.width)) ? 1 : 0)) : null;
    bridges = { map, b: B, lite: isLite(), under: u, roots: u && !B.space ? bridgeRoots(map) : null, wings, winged, crags: wings.length ? crags(map, lipAt) : null, nearArch: arches && spread(arches, map.width, map.height, 3) };
    setQuakeFade(map, !!bridges.roots);
    rootMap.value.dispose();
    rootMap.value = bridges.roots ? fadeTexture(Uint8Array.from(bridges.roots, (k) => Math.round(k * 255)), map.width + 1, map.height + 1) : fadeTexture(new Uint8Array([0]), 1, 1);
  }
  yield;
  under = bridges.under;
  const ground = new Builder();
  // Volcano: the ground's picture on the walls, laid along each face so a diagonal one does not smear it.
  // (The violet gardens' walls project their picture by their normal, layeredWalls: uv by position only, so their
  // corners' points merge and shade smooth, no seam where a wall turns.)
  const cliffs = new Builder(!!B.cliff);
  const up = new Vector3(0, 1, 0);

  // Ground vertices: tinted by level and noise, darkened along cliff edges, gently bumped away from them.
  const groundVertex = (vx: number, h: number, vz: number, level: number): [Vector3, Color, number] => {
    const ls = levelsAround(map, vx, vz);
    const edge = Math.min(...ls) !== Math.max(...ls);
    // Painted cliffs: a light rim along the top, a dark band at the foot.
    const rim = (edge && !B.mixed && level >= Math.max(...ls) ? 1.18 : 1) * footShade(map, vx, vz, level); // the violet gardens: no light rim, the sand runs on over the edge (layeredWalls)
    const c = groundTone(vx, vz, Math.max(0, Math.min(2, level)));
    c.multiplyScalar(rim * (level < 0 ? LAND_LIGHT * (1 - 0.9 * bridgeShade(map, vx, vz)) : LEVEL_LIGHT[Math.min(3, level)]));
    if (level < 0) {
      c.setRGB(c.r, c.g * 0.92, c.b * 1.15); // a little more violet
    }
    // The ground along a glowing foot takes some of its glow (see Biome.cliff).
    const ember = B.cliff?.ember ?? B.wall?.ember;
    if (ember && edge && level < Math.max(...ls)) c.lerp(ember, 0.15);
    // Dune crests a little paler than the hollows.
    const dune = reliefAt(map, vx, vz);
    if (dune) c.multiplyScalar(1 + (dune / (B.dunes ?? 1)) * 0.25);
    const top = edge && level >= Math.max(...ls);
    const wall = level >= 0 || [[vx - 1, vz - 1], [vx, vz - 1], [vx - 1, vz], [vx, vz]].some(([tx, tz]) => (tileAt(map, tx, tz)?.level ?? -1) >= 0 && !map.arch?.[tz * map.width + tx]); // no wall's foot under a bridge's side
    return [groundPoint(map, vx, h, vz, level), c, stony && wall ? (near && level >= Math.max(...ls) ? near[vz * (map.width + 1) + vx] : stoneAt(map, vx, vz, edge, top)) : 0];
  };

  const stony = !!B.wall?.rubble;
  const near = stony && B.wall!.follow ? lipNear(map) : null;
  const chasm = (x: number, y: number) => pitAt(map, y * map.width + x);
  // Natural chasms have a floor far below (city ones open onto the lower city).
  const pit = B.style !== 'city';
  const floorY = -depthOf(map) * LEVEL_HEIGHT;
  const lowY = -LEVEL_HEIGHT; // the land in them (landed)
  const dark = voidOf(map);
  const floor = new Builder();
  // Over a bottomless chasm (not space) a natural arch is a giant stone bridge: its top drawn apart, in bare rock (bridgeDeck).
  const deck = under && !B.space ? new Builder() : null;
  // The bridge's shoulders darker, worn, where the rock rounds over into the void.
  const worn = (p: Vector3[], c: Color[]) =>
    p.map((q, i) => {
      const [vx, vz] = [Math.round(q.x), Math.round(q.z)];
      const edge = [[vx - 1, vz - 1], [vx, vz - 1], [vx - 1, vz], [vx, vz]].some(([tx, tz]) => !!tileAt(map, tx, tz) && chasm(tx, tz));
      return c[i].clone().multiplyScalar(edge ? 0.72 : 1);
    });
  const bridgeWalls = deck ? new Builder(!!B.cliff) : null; // its flanks, lit further down than the chasm's walls
  if (bridgeWalls) bridgeWalls.shakes = true;
  const rockAt = deck ? rootsAt : () => 0;
  const torn = B.ground === 'volcan' ? tornGround(map) : null;
  // A river of lava's own land in a border (riverLand): the ground the tiles round it have (at a corner, the lowest of them:
  // no wall stands in it, a step of the map's edge goes on as a slope), cut finer, its bed dug a level down, dark rock lit by the lava at its foot.
  const inner = innerOf(map);
  const bankCorners = new Map<number, [Vector3, Color, number]>();
  const bankCorner = (vx: number, vz: number) => {
    let v = bankCorners.get(vz * 4096 + vx);
    if (!v) { const low = Math.min(...levelsAround(map, vx, vz)); bankCorners.set(vz * 4096 + vx, (v = groundVertex(vx, low * LEVEL_HEIGHT, vz, low))); }
    return v;
  };
  const riverOwn = (x: number, y: number) => riverLand(map, x, y) && !riverWalls(map, x, y); // (718: those are drawn as any tile, the bed's a level down)
  const bankTile = (x: number, y: number) => {
    const q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([cx, cy]) => bankCorner(x + cx, y + cy));
    const at = (u: number, w: number): [Vector3, Color, number] => {
      const k = [(1 - u) * (1 - w), u * (1 - w), u * w, (1 - u) * w];
      const [p, c] = [new Vector3(), new Color(0, 0, 0)];
      let stone = 0;
      q.forEach(([qp, qc, qs], i) => { p.addScaledVector(qp, k[i]); c.setRGB(c.r + qc.r * k[i], c.g + qc.g * k[i], c.b + qc.b * k[i]); stone += qs * k[i]; });
      const [deep, near] = lavaBed(inner!.of, p.x - inner!.by, p.z - inner!.by);
      p.y -= deep * LEVEL_HEIGHT;
      c.multiplyScalar(1 - 0.62 * Math.min(1, deep * 1.6));
      return [p, c.setRGB(c.r + near * 1.5, c.g + near * 0.27, c.b), stone];
    };
    for (const [i, k] of [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]]) {
      const v = [at(i, k), at(i + 0.5, k), at(i + 0.5, k + 0.5), at(i, k + 0.5)];
      ground.quad(v.map((p) => p[0]), v.map((p) => p[1]), up, false, stony ? v.map((p) => p[2]) : undefined);
      ground.slide(6, (px, pz) => lavaSlide(inner!.of, px - inner!.by, pz - inner!.by));
    }
    // Where a neighbour not the river's stands higher than this land's corners (a step of the map's edge carried out: the border's
    // own wall along it ends there), that neighbour's side walled, down to this land.
    EDGES.forEach(({ dx, dy }, e) => {
      const n = tileAt(map, x + dx, y + dy);
      if (!n || n.ramp || riverOwn(x + dx, y + dy)) return;
      const [p0, p1] = EDGES[(e + 2) % 4].c.map((i) => new Vector2(x + dx + CORNER_POS[i][0], y + dy + CORNER_POS[i][1]));
      const foot = Math.min(n.level, ...levelsAround(map, p0.x, p0.y), ...levelsAround(map, p1.x, p1.y)) * LEVEL_HEIGHT; // (to the lowest all along: where this land slopes up to the neighbour, it covers the wall)
      if (foot >= n.level * LEVEL_HEIGHT) return;
      cliffWall(cliffs, p0, p1, n.level * LEVEL_HEIGHT, n.level * LEVEL_HEIGHT, foot, foot, new Vector2(-dx, -dy), false);
      // From the wall's top in under the neighbour's edge, a sheet of its ground: its points are not a rim's along this line, the
      // wall's top is (broken, worn), and the dark showed between them; laid from the top's own points, none left off the ground.
      const tops = [p0, p1].map((c) => groundVertex(c.x, n.level * LEVEL_HEIGHT, c.y, n.level));
      const crest = lastCrest;
      const tint = (i: number) => tops[0][1].clone().lerp(tops[1][1], i / (crest.length - 1));
      const under = (q: Vector3) => new Vector3(q.x + dx * 0.6, q.y - 0.05, q.z + dy * 0.6);
      for (let i = 0; i + 1 < crest.length; i++) ground.quad([crest[i], crest[i + 1], under(crest[i + 1]), under(crest[i])], [tint(i), tint(i + 1), tint(i + 1), tint(i)], up, false, stony ? [0, 0, 0, 0] : undefined);
    });
  };
  for (let y = y0; y < y1; y++) {
    yield;
    for (let x = x0; x < x1; x++) {
      if (chasm(x, y)) {
        if (!pit || B.space || dark) continue; // open onto the void (the city's lower levels, space under the asteroids, a bottomless chasm)
        const v = CORNER_POS.map(([cx, cy]): [Vector3, Color] => {
          const n = noise(x + cx, y + cy, 4, 61);
          // Ice: drifts of snow and darker clear patches; rock: dark scree.
          const c = B.chasm.lava
            ? // Lava: glowing, under drifting plates of dark crust.
              B.chasm.floor.clone().lerp(new Color(0xffc040), Math.max(0, 0.5 - n)).lerp(new Color(0x1a0804), Math.min(1, Math.max(0, noise(x + cx, y + cy, 3, 67) - 0.45) * 3))
            : B.chasm.glossy
            ? B.chasm.floor.clone().lerp(new Color(0xf4f8fc), Math.max(0, noise(x + cx, y + cy, 7, 67) - 0.45) * 1.6).multiplyScalar(0.8 + n * 0.35)
            : B.chasm.floor.clone().multiplyScalar(0.6 + n * 0.8);
          return [new Vector3(x + cx, floorY + (B.chasm.glossy ? 0 : (n - 0.5) * 0.5), y + cy), c];
        });
        // Rock floors take the ground's texture; ice keeps its own smooth, glossy sheet.
        (B.chasm.glossy ? floor : ground).quad(v.map((p) => p[0]), v.map((p) => p[1]), up);
        continue;
      }
      const t = tileAt(map, x, y)!;
      if (B.chasm.land && map.arch?.[y * map.width + x] && !noFloor(map, y * map.width + x)) {
        // The low land goes on under the bridge.
        const v = CORNER_POS.map(([cx, cy]) => groundVertex(x + cx, lowY, y + cy, -1));
        ground.quad(v.map((p) => p[0]), v.map((p) => p[1]), up, false, stony ? v.map((p) => p[2]) : undefined);
      }
      if (riverOwn(x, y)) { bankTile(x, y); continue; }
      if (torn?.has(x, y)) continue; // drawn broken, below
      // A natural bridge's top is bare rock (bridgeDeck); its roots spread over the rims round it, fading into the ground.
      const onArch = !!deck && !!map.arch?.[y * map.width + x];
      // On the strange world it is the banks' own ground, broken plates (strangeZones): bare rock stood out in plain grey, ruled off from the bank.
      const own = B.ground === 'etrange';
      const rocky = !!deck && !own && (onArch || rockAt(x, y) + rockAt(x + 1, y + 1) + rockAt(x + 1, y) + rockAt(x, y + 1) > 0);
      const gb = {
        quad: (p: Vector3[], c: Color[], f: Vector3, stone: number[]) => {
          const from = ground.points;
          if (!onArch || own) ground.quad(p, onArch ? worn(p, c) : c, f, false, stony ? stone : undefined);
          if ((B.mixed || rampFloorOf(B.id)) && t.ramp) ground.ways.push([from, ground.points]);
          if (rocky) deck!.quad(p, worn(p, c), f, false, p.map((q) => rockAt(q.x, q.z)));
        },
        tri: (p: Vector3[], c: Color[], f: Vector3, stone: number[]) => {
          const from = ground.points;
          if (!onArch || own) ground.tri(p, onArch ? worn(p, c) : c, f, false, stony ? stone : undefined);
          if (rampFloorOf(B.id) && t.ramp) ground.ways.push([from, ground.points]);
          if (rocky) deck!.tri(p, worn(p, c), f, false, p.map((q) => rockAt(q.x, q.z)));
        },
      };
      const h = cornerHeights(map, x, y);
      const cut = cutCorner(map, x, y);
      const v = CORNER_POS.map(([cx, cy], i) => groundVertex(x + cx, h[i], y + cy, t.level + (t.ramp && h[i] > t.level * LEVEL_HEIGHT ? 1 : 0)));
      if (B.mixed) {
        // The violet gardens' ramps (render/mixedground.ts): marked at every corner a ramp touches, so the ground's
        // patches fade out over the tiles round it instead of stopping on the ramp's straight edge.
        CORNER_POS.forEach(([cx, cy], i) => {
          const [vx, vz] = [x + cx, y + cy];
          if ([[vx - 1, vz - 1], [vx, vz - 1], [vx - 1, vz], [vx, vz]].some(([tx, tz]) => tileAt(map, tx, tz)?.ramp)) v[i][1].lerp(B.ramp, 0.6);
          // ... and half as much a tile further out, so the paving fades over a tile past the ramp's ends.
          else if ([-2, -1, 0, 1].some((dz) => [-2, -1, 0, 1].some((dx) => tileAt(map, vx + dx, vz + dz)?.ramp))) v[i][1].lerp(B.ramp, 0.3);
        });
      } else if (t.ramp && B.id === 'desert' && t.level === 1) {
        // Up to the palest ground, the heights: their tint comes little by little as the way climbs, ragged and later along
        // its sides, or the whole ramp stood out pale with a ruled edge (the user, 24/12).
        const { flank } = desertZones(map);
        CORNER_POS.forEach(([cx, cy], i) => {
          const [vx, vz] = [x + cx, y + cy];
          const up = Math.min(1, h[i] / LEVEL_HEIGHT - t.level);
          if (up <= 0 || up >= 1) return; // the ends wear the grounds they meet
          const side = flank[vz * (map.width + 1) + vx] < 0.5 ? 0.25 : 1;
          v[i][1].lerp(groundVertex(vx, h[i], vz, t.level)[1], 1 - Math.min(1, up * up * side * (0.5 + noise(vx, vz, 1.7, 61))));
        });
      } else if (t.ramp && B.id !== 'desert' && B.ground !== 'etrange' && !rampFloorOf(B.id)) for (const [, c] of v) c.lerp(B.ramp, 0.6); // packed-dirt track (the strange world's: its dust, a ruled edge at each end otherwise)
      // Natural ground: a tile along a wall cut finer, its walled edges jagged as the wall's top and foot are.
      const jags = jaggy() && cut < 0 ? [0, 1, 2, 3].map((e) => walled(map, x, y, e) && !(t.level < 0 && map.arch?.[(y + EDGES[e].dy) * map.width + x + EDGES[e].dx])) : [];
      const gives = t.level >= 2 && !t.ramp ? CORNER_POS.map(([cx, cy]) => (topLevel(x + cx, y + cy) === t.level ? notchDir(x + cx, y + cy) : NO_NOTCH)) : [];
      const broken = gives.some((d) => d.lengthSq() > 0);
      const give = (p: Vector3, c: Color, gx: number, gz: number, k: number[]) => {
        const far = notch(gx, gz);
        let near = 0;
        gives.forEach((d, i) => { p.x += d.x * k[i] * far; p.z += d.y * k[i] * far; if (d.lengthSq()) near += k[i]; });
        c.multiplyScalar(1 + (bayShade(far) - 1) * near * near);
      };
      if (jags.some(Boolean) || (broken && cut < 0)) {
        const sided = jags.map((j, e) => j && rampSide(map, x, y, e)), talls = sided.map((j, e) => (j ? wallHeights(map, x, y, e) : [0, 0])), tops = sided.map((j, e) => j && talls[e][0] + talls[e][1] > 0);
        const n = farOut(map, x, y) ? 4 : WALL_SEGMENTS; // the wall's columns, so its top meets these points
        const at = (u: number, w: number): [Vector3, Color, number] => {
          const k = [(1 - u) * (1 - w), u * (1 - w), u * w, (1 - u) * w];
          const p = new Vector3();
          const c = new Color(0, 0, 0);
          let stone = 0;
          v.forEach(([q, qc, qs], i) => {
            stone += qs * k[i];
            p.addScaledVector(q, k[i]);
            c.r += qc.r * k[i];
            c.g += qc.g * k[i];
            c.b += qc.b * k[i];
          });
          // Each walled edge's jag, fading to nothing across the tile.
          const move = (e: number, gx: number, gz: number, t: number, fade: number) => {
            if (!jags[e]) return;
            const [jag, crest] = sided[e] ? sideShape(gx, gz, t, talls[e][0] + (talls[e][1] - talls[e][0]) * t) : [edgeJag(gx, gz, t), 0];
            if (e % 2) p.x += jag * fade; else p.z += jag * fade;
            if (tops[e]) p.y += crest * fade;
          };
          move(0, x + u, y, u, (1 - w) ** 2);
          move(2, x + u, y + 1, u, w ** 2);
          move(3, x, y + w, w, (1 - u) ** 2);
          move(1, x + 1, y + w, w, u ** 2);
          if (broken) give(p, c, x + u, y + w, k);
          return [p, c, stone];
        };
        // Fine only where a jag runs: along a walled edge every column of the wall's, across it the two rows next to it
        // (the jag fades as the square of the distance), the middle of the tile in one piece: about half the triangles.
        const steps = (lo: boolean, hi: boolean, along: boolean) =>
          along || broken ? Array.from({ length: n + 1 }, (_, k) => k / n) : [0, ...(lo ? [1 / n, 2 / n] : []), ...(hi ? [(n - 2) / n, (n - 1) / n] : []), 1];
        const us = steps(jags[3], jags[1], jags[0] || jags[2]);
        const ws = steps(jags[0], jags[2], jags[1] || jags[3]);
        const g = ws.map((w) => us.map((u) => at(u, w)));
        for (let j = 0; j < ws.length - 1; j++) {
          for (let i = 0; i < us.length - 1; i++) {
            const q = [g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]];
            gb.quad(q.map((p) => p[0]), q.map((p) => p[1]), up, q.map((p) => p[2]));
          }
        }
        continue;
      }
      if (cut < 0) {
        gb.quad(v.map((p) => p[0]), v.map((p) => p[1]), up, v.map((p) => p[2]));
        continue;
      }
      // Diagonal cliff: the high half of the tile, the low half, and a slanted wall between them.
      const a = (cut + 1) % 4;
      const b = (cut + 3) % 4;
      const low = cutLevel(map, x, y, cut);
      const lowV = [cut, a, b].map((i) => groundVertex(x + CORNER_POS[i][0], low * LEVEL_HEIGHT, y + CORNER_POS[i][1], low));
      const high = [a, (cut + 2) % 4, b];
      if (!broken) gb.tri(high.map((i) => v[i][0]), high.map((i) => v[i][1]), up, high.map((i) => v[i][2]));
      else {
        // Cut as fine as its wall's columns, so the two meet along the broken crest.
        const n = farOut(map, x, y) ? 4 : WALL_SEGMENTS;
        const at = (i: number, j: number): [Vector3, Color, number] => {
          const k = [0, 0, 0, 0];
          [k[high[0]], k[high[1]], k[high[2]]] = [(n - i - j) / n, i / n, j / n];
          const [p, c] = [new Vector3(), new Color(0, 0, 0)];
          let [gx, gz, stone] = [x, y, 0];
          for (const q of high) {
            p.addScaledVector(v[q][0], k[q]);
            [c.r, c.g, c.b] = [c.r + v[q][1].r * k[q], c.g + v[q][1].g * k[q], c.b + v[q][1].b * k[q]];
            [gx, gz, stone] = [gx + CORNER_POS[q][0] * k[q], gz + CORNER_POS[q][1] * k[q], stone + v[q][2] * k[q]];
          }
          give(p, c, gx, gz, k);
          return [p, c, stone];
        };
        const tri = (q: [Vector3, Color, number][]) => gb.tri(q.map((p) => p[0]), q.map((p) => p[1]), up, q.map((p) => p[2]));
        for (let i = 0; i < n; i++) for (let j = 0; i + j < n; j++) {
          tri([at(i, j), at(i + 1, j), at(i, j + 1)]);
          if (i + j < n - 1) tri([at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]);
        }
      }
      const spans = B.chasm.land && !!map.arch?.[y * map.width + x]; // a bridge's slab, the low land drawn already
      if (!spans) gb.tri(lowV.map((p) => p[0]), lowV.map((p) => p[1]), up, lowV.map((p) => p[2]));
      const pa = new Vector2(x + CORNER_POS[a][0], y + CORNER_POS[a][1]);
      const pb = new Vector2(x + CORNER_POS[b][0], y + CORNER_POS[b][1]);
      const out = new Vector2(CORNER_POS[cut][0] - 0.5, CORNER_POS[cut][1] - 0.5).normalize();
      // Keep walls clockwise around the plateau (top on the left when looking from outside).
      const foot = spans ? t.level * LEVEL_HEIGHT - LAND_SLAB : low * LEVEL_HEIGHT;
      if (farOut(map, x, y)) [wallSegs, wallRows] = [4, 3]; // (as its crest's ground is cut, above)
      cliffWall(cliffs, pb, pa, t.level * LEVEL_HEIGHT, t.level * LEVEL_HEIGHT, foot, foot, out, false);
      [wallSegs, wallRows] = [WALL_SEGMENTS, 0];
    }
  }

  const wound = torn?.draw([x0, y0, x1, y1], ground, (x, y) => { const { level } = tileAt(map, x, y)!; return CORNER_POS.map(([cx, cy]) => groundVertex(x + cx, level * LEVEL_HEIGHT, y + cy, level)); }, wallPicture(B.wall!.rubble!), isLite());

  // Straight cliff walls along tile edges, from each tile down to any lower neighbour (or off the map).
  const skirt = B.space ? B.chasm.depth * LEVEL_HEIGHT : 2.5;
  // Under natural bridges (Les Ponts) the chasm's walls stop where they are gone black in the void: lower, the bridges'
  // wings would show them, side on, as black threads hanging in front of them.
  const wings = !!bridges?.wings.length;
  for (let y = y0; y < y1; y++) {
    [wallSegs, wallRows] = [WALL_SEGMENTS, 0]; // (never left coarse over a pause: another map may be cut meanwhile)
    yield;
    for (let x = x0; x < x1; x++) {
      if (riverOwn(x, y)) continue; // (its slopes are the river's land's own)
      if (chasm(x, y) && (!pit || under)) continue;
      for (let e = 0; e < 4; e++) {
        const { dx, dy, c } = EDGES[e];
        [wallSegs, wallRows] = farOut(map, x, y) && farOut(map, x + dx, y + dy) ? [4, 3] : [WALL_SEGMENTS, 0];
        const [ta, tb] = chasm(x, y) ? [floorY, floorY] : drawnEdge(map, x, y, e);
        // Under a bridge the chasm's wall goes on from one of its corners to the other: its wing's legs stand in from its
        // edges, and the void showed between them and the rims (the user, 22/12).
        const underDeck = !chasm(x, y) && !map.arch?.[y * map.width + x] && !!tileAt(map, x + dx, y + dy) && !!bridges!.winged?.[(y + dy) * map.width + x + dx];
        let ba: number;
        let bb: number;
        // Over land a bridge is a slab, the banks' walls and the low land going on under it.
        const [spans, reached] = B.chasm.land ? [!!map.arch?.[y * map.width + x], !!tileAt(map, x + dx, y + dy) && !!map.arch?.[(y + dy) * map.width + x + dx]] : [false, false];
        // A chasm: down to its floor, or (city) only the deck's slab edge; the parking levels below are drawn by cityUnderdeck.
        const v0 = [x + CORNER_POS[c[0]][0], y + CORNER_POS[c[0]][1]];
        const v1 = [x + CORNER_POS[c[1]][0], y + CORNER_POS[c[1]][1]];
        // Over space: down to the rock's own underside (an island's broken bottom, an arch's vault).
        if (under && !chasm(x, y) && (B.space || map.arch?.[y * map.width + x]) && (!tileAt(map, x + dx, y + dy) || chasm(x + dx, y + dy))) [ba, bb] = [ta - underAt(v0[0], v0[1]), tb - underAt(v1[0], v1[1])];
        else if (tileAt(map, x + dx, y + dy) && (chasm(x + dx, y + dy) || underDeck)) [ba, bb] = pit ? [floorY, floorY] : [-DECK_SLAB, -DECK_SLAB];
        else if (tileAt(map, x + dx, y + dy)) [bb, ba] = drawnEdge(map, x + dx, y + dy, (e + 2) % 4);
        // Skirt around the map (an asteroid's thick edge); by a bottomless chasm, where no land hides it, as deep as the
        // chasm's wall it meets at the corner, or a slit opened between them.
        else [ba, bb] = dark && [1, -1].some((k) => tileAt(map, x + dy * k, y + dx * k) && chasm(x + dy * k, y + dx * k)) ? [floorY, floorY] : [Math.min(ta, tb) - skirt, Math.min(ta, tb) - skirt];
        if (spans && !reached && tileAt(map, x + dx, y + dy)) [ba, bb] = [Math.max(ba, ta - LAND_SLAB), Math.max(bb, tb - LAND_SLAB)];
        else if (reached && !spans && tileAt(map, x, y)!.level >= 0) [ba, bb] = noFloor(map, (y + dy) * map.width + x + dx) ? [floorY, floorY] : [lowY, lowY];
        else if (reached && !spans && noFloor(map, (y + dy) * map.width + x + dx)) [ba, bb] = [floorY, floorY]; // low land by a bridge over the void
        const p0 = new Vector2(x + CORNER_POS[c[0]][0], y + CORNER_POS[c[0]][1]);
        const p1 = new Vector2(x + CORNER_POS[c[1]][0], y + CORNER_POS[c[1]][1]);
        // Under a bridge, the low land stopping at the void.
        if (spans && tileAt(map, x + dx, y + dy) && !noFloor(map, y * map.width + x) && noFloor(map, (y + dy) * map.width + x + dx)) {
          [cliffs.short, cliffs.sunk, cliffs.crags] = [undefined, 0, null];
          cliffWall(cliffs, p0, p1, lowY, lowY, floorY, floorY, new Vector2(dx, dy), false);
        }
        if (ta <= ba + 0.01 && tb <= bb + 0.01) continue;
        // At the map's edge the ground has its bumps and dunes: the skirt's top follows it, or it would stand proud of it.
        const off = tileAt(map, x + dx, y + dy) || chasm(x, y) ? [0, 0] : [v0, v1].map(([vx, vz]) => bumpAt(map, vx, vz) + reliefAt(map, vx, vz));
        const basin = !!B.sanctuary && !chasm(x, y) && !!tileAt(map, x + dx, y + dy) && chasm(x + dx, y + dy);
        cliffs.short = wings && tileAt(map, x + dx, y + dy) && (chasm(x + dx, y + dy) || underDeck) ? Math.max(ta, tb) + (underDeck ? chasmFade() : floorY * -1 - 0.1) : undefined;
        // A bridge's flanks stop short only over a wing (a short bridge has none: its flanks go down as before).
        if (bridgeWalls) bridgeWalls.short = bridges!.winged?.[y * map.width + x] ? BRIDGE_FLANK_DEPTH : undefined;
        // Under a deck it starts a little lower, or its top showed through the bridge's as thin light lines (22/12).
        cliffs.sunk = underDeck || (reached && !spans) ? 0.12 : 0;
        cliffs.crags = cliffs.short !== undefined ? bridges!.crags : null;
        if (bridgeWalls) bridgeWalls.crags = bridges!.crags;
        cliffWall(deck && map.arch?.[y * map.width + x] ? bridgeWalls! : cliffs, p0, p1, ta + off[0], tb + off[1], Math.min(ta, ba), Math.min(tb, bb), new Vector2(dx, dy), !basin && !spans, basin, jaggy() && walled(map, x, y, e), rampSide(map, x, y, e));
        // A border's last tile by a chasm run on into the dark: its wall carried on beyond the border as far as its land is
        // (outskirts: FAR_OUT), the same wall, or the land out there stood over a black gap where the wall stopped
        // (the user, 29/12: « Il faut le relief sculpté de la falaise. »).
        if ((map as { flat?: true }).flat && !chasm(x, y) && tileAt(map, x + dx, y + dy) && chasm(x + dx, y + dy)) {
          for (const [ox, oy] of [[x === 0 ? -1 : x === map.width - 1 ? 1 : 0, 0], [0, y === 0 ? -1 : y === map.height - 1 ? 1 : 0]]) {
            if (!(ox || oy) || ox * dx + oy * dy) continue;
            const top = (v0[0] - v1[0]) * ox + (v0[1] - v1[1]) * oy > 0 ? ta : tb; // (the land out there: as high as the border's end)
            for (let k = 1; k <= FAR_OUT; k++) {
              cliffWall(cliffs, new Vector2(p0.x + ox * k, p0.y + oy * k), new Vector2(p1.x + ox * k, p1.y + oy * k), top, top, floorY, floorY, new Vector2(dx, dy), !basin && !spans, basin, jaggy() && walled(map, x, y, e), rampSide(map, x, y, e));
            }
          }
        }
      }
    }
  }
  [wallSegs, wallRows] = [WALL_SEGMENTS, 0];

  cliffs.pictured = !!bridges?.crags;
  if (bridgeWalls) bridgeWalls.pictured = cliffs.pictured;
  yield;
  const [gMap, gNormal, rMap, rNormal, cracks] = terrainPictures();
  yield;
  const groundMat = new MeshStandardMaterial({ vertexColors: true, map: gMap, normalMap: gNormal, normalScale: new Vector2(B.ground ? 1.5 : 0.8, B.ground ? 1.5 : 0.8), roughness: 0.95 });
  if (B.veins) {
    // Strange worlds: light glows up through the cracks.
    groundMat.emissiveMap = cracks;
    groundMat.emissive = B.veins;
    groundMat.emissiveIntensity = B.style === 'city' ? 1.2 : B.ground === 'volcan' ? 1.6 : B.ground === 'etrange' ? 0.7 : 2.2;
  }
  untile(groundMat, rMap, B.rock.clone().lerp(new Color(B.greyStones || B.style ? 0x86888d : 0x8a8378), 0.55), B.style === 'city' || !!B.sanctuary, roads, map);
  if (B.ground === 'asteroides') asteroidGround(groundMat, map, wallPicture(B.wall!.picture), wallPicture(B.wall!.rubble!)); // before the cliffs' edge, which lies over it
  if (B.ground !== 'etrange') highGround(groundMat, B.id, LEVEL_HEIGHT);
  if (!B.ground) rampFloor(groundMat, map, B.id);
  if (B.wall?.rubble && B.ground !== 'etrange' && B.ground !== 'volcan') rubbleEdge(groundMat, B.wall.rubble);
  if (B.ground === 'volcan') {
    basalt(groundMat, map);
    rampFloor(groundMat, map, B.id);
    if (B.wall?.rubble) rubbleEdge(groundMat, B.wall.rubble, map); // over the columns' heads, which stopped dead at the brink
  }
  if (B.ground === 'volcan' && map.sites?.length) coolSpots(groundMat, map.sites);
  if (B.ground === 'etrange') { strangeGround(groundMat, map, true); highGround(groundMat, B.id, LEVEL_HEIGHT); rampFloor(groundMat, map, B.id); rubbleEdge(groundMat, B.wall!.rubble!); } // its stones lie over the plates and the crust
  if (B.mixed) mixedGround(groundMat, map); // sand, paving, gravel and moss in patches (backlog 76)
  if (B.ground === 'etrange' && !isLite()) violetShade(groundMat); // (the basse level has no ink pass)
  const groundMesh = yield* ground.mesh(groundMat, true); // smooth: no tile-sized facets along slopes and ramps (the user's seams, 19/12), the moon's relief included
  // Volcano (Biome.cliff): the walls wear the plateau's own picture, fine-grained, smooth-shaded instead of faceted.
  const cliffMat = B.cliff
    ? new MeshStandardMaterial({ vertexColors: true, map: gMap, normalMap: gNormal, normalScale: new Vector2(1.5, 1.5), roughness: 0.95 })
    : new MeshStandardMaterial({ vertexColors: true, map: rMap, normalMap: rNormal, normalScale: new Vector2(1.4, 1.4), roughness: 0.9, flatShading: true });
  if (!B.mixed && !B.wall) weather(cliffMat, 0.45); // mineral stains and damp streaks down the rock (none on the violet gardens: the mock-ups wear none)
  if (B.cliff) strata(cliffMat); // after weather, so its shader cache key tells the two apart
  if (B.mixed) layeredWalls(cliffMat, gMap); // the violet gardens' walls: the mock-ups' layered rock, smooth
  if (!B.mixed && !B.cliff && !B.style && !B.sanctuary && (!B.space || B.wall)) B.wall ? pictureWalls(cliffMat, B.wall, gMap, groundMat.userData.sand as Texture | undefined, map) : fusedWalls(cliffMat, gMap); // see cliffWall's `fused`
  if (dark) B.chasm.void ? abyss(cliffMat, dark, chasmFade()) : abyss(cliffMat, dark, 5, 1.6); // (below the low land's own cliffs) // bottomless chasms: their walls sink into the dark
  if (bridges.crags) cragPicture(cliffMat, B.mixed ? null : B.rock);
  // Over space a one-tile notch in the coast has its two walls crossing: both sides drawn, so no slit shows the void through.
  if (B.space) cliffMat.side = DoubleSide;
  if (B.ground === 'etrange' && !isLite()) violetShade(cliffMat);
  const cliffMesh = yield* cliffs.mesh(cliffMat, !!B.cliff || !!B.mixed || !!B.wall);
  groundMesh.receiveShadow = true;
  cliffMesh.receiveShadow = true;
  cliffMesh.castShadow = true;
  const g = new Group();
  g.add(groundMesh, cliffMesh);
  if (wound) g.add(wound);
  if (deck && !deck.empty) g.add(yield* bridgeDeck(deck, !!bridges.wings.length));
  // The editor's blocks without a bridge's side in them: no empty mesh.
  if (bridgeWalls && !bridgeWalls.empty) {
    // A natural bridge's flanks: its arch's rock, sinking into the dark far lower than the
    // chasm's walls, so the vault's curve shows against the void.
    // In the arch's rock, not the walls' tints (no lip between the top and the wing).
    const flankMat = bridges!.wings.length
      ? new MeshStandardMaterial({ map: layeredRock(), roughness: 0.9, flatShading: true, color: WING_ROCK.clone().multiply(archRock()).multiply(LAYERED).multiply(CLIFFS) })
      : new MeshStandardMaterial({ map: rMap, normalMap: rNormal, normalScale: new Vector2(WING_RELIEF, WING_RELIEF), roughness: 0.9, flatShading: true, color: BRIDGE_FLANK });
    B.chasm.jungle ? abyss(flankMat, B.chasm.void!, chasmFade(), 0.6) : abyss(flankMat, B.chasm.void!, WING_DEPTH * 0.85, 3);
    if (bridges!.crags) cragPicture(flankMat, B.mixed ? null : B.rock);
    shaken(flankMat);
    const flanks = yield* bridgeWalls!.mesh(flankMat, !!B.cliff || !!B.mixed);
    flanks.receiveShadow = flanks.castShadow = true;
    // Its shadow shaken as it is (stableShadowDepth leaves a mesh's own depth material be).
    flanks.customDepthMaterial = new MeshDepthMaterial();
    flanks.customDepthMaterial.userData.own = true; // its own: freed with the mesh (the editor's pieces)
    shaken(flanks.customDepthMaterial);
    g.add(flanks);
  }
  // A block with no flank may still hold a wing's middle (Codex 22/12: one wide in its middle, narrow at its ends).
  if (bridgeWalls && bridges!.wings.some((w) => !part.area || (w.at[0] >= x0 && w.at[0] < x1 && w.at[1] >= y0 && w.at[1] < y1))) {
    // Under each bridge its wing of rock, the flanks' rock, shaken with them by Thor's blows (its `fuse`, less down it).
    // The editor's pieces: each with the one whose bridge's middle it holds.
    const rock = layeredRock();
    const wingMat = new MeshStandardMaterial({ vertexColors: true, map: rock, color: archRock().multiply(LAYERED).multiply(CLIFFS), roughness: 0.9 });
    // Its own strata in its colours (render/bridgewing.ts): none of the walls' layered sand, read from their blue.
    B.chasm.jungle ? abyss(wingMat, B.chasm.void!, chasmFade(), 0.6) : abyss(wingMat, B.chasm.void!, WING_FADE, 2);
    cragPicture(wingMat, B.mixed ? null : B.rock, true);
    shaken(wingMat);
    const wingDepth = new MeshDepthMaterial();
    wingDepth.userData.own = true;
    shaken(wingDepth);
    for (const wing of bridges!.wings) {
      yield;
      if (part.area && !(wing.at[0] >= x0 && wing.at[0] < x1 && wing.at[1] >= y0 && wing.at[1] < y1)) continue;
      const geometry = wing.geometry.clone();
      // Its feet grow out of the chasm's walls: by them it wears their picture (render/crags.ts).
      const at = geometry.getAttribute('position');
      const pic = new Float32Array(at.count * 4);
      const hollow = geometry.getAttribute('hollow');
      geometry.deleteAttribute('hollow');
      for (let k = 0; k < at.count; k++) {
        const [px, py, pz] = [at.getX(k), at.getY(k), at.getZ(k)];
        const c = bridges!.crags!.column(px, pz);
        if (!c) continue;
        const [u, v, share] = bridges!.crags!.at(c, px, py, pz);
        pic.set([u, v, share * (1 - smooth01((c.away - 0.8) / 2)) * (1 - hollow.getX(k)), hollow.getY(k)], k * 4);
      }
      geometry.setAttribute('pic', new Float32BufferAttribute(pic, 4));
      const m = new Mesh(geometry, wingMat);
      m.receiveShadow = m.castShadow = true;
      m.customDepthMaterial = wingDepth;
      // For the eye only: clicks and orders go to the ground and walls under it, not to this rock (pickCopy, the editor).
      m.userData.noPick = true;
      m.raycast = () => {}; // not even tried (Codex 22/12: the editor's pointer tested its triangles at every move)
      g.add(m);
      if (!wing.back) continue;
      // See-through, so it goes out into the void, and neither shaded by the ambient occlusion nor in the shadows.
      const back = new Mesh(wing.back.clone(), new MeshBasicMaterial({ vertexColors: true, map: rock, transparent: true, depthWrite: false }));
      back.userData.noPick = true;
      back.raycast = () => {};
      g.add(back);
    }
  }
  if (pit && !B.space && (part.outskirts ?? !part.area)) g.add(yield* outskirts(map, gMap, gNormal, rMap));
  if (B.chasm.land) {
    const edges = bridgeEdges(map, [x0, y0, x1, y1], lipAt);
    if (edges) g.add(edges);
    if (B.ground === 'etrange') {
      // On the ground as drawn: its corners' bumps, evened out between them.
      const flat = (x: number, z: number) => { const [i, k] = [Math.floor(x), Math.floor(z)]; const [u, v] = [x - i, z - k]; return (bumpAt(map, i, k) * (1 - u) + bumpAt(map, i + 1, k) * u) * (1 - v) + (bumpAt(map, i, k + 1) * (1 - u) + bumpAt(map, i + 1, k + 1) * u) * v; };
      for (const m of [faultMesh(map, [x0, y0, x1, y1], flat), streamMesh(map, [x0, y0, x1, y1], flat)]) if (m) g.add(m);
    }
  }
  if (map.chasm && B.chasm.jungle) g.add(jungleFloor(map, [x0, y0, x1, y1]));
  if (pit && map.chasm && B.chasm.mist) g.add(chasmMist(map, x0, y0, x1, y1, B.chasm.mist));
  if (pit && map.chasm && B.chasm.glossy) {
    const { glow, glossy, lava } = B.chasm;
    // Lava gives its own light: drawn as it is, bright where molten, dark where crusted over.
    const floorMat = lava
      ? moltenLava(new MeshBasicMaterial({ vertexColors: true, map: lavaTexture() }))
      : new MeshStandardMaterial({ vertexColors: true, roughness: glossy ? 0.25 : 1, metalness: glossy ? 0.05 : 0, emissive: glow ?? new Color(0), emissiveIntensity: 0.2 });
    const floorMesh = yield* floor.mesh(floorMat);
    floorMesh.receiveShadow = true;
    g.add(floorMesh);
  }
  return g;
}

/**
 * Natural rock walls whose top and foot wear the ground's own picture (StarCraft II's cliff pieces: transparent at top
 * and bottom, the painted ground showing through), weighted by the `fuse` attribute (cliffWall) and broken up by the two
 * pictures' relief, never a ruled line; lit as the ground there, so no line of light either.
 */
function fusedWalls(m: MeshStandardMaterial, ground: Texture): void {
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `fused${key()}`;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    shader.uniforms.groundMap = { value: ground };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float fuse;\nvarying float vFuse;\nvarying vec2 vFuseXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFuse = fuse;\nvFuseXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFuse;\nvarying vec2 vFuseXZ;\nuniform sampler2D groundMap;\nfloat gFuseK = 0.0;')
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
        {
          vec4 rockT = texture2D(map, vMapUv);
          // The ground's own two crossed samples (untile), at its own scale.
          vec2 fu = vFuseXZ / 5.0;
          vec3 groundT = mix(texture2D(groundMap, fu), texture2D(groundMap, mat2(0.8, -0.6, 0.6, 0.8) * fu * 0.37 + 0.31), 0.45).rgb;
          float dh = dot(groundT - rockT.rgb, vec3(0.3, 0.59, 0.11));
          gFuseK = smoothstep(0.35, 0.65, vFuse + dh * 3.0 * vFuse * (1.0 - vFuse));
          diffuseColor *= vec4(mix(rockT.rgb, groundT, gFuseK), rockT.a);
        }
        #endif`,
      )
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), gFuseK * 0.8));');
  };
}

/**
 * Walls in the planet's own rock (Biome.wall): its picture projected along the wall by its facing, blended where it turns
 * (as layeredWalls); the ground, its sand included, runs down over the lip and drifts up the foot (`fuse`: 1 at the top,
 * -1 at the foot), deeper in places, and catches first on the picture's ledges: no ruled line at either end.
 */
function pictureWalls(m: MeshStandardMaterial, wall: NonNullable<Biome['wall']>, ground: Texture, sand: Texture | undefined, map: GameMap): void {
  m.map = wallPicture(wall.picture);
  m.normalMap = null;
  m.flatShading = !!wall.facets && !B.space; // an asteroid's flank: its columns are thin for its height, each one showed as a splinter
  const dunes = sand && DUNES[B.id] ? B.id : '';
  const tints = B.levels.map((c, i) => c.clone().multiplyScalar(LEVEL_LIGHT[i]));
  const tone = wall.follow || B.ground === 'etrange' ? toneTexture(map) : null;
  const upper = brokenCrest();
  const snow = !!wall.ledges && B.id === 'glace', slate = !!wall.ledges && !snow; // what lies on the ledges: the ice planet's snow, or the ground's dust
  // The strange world: a ramp's low sides lay under the ground's own dust, no wall to be seen (the user, 27/12: « il manque des parois latérales bien visibles »).
  const bays = upper ? notchTexture(map) : null;
  const low = upper ? lowCrest(map) : null;
  if (low) m.addEventListener('dispose', () => low.dispose());
  if (bays) m.addEventListener('dispose', () => bays.dispose());
  const flanks = B.ground === 'etrange' && map.ramp.some(Boolean) ? rampSides(map, true) : null;
  if (flanks) m.addEventListener('dispose', () => flanks.dispose());
  if (tone) wornBy(m, tone);
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `picture${B.id}${wall.size}${flanks ? 'flancs' : ''}${upper ? 'hautes' : ''}${low ? 'basses' : ''}${key()}`;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    if (low) shader.uniforms.crestMap = { value: low };
    shader.uniforms.groundMap = { value: ground };
    shader.uniforms.groundTint = { value: tints };
    if (wall.rubble) shader.uniforms.rubbleMap = { value: wallPicture(wall.rubble) };
    if (dunes) Object.assign(shader.uniforms, { sandMap: { value: sand }, dunePic: { value: dunePicture(dunes) } });
    if (bays) shader.uniforms.notchMap = { value: bays };
    if (tone) shader.uniforms.toneMap = { value: tone };
    if (flanks) shader.uniforms.rampSides = { value: flanks };
    if (B.ground === 'etrange') shader.uniforms.bareMap = { value: bareRock() };
    shader.uniforms.mapSize = { value: new Vector2(map.width, map.height) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float fuse;\nvarying float vFuse;\nvarying vec3 vWall;\nvarying vec3 vWallN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFuse = fuse;\nvWall = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWallN = mat3(modelMatrix) * objectNormal;')
      // Lit as flat ground, its steep faces wore the shadow map's stripes: there it is read half a tile nearer the sun.
      .replace('#include <shadowmap_vertex>', `#include <shadowmap_vertex>
        #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
          vDirectionalShadowCoord[0].z -= 0.5 * min(1.0, abs(fuse) * 2.0)${wall.follow && !B.space ? ' * (fuse > 0.0 ? min(1.0, (1.0 - fuse) * 3.0) : 1.0)' : ''} * length(vec3(directionalShadowMatrix[0][0].z, directionalShadowMatrix[0][1].z, directionalShadowMatrix[0][2].z));
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vFuse;\nvarying vec3 vWall;\nvarying vec3 vWallN;\nuniform sampler2D groundMap;\nuniform vec3 groundTint[3];\nuniform vec2 mapSize;\n${low ? 'uniform sampler2D crestMap;\n' : ''}${dunes ? 'uniform sampler2D sandMap;\nuniform sampler2D dunePic;\n' : ''}${tone ? 'uniform sampler2D toneMap;\n' : ''}${bays ? 'uniform sampler2D notchMap;\n' : ''}${flanks ? `uniform sampler2D rampSides;\n${sideTall('mapSize')}` : ''}${wall.rubble ? rubbleGlsl() : ''}\nfloat gFuseK = 0.0;`)
      .replace('#include <map_pars_fragment>', `#include <map_pars_fragment>${wall.follow ? lipGlsl('map') : ''}`)
      .replace(
        '#include <map_fragment>',
        `{
          ${bays ? `vec4 crest = texture2D(notchMap, vWall.xz / mapSize);
          vec2 way = crest.gb * 2.0 - 1.0;
          // (not where the face itself turns well away from it: drawn out sideways there)
          float own = smoothstep(0.2, 0.6, length(way)) * smoothstep(0.45, 0.75, dot(normalize(vWallN.xz + 1e-4), way) / max(length(way), 0.01));
          vec2 wq = pow(abs(mix(normalize(vWallN).xz, way, own)) + 1e-4, vec2(4.0));` : 'vec2 wq = pow(abs(normalize(vWallN).xz) + 1e-4, vec2(4.0));'}
          wq /= wq.x + wq.y;
          vec2 size = vec2(${wall.size.map((n) => n.toFixed(2)).join(', ')});
          vec3 face = vWall${wall.ledges ? ` - vec3(0.0, ${BED_DIP}, 0.0)` : ''};
          vec3 rock = texture2D(map, face.zy / size).rgb * wq.x + texture2D(map, face.xy / size + vec2(0.37, 0.0)).rgb * wq.y;
          ${bays ? `// The heights' all run the same way round, or a rock was mirrored where the wall turns; a diagonal wall has its own.
          if (own > 0.0) {
            vec2 turn = vec2(way.y > 0.0 ? -1.0 : 1.0, way.x > 0.0 ? 1.0 : -1.0) * face.xz;
            vec3 turned = texture2D(map, vec2(turn.y, face.y) / size).rgb * wq.x + texture2D(map, vec2(turn.x, face.y) / size + vec2(0.37, 0.0)).rgb * wq.y;
            turned = mix(turned, texture2D(map, vec2((turn.x + turn.y) * 0.70711, face.y) / size + vec2(0.71, 0.0)).rgb, smoothstep(0.5, 0.8, 2.0 * abs(way.x * way.y) / dot(way, way)));
            rock = mix(rock, turned, own);
          }` : ''}
          ${upper ? `// The heights' painted rock, its light always from the left of the wall as one faces it.
          float high = max(smoothstep(1.05, 1.15, vWall.y / ${LEVEL_HEIGHT.toFixed(2)}), smoothstep(0.3, 0.7, crest.a)); // (down to its foot where it stands two levels high)
          if (high > 0.0) {
            vec2 look = mix(normalize(vWallN.xz + 1e-4), way, own);
            vec2 run = vec2(look.y > 0.0 ? 1.0 : -1.0, look.x > 0.0 ? -1.0 : 1.0) * vWall.xz;
            vec2 slabs = size * 1.25;
            vec3 slab = painted(texture2D(map, vec2(run.y, face.y) / slabs).a) * wq.x + painted(texture2D(map, vec2(run.x, face.y) / slabs + vec2(0.37, 0.0)).a) * wq.y;
            slab = mix(slab, painted(texture2D(map, vec2((run.x + run.y) * 0.70711, face.y) / slabs + vec2(0.71, 0.0)).a), smoothstep(0.5, 0.8, 2.0 * abs(look.x * look.y) / max(dot(look, look), 0.01)));
            rock = mix(rock, slab, high);
          }` : ''}
          ${slate ? `// A diagonal wall has its own: the two others laid one over the other left it blurred.
          vec2 dn = normalize(vWallN).xz;
          float along = (dn.x * dn.y > 0.0 ? face.x - face.z : face.x + face.z) * 0.70711;
          rock = mix(rock, texture2D(map, vec2(along, face.y) / size + vec2(0.71, 0.0)).rgb, smoothstep(0.45, 0.75, 2.0 * abs(dn.x * dn.y) / max(dot(dn, dn), 0.01)));` : ''}
          ${wall.facets ? `{
            // Its cracks of uneven strength along the wall, gone in places: the picture's repeat does not show.
            vec3 calm = texture2D(map, vWall.zy / size, 5.0).rgb * wq.x + texture2D(map, vWall.xy / size + vec2(0.37, 0.0), 5.0).rgb * wq.y;
            float crack = smoothstep(0.03, 0.3, dot(calm - rock, vec3(0.5, 0.4, 0.1)));
            float strong = 0.5 + 0.5 * sin(vWall.x * 0.83 + vWall.z * 0.71 + 1.3) * sin(vWall.x * 0.47 - vWall.z * 0.59 + vWall.y * 1.1);
            rock = mix(rock, calm, crack * (1.0 - smoothstep(0.3, 0.68, strong)) * 0.85);
          }` : ''}
          // The ground's picture unrolled over the lip and up the foot, by the height past either: seen from above it was
          // stretched down the steep parts.
          vec3 wn = normalize(vWallN);
          float past = vWall.y - ${LEVEL_HEIGHT.toFixed(2)} * floor(vWall.y / ${LEVEL_HEIGHT.toFixed(2)} + 0.5);
          vec2 at = vWall.xz - wn.xz * past;
          vec2 fu = at / 5.0;
          ${wall.facets || wall.ledges ? '' : '// Its rounded shoulder from above: from the side the picture was drawn out in streaks across it.\n          rock = mix(rock, texture2D(map, vWall.xz / size.x).rgb * 0.7, smoothstep(0.5, 0.8, wn.y));'}
          ${upper ? `float tall = vWall.y / ${LEVEL_HEIGHT.toFixed(2)};
          gUp = smoothstep(1.3, 1.7, tall);
          gMatte = smoothstep(1.0, 1.3, tall);${low ? `
          float lowUp = texture2D(crestMap, vWall.xz / mapSize).r * (1.0 - smoothstep(0.02, 0.1, tall)); // a low chasm's wall: as one two levels up (not a cliff standing on its brink: all of it wore the crest's matte, a dark patch)
          gUp = max(gUp, lowUp * smoothstep(-0.7, -0.3, tall));
          gMatte = max(gMatte, lowUp * smoothstep(-1.0, -0.7, tall));` : ''}` : ''}
          vec3 soil = mix(texture2D(groundMap, fu), texture2D(groundMap, mat2(0.8, -0.6, 0.6, 0.8) * fu * 0.37 + 0.31), 0.45).rgb;
          ${dunes ? `{
          ${dunePaint(dunes, 'at', 'texture2D(groundMap, fu, 6.0).rgb')}
          soil = mix(${dunes === 'desert' ? 'calm' : dunes === 'lune' ? 'soil' : 'mix(soil, texture2D(groundMap, fu, 4.0).rgb, 0.7)'}, paint, texture2D(sandMap, (vWall.xz + 0.5) / (mapSize + 1.0)).r);
          }` : ''}
          ${wall.rubble ? `soil = ${wall.follow ? `vFuse > 0.0 ? lipOver(soil, at, ${slate ? 'texture2D(toneMap, (at + 0.5) / (mapSize + 1.0)).b' : '1.0'}) : ` : ''}rubbleOver(soil, at, 1.0);` : ''}
          ${slate ? 'vec3 dust = mix(texture2D(groundMap, fu).rgb, bareColour(bareRock(at).z) * 1.15, smoothstep(0.02, 0.2, vFuse)) * groundTint[1]; // lying on the ledges, the brink its own rock' : ''}
          soil *= groundTint[int(clamp(floor(vWall.y / ${LEVEL_HEIGHT.toFixed(2)} + 0.5), 0.0, 2.0))] * (vFuse > 0.0 ? ${tone ? '1.18' : wall.facets ? '1.0' : '1.12'} : ${wall.facets ? '0.62' : '0.6'});
          ${tone ? 'vec2 tones = texture2D(toneMap, (at + 0.5) / (mapSize + 1.0)).rg;\n          soil *= (vFuse > 0.0 ? tones.g : tones.r) * 2.0;' : ''}
          // How far the ground reaches, along the wall: a long way in places, hardly at all in others.
          float w = 0.5 + 0.3 * sin(vWall.x * 1.3 + vWall.z * 0.9) * sin(vWall.x * 0.7 - vWall.z * 1.6) + 0.2 * sin(vWall.x * 3.7 - vWall.z * 2.9);
          float k = clamp(abs(vFuse) * (0.5 + w) * 1.3 - 0.12, 0.0, 1.0);
          ${flanks ? `vec3 by = texture2D(rampSides, vWall.xz / mapSize).rgb;
          float flank = smoothstep(0.15, 0.45, by.r) * smoothstep(0.005, 0.03, sideTall(vWall.xz, by.g)); // all rock, down to its foot
          k *= 1.0 - flank * (vFuse < 0.0 ? 0.55 : 1.0); // the dust still drifts up its foot` : ''}
          ${upper ? '// The heights\' crest: the ground hangs over it here, the bare face comes up through it there.\n          float broken = (lNoise(vWall.xz * 1.15 + 7.0) - 0.5) * 1.3 + (lNoise(vWall.xz * 3.7 + 20.0) - 0.5) * 0.7;\n          if (vFuse > 0.0) k = clamp(k + broken * 1.3 * gUp, 0.0, 1.0);' : ''}
          float dh = dot(rock, vec3(0.3, 0.59, 0.11)) - ${wall.facets && !B.space ? '0.5' : '0.2'};
          gFuseK = smoothstep(0.4, 0.6, k + dh * 2.5 * k * (1.0 - k));
          ${wall.facets ? '' : `// The rounded shoulder all sand: the rock, projected from the side, was drawn out in streaks across it.\n          if (vFuse > 0.0) gFuseK = max(gFuseK, smoothstep(0.5, 0.75, wn.y${upper ? ' + max(broken, 0.0) * 0.9 * gUp' : ''})${flanks ? ' * (1.0 - flank)' : ''});`}
          vec3 stone = rock * vColor.rgb;
          ${upper ? `float bay = crest.r - 0.5;
          float shade = mix(1.0, 1.0 - 0.34 * smoothstep(0.03, 0.3, -bay) + 0.13 * smoothstep(0.05, 0.25, bay), gUp); // as bayShade
          stone *= shade * (1.0 + 0.1 * smoothstep(1.15, 1.6, tall)); // paler towards its crest, no step in light there
          if (vFuse > 0.0) soil *= shade;
          stone *= mix(1.0, 0.92 * mix(0.62, 1.0, smoothstep(1.0, 1.5, tall)), high); // darker to its foot, under the pale lip
          stone *= mix(vec3(1.0), vec3(0.92, 0.925, 0.96), smoothstep(1.0, 1.3, tall));` : ''}
          ${snow ? `// Its lines of snow, the picture's own too, blown off by stretches, each bed apart: unbroken they ruled the high walls.
          float kept = 1.0 - smoothstep(0.4, 0.56, 0.5 + 0.5 * sin(vWall.x * 0.8 - vWall.z * 0.6 + face.y * 2.7) * sin(vWall.x * 0.5 + vWall.z * 0.9 - face.y * 1.9 + 1.0));
          // The bed's own rock, from under the line, in its place.
          vec3 under = face - vec3(0.0, 0.24, 0.0);
          vec3 bed = texture2D(map, under.zy / size).rgb * wq.x + texture2D(map, under.xy / size + vec2(0.37, 0.0)).rgb * wq.y;
          bed *= min(1.0, 0.17 / max(dot(bed, vec3(0.3, 0.59, 0.11)), 0.01));
          stone = mix(stone, bed * vColor.rgb, (1.0 - kept) * smoothstep(0.13, 0.24, dot(rock, vec3(0.3, 0.59, 0.11))));` : ''}
          ${snow ? '// Snow on the ledges, thin or gone in places.\n          stone = mix(stone, vec3(0.6, 0.69, 0.8) * (0.55 + 0.45 * smoothstep(0.0, 2.2, vColor.b)), smoothstep(0.44, 0.64, wn.y + (dot(rock, vec3(0.33)) - 0.15) * 0.8 - 0.15 * w) * kept);' : slate ? `stone = mix(stone, dust * (0.35 + 0.65 * vColor.g), smoothstep(0.5, 0.75, wn.y + (dot(rock, vec3(0.33)) - 0.15) * 0.8 - 0.15 * w) * 0.8${flanks ? ' * (1.0 - flank)' : ''});` : ''}
          ${flanks ? '// As dark as the cliffs\' beds, its flat tops too.\n          vec2 low = vec2(1.0, 2.2) / size; // so low a wall: its beds drawn closer\n          float bed = dot(texture2D(map, face.zy * low).rgb * wq.x + texture2D(map, face.xy * low + vec2(0.37, 0.0)).rgb * wq.y, vec3(0.3, 0.59, 0.11));\n          stone = mix(stone, mix(stone * 0.62, vec3(0.05, 0.042, 0.066) * clamp(bed / 0.14, 0.3, 2.0), smoothstep(0.5, 0.9, wn.y)), flank);' : ''}
          diffuseColor.rgb *= mix(stone, soil, gFuseK);
        }`,
      )
      .replace('#include <color_fragment>', '')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), gFuseK * ${wall.follow ? 'mix(0.8, 1.0, smoothstep(0.5, 0.95, vFuse))' : '0.8'})${B.ground === 'etrange' ? ' - (viewMatrix * vec4(gSlope.x, 0.0, gSlope.y, 0.0)).xyz * 4.5 * gFuseK' : ''});`);
    if (upper) matte(shader);
  };
}
/**
 * Rubble on the flat ground along a cliff (StarCraft II: the rock runs on over the plateau and fades into the sand, never a
 * line between the two): `rubbleOver(ground, at, a)`, `a` 1 at the edge, 0 a tile in. The sand fills the gaps between the
 * stones first, then covers them; a little darker round them.
 */
const rubbleGlsl = () => {
  // Its own colour, whatever the sand's tint it is multiplied by after.
  const t = B.levels[1];
  const grey = t.r * 0.3 + t.g * 0.59 + t.b * 0.11;
  return `uniform sampler2D rubbleMap;
  vec3 rubbleOver(vec3 ground, vec2 at, float a) {
    // Broken slabs here, chips there: one size all along was a cobbled path.
    float big = 0.5 + 0.5 * sin(at.x * 1.9 - at.y * 0.8 + 2.0) * sin(at.x * 0.9 + at.y * 2.1);
    vec3 stone = mix(texture2D(rubbleMap, at / vec2(1.7, 1.28)).rgb, texture2D(rubbleMap, mat2(0.8, -0.6, 0.6, 0.8) * at / vec2(3.8, 2.85)).rgb, smoothstep(0.46, 0.54, big));
    float w = 0.5 + 0.3 * sin(at.x * 1.3 + at.y * 0.9) * sin(at.x * 0.7 - at.y * 1.6) + 0.25 * sin(at.x * 3.7 - at.y * 2.9) * sin(at.x * 2.3 + at.y * 4.1);
    // A broad bank of stones here, a few along the very edge there.
    float wide = 0.5 + 0.5 * sin(at.x * 0.55 + at.y * 0.31 + 0.8) * sin(at.y * 0.63 - at.x * 0.27 + 2.1) + 0.2 * sin(at.x * 1.1 + at.y * 1.4);
    float k = clamp((a - mix(0.3, 0.72, wide)) * 1.3 + (w - 0.5) * 1.5 * min(1.0, a * 2.0) * (1.0 - 0.55 * smoothstep(0.55, 0.9, a)), 0.0, 1.0);
    float high = dot(stone, vec3(0.3, 0.59, 0.11));
    // Even at the edge the gaps hold sand: stones lying in it, never a paving.
    float m = smoothstep(0.4, 0.6, k + (high - 0.22) * 4.0 * k * (1.0 - k)) * mix(smoothstep(0.03, 0.1, high), 1.0, 0.45 * k);
    return mix(ground * (1.0 - 0.5 * smoothstep(0.1, 0.8, k)), stone * vec3(${[t.r, t.g, t.b].map((v) => ((grey / v) * (B.wall?.pale ?? 1)).toFixed(3)).join(', ')}), m);
  }`;
};
/**
 * The strange world's bare rock (tools/biomes/scree.py, `rock`): its slope and its tone, lit by the game as the desert's scree is
 * (the user, 24/12: « la texture est floue, manque de réalisme, inspire toi des rocailles du désert plutôt »). On its plateaus
 * (strangeGround) and along the top of its cliffs, ground and wall alike (lipGlsl).
 */
export const STRANGE_ROCK = `
#ifndef STRANGE_ROCK
#define STRANGE_ROCK
  uniform sampler2D bareMap;
  vec2 gSlope = vec2(0.0); // the rock's slope (x, z), where it shows
  // xy its slope, z its tone. Laid two ways, by patches: its repeat does not show.
  vec4 bareRock(vec2 at) {
    const mat2 turn = mat2(0.8, -0.6, 0.6, 0.8);
    vec3 a = texture2D(bareMap, at / 12.0).rgb, b = texture2D(bareMap, turn * at / 10.5 + 0.37).rgb;
    float k = smoothstep(0.4, 0.6, 0.5 + 0.5 * sin(at.x * 0.61 + 1.7 * sin(at.y * 0.37)) * sin(at.y * 0.53 + 1.3 * sin(at.x * 0.41 + 2.0)) + (a.b - b.b) * 0.8);
    return vec4(mix((a.rg - 0.5) * vec2(1.0, -1.0), ((b.rg - 0.5) * vec2(1.0, -1.0)) * turn, k), mix(a.b, b.b, k), k);
  }
  // Violet-brown, its broken stones a little paler and greyer than the shelves they lie on.
  vec3 bareColour(float tone) { return mix(vec3(0.092, 0.064, 0.108), vec3(0.106, 0.086, 0.120), smoothstep(0.34, 0.44, tone)) * max(0.12, 3.6 * tone - 0.1); }
#endif
`;
/**
 * The same on the ground above a cliff where the rock and the ground are of one colour (Biome.wall.follow):
 * `lipOver(ground, at, a)`, `a` 1 at the edge, 0 LIP_REACH tiles in. Only the picture's stones and their shadows are
 * laid, on the ground's own dust: a wide bank here, none there, lone stones further in, and no line where they end.
 */
const lipGlsl = (rock: string) => `${B.ground === 'etrange' ? STRANGE_ROCK : ''}${brokenCrest() ? PAINTED : ''}
  float gBare = 0.0;
  float lHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float lNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(lHash(i), lHash(i + vec2(1, 0)), f.x), mix(lHash(i + vec2(0, 1)), lHash(i + vec2(1, 1)), f.x), f.y);
  }
${B.space ? `// An asteroid is one rock: its flank's own, seen from above, comes up through the slabs in ragged plates, nearly all
  // along the edge, scattered further in, shards round them. The slabs give way first where that rock stands high.
  vec3 lipOver(vec3 ground, vec2 at, float a) {
    vec3 bare = mix(texture2D(${rock}, at / vec2(5.0, 3.75)).rgb, texture2D(${rock}, mat2(0.8, -0.6, 0.6, 0.8) * at / vec2(3.6, 2.7) + 0.4).rgb, smoothstep(0.45, 0.55, lNoise(at * 0.6 + 3.0)));
    float high = dot(bare, vec3(0.3333));
    float bank = a * 1.5 - 0.95 + ((lNoise(at * 0.5 + 11.0) - 0.45) * 2.0 + (lNoise(at * 1.7 + 5.0) - 0.5) * 0.7) * smoothstep(0.0, 0.3, a);
    // Its hollows hold the slabs' own debris.
    gBare = smoothstep(0.0, 0.22, bank + (high - 0.1) * 2.5) * smoothstep(0.02, 0.07, high);
    float shard = clamp(dot(texture2D(rubbleMap, at / vec2(2.4, 1.8)).rgb, vec3(0.3333)) / 0.1, 0.4, 1.5);
    ground *= mix(1.0, shard, smoothstep(-0.32, -0.05, bank + (lNoise(at * 3.1 + 40.0) - 0.5) * 0.3) * smoothstep(0.0, 0.1, a));
    // In the slabs' own grey, and their brightness: only its shape tells it apart, less and less to the edge.
    return mix(ground, high * vec3(0.98, 1.0, 1.02) * (0.55 + 0.17 * a), gBare);
  }` : B.ground === 'etrange' ? `// Between any ground and the brink, the plateau's bare rock (StarCraft II; the user, 24/12: « un terrain intermédiaire en haut des
  // falaises »): unbroken on the very edge, in tongues further in, then stones alone, the ground darker between them.
  vec3 lipOver(vec3 ground, vec2 at, float a) {
    vec4 rock = bareRock(at);
    float bank = a * 1.7 - 1.05 + ((lNoise(at * 0.5 + 11.0) - 0.45) * 1.7 + (lNoise(at * 1.7 + 5.0) - 0.5) * 0.7) * smoothstep(0.0, 0.3, a) * (1.0 - 0.65 * smoothstep(0.75, 1.0, a));
    gBare = smoothstep(0.0, 0.16, bank + (rock.z - 0.36) * 2.2);
    gSlope = mix(gSlope, rock.xy, gBare);
    return mix(ground * (1.0 - 0.35 * smoothstep(-0.45, 0.05, bank)), bareColour(rock.z) * 1.15, gBare);
  }` : B.ground === 'volcan' ? `// Between the plateau and the brink (the user, 26/12: « il manque un terrain intermédiaire »): the cliff's own basalt,
  // cracked, whole on the very edge and in tongues further in, then its broken pieces, finer and finer over the ash.
  float gUp = 0.0; // 1 at an upper cliff's top (brokenCrest)
  float gMatte = 0.0; // how much of its sheen it loses there
  float gDust = 1.0; // 0 in the heart of the upper plateaus' own ground (basalt): the pieces take its cold grey there
  vec3 lipOver(vec3 ground, vec2 at, float a) {
    const mat2 turn = mat2(0.8, -0.6, 0.6, 0.8);
    // On the heights by smaller patches, so none of the picture's long crevices runs on along the brink.
    float swap = mix(lNoise(at * 0.6 + 3.0), lNoise(at * 1.35 + 3.0), gUp);
    vec3 bare = mix(texture2D(${rock}, at / vec2(4.2, 3.1)).rgb, texture2D(${rock}, turn * at / vec2(3.4, 2.5) + 0.4).rgb, smoothstep(0.45, 0.55, swap));
    // (seen from above, laid along the screen: its light from the upper left there too)
    vec2 screen = vec2(at.x - at.y, - at.x - at.y) * 0.70711;
    bare = mix(bare, mix(painted(texture2D(${rock}, screen / vec2(4.2, 3.1)).a), painted(texture2D(${rock}, screen / vec2(3.7, 2.7) + 0.4).a), smoothstep(0.45, 0.55, swap)), gUp);
    float high = dot(bare, vec3(0.3333));
    float bank = a * 1.6 - 1.0 + ((lNoise(at * 0.5 + 11.0) - 0.45) * 1.7 + (lNoise(at * 1.7 + 5.0) - 0.5) * 0.7) * smoothstep(0.0, 0.3, a) * (1.0 - 0.6 * smoothstep(0.75, 1.0, a));
    bank += gUp * ((lNoise(at * 1.2 + 81.0) - 0.5) * 1.5 + (lNoise(at * 3.1 + 17.0) - 0.5) * 0.6) * smoothstep(0.0, 0.3, a); // in tongues: it stopped along the joint, in a line
    bank -= gUp * 0.5 * (1.0 - smoothstep(0.7, 0.95, a)); // few of its stones past the brink: the top calm, the face stands out from it
    gBare = smoothstep(0.0, 0.2, bank + (high - 0.14) * 1.2);
    // On the heights the ash itself, brown between two blacks, turns to the basalt's grey.
    ground = mix(ground, dot(ground, vec3(0.3, 0.59, 0.11)) * vec3(0.74, 0.75, 0.79), gUp * smoothstep(0.0, 0.3, a));
    // The pieces, their shadows dark round them: broken slabs by the rock, chips further on, thinning out.
    float coarse = dot(texture2D(rubbleMap, at / vec2(3.4, 2.55)).rgb, vec3(0.3333)) / 0.025; // its mean
    float fine = dot(texture2D(rubbleMap, turn * at / vec2(1.6, 1.2)).rgb, vec3(0.3333)) / 0.025;
    float strewn = bank + (lNoise(at * 2.3 + 40.0) - 0.5) * 0.5;
    float piece = mix(fine, coarse, smoothstep(-0.55, -0.3, strewn + (lNoise(at * 1.1 + 70.0) - 0.5) * 0.4));
    float lies = smoothstep(-0.95, -0.45, strewn) * smoothstep(0.0, 0.12, a);
    ground = mix(ground * (1.0 - 0.3 * lies), mix(vec3(0.034, 0.036, 0.039), vec3(0.054, 0.05, 0.047), gDust * gDust * gDust) * (1.0 - 0.05 * gUp) * clamp(piece, 0.25, 1.9 - 0.6 * gUp), lies * smoothstep(0.25, 0.9, piece + lies * 0.4 - 0.2));
    // Its palest faces held back: in the sun they stood out as snow.
    // On the heights it turns to the plateau's black basalt on the way in, by blocks: a ground between the two.
    vec3 hue = mix(vec3(0.44, 0.415, 0.4), mix(vec3(0.25, 0.246, 0.25), vec3(0.17, 0.172, 0.185), smoothstep(1.0, 0.5, a + (lNoise(at * 1.5 + 90.0) - 0.5) * 0.7)), gUp);
    // The brink catches the sun, from behind it: a pale lip, broken, tells the height at a glance.
    hue *= 1.0 + gUp * smoothstep(0.62, 0.92, a + (lNoise(at * 2.1 + 51.0) - 0.5) * 0.3) * (0.75 + 0.6 * lNoise(at * 1.3 + 27.0));
    return mix(ground, bare * pow(0.14 / max(high, 0.02), mix(0.45, 0.35, gUp)) * hue, gBare);
  }` : `vec3 lipOver(vec3 ground, vec2 at, float a) {
    // How thick the stones lie: gone along whole stretches of the edge, a tongue two tiles long elsewhere.
    float bank = a * 1.35 - 1.4 + (lNoise(at * 0.5 + 11.0) - 0.3) * 2.0 * smoothstep(0.0, 0.3, a) + (lNoise(at * 1.4 + 5.0) - 0.5) * 0.55;
    float grit = dot(texture2D(rubbleMap, at / vec2(2.6, 1.95)).rgb, vec3(0.3333)) / 0.215;
    float rocks = dot(texture2D(rubbleMap, mat2(0.8, -0.6, 0.6, 0.8) * at / vec2(4.6, 3.45)).rgb, vec3(0.3333)) / 0.215;
    float cut = (lNoise(at * 3.1 + 40.0) - 0.5) * 0.3;
    float m1 = smoothstep(0.0, 0.3, bank + cut), m2 = smoothstep(0.0, 0.2, bank + 0.22 - cut * 1.4) * smoothstep(0.0, 0.1, a);
    float lit = mix(mix(1.0, clamp(rocks, 0.35, 1.55), m2), clamp(grit, 0.35, 1.5), m1 * smoothstep(0.45, 0.55, lNoise(at * 0.9 + 23.0)));
    // The painted stones' edges and shadows as black as the 3D rocks' (the user, 29/12: « plus noirs comme les vrais rochers et pas
    // gris clair »): the deep ones only, and without the ground's brown; their pale faces as they were.
    float deep = smoothstep(0.85, 0.55, lit);
    vec3 lip = ground * lit * mix(1.0, 0.52, deep) * (1.0 - 0.12 * m1);
    return mix(lip, vec3(dot(lip, vec3(0.3, 0.59, 0.11))), 0.7 * deep);
  }`}
`;
/**
 * The volcano's upper cliffs (the user, 26/12, 27/12 and 28/12: « encore des falaises avec des transitions rectilignes avec la texture
 * plateau », « il faut que les falaises des niveaux supérieurs soient plus sombres », « Relief simplifié. »): their crest broken
 * by broad spurs and coves, ground and wall together (notch), of a few great slabs darker than the lower cliffs, a pale lip on
 * their brink, the band on their top turning to the plateau's black basalt. Their painted rock lies in the alpha of the cliffs'
 * picture (tools/biomes/volcan_haut.py): the ground's shader has no room for one more.
 */
const brokenCrest = (): boolean => B.ground === 'volcan';
/** Where a low chasm's brink wears the heights' broken crest (withBorder: round a river of lava's bed, in the map's border), a value by tile; null on a map with none. */
function lowCrest(map: GameMap): DataTexture | null {
  const crest = (map as { crest?: Uint8Array }).crest;
  if (!crest) return null;
  const t = new DataTexture(crest.map((v) => (v === 1 ? 255 : 0)), map.width, map.height, RedFormat);
  t.magFilter = t.minFilter = LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
/** That rock's colour, its lit planes a little warm, its shaded ones cold. */
const PAINTED = `
  vec3 painted(float alpha) {
    float v = pow(clamp((alpha - 0.4) / 0.6, 0.0, 1.0), 2.2);
    v = min(v, 0.16) + max(v - 0.16, 0.0) * 0.55; // no plane gleams
    return v * mix(vec3(0.94, 1.0, 1.1), vec3(1.1, 1.0, 0.87), smoothstep(0.04, 0.4, v));
  }`;
/** Next to no sheen on it (a little, so its hollows are not holes): on so dark a rock it weighed as much as its own colour, a brown veil over it (as on the plateau's, `basalt`). */
function matte(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 1.0 - 0.8 * gMatte;\nmaterial.specularColorBlended *= 1.0 - 0.8 * gMatte;');
}
/** Where the ground is dark and strewn with stones round a heap of boulders (render/decor.ts): x, z, reach; at most four. */
const heapSpots = { value: [0, 1, 2, 3].map(() => new Vector3()) };
export function dirtyGround(spots: [number, number, number][]): void {
  heapSpots.value.forEach((v, i) => v.set(...(spots[i] ?? ([0, 0, 0] as const))));
}
/** The rubble along the cliffs' tops and feet, on the ground (its `fuse`: stoneAt). Chained after untile. */
function rubbleEdge(m: MeshStandardMaterial, name: string, map?: GameMap): void {
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  const id = B.id;
  const upper = brokenCrest();
  const low = upper && !!(map as { crest?: Uint8Array } | undefined)?.crest; // (read in the columns' own map, basalt: the ground has no picture to spare)
  m.customProgramCacheKey = () => `rubble-${id}-${upper ? 'hautes-' : ''}${low ? 'basses-' : ''}${key()}`;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    shader.uniforms.rubbleMap = { value: wallPicture(name) };
    if (B.wall?.follow) shader.uniforms.wallMap = { value: wallPicture(B.wall.picture) };
    shader.uniforms.heapSpots = heapSpots;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float fuse;\nvarying float vStone;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStone = fuse;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vStone;\nfloat gLip = 0.0, gLipK = 1.0, gScree = 0.0; // by a ramp's sides (render/rampfloor.ts)\nfloat gApron = 0.0; // up a high ramp\nuniform vec3 heapSpots[4];\n${rubbleGlsl()}${B.wall?.follow ? `uniform sampler2D wallMap;${lipGlsl('wallMap')}` : ''}`)
      // No slab of bedrock on the very edge: the wall's top wears none, it was cut there in a straight line.
      .replace('float slab = ', `${B.wall?.follow ? 'n -= smoothstep(0.35, 0.9, vStone) * 0.3;\n        ' : ''}float slab = `)
      .replace('diffuseColor *= texelColor;', `float heap = 0.0;
        for (int i = 0; i < 4; i++) if (heapSpots[i].z > 0.0) heap = max(heap, 1.0 - smoothstep(0.6, 1.5, distance(vGround, heapSpots[i].xy) / heapSpots[i].z + (gNoise(vGround * 2.3) - 0.5) * 0.35));
        ${upper ? `gUp = smoothstep(1.3, 1.7, vLevel);\n        ${low ? 'gUp = max(gUp, texture2D(rimMap, (vGround + 0.5) / (mapSize + 1.0)).b);\n        ' : ''}gMatte = gUp * smoothstep(0.0, 0.35, max(vStone, gBank));\n        ` : ''}${B.wall?.follow ? `if (max(gLip, ${B.high ? 'max(vStone, gBank)' : 'vStone'}) > 0.0) texelColor.rgb = mix(texelColor.rgb, lipOver(texelColor.rgb, vGround, max(gLip, ${B.high ? `max(pow(max(vStone, 0.0), ${upper ? 'mix(' : ''}mix(5.0, 1.8, smoothstep(0.2, 0.5, abs(vLevel - 1.0)))${upper ? ', 1.2, gUp)' : ''}), gBank * 0.72)` : 'vStone'})), max(gLipK, smoothstep(0.0, 0.2, ${B.high ? 'max(vStone, gBank)' : 'vStone'}))); else ` : ''}texelColor.rgb = rubbleOver(texelColor.rgb, vGround, max(max(abs(vStone), ${B.wall?.follow ? 'gScree' : 'max(gScree, gLip)'}), heap * 0.62)) * (1.0 - 0.5 * heap);
        // Up a high ramp, before the plateau's own dark ground: ash and stones as dark as they are, no pale hole between the two.
        // (Less and less to a brink, whose own rock shows.)
        gApron *= 1.0 - smoothstep(0.05, 0.75, max(vStone, gLip) + (gNoise(vGround * 2.7 + 9.0) - 0.5) * 0.4);
        if (gApron > 0.0) texelColor.rgb *= mix(vec3(1.0), vec3(0.3, 0.35, 0.44), gApron * smoothstep(0.012, 0.035, dot(texelColor.rgb * vColor.rgb, vec3(0.3, 0.59, 0.11))));
        diffuseColor *= texelColor;`);
    if (upper) matte(shader);
    // At the edge, lit as the wall's top row is (pictureWalls): the two meshes' slopes and relief drew a line where they meet.
    if (B.wall?.follow) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), max(smoothstep(0.6, 0.98, vStone), gBare * 0.85)));`);
  };
}
/** The walls' rock pictures, loaded once each. */
const wallPictures = new Map<string, Texture>();
export const wallPicture = (name: string) => wallPictures.get(name) ?? wallPictures.set(name, picture(`falaise-${name}`, true, 1, 'webp')).get(name)!;

/**
 * A bottomless chasm's walls (StarCraft II's height fog): below the ground's level they fade into the void's colour,
 * gone `deep` below (three levels), so the chasm has no floor to see.
 */
function abyss(m: MeshStandardMaterial, dark: Color, deep = 3 * LEVEL_HEIGHT, from = 0.1): void {
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `abyss${deep}-${from}${key()}`;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    shader.uniforms.abyssColor = { value: dark };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAbyss;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAbyss = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    // Before the fog of war (fog_fragment comes before the dithering it hangs on), so the unexplored stays black. (No
    // veils down the walls any more: they read as vertical stripes, the user 19/12; the mist's volutes do it, chasmMist.)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vAbyss;
        uniform vec3 abyssColor;`)
      .replace(
        '#include <fog_fragment>',
        `{
          float deep = smoothstep(-${from.toFixed(2)}, -${deep.toFixed(2)}, vAbyss.y);
          // In the output's colours (sRGB straight to the screen, without post): the void's sheet below is drawn so.
          gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(abyssColor, 1.0)).rgb, deep);
        }
        #include <fog_fragment>`,
      );
  };
}

/** The forest's floor in the chasms: dark moss and leaf mould, on under their walls and out past the map's edge; by a chasm with no floor it breaks off and falls into the dark. */
function jungleFloor(map: GameMap, [x0, y0, x1, y1]: number[]): Mesh {
  const near = (x: number, y: number) => Math.min(map.height - 1, Math.max(0, y)) * map.width + Math.min(map.width - 1, Math.max(0, x));
  const open = (x: number, y: number) => noFloor(map, near(x, y));
  const at = (x: number, y: number) => (tileAt(map, x, y) ? !!(map.chasm![y * map.width + x] || map.arch?.[y * map.width + x]) : overVoid(map, x, y)) && !open(x, y);
  const falls = (vx: number, vy: number) => { const by = [[vx - 1, vy - 1], [vx, vy - 1], [vx - 1, vy], [vx, vy]]; return by.some(([x, y]) => open(x, y)) && !by.some(([x, y]) => at(x, y)); };
  const [pos, col, uv]: number[][] = [[], [], []];
  const [a, b, c, d] = [x0 ? x0 : -5, y0 ? y0 : -5, x1 < map.width ? x1 : x1 + 5, y1 < map.height ? y1 : y1 + 5];
  for (let y = b; y < d; y++)
    for (let x = a; x < c; x++) {
      if (![-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => at(x + dx, y + dy)))) continue;
      for (const [dx, dy] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) {
        const [vx, vy] = [x + dx, y + dy];
        // Its broken edge wanders, never along the tiles.
        const loose = [[vx - 1, vy - 1], [vx, vy - 1], [vx - 1, vy], [vx, vy]].some(([i, j]) => open(i, j)) ? 1.5 : 0;
        pos.push(vx + (noise(vx, vy, 1.3, 207) - 0.5) * loose, -JUNGLE_FLOOR + (noise(vx, vy, 4, 201) - 0.5) * 0.35 - (falls(vx, vy) ? 4 : 0), vy + (noise(vx, vy, 1.3, 209) - 0.5) * loose);
        const t = noise(vx, vy, 5, 203);
        col.push(0.04 + 0.05 * t, 0.04 + 0.075 * t, 0.085 + 0.09 * t);
        uv.push(vx / 5, vy / 5);
      }
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const mat = new MeshStandardMaterial({ vertexColors: true, map: mossPicture(), roughness: 1 });
  if (map.bottomless) abyss(mat, B.chasm.void!, JUNGLE_FLOOR + 2, JUNGLE_FLOOR + 0.2);
  const m = new Mesh(g, mat);
  m.receiveShadow = true;
  m.userData.noPick = true;
  m.raycast = () => {};
  return m;
}
let moss: Texture | undefined;
const mossPicture = () => (moss ??= picture('violet-mousse', true));

/**
 * Mist drifting in a bottomless chasm (StarCraft II, the user's capture): two thin sheets a level and two levels down,
 * thicker in slow drifting patches, so the void is never a flat black. Over the chasm tiles of [x0, y0, x1, y1) only.
 */
function chasmMist(map: GameMap, x0: number, y0: number, x1: number, y1: number, tint: Color): Group {
  const g = new Group();
  // Two thin sheets of mist under the lips; with fireflies (the violet gardens), a third between them: volutes and lights.
  const flies = B.chasm.fireflies;
  // The basse level: one sheet, no volutes.
  (isLite() ? [-0.9] : flies ? [-0.9, -2.1, -1.5] : [-0.9, -2.1]).forEach((y, layer) => {
    const pos: number[] = [];
    const near: number[] = [];
    // 1 at a corner on the chasm's lip, 0 out over the void: the mist hangs down from the lips, the middle stays dark.
    const lip = (vx: number, vz: number) => ([[vx - 1, vz - 1], [vx, vz - 1], [vx - 1, vz], [vx, vz]].some(([x, z]) => tileAt(map, x, z) && !map.chasm?.[z * map.width + x]) ? 1 : 0);
    for (let ty = y0; ty < y1; ty++)
      for (let tx = x0; tx < x1; tx++) {
        if (!map.chasm?.[ty * map.width + tx]) continue;
        const [a, b, c, d] = [tx, ty, tx + 1, ty + 1]; // the walls lean out over its edges
        pos.push(a, y, b, a, y, d, c, y, d, a, y, b, c, y, d, c, y, b);
        // By a natural bridge, faint: there the veils hung in front of its wing.
        const k = bridges?.map === map && bridges.nearArch?.[ty * map.width + tx] ? 0.25 : 1;
        near.push(lip(a, b) * k, lip(a, d) * k, lip(c, d) * k, lip(a, b) * k, lip(c, d) * k, lip(c, b) * k);
      }
    if (!pos.length) return;
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
    geo.setAttribute('near', new Float32BufferAttribute(near, 1));
    const volutes = layer === 2;
    const kept = volutes && bridges?.map === map && bridges.crags ? (bridges.flies ??= fliesOverVoid(map, y)) : null;
    const mat = new MeshBasicMaterial({ color: tint, transparent: true, depthWrite: false, opacity: volutes ? 1 : layer ? 0.35 : 0.5 });
    mat.customProgramCacheKey = () => (volutes ? `chasm-volutes${kept ? '-kept' : ''}` : 'chasm-mist');
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.lavaTime = lavaTime;
      shader.uniforms.flyColor = { value: flies ?? tint };
      if (kept) shader.uniforms.flyKept = { value: kept };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float near;\nvarying float vNear;\nvarying vec2 vMist;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvNear = near;\nvMist = (modelMatrix * vec4(transformed, 1.0)).xz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec2 vMist;
          varying float vNear;
          uniform float lavaTime;
          uniform vec3 flyColor;${kept ? '\n          uniform sampler2D flyKept;' : ''}
          float mHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float mNoise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mHash(i), mHash(i + vec2(1, 0)), f.x), mix(mHash(i + vec2(0, 1)), mHash(i + vec2(1, 1)), f.x), f.y);
          }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 mp = vMist * 0.8 + vec2(0.07, 0.04) * lavaTime;
          float wisp = mNoise(mp) * 0.6 + mNoise(mp * 2.3 - vec2(0.05, 0.09) * lavaTime) * 0.4;
          // Thin pale filaments over the dark (the ridges of the noise), not a lit sheet nor soft blobs.
          float ridge = 1.0 - abs(wisp * 2.0 - 1.0);
          ${
            volutes
              ? `// Volutes: a few long pale ribbons curling over the void, from the lips outwards, slowly turning.
          vec2 q = vMist * 0.22 + vec2(mNoise(vMist * 0.15 + lavaTime * 0.01), mNoise(vMist * 0.15 + 5.2 - lavaTime * 0.01)) * 1.4;
          float line = abs(fract((q.x - q.y) * 0.9 + mNoise(q * 1.7) * 1.2) - 0.5);
          // Soft, wide and translucent (the vigie 19/12: the mock-up's veils, not sharp white lines), torn along their length.
          float rib = pow(smoothstep(0.2, 0.0, line), 1.8) * smoothstep(0.45, 0.72, mNoise(vMist * 0.09 + 3.3)) * (0.35 + 0.65 * vNear);
          rib *= smoothstep(0.1, 0.6, mNoise(vMist * 0.45 + vec2(0.03, -0.02) * lavaTime));
          // Fireflies: one now and then in a cell 1.4 tiles wide, wandering round its middle, flickering.
          vec2 cell = floor(vMist / ${FLY_CELL.toFixed(1)});
          float h = mHash(cell);
          vec2 at = (cell + 0.5 + 0.3 * vec2(sin(lavaTime * 0.31 + h * 40.0), cos(lavaTime * 0.27 + h * 70.0))) * ${FLY_CELL.toFixed(1)};
          float fly = step(h, 0.22) * smoothstep(0.07, 0.0, length(vMist - at)) * (0.6 + 0.4 * sin(lavaTime * 2.1 + h * 90.0))${kept ? ' * texelFetch(flyKept, ivec2(cell), 0).r' : ''};
          diffuseColor.rgb = mix(diffuseColor.rgb * 1.1, flyColor * 1.6, clamp(fly * 2.0, 0.0, 1.0));
          diffuseColor.a *= max(rib * 0.42, fly);`
              : `diffuseColor.a *= smoothstep(0.8, 0.97, ridge) * smoothstep(0.35, 0.7, mNoise(vMist * 0.3 + 7.1)) * vNear * vNear;`
          }`);
    };
    const mesh = new Mesh(geo, mat);
    mesh.renderOrder = 1;
    mesh.userData.noPick = true;
    g.add(mesh);
  });
  return g;
}

/** How wide a firefly's cell is (tiles): each wanders 0.3 of it round its middle. */
const FLY_CELL = 1.4;

/**
 * Round the natural bridges, which fireflies' cells are over the void as seen (255) and which would be before rock (0:
 * the user, 22/12: « retirer les étoiles qui sont trop hautes et sont dans la roche »), the cliffs' or a bridge's.
 */
function fliesOverVoid(map: GameMap, y: number): DataTexture {
  // The bridges' rock as seen, on a grid; not where it is lost in the dark.
  const GRID = 0.4;
  const key = (a: number, b: number) => Math.round(a / GRID) * 4096 + Math.round(b / GRID);
  const rock = new Set<number>();
  for (const { geometry } of bridges!.wings) {
    const [p, hollow] = [geometry.getAttribute('position'), geometry.getAttribute('hollow')];
    for (let i = 0; i < p.count; i++) if (p.getY(i) > -WING_FADE * 0.75 && hollow.getX(i) < 0.6) rock.add(key(across(p.getX(i), p.getZ(i)), upView(p.getX(i), p.getY(i), p.getZ(i))));
  }
  const [w, h] = [Math.ceil(map.width / FLY_CELL), Math.ceil(map.height / FLY_CELL)];
  const data = new Uint8Array(w * h).fill(255);
  const reach = [-0.35, 0, 0.35];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++)
      for (const dx of reach) for (const dz of reach) {
        const [x, z] = [(i + 0.5 + dx) * FLY_CELL, (j + 0.5 + dz) * FLY_CELL];
        if (bridges!.crags!.behind(x, y, z) || rock.has(key(across(x, z), upView(x, y, z)))) data[j * w + i] = 0;
      }
  const t = new DataTexture(data, w, h, RedFormat);
  t.needsUpdate = true;
  return t;
}

/** Seconds of lava flow, advanced each frame by main.ts (rendering only). */
export const lavaTime = { value: 0 };

/**
 * The ground's last hammer blows (Thor, the user 03/12: the ground itself shakes): x, z, the lavaTime it fell at, and
 * 1 while it shows. The ground shader lifts a ring that rolls outward and leaves cracks that fade (rendering only).
 */
export const groundQuakes = { value: [0, 1, 2, 3].map(() => new Vector4(0, 0, -99, 0)) };

/** GLSL for both stages of the ground: quakeLift(world xz) = (lift in world units, brightness change). */
const QUAKE_GLSL = `uniform float lavaTime;
uniform vec4 groundQuakes[4];
uniform sampler2D quakeFade;
uniform vec2 quakeFadeSize;
float qHash(float n) { return fract(sin(n) * 43758.5453); }
vec2 quakeLift(vec2 p) {
  vec2 r = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    vec4 q = groundQuakes[i];
    float a = lavaTime - q.z;
    if (q.w < 0.5 || a < 0.0 || a > 4.0) continue;
    vec2 v = p - q.xy;
    float d = length(v);
    // A ring of ground rolling outward, 6 per second, gone in 1.2 s; the ground jolts up and down under the blow.
    float x = d - a * 6.0;
    float fade = max(0.0, 1.0 - a / 1.2);
    float ring = exp(-x * x * 1.2) * fade * fade * smoothstep(10.0, 2.0, d);
    r.x += 0.24 * ring + 0.07 * sin(a * 70.0) * exp(-a * 6.0) * exp(-d * 0.45);
    r.y += clamp(x * ring * 1.6, -0.45, 0.45);
    // Cracks: nine jagged lines out from the blow and a dark hollow, fading after two seconds.
    float last = smoothstep(0.0, 0.08, a) * (1.0 - smoothstep(2.0, 4.0, a)) * smoothstep(3.0, 1.3, d);
    float s = atan(v.y, v.x) / 6.2832 * 9.0 + qHash(q.z) * 9.0;
    float t = d * 3.0;
    float j = mix(qHash(floor(t) + floor(s) * 7.0 + q.z), qHash(floor(t) + 1.0 + floor(s) * 7.0 + q.z), fract(t)) - 0.5;
    float k = abs(fract(s + j * 0.3) - 0.5) * d * 0.7;
    r.y -= (1.0 - smoothstep(0.02, 0.06 + d * 0.02, k)) * 0.6 * last + exp(-d * d * 2.0) * 0.35 * last;
  }
  return r;
}
// The lift of a point: its tile's four corners', none at a wall (quakeFade), read straight between them. So tiles cut
// finer along a wall and the plain ones beside them keep the same edge as the wave passes, and the ground never leaves
// the top of a wall, which stays put (backlog 474: black slits opened in the ground).
float quakeCorner(vec2 c) {
  float k = texture2D(quakeFade, (c + 0.5) / quakeFadeSize).r;
  return k > 0.5 ? quakeLift(c).x : 0.0;
}
float quakeShift(vec2 p) {
  float on = 0.0;
  for (int i = 0; i < 4; i++) if (groundQuakes[i].w > 0.5 && lavaTime - groundQuakes[i].z < 4.0) on = 1.0;
  if (on < 0.5) return 0.0;
  vec2 c = floor(p), f = p - c;
  return mix(mix(quakeCorner(c), quakeCorner(c + vec2(1.0, 0.0)), f.x), mix(quakeCorner(c + vec2(0.0, 1.0)), quakeCorner(c + 1.0), f.x), f.y);
}`;

/** Per grid corner, whether a quake lifts the ground there (0 along the walls, which stay put; 1 elsewhere): see quakeFadeAt. */
export const quakeFade = { value: fadeTexture(new Uint8Array([255]), 1, 1) };
export const quakeFadeSize = { value: new Vector2(1, 1) };
/** How far in the map's own corners lie in quakeFade: the border's width of the map last drawn (inMapTiles), 0 without one. */
let quakeOff = 0;
function fadeTexture(data: Uint8Array, w: number, h: number): DataTexture {
  const t = new DataTexture(data, w, h, RedFormat);
  t.magFilter = t.minFilter = LinearFilter;
  t.unpackAlignment = 1; // rows of any width
  t.needsUpdate = true;
  return t;
}
/** What the shaders read from quakeFade at a grid corner (QUAKE_GLSL): the share of a quake's lift there. */
export function quakeFadeAt(vx: number, vz: number): number {
  const { data, width, height } = quakeFade.value.image as { data: Uint8Array; width: number; height: number };
  return data[Math.min(height - 1, Math.max(0, vz + quakeOff)) * width + Math.min(width - 1, Math.max(0, vx + quakeOff))] / 255;
}
/**
 * The corners a quake leaves still: along every wall (levels apart, a chasm's rim, the map's edge) and the next ones, as a
 * wall's edge is drawn up to half a tile off its corners (rimShift). Not along a natural bridge's own sides where its
 * flanks shake with it (`flanks`), but at its abutments.
 */
function setQuakeFade(map: GameMap, flanks: boolean): void {
  const { width: W, height: H } = map;
  const data = new Uint8Array((W + 1) * (H + 1)).fill(255);
  for (let vz = 0; vz <= H; vz++)
    for (let vx = 0; vx <= W; vx++) {
      let [land, void_, out] = [false, false, false];
      let [low, high] = [Infinity, -Infinity];
      // The corner is each tile's own: se, sw, ne, nw (cornerHeights' order).
      for (const [x, y, c] of [[vx - 1, vz - 1, 2], [vx, vz - 1, 3], [vx - 1, vz, 1], [vx, vz, 0]]) {
        if (!tileAt(map, x, y)) (out = true);
        else if (map.chasm?.[y * W + x]) void_ = true;
        else {
          if (!flanks || !map.arch?.[y * W + x]) land = true;
          const h = cornerHeights(map, x, y)[c];
          [low, high] = [Math.min(low, h), Math.max(high, h)];
        }
      }
      if (out || (land && void_) || high - low > 0.01)
        for (let z = Math.max(0, vz - 1); z <= Math.min(H, vz + 1); z++) for (let x = Math.max(0, vx - 1); x <= Math.min(W, vx + 1); x++) data[z * (W + 1) + x] = 0;
    }
  quakeFade.value.dispose();
  quakeFade.value = fadeTexture(data, W + 1, H + 1);
  quakeFadeSize.value.set(W + 1, H + 1);
}
/** The uniforms QUAKE_GLSL reads. */
function quakeUniforms(shader: { uniforms: Record<string, { value: unknown }> }): void {
  shader.uniforms.lavaTime = lavaTime;
  shader.uniforms.groundQuakes = groundQuakes;
  shader.uniforms.quakeFade = quakeFade;
  shader.uniforms.quakeFadeSize = quakeFadeSize;
}

/** A hammer blow on the ground at world x, z: takes the oldest of the four slots. */
export function quakeGround(x: number, z: number): void {
  const q = groundQuakes.value.reduce((a, b) => (b.z < a.z ? b : a));
  q.set(x, z, lavaTime.value, 1);
}

/**
 * Lava that moves, slowly: the crust's cracks drift and swirl (the texture read twice, warped and drifting apart),
 * and its bright seams breathe, brighter and dimmer in slow waves that roll across the pool.
 */
function moltenLava(m: MeshBasicMaterial): MeshBasicMaterial {
  m.customProgramCacheKey = () => 'lava';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.lavaTime = lavaTime;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float lavaTime;')
      .replace(
        '#include <map_fragment>',
        `vec2 lavaW = vMapUv * 5.0; // world x, z (the floor's uv is position / 5)
        float lt = lavaTime;
        vec2 lavaDrift = vec2(0.009, 0.005) * lt;
        vec2 lavaSwirl = vec2(sin(lavaW.y * 0.8 + lt * 0.21), cos(lavaW.x * 0.7 - lt * 0.17)) * 0.03;
        vec4 lavaA = texture2D(map, vMapUv + lavaDrift + lavaSwirl);
        vec4 lavaB = texture2D(map, vMapUv * 0.73 - lavaSwirl.yx * 1.4 - lavaDrift * 0.6 + vec2(0.37, 0.11));
        // Mostly one reading or the other, so the cracks stay sharp; where they meet, they flow into each other.
        float lavaMix = smoothstep(0.25, 0.75, 0.5 + 0.5 * sin(dot(lavaW, vec2(0.23, 0.17)) + lt * 0.11));
        vec4 sampledDiffuseColor = mix(lavaA, lavaB, lavaMix);
        float lavaBreath = 0.5 + 0.5 * sin(lt * 0.8 + dot(lavaW, vec2(0.41, 0.29)) + sin(lavaW.x * 0.27 - lavaW.y * 0.19) * 2.5);
        sampledDiffuseColor.rgb *= 1.0 + smoothstep(0.35, 0.9, sampledDiffuseColor.r) * (lavaBreath - 0.35) * 0.45;
        diffuseColor *= sampledDiffuseColor;`,
      );
  };
  return m;
}

let leanMap: GameMap;
/** A map's natural bridges, worked out once for all its pieces (buildTerrain). */
let bridges: {
  map: GameMap;
  b: Biome;
  lite: boolean;
  under: Float32Array | null;
  roots: Float32Array | null;
  wings: Wing[];
  /** Tiles within 3 of any bridge (the mist faint there): once per map, none without bridges. */
  nearArch: Uint8Array | null;
  /** Which cells' fireflies show (fliesOverVoid), once asked. */
  flies?: DataTexture;
  /** A bridge's tiles that have a wing under them (its flanks cut short): a short one has none and keeps its flanks. */
  winged: Uint8Array | null;
  /** The picture of the chasm's walls round the bridges (render/crags.ts), none on a map without a wing. */
  crags: Crags | null;
} | null = null;

/** Space (Astéroïdes): rock thickness under each grid vertex, set by buildTerrain; null elsewhere. */
let under: Float32Array | null = null;
/** Thinnest an arch gets, at the top of its vault (world units). */
const ARCH_SLAB = 0.9;
/** Over a bottomless chasm an arch is a giant natural bridge (Les Ponts): thick at its crown, its roots lost in the dark. */
const BRIDGE_SLAB = 2.6;
const BRIDGE_ROOT = 14;

/** Whether a natural bridge's tile lies within r tiles of (x, y). */
/** The bridges' wings of the map last drawn (an id for each, the same while it is not built again, and where its
 * middle is): the editor draws again the pieces holding the ones gone or new after a stroke. */
export function drawnWings(): { id: string; at: [number, number] }[] {
  return bridges?.wings.map((w) => ({ id: w.geometry.uuid, at: w.at })) ?? [];
}

/** The map last drawn's tiles with a wing under them, null without: the editor draws again the pieces where these change
 * after a stroke, and all of them when the map's first wing comes or its last goes (every rim's wall by the chasm reads
 * that). */
export function drawnBridgeTiles(): Uint8Array | null {
  return bridges?.winged ?? null;
}

/** The tiles within r (a square) of a marked one. */
function spread(mark: Uint8Array, W: number, H: number, r: number): Uint8Array {
  const row = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) if (mark[y * W + x]) for (let i = Math.max(0, x - r); i <= Math.min(W - 1, x + r); i++) row[y * W + i] = 1;
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) if (row[y * W + x]) for (let j = Math.max(0, y - r); j <= Math.min(H - 1, y + r); j++) out[j * W + x] = 1;
  return out;
}
/** How deep a bridge's wing goes, into the dark. */
/** How deep under the ground a bottomless chasm's walls are gone into the void's dark (abyss). */
const chasmFade = () => (B.chasm.jungle ? JUNGLE_FLOOR : (B.chasm.depth - 1) * LEVEL_HEIGHT);
/** How deep the forest's floor lies in a chasm (Biome.chasm.jungle): its trees, 1.9 high at most, top out a level under the ground. */
export const JUNGLE_FLOOR = 3.1;
const WING_DEPTH = 22;
/** How deep under the ground a wing is gone into the void's dark (its feet fade out as on the user's pick, piste C). */
const WING_FADE = 8.5;
/** A wing's rock, light and rosy as on the user's pick (piste C), darker down it. */
const WING_ROCK = new Color(0x897f86);
const WING_ROCK_DARK = new Color(0x463a42);
/** The relief of a bridge's own picture, over no wing: soft, as on the pick. */
const WING_RELIEF = 0.7;

/**
 * How thick the rock is under each grid vertex, on a map floating over space: an island's full depth (ragged, so its
 * underside is broken rock, not a ruled line); along an arch, thinner the farther from the islands it springs from, so
 * its underside curves up into a vault over the void.
 */
function undersides(map: GameMap): Float32Array {
  const { width: W, height: H } = map;
  const full = B.space ? B.chasm.depth * LEVEL_HEIGHT : BRIDGE_ROOT;
  const slab = B.space ? ARCH_SLAB : BRIDGE_SLAB;
  const land = (i: number) => !map.chasm?.[i];
  // Steps from the nearest island tile, across arch tiles only.
  const d = new Int32Array(W * H).fill(-1);
  const q: number[] = [];
  for (let i = 0; i < W * H; i++) if (land(i) && !map.arch?.[i]) (d[i] = 0), q.push(i);
  for (let k = 0; k < q.length; k++) {
    const i = q[k];
    const x = i % W;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const j = i + dy * W + dx;
      if (nx < 0 || nx >= W || j < 0 || j >= W * H || d[j] >= 0 || !map.arch?.[j]) continue;
      d[j] = d[i] + 1;
      q.push(j);
    }
  }
  // Each arch's crown: the farthest its tiles get from an island (flood over the arch's own tiles).
  const crown = new Int32Array(W * H);
  const seen = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (!map.arch?.[i] || seen[i]) continue;
    const part = [i];
    seen[i] = 1;
    for (let k = 0; k < part.length; k++) {
      const a = part[k];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = (a % W) + dx;
        const j = a + dy * W + dx;
        if (nx < 0 || nx >= W || j < 0 || j >= W * H || seen[j] || !map.arch?.[j]) continue;
        seen[j] = 1;
        part.push(j);
      }
    }
    const top = Math.max(...part.map((a) => d[a]));
    for (const a of part) crown[a] = top;
  }
  // Over a chasm a bridge's flanks go down evenly (cut short, see Builder.short): its wing is the vault.
  const thick = (i: number) => (B.space && map.arch?.[i] && d[i] > 0 ? slab + (full - slab) * Math.pow(1 - d[i] / (crown[i] + 0.5), B.space ? 2.2 : 1.6) : full);
  const out = new Float32Array((W + 1) * (H + 1));
  for (let vz = 0; vz <= H; vz++) {
    for (let vx = 0; vx <= W; vx++) {
      let sum = 0;
      let n = 0;
      let arch = false;
      for (const [x, y] of [[vx - 1, vz - 1], [vx, vz - 1], [vx, vz], [vx - 1, vz]]) {
        if (x < 0 || y < 0 || x >= W || y >= H || !land(y * W + x)) continue;
        sum += thick(y * W + x);
        n++;
        arch ||= !!map.arch?.[y * W + x];
      }
      const t = n ? sum / n : full;
      // Broken rock under the islands: deeper and shallower by turns; an arch's vault stays a clean curve.
      out[vz * (W + 1) + vx] = arch || !B.space ? t : t * (0.55 + noise(vx, vz, 2.5, 53) * 0.9);
    }
  }
  return out;
}
const underAt = (vx: number, vz: number) => under![vz * (leanMap.width + 1) + vx];

/** A tile's level as drawn: a natural chasm counts as its floor, far below, so its rim and walls lean like a cliff's. */
function drawnLevel(map: GameMap, x: number, y: number): number {
  return B.style !== 'city' && pitAt(map, y * map.width + x) ? -depthOf(map) : tileAt(map, x, y)!.level;
}

/**
 * How far a cliff-top corner moves (outwards mostly, along the downhill direction): the ground's rim and the
 * cliff's top use the same shift, so they still meet. Zero at the map's edge.
 */
/**
 * The sanctuary's basins are built tanks (the user, 07/12: « des murets, pas des falaises »): a corner touching one keeps
 * its place and its height, so their banks run straight and plumb along the tiles' edges, faced with masonry by
 * render/sanctuary.ts.
 */
function byBasin(vx: number, vz: number, m = leanMap): boolean {
  if (!B.sanctuary || !m.chasm) return false;
  const w = m.width;
  for (let y = vz - 1; y <= vz; y++) for (let x = vx - 1; x <= vx; x++) if (x >= 0 && y >= 0 && x < w && y < m.height && m.chasm[y * w + x]) return true;
  return false;
}

function rimShift(vx: number, vz: number): Vector2 {
  if (B.style === 'city' || byBasin(vx, vz) || !Number.isInteger(vx) || !Number.isInteger(vz) || vx <= 0 || vz <= 0 || vx >= leanMap.width || vz >= leanMap.height) return new Vector2();
  const key = vz * (leanMap.width + 1) + vx;
  let s = rimCache.get(key);
  // Over space the coast is broken rock: bays bitten in and spurs pushed out, at two scales.
  const jag = B.space ? (rawNoise((vx - noiseOff) * 1.9, (vz - noiseOff) * 1.9, 1, 47) - 0.5) * 1.1 + (rawNoise((vx - noiseOff) * 0.7, (vz - noiseOff) * 0.7, 1, 59) - 0.5) * 0.9 : (rawNoise((vx - noiseOff) * 1.9, (vz - noiseOff) * 1.9, 1, 47) - 0.5) * (B.mixed ? 0.75 : B.wall ? 0.5 : 0.3); // the violet gardens' edges meander more
  if (!s) rimCache.set(key, (s = smoothRim(vx, vz).add(downhill(vx, vz, new Vector2()).multiplyScalar(jag))));
  return s;
}
const rimCache = new Map<number, Vector2>();
const NO_NOTCH = new Vector2();
/**
 * The upper cliffs' crest broken (brokenCrest): which way a corner of it gives, none by a ramp, by ground torn open or
 * where three levels meet. The ground's points and the wall's top between two corners take `notch` along the blend of the two.
 */
function notchDir(vx: number, vz: number): Vector2 {
  const m = leanMap;
  if (!brokenCrest() || !Number.isInteger(vx) || !Number.isInteger(vz) || vx <= 0 || vz <= 0 || vx >= m.width || vz >= m.height) return NO_NOTCH;
  const key = vz * (m.width + 1) + vx;
  let d = notchCache.get(key);
  if (!d) {
    const torn = tornGround(m);
    const kept = topLevel(vx, vz) < 2 || threeLevels(new Vector2(vx, vz)) || [[1, 1], [0, 1], [1, 0], [0, 0]].some(([x, y]) => m.ramp[(vz - y) * m.width + vx - x] || torn?.has(vx - x, vz - y));
    notchCache.set(key, (d = kept ? NO_NOTCH : downhill(vx, vz, new Vector2())));
  }
  return d;
}
const notchCache = new Map<number, Vector2>();
/** How far out (in, below 0) the broken crest stands at a place, in tiles: broad spurs and coves, a few blocks on them. */
function notch(x: number, z: number): number {
  const block = smooth01((noise(x + 3.7, z + 9.1, 1.1, 101) - 0.36) / 0.28) - 0.55;
  const spur = smooth01((noise(x + 3.7, z + 9.1, 2.3, 101) - 0.34) / 0.3) - 0.5;
  return spur * 0.8 + block * 0.12;
}
/** The light painted on the broken crest at a place: its bays in shade, its blocks' edges paler. The ground takes it by its points, the wall by `notchTexture`. */
const bayShade = (far: number): number => 1 - 0.34 * smooth01((-far - 0.03) / 0.27) + 0.13 * smooth01((far - 0.05) / 0.2);
/**
 * The same for the wall's shader, four texels to a tile: red `notch`, 0.5 on the crest's own line; green and blue which way the
 * wall faces there (x, z), alpha 1 by one two levels high, evened out along it: its picture laid by each face's own way was cut off at a tile's corner.
 */
function notchTexture(map: GameMap): DataTexture {
  const near = lipNear(map), [w, h] = [map.width * 4, map.height * 4];
  const data = new Uint8Array(w * h * 4).fill(128);
  for (let i = 0; i < w * h; i++) {
    data[i * 4 + 3] = 0;
    const [x, z] = [((i % w) + 0.5) / 4, (Math.floor(i / w) + 0.5) / 4];
    const [cx, cz] = [Math.round(x), Math.round(z)];
    // (a wall reaches a tile out of its crest, where nothing is near the top)
    if (![0, 1, -1].some((v) => [0, 1, -1].some((u) => near[(cz + v) * (map.width + 1) + cx + u]))) continue;
    data[i * 4] = Math.min(255, Math.max(0, Math.round((notch(x, z) + 0.5) * 255)));
    const way = new Vector2();
    let twice = false; // by a wall two levels high
    let from = 9; // the nearest corner of such a crest: past it, less and less, the lower cliffs as they were
    for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) {
      const down = topLevel(cx + u, cz + v) >= 2 ? downhill(cx + u, cz + v, NO_NOTCH) : NO_NOTCH;
      if (!down.lengthSq()) continue;
      const far = Math.hypot(cx + u - x, cz + v - z);
      if (far < from) twice = [[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([i, j]) => tileAt(map, cx + u + i, cz + v + j)?.level === 0);
      from = Math.min(from, far);
      way.addScaledVector(down, Math.max(0, 1 - far / 1.6) ** 2);
    }
    if (twice) data[i * 4 + 3] = 255;
    if (way.lengthSq() > 1e-4) way.setLength(1 - smooth01((from - 1) / 0.4));
    data[i * 4 + 1] = Math.round((way.x + 1) * 127.5);
    data[i * 4 + 2] = Math.round((way.y + 1) * 127.5);
  }
  const t = new DataTexture(data, w, h);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}
/**
 * How thin the sand lies over a sandstone lip at a grid corner, 0 to 1 (2: none): a chasm's edge must show where the ground stops,
 * and two plateaus face to face across a gap of a tile or two must not read as one slope of sand.
 */
function thinLip(c: Vector2): number {
  if (!Number.isInteger(c.x) || !Number.isInteger(c.y)) return 0;
  const m = leanMap;
  const key = c.y * (m.width + 1) + c.x;
  const known = thinCache.get(key);
  if (known !== undefined) return known;
  const lv = (x: number, y: number) => (tileAt(m, x, y) ? drawnLevel(m, x, y) : -Infinity);
  const top = topLevel(c.x, c.y);
  const down = downhill(c.x, c.y, new Vector2());
  // Two plateaus touching by this very corner: no way downhill from it, bare rock.
  let thin = down.lengthSq() < 0.01 && [[0, 0], [1, 0], [0, 1], [1, 1]].some(([x, y]) => lv(c.x - x, c.y - y) < top) ? 2 : 0;
  for (let y = c.y - 3; y < c.y + 3; y++) {
    for (let x = c.x - 3; x < c.x + 3; x++) {
      const d = new Vector2(x + 0.5 - c.x, y + 0.5 - c.y);
      const far = d.length();
      if (far < 1) {
        if (tileAt(m, x, y) && pitAt(m, y * m.width + x)) thin = 1;
      } else if (lv(x, y) >= top && d.dot(down) > 0.3 * far && lv(Math.floor(c.x + d.x * 0.3), Math.floor(c.y + d.y * 0.3)) < top) thin = Math.max(thin, 1 - smooth01((far - 1.6) / 1.4));
    }
  }
  thinCache.set(key, thin);
  return thin;
}
const thinCache = new Map<number, number>();
/** Where a corner of the rim is drawn: moved (rimShift) and worn down (rimDrop). */
function lipAt(vx: number, vz: number): [number, number, number] {
  const s = rimShift(vx, vz);
  return [vx + s.x, topLevel(vx, vz) * LEVEL_HEIGHT - rimDrop(vx, vz), vz + s.y];
}

/**
 * How far a cliff-top corner sinks, in places: the plateau's ground slopes gently down into the wall there, so
 * the lip looks worn round instead of cut. Same rules as rimShift (none in the city, at the map's edge, by ramps).
 */
function rimDrop(vx: number, vz: number, m = leanMap): number {
  if (B.style === 'city' || vx <= 0 || vz <= 0 || vx >= m.width || vz >= m.height || byBasin(vx, vz, m)) return 0;
  for (let y = vz - 1; y <= vz; y++) for (let x = vx - 1; x <= vx; x++) if (m.ramp[y * m.width + x]) return 0;
  const by = B.sanctuary && !noiseOff ? innerOf(m)?.by ?? 0 : 0; // (asked of a map with its border, not while it is drawn)
  const n = noise(vx - by, vz - by, 4, 71);
  // Volcano: worn all along the edge by a broad noise, sharp in places, rounder elsewhere (see Biome.cliff).
  const t = B.cliff ? Math.min(1, Math.max(0, (noise(vx, vz, 5, 89) - 0.55) / 0.25)) : Math.min(1, Math.max(0, (n - 0.42) / 0.25));
  if (B.mixed) return 0.42 + t * 0.1; // the violet gardens: worn round all along, as on the mock-ups
  return t * t * (3 - 2 * t) * (B.cliff ? LIP : 0.24);
}

/** How far the beds of a wall in ledges (Biome.wall) rise and dip along it: the same in its picture (pictureWalls), so the snow drawn on them lies on the ledges. */
const bedDip = (x: number, z: number) => 0.1 * Math.sin(x * 0.9 + z * 0.5) + 0.07 * Math.sin(z * 1.3 - x * 0.7 + 1);
const BED_DIP = '(0.1 * sin(vWall.x * 0.9 + vWall.z * 0.5) + 0.07 * sin(vWall.z * 1.3 - vWall.x * 0.7 + 1.0))';
/**
 * A wall broken into beds and blocks (Biome.wall ledges): how far out it stands at a point, by its place only, so faces sharing
 * a point agree. Each bed stands out past the one over it, its blocks (some 0.7 long) in and out with clean breaks between.
 */
function bedOut(x: number, y: number, z: number, top: number, ledges: number[]): number {
  const two = 2 * LEVEL_HEIGHT;
  const h = y - bedDip(x, z);
  let [out, bed] = [0, 0];
  for (let k = Math.floor(h / two); k <= Math.floor(top / two); k++)
    for (const l of ledges) {
      const at = k * two + l;
      if (at > top - 0.12) continue;
      out += 0.12 * smooth01((at + 0.05 - h) / 0.1);
      if (h < at) bed++;
    }
  const block = rawNoise(Math.floor((x - noiseOff) * 1.15 + (z - noiseOff) * 0.75 + bed * 0.37), Math.floor((z - noiseOff) * 1.15 - (x - noiseOff) * 0.75 + bed * 0.61), 1, 61 + bed);
  return out + (block - 0.5) * 0.3 * Math.min(1, (top - y) / 0.15);
}

/** Whether three levels or more meet at a tile corner. */
const threeLevels = (c: Vector2) => new Set([[1, 1], [0, 1], [1, 0], [0, 0]].filter(([x, y]) => tileAt(leanMap, c.x - x, c.y - y)).map(([x, y]) => drawnLevel(leanMap, c.x - x, c.y - y))).size > 2;

/** As threeLevels, the low half of a tile cut by a diagonal cliff counted too: a chasm at its foot makes three. */
const partedWalls = (c: Vector2) => threeLevels(c) || [[1, 1], [0, 1], [1, 0], [0, 0]].some(([x, y]) => {
  const cut = tileAt(leanMap, c.x - x, c.y - y) ? cutCorner(leanMap, c.x - x, c.y - y) : -1;
  if (cut < 0) return false;
  if (B.chasm.land) return true;
  const low = cutLevel(leanMap, c.x - x, c.y - y, cut);
  return [[1, 1], [0, 1], [1, 0], [0, 0]].some(([u, v]) => tileAt(leanMap, c.x - u, c.y - v) && ![low, drawnLevel(leanMap, c.x - x, c.y - y)].includes(drawnLevel(leanMap, c.x - u, c.y - v)));
});

/** Blur radius of the plateau outline, in tiles: staircases become slopes, square corners round off. */
const RIM_SIGMA = 1;
/**
 * Where a cliff-top corner moves so the plateau's outline follows a blurred copy of the tile grid (its 0.5 contour,
 * one Newton step), instead of the tiles' square steps. Zero next to ramps and cut tiles, which keep their shape.
 */
function smoothRim(vx: number, vz: number): Vector2 {
  const m = leanMap;
  const cx = (x: number) => Math.min(m.width - 1, Math.max(0, x));
  const cy = (y: number) => Math.min(m.height - 1, Math.max(0, y));
  for (let y = vz - 1; y <= vz; y++) for (let x = vx - 1; x <= vx; x++) if (m.ramp[cy(y) * m.width + cx(x)]) return new Vector2();
  const top = Math.max(...[[vx - 1, vz - 1], [vx, vz - 1], [vx, vz], [vx - 1, vz]].map(([x, y]) => drawnLevel(m, cx(x), cy(y))));
  let sw = 0;
  let sh = 0;
  const pts: [number, number, number, number][] = [];
  for (let y = vz - 3; y < vz + 3; y++) {
    for (let x = vx - 3; x < vx + 3; x++) {
      const dx = x + 0.5 - vx;
      const dz = y + 0.5 - vz;
      const w = Math.exp(-(dx * dx + dz * dz) / (2 * RIM_SIGMA * RIM_SIGMA));
      // A tile cut by a diagonal cliff is half plateau.
      const h = drawnLevel(m, cx(x), cy(y)) < top ? 0 : cutCorner(m, cx(x), cy(y)) >= 0 ? 0.5 : 1;
      sw += w;
      sh += w * h;
      pts.push([dx, dz, w, h]);
    }
  }
  const f = sh / sw;
  const g = new Vector2();
  for (const [dx, dz, w, h] of pts) g.add(new Vector2(dx, dz).multiplyScalar((w * (h - f)) / sw));
  if (g.lengthSq() < 1e-6) return new Vector2();
  const step = g.multiplyScalar((0.5 - f) / g.lengthSq());
  return step.clampLength(0, 0.48);
}

/** Highest drawn level among the four tiles around a grid vertex. */
function topLevel(vx: number, vz: number): number {
  const m = leanMap;
  const lv = (x: number, y: number) => drawnLevel(m, Math.min(m.width - 1, Math.max(0, x)), Math.min(m.height - 1, Math.max(0, y)));
  return Math.max(lv(vx - 1, vz - 1), lv(vx, vz - 1), lv(vx, vz), lv(vx - 1, vz));
}

/** Downhill direction at a grid vertex, from the levels of the four tiles around it: where cliffs lean. */
function downhill(vx: number, vz: number, fallback: Vector2): Vector2 {
  const m = leanMap;
  const lv = (x: number, y: number) => drawnLevel(m, Math.min(m.width - 1, Math.max(0, x)), Math.min(m.height - 1, Math.max(0, y)));
  const tiles: [number, number][] = [[vx - 1, vz - 1], [vx, vz - 1], [vx, vz], [vx - 1, vz]];
  // Under a bridge over land the banks' walls show: they lean out there too, or two of them parted at a corner.
  const at = (x: number, y: number) => lv(x, y) - (B.chasm.land && m.arch?.[y * m.width + x] ? 0.5 : 0);
  const top = Math.max(...tiles.map(([x, y]) => at(x, y)));
  const d = new Vector2();
  for (const [x, y] of tiles) d.add(new Vector2(x + 0.5 - vx, y + 0.5 - vz).multiplyScalar(top - at(x, y)));
  return d.lengthSq() > 1e-6 ? d.normalize() : fallback;
}

/** Whether a diagonal cliff (a cut tile) touches this grid corner. */
function byCut(c: Vector2): boolean {
  if (!Number.isInteger(c.x) || !Number.isInteger(c.y)) return true; // a diagonal wall's own middle points
  for (let y = c.y - 1; y <= c.y; y++) for (let x = c.x - 1; x <= c.x; x++) if (tileAt(leanMap, x, y) && cutCorner(leanMap, x, y) >= 0) return true;
  return false;
}

/**
 * A rocky cliff face from top edge p0→p1 (heights t0, t1) down to b0, b1, leaning out along `out`. `strip`: its foot
 * fills the band no unit walks at a cliff's base (CLIFF_FOOT, see Grid.keepOff) and never reaches past it; a diagonal
 * cliff has no such band and keeps its plain lean.
 * Shared end points lean along the terrain's downhill direction, so neighbouring faces always meet.
 */
function cliffWall(w: Builder, p0: Vector2, p1: Vector2, t0: number, t1: number, b0: number, b1: number, out: Vector2, strip = true, plumb = false, jag = false, sided = false): void {
  // The top follows the ground's rim, pushed in and out like the plateau's edge (see rimShift).
  const [c0, c1] = [p0, p1];
  const s0 = rimShift(p0.x, p0.y);
  const s1 = rimShift(p1.x, p1.y);
  // A worn lip (see rimDrop) only where this wall starts from the highest ground at that corner, as the ground does.
  const drop = (c: Vector2, t: number) => (Number.isInteger(c.x) && Number.isInteger(c.y) && t >= topLevel(c.x, c.y) * LEVEL_HEIGHT - 0.01 ? rimDrop(c.x, c.y) : 0);
  const bySlope = !!rampFloorOf(B.id)?.sides && Math.abs(t0 - t1) > 0.1; // a ramp's side, before the lip's own drop
  const give = (c: Vector2, t: number) => (t >= 2 * LEVEL_HEIGHT - 0.01 ? notchDir(c.x, c.y) : NO_NOTCH);
  const [g0, g1] = [give(c0, t0), give(c1, t1)];
  t0 -= drop(p0, t0);
  t1 -= drop(p1, t1);
  const breaks = brokenCrest() && Math.max(t0, t1) > 1.5 * LEVEL_HEIGHT;
  const grid: Vector3[][] = [];
  const cols: Color[][] = [];
  const fuses: number[][] = [];
  const pics: number[][][] = [];
  const axes: Vector2[] = [];
  // Natural rock walls: the top and the foot take the ground's own picture and colour (fusedWalls), no seam between.
  const fused = !B.mixed && !B.cliff && !B.style && !B.sanctuary && (!B.space || !!B.wall) && !plumb;
  const soft = !!B.mixed || (!!B.wall && !B.wall.facets && !plumb); // a worn, rounded edge
  // A bay one tile wide that opens away from the camera (it looks from +x +z): its walls all sand (over 1: no rock
  // shows), the rock there was a dark gash in the plateau's edge. Not one open to the camera: it would read as a ramp;
  // nor between two diagonal cliffs, the gap between two plateaus.
  const low = [Math.floor((p0.x + p1.x) / 2 + out.x * 0.5), Math.floor((p0.y + p1.y) / 2 + out.y * 0.5)];
  const high = (x: number, y: number) => !!tileAt(leanMap, x, y) && drawnLevel(leanMap, x, y) * LEVEL_HEIGHT > Math.min(b0, b1) + 0.01;
  const bay = soft && !!B.wall && strip && high(low[0] + 1, low[1]) && high(low[0], low[1] + 1) && high(low[0] - 1, low[1]) !== high(low[0], low[1] - 1) && !(high(low[0] - 1, low[1]) ? [[-1, 0], [1, 0]] : [[0, -1], [0, 1]]).some(([x, y]) => cutCorner(leanMap, low[0] + x, low[1] + y) >= 0);
  const sandy = soft && !!B.wall;
  const [thin0, thin1] = sandy ? [thinLip(c0), thinLip(c1)] : [0, 0];
  const ledges = soft ? B.wall?.ledges : undefined;
  const worn = ledges ? 1.15 : 2.2; // how the rows gather under a rounded edge; a wall in ledges needs them all the way down
  const rows = wallRows || (soft || (B.space && B.wall) ? 12 : WALL_ROWS); // a rounded edge needs more of them, an asteroid's flank is four levels high
  // A bottomless chasm's wall (StarCraft II, the user 19/12: not one even sheet down): its first level as any wall's,
  // then rows every 0.2 down the rest, stepped in strata with ledges, buttresses and hollows, each band its own shade.
  const deep = !!voidOf(leanMap) && Math.min(b0, b1) < (B.chasm.land ? -1.5 : -0.5) * LEVEL_HEIGHT;
  const head = LEVEL_HEIGHT;
  // By levels only (not the worn lip's drop), so two walls meeting at a corner have the same rows: no slit between.
  // (Every 0.4 at the basse level: half the rows.)
  // A natural bridge's flank, deeper than the chasm's walls: their rows down to the chasm walls' foot, then its own
  // below it, so at an abutment the two walls' rows lie at the same heights.
  const floorAt = -depthOf(leanMap) * LEVEL_HEIGHT;
  const refMin = deep ? Math.max(Math.min(b0, b1), floorAt) : Math.min(b0, b1);
  const spacing = isLite() ? 0.4 : 0.2;
  const upper = deep ? Math.max(1, Math.round((Math.round(Math.max(t0, t1) / LEVEL_HEIGHT) * LEVEL_HEIGHT - refMin - head) / spacing)) : 0;
  const lower = deep && Math.min(b0, b1) < refMin ? Math.ceil((refMin - Math.min(b0, b1)) / spacing) : 0;
  const more = upper + lower;
  // Each end leans along its grid corner's downhill direction; the columns between turn from one to the other, so a
  // wall along a staircase of tiles leans as one slope instead of a saw's teeth (StarCraft II: no ruled lines).
  const endDir = (c: Vector2) => (Number.isInteger(c.x) && Number.isInteger(c.y) ? downhill(c.x, c.y, out) : out);
  const [d0, d1] = B.style === 'city' || plumb ? [out, out] : [endDir(c0), endDir(c1)];
  for (let i = 0; i <= wallSegs; i++) {
    const t = i / wallSegs;
    const ends = i === 0 || i === wallSegs;
    const sh = s0.clone().lerp(s1, t);
    // Moved across its edge as the ground on both sides is (edgeJag), the whole column.
    const [gx, gz] = [c0.x + (c1.x - c0.x) * t, c0.y + (c1.y - c0.y) * t];
    const [j, crest] = !jag ? [0, 0] : sided ? sideShape(gx, gz, t, (t0 - b0 + (t1 - b1 - t0 + b0) * t) / LEVEL_HEIGHT) : [edgeJag(gx, gz, t), 0];
    if (g0.lengthSq() + g1.lengthSq() > 0) sh.add(g0.clone().lerp(g1, t).multiplyScalar(notch(gx, gz))); // the broken crest, its foot as it was
    const px = c0.x + (c1.x - c0.x) * t + sh.x + Math.abs(out.x) * j;
    const pz = c0.y + (c1.y - c0.y) * t + sh.y + Math.abs(out.y) * j;
    const top = t0 + (t1 - t0) * t + crest;
    const bottom = b0 + (b1 - b0) * t - 0.08;
    // Shared end points lean along the downhill direction of their (unshifted) grid corner.
    const corner = i === 0 ? c0 : c1;
    const turned = d0.clone().lerp(d1, t);
    const dir = ends ? (Number.isInteger(corner.x) && Number.isInteger(corner.y) ? downhill(corner.x, corner.y, out) : out) : turned.lengthSq() > 0.04 ? turned.normalize() : out;
    const row: Vector3[] = [];
    const crow: Color[] = [];
    const frow: number[] = [];
    // The city's walls are built: straight and plumb, no rock noise.
    const built = B.style === 'city' || plumb ? 0 : 1;
    // The violet gardens' walls: a smooth face, as on the mock-ups, though they meander as much as any.
    const rough = B.mixed ? 0.35 * built : built;
    // How far out the wall reaches at height s, past the blocked tile's edge (its own lean and its rim's shift).
    const reach = (s: number, y: number): [number, number, number] => {
      // Position-only noise: two faces sharing a point displace it the same way.
      let n = (rawNoise((px - noiseOff) * 2.3 + y * 1.1, (pz - noiseOff) * 2.3 - y * 1.1, 1, 13) - 0.5 + (rawNoise((px - noiseOff) * 5 + y * 3, (pz - noiseOff) * 5 - y * 3, 1, 29) - 0.5) * 0.6) * rough * (deep && B.mixed && y < top - head ? 2.2 : 1) * (B.wall && soft ? 0.8 * Math.min(1, (top - y) / 0.4) : 1); // the gardens' smooth walls rougher down a chasm (others: rough enough, spikes past that)
      // An asteroid's flank: large broken faces and hollows, no splinters.
      if (B.space && B.wall) n = ((rawNoise((px - noiseOff) * 0.9 + y * 0.7, (pz - noiseOff) * 0.9 - y * 0.7, 1, 13) - 0.5) * 1.7 + (rawNoise((px - noiseOff) * 1.9 - y * 1.3, (pz - noiseOff) * 1.9 + y * 1.3, 1, 29) - 0.5) * 0.7) * Math.min(1, (top - y) / 0.6);
      // Broad bulges and hollows along the cliff, so its foot meanders instead of following the tile edge.
      const bulge = Math.max(-0.12, (rawNoise((px - noiseOff) * 0.55, (pz - noiseOff) * 0.55, 1, 41) - 0.4) * 1.5 + (rawNoise((px - noiseOff) * 1.7, (pz - noiseOff) * 1.7, 1, 43) - 0.5) * 0.4) * built;
      // Over space the rock narrows downwards (an asteroid's underside, an arch's vault), in proportion to its thickness.
      const flare = B.space ? -0.1 * (top - bottom) * Math.pow(s, 1.6) : built ? SLANT * Math.pow(s, 0.8) : 0.04 * s;
      const lean = s === 0 ? 0 : flare + n * 0.6 + bulge * Math.pow(s, 0.6);
      // A rim pulled in (rounded corner) slopes back out to the foot, so the foot still meets the lower ground.
      return [lean + Math.max(0, -sh.dot(dir)) * s, n, sh.dot(dir)];
    };
    // Rock walls: the foot ends inside the band no unit walks. Short of this column's share of it (70 to 100 %, by
    // broad noise), the base flares out to it, as scree does; past the band, the wall is eased back into it.
    const rock = strip && built && !B.space;
    // A natural bridge's flank, deeper than the chasm's walls (Les Ponts): shaped as they are down to their foot, by the
    // same depth, so where it meets one at an abutment the two columns lie on each other (Codex 22/12: 0.10 apart).
    const ref = deep ? Math.max(bottom, floorAt - 0.08) : bottom;
    const [footBack, , rim] = reach(1, ref);
    const footOver = rim + footBack;
    const want = CLIFF_FOOT * (0.7 + 0.3 * rawNoise((px - noiseOff) * 0.9, (pz - noiseOff) * 0.9, 1, 53));
    // Only where the wall stands half a level high or more, growing to its full share at three quarters: the
    // simulation keeps no band along a lower one (a ramp's side near its top, see Grid.keepOff), units walk to its
    // edge. And none at an end shared with a diagonal cliff, which has no band either. Both by the column's own
    // height and place, so two faces sharing a corner still meet there.
    const tall = Math.min(1, Math.max(0, ((top - bottom) / LEVEL_HEIGHT - 0.5) * 4));
    const ease = (c: Vector2, d: number) => (byCut(c) ? Math.min(1, d * 2) : 1);
    const banded = ease(c0, t) * ease(c1, 1 - t) * tall;
    const scree = rock && footOver < want ? (want - footOver) * banded : 0;
    // Three levels at one corner: their walls start from different heights there and part, more so with ledges. Plain there.
    const beds = ledges ? (threeLevels(c0) ? Math.min(1, t * 2) : 1) * (threeLevels(c1) ? Math.min(1, (1 - t) * 2) : 1) : 0;
    const bedFoot = ledges ? bedOut(px, bottom, pz, top, ledges) : 0;
    const pictured = deep ? w.crags?.column(px, pz) : null;
    const glow = B.ground === 'etrange' && Math.min(b0, b1) < 0 ? lowLight(leanMap, px + out.x * 0.5, pz + out.y * 0.5) : 0;
    // A bridge's flank: only by the rim it springs from.
    if (pictured && w.shakes) pictured.share *= 1 - smooth01((pictured.away - 0.6) / 1.6);
    for (let j = 0; j <= rows + more; j++) {
      // sl: down the wall's head (all of it, but on a chasm's deep wall); s: down the whole wall.
      const sl = Math.min(1, j / rows);
      // The violet gardens: the wall leaves its top slowly, so the edge is worn round, as on the mock-ups.
      const y = deep ? (j <= rows ? top - head * (soft ? Math.pow(sl, worn) : sl) : j - rows <= upper ? top - head - ((top - head - ref) * (j - rows)) / upper : ref - ((ref - bottom) * (j - rows - upper)) / lower) : top + (bottom - top) * (soft ? Math.pow(sl, worn) : sl);
      // A bridge's flanks stop short (the rock under it is its wing, render/bridgewing.ts): the rows past that depth
      // lie on the last one, drawn as nothing; above it the rows are the chasm walls' own, so they meet at the abutments.
      if (w.short !== undefined && j > 0 && y < top - w.short) {
        row.push(row[j - 1].clone());
        crow.push(crow[j - 1]);
        if (frow.length) frow.push(frow[j - 1]);
        continue;
      }
      const s = deep ? Math.min(1, (top - y) / (top - ref)) : sl;
      const [reached, n] = reach(s, y);
      const m = (rawNoise((px - noiseOff) * 1.3 - y, (pz - noiseOff) * 1.3 + y, 1, 17) - 0.5) * built;
      // A deep wall's rows lie close (0.2): its bumps up and down kept under their spacing, or rows cross and fold the
      // face open (dark slits, 19/12).
      // None from the row a deep wall shares with the others at the chasm's floor down (a flank's own rows below it):
      // that row at one fixed height on both, the rows under it never folding back up (Codex 22/12, 0.021 and 0.024).
      const lift = j === 0 || j === rows + more || (deep && j >= rows + upper) || ledges ? 0 : m * (deep ? Math.min(0.4, 0.35 * (j <= rows ? head / rows : 0.2)) : B.wall && soft ? Math.min(0.4, 0.2 * (top - y)) : 0.4); // (a worn edge's first rows lie close)
      // The scree spreads low on the wall (the base flares, the top keeps its line).
      let back = reached + scree * Math.pow(s, 2.2);
      // Where no band holds its foot (a diagonal cliff, and the ends shared with one), its beds lean back by as much as they
      // stand out, or a high wall's swallowed the units standing along it.
      // None down a bottomless chasm: bed after bed, they stood out past its rim in a bright fringe.
      // (Going on from the low land's cliffs, their beds down to that land.)
      const bedded = !deep ? 1 : B.chasm.land ? 1 - Math.min(1, Math.max(0, (top - head - y) / 0.6)) : 0;
      if (ledges && j && bedded) back += bedded * (bedOut(px, y, pz, top, ledges) - bedFoot * s * (rock ? 1 - banded : 1)) * tall * beds;
      if (rock && rim + back > 0) {
        // Never past the strip: what reaches over the low tile is eased under it (a soft limit, the bulges stay).
        const most = Math.max(CLIFF_FOOT, rim * (1 - s) + CLIFF_FOOT * s);
        const over = rim + back;
        const knee = most * 0.6; // as it is up to there, then easing towards the limit
        // None on the top row, which hangs from the plateau's edge (the ground's own points, see rimShift): it grows
        // down the wall's upper third (Codex, 2026-11-26: where the edge is pushed well out, the wall parted from it).
        if (over > knee) back += (knee + (most - knee) * (1 - Math.exp(-(over - knee) / (most - knee))) - over) * banded * Math.min(1, s * 3);
      }
      // ... and bulges out under it before falling away: a rounded shoulder, back to the wall's own line at the foot.
      if (soft) back += (ledges ? 0.16 : 0.32) * Math.sqrt(sl) * (1 - sl);
      // A chasm's deep wall: bands 0.9 high, wandering, each swelling out to a rounded ledge (four rows or more to a band,
      // so no saw's teeth), and broad buttresses.
      const d = deep ? Math.min(1, Math.max(0, (top - head - y) / 0.6)) : 0;
      const k = y / 0.9 + (rawNoise((px - noiseOff) * 0.3, (pz - noiseOff) * 0.3, 1, 91) - 0.5) * 1.6;
      const f = k - Math.floor(k);
      if (d) back += (Math.pow(Math.sin(Math.PI * f), 2) - 0.5) * 0.22 * d + (rawNoise((px - noiseOff) * 0.45 + y * 0.08, (pz - noiseOff) * 0.45 - y * 0.08, 1, 93) - 0.5) * 0.5 * d;
      // Its top pulled back and raised a hair over the ground's edge, so no crack opens along it (sand on sand, lit alike).
      const tuck = j !== 0 ? 0 : B.mixed ? 0.04 : bySlope ? 0.04 * Math.min(1, 4 * Math.min(t, 1 - t)) : 0; // (a ramp's sides: a dotted black line there)
      // Sunk under a deck: its top alone, eased back over 0.6, so lower down its rows still meet the rim's.
      // Under the cliffs' picture, an even face: its relief is drawn, a second one only blotted it.
      const even = pictured ? pictured.share * smooth01((top - y - 0.1) / 0.8) : 0;
      back += (0.12 - back) * even;
      const low = w.sunk * Math.max(0, 1 - (top - y) / 0.6);
      row.push(new Vector3(px + dir.x * (back - tuck), y + lift * (1 - even) + tuck * 0.5 - low, pz + dir.y * (back - tuck)));
      const c = B.wall ? B.wall.top.clone().lerp(B.wall.foot, Math.pow(s, B.wall.facets ? 0.8 : 1.3)) : B.cliff ? B.cliff.top.clone().lerp(B.cliff.foot, Math.pow(s, 0.7)) : B.rock.clone().lerp(B.rockDark, s * 0.7);
      // The violet gardens: the sand drifts over the worn edge, the rock showing below it. Told the shader by a lower
      // blue (render/mixedground.ts layeredWalls), the grey itself unchanged.
      if (B.mixed) {
        // The rock showing below: a ramp's sides border it (mock-up 1). None where a bridge's rock covers the rim: the
        // sand stopped dead at its flank, which has none (Discord 22/12: the shapes' polygons showed).
        const drift = (1 - Math.min(1, sl / 0.4)) * (1 - smooth01(rootsAt(px, pz) / 0.8));
        // Where it is sand, the ground's own grey and none of the rock's mottling, so its edge does not show.
        const lit = LEVEL_LIGHT[Math.max(0, Math.min(3, Math.round(top / LEVEL_HEIGHT)))]; // as the ground it runs on from
        c.lerp(B.sand, drift).multiplyScalar((1 + (n + m - 0.43) * 0.35 * (1 - drift)) * (1 + (lit - 1) * drift));
        c.b *= 1 - 0.5 * drift;
      } else c.multiplyScalar(0.85 + (n + m) * 0.35);
      if (deep && B.wall?.deep && !B.chasm.land) c.lerp(c.clone().multiply(B.wall.deep), smooth01((top - y) / 0.8));
      if (d) c.multiplyScalar(1 + (rawNoise(Math.floor(k) * 3.1 + (px - noiseOff) * 0.05, (pz - noiseOff) * 0.05, 1, 95) - 0.5) * 0.45 * d); // each band its own shade
      // The lava's glow licks the foot, more in places (above 1: it shows in the wall's own shadow).
      const ember = B.cliff?.ember ?? B.wall?.ember;
      if (ember && rock) {
        const k = Math.pow(s, 3) * EMBER * (0.35 + 0.65 * rawNoise((px - noiseOff) * 0.7, (pz - noiseOff) * 0.7, 1, 59)) * (breaks ? banded : tall); // (a diagonal wall has none: it stopped dead beside one)
        c.setRGB(c.r + ember.r * k, c.g + ember.g * k, c.b + ember.b * k);
      }
      if (fused) {
        // A little of the wall's top row and its last fifth take the ground's look, colour lerped to the ground's there.
        const lv = (h: number) => Math.max(0, Math.min(2, Math.round(h / LEVEL_HEIGHT)));
        // Their own picture: the ground reaches further, by heights, broken up along the wall (pictureWalls).
        const down = (top - y) / (top - bottom);
        // (None at an end shared with a diagonal cliff, whose foot has none: the drift stopped there in a square.
        // Faceted: a thin line of it, and none down a chasm: higher up it lay in grey plates with ruled edges.)
        // How far down the sand comes: a third of the wall, a thin lip where the edge must show (thinLip).
        const over = sandy ? 0.26 - 0.15 * (thin0 + (thin1 - thin0) * t) : 0.32;
        const past = (deep && sandy) || B.space ? (top - y) / LEVEL_HEIGHT : down;
        const f = bay ? 1.6 : B.wall ? (past < over ? 1 - past / over : rock && !deep && !(B.wall.facets && bottom < -0.1) ? -Math.max(0, (B.wall.facets ? (down - 0.86) / 0.22 : (down - 0.68) / 0.4) * ease(c0, t) * ease(c1, 1 - t)) : 0) : Math.max(Math.min(1, 1 - sl / 0.25), rock && !deep ? Math.min(1, (s - 0.75) / 0.25) : 0);
        const ground = s < 0.5 ? B.levels[lv(top)].clone().multiplyScalar(LEVEL_LIGHT[lv(top)] * 1.18) : B.levels[lv(bottom)].clone().multiplyScalar(LEVEL_LIGHT[lv(bottom)] * 0.7);
        if (!B.wall) c.lerp(ground, Math.max(0, f));
        if (B.chasm.land && bottom < -0.1) c.multiplyScalar(1 - 0.6 * smooth01(-y / LEVEL_HEIGHT)); // down into the shade of the low land
        if (B.chasm.land && Math.min(b0, b1) < 0) c.multiplyScalar(1 - 0.85 * bridgeShade(leanMap, px, pz)); // in a bridge's shade
        // ... whose streams light its cliffs' feet.
        if (glow) { const k = glow * (1 - smooth01((y + LEVEL_HEIGHT) / 1.1)); c.setRGB(c.r, c.g * (1 + 2.6 * k), c.b * (1 + 3 * k)); }
        if (!w.shakes) frow.push(B.chasm.land && w.sunk ? 0 : B.wall ? f : Math.max(0, f));
      }
      // A bridge's flank shakes with its top as Thor strikes, less and less down it (Codex 22/12: the joint opened);
      // none at the abutments, where it meets the rim's wall, which stays put (quakeFade, Codex 22/12: 144 points).
      // Over a wing, from its top down to its foot where the wing takes it (BRIDGE_JOINT_FUSE), whatever its own height
      // (Codex 22/12: its last row's height set it, 0.69 on 0.60, and the joint opened).
      if (w.shakes) frow.push(w.short !== undefined ? Math.max(BRIDGE_JOINT_FUSE, 1 - ((top - y) / 0.3) * (1 - BRIDGE_JOINT_FUSE)) : Math.min(1, Math.max(0, 1 - (top - y) / LEVEL_HEIGHT)));
      crow.push(c);
    }
    grid.push(row);
    axes.push(new Vector2(px, pz));
    cols.push(crow);
    fuses.push(frow);
    if (w.crags) pics.push(row.map((p) => (pictured ? w.crags!.at(pictured, p.x, p.y, p.z) : [0, 0, 0])));
  }
  lastCrest = grid.map((col) => col[0]);
  const facing = new Vector3(out.x, 0.4, out.y);
  // A deep wall's faces keep the grid's turn: its ledges' undersides would otherwise be turned round to face out, and
  // culled from above they left dark slits (19/12). Along × down, against the way the wall faces.
  // (Pictured walls too: a face turning at a corner was turned round in the same way, a slit in the cliff.)
  const wind = deep || (B.wall && !plumb) ? ((c1.y - c0.y) * out.x - (c1.x - c0.x) * out.y >= 0 ? 1 : -1) : undefined;
  for (let i = 0; i < wallSegs; i++) {
    for (let j = 0; j < rows + more; j++) {
      // A flank's rows below the chasm's floor where its own foot is no lower: no height, nothing to draw.
      if (grid[i][j].equals(grid[i][j + 1]) && grid[i + 1][j].equals(grid[i + 1][j + 1])) continue;
      w.quad([grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]], [cols[i][j], cols[i + 1][j], cols[i + 1][j + 1], cols[i][j + 1]], facing, true, fused || w.shakes ? [fuses[i][j], fuses[i + 1][j], fuses[i + 1][j + 1], fuses[i][j + 1]] : undefined, wind, w.crags ? [pics[i][j], pics[i + 1][j], pics[i + 1][j + 1], pics[i][j + 1]] : undefined);
    }
  }
  // Where walls of different heights meet, each leans by its own height and their ends part, the void showing between them
  // (dark slits): each end closed back to the corner's plumb line, which they share. Darker: a hollow, and so never welded
  // to the wall, whose normals stay as they are.
  if (B.style === 'city' || plumb || B.space || w.shakes) return;
  for (const [i, c, o] of [[0, c0, c1], [wallSegs, c1, c0]] as const) {
    if (!Number.isInteger(c.x) || !Number.isInteger(c.y) || !partedWalls(c)) continue;
    const away = new Vector3(c.x - o.x, 0, c.y - o.y);
    const back = grid[i].map((p) => new Vector3(axes[i].x, p.y, axes[i].y));
    const dark = cols[i].map((k) => k.clone().multiplyScalar(0.6));
    for (let j = 0; j < rows + more; j++)
      w.quad([grid[i][j], back[j], back[j + 1], grid[i][j + 1]], [dark[j], dark[j], dark[j + 1], dark[j + 1]], away, true, fused ? [fuses[i][j], fuses[i][j], fuses[i][j + 1], fuses[i][j + 1]] : undefined, undefined, w.crags ? [pics[i][j], pics[i][j], pics[i][j + 1], pics[i][j + 1]] : undefined);
  }
}

/**
 * Rock strata on a wall material, in places only: horizontal layers of light and dark rock about half a metre thick, wavy along the wall, with finer layers in them, as
 * the planet's own rock picture has (the volcano's walls wear the plateau's picture instead, see Biome.cliff).
 */
function strata(m: MeshStandardMaterial): void {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStrata;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStrata = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStrata;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec3 p = vStrata;
          float y = p.y + 0.12 * sin(p.x * 1.7 + p.z * 1.3) + 0.05 * sin(p.x * 4.1 - p.z * 3.7);
          // Layers of light and dark rock, each with finer beds in it.
          float layer = smoothstep(0.3, 0.7, 0.5 + 0.5 * sin(y * 14.0));
          float fine = 0.5 + 0.5 * sin(y * 47.0 + sin(p.x * 2.3 + p.z * 2.9) * 2.0);
          // Only in places: a broad mask along the walls (a few tiles), fading in and out, grain alone elsewhere.
          float zone = 0.5 + 0.25 * sin(p.x * 0.53 + p.z * 0.31 + 1.7) + 0.25 * sin(p.z * 0.61 - p.x * 0.27 + 4.2);
          float here = smoothstep(0.5, 0.72, zone);
          diffuseColor.rgb *= mix(1.0, mix(0.55, 1.3, layer) * (0.9 + 0.2 * fine), here);
        }`,
      );
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `strata${key()}`;
}

/**
 * The ramps' triangles given points of their own, their red three times their green (mixedground.ts draws the green alone):
 * after the welding and its normals, so the light runs over the ramp's rim as it did. On the other planets, told by `way` instead
 * (rampfloor.ts), their colours whole.
 */
function markWays(g: BufferGeometry, ways: [number, number][], red: boolean): void {
  const index = g.getIndex()!;
  const own = new Map<number, number>();
  const from: number[] = [];
  const count = g.getAttribute('position').count;
  const next = Uint32Array.from(index.array);
  for (const [a, b] of ways) for (let i = a; i < b; i++) {
    const v = index.getX(i);
    if (!own.has(v)) { own.set(v, count + from.length); from.push(v); }
    next[i] = own.get(v)!;
  }
  for (const [name, a] of Object.entries(g.attributes)) {
    const n = a.itemSize, old = a.array as Float32Array, all = new Float32Array(old.length + from.length * n);
    all.set(old);
    from.forEach((v, i) => { for (let k = 0; k < n; k++) { const mark = red && name === 'color' && k === 0; all[(count + i) * n + k] = old[v * n + (mark ? 1 : k)] * (mark ? 3 : 1); } });
    g.setAttribute(name, new Float32BufferAttribute(all, n));
  }
  if (!red) g.setAttribute('way', new Float32BufferAttribute(new Float32Array(count + from.length).fill(1, count), 1));
  g.setIndex(new Uint32BufferAttribute(next, 1));
}

/** Accumulates triangles with colours and world-mapped UVs. */
class Builder {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly uv: number[] = [];
  /** Per vertex, how much of the ground's look a wall takes (fusedWalls); empty when none. */
  private readonly fuse: number[] = [];
  private fused = false;
  /** Per vertex, where it lies in the cliffs' picture and how much it wears of it (render/crags.ts); none: 0. */
  private readonly pics: number[][] = [];
  get empty(): boolean {
    return !this.pos.length;
  }
  /** The ramps' triangles, from a point to another: told from the rest in `mesh` by their red (render/mixedground.ts). */
  readonly ways: [number, number][] = [];
  get points(): number {
    return this.pos.length / 3;
  }
  /** A natural bridge's flanks: `fuse` holds how much of Thor's quake (quakeLift) each point takes, 1 at the top. */
  shakes = false;
  /** A natural bridge's flanks: how far under the top they go (cliffWall), the rock below being its wing. */
  short?: number;
  /** A chasm's walls round the bridges: their picture (render/crags.ts), and whether any of these walls may wear it. */
  crags: Crags | null = null;
  pictured = false;
  /** How much lower a wall's top lies than the ground's edge (under a bridge's deck). */
  sunk = 0;
  private readonly a = new Vector3();
  private readonly b = new Vector3();

  /** `alongFace`: walls take u along the face (by the way it faces), not along x + z, which stands still on a diagonal. */
  constructor(private readonly alongFace = false) {}

  /** `wind`: keep the points' own turn (1) or reverse it (-1) instead of turning each triangle to face `facing`. */
  tri(p: Vector3[], c: Color[], facing: Vector3, wallUv = false, f?: number[], wind?: number, pic?: number[][]): void {
    this.a.subVectors(p[1], p[0]);
    this.b.subVectors(p[2], p[0]);
    const order = (wind ?? this.a.cross(this.b).dot(facing)) >= 0 ? [0, 1, 2] : [0, 2, 1];
    for (const i of order) {
      this.pos.push(p[i].x, p[i].y, p[i].z);
      this.col.push(c[i].r, c[i].g, c[i].b);
      this.fuse.push(f?.[i] ?? 0);
      this.fused ||= !!f;
      if (pic) this.pics[this.pos.length / 3 - 1] = pic[i];
      // Ground: planar mapping from above. Walls: along the face, and up it.
      // (A map drawn with its border, noiseOff: the pictures laid as on the map alone.)
      const [x, z] = [p[i].x - noiseOff, p[i].z - noiseOff];
      if (wallUv) this.uv.push((this.alongFace ? (Math.abs(facing.x) > Math.abs(facing.z) ? z : x) : x + z) / 3, p[i].y / 3);
      else this.uv.push(x / 5, z / 5);
    }
  }

  /** The last `n` points' picture moved, in tiles (a river's banks: laid from above alone, it would be drawn out down the slope). */
  slide(n: number, by: (x: number, z: number) => [number, number]): void {
    for (let i = this.pos.length / 3 - n; i < this.pos.length / 3; i++) { const [a, b] = by(this.pos[i * 3], this.pos[i * 3 + 2]); this.uv[i * 2] += a / 5; this.uv[i * 2 + 1] += b / 5; }
  }

  quad(p: Vector3[], c: Color[], facing: Vector3, wallUv = false, f?: number[], wind?: number, pic?: number[][]): void {
    this.tri([p[0], p[1], p[2]], [c[0], c[1], c[2]], facing, wallUv, f && [f[0], f[1], f[2]], wind, pic && [pic[0], pic[1], pic[2]]);
    this.tri([p[0], p[2], p[3]], [c[0], c[2], c[3]], facing, wallUv, f && [f[0], f[2], f[3]], wind, pic && [pic[0], pic[2], pic[3]]);
  }

  /** `smooth`: shared points merged first, so the normals are averaged across faces (no facets). */
  *mesh(material: Material, smooth = false): Steps<Mesh> {
    yield;
    let g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    if (this.fused) g.setAttribute('fuse', new Float32BufferAttribute(this.fuse, 1));
    if (this.pictured) g.setAttribute('pic', new Float32BufferAttribute(Array.from({ length: this.pos.length / 3 }, (_, i) => this.pics[i] ?? [0, 0, 0]).flat(), 3));
    yield;
    if (smooth) g = yield* weldSteps(g);
    yield;
    g.computeVertexNormals();
    yield;
    if (this.ways.length) markWays(g, this.ways, !!B.mixed);
    return new Mesh(g, material);
  }
}

/** How near a wall of the middle level each tile corner is: 1 along it, 0 from some five tiles off (basalt keeps to that level). */
export function rimTexture(map: GameMap): DataTexture {
  const [w, h, R] = [map.width + 1, map.height + 1, 4];
  const d = new Uint8Array(w * h);
  for (let ty = 0; ty < map.height; ty++)
    for (let tx = 0; tx < map.width; tx++) {
      const t = tileAt(map, tx, ty);
      if (t?.level !== 1 || t.ramp) continue;
      if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const o = tileAt(map, tx + dx, ty + dy); return !!o && !o.ramp && o.level !== 1; })) continue;
      for (let z = Math.max(0, ty - R); z <= Math.min(h - 1, ty + R + 1); z++)
        for (let x = Math.max(0, tx - R); x <= Math.min(w - 1, tx + R + 1); x++)
          d[z * w + x] = Math.max(d[z * w + x], Math.round((1 - Math.max(0, Math.hypot(tx + 0.5 - x, ty + 0.5 - z) - 0.7) / R) * 255));
    }
  return fadeTexture(d, w, h);
}
/** How far in basalt's `inland` counts, in tiles. */
const INLAND = 5;
const inlands = new WeakMap<GameMap, Uint8Array>();
/** How far each tile corner of the upper plateaus lies from their end (a lower level, a ramp, the map's edge): 0 there and everywhere else, 255 from INLAND tiles in. Once per map. */
export function inlandOf(map: GameMap): Uint8Array {
  const known = inlands.get(map);
  if (known) return known;
  const w = map.width + 1, h = map.height + 1;
  const top = (x: number, y: number) => { const t = tileAt(map, x, y); return !!t && t.level > 1 && !t.ramp; };
  const d = new Uint8Array(w * h);
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++) {
      if (!(top(x, z) && top(x - 1, z) && top(x, z - 1) && top(x - 1, z - 1))) continue;
      let far = INLAND;
      for (let ty = z - INLAND; ty < z + INLAND; ty++)
        for (let tx = x - INLAND; tx < x + INLAND; tx++)
          if (!top(tx, ty)) far = Math.min(far, Math.hypot(Math.max(tx - x, x - tx - 1), Math.max(ty - z, z - ty - 1)));
      d[z * w + x] = Math.round((far / INLAND) * 255);
    }
  inlands.set(map, d);
  return d;
}
let columnsPicture: Texture | undefined;
/** The volcano's columns, loaded once (its rocks wear it too: decor.ts). */
export const basaltPicture = (): Texture => (columnsPicture ??= picture('volcan-orgues', true));

const highPictures = new Map<string, Texture>();
const highPicture = (name: string) => highPictures.get(name) ?? highPictures.set(name, picture(`sol-volcan-${name}`, true, 1, 'webp')).get(name)!;

/**
 * The volcano's middle level (N2): basalt columns' heads mixed with the plateau's own ground, as StarCraft II's maps mix
 * theirs: a ragged band of rock along the walls, a few lone patches in the middle, never the whole plateau (the user,
 * 22/12: laid evenly it looked mechanical). On the way in, the ash fills their joints first, then covers them.
 */
function basalt(m: MeshStandardMaterial, map: GameMap): void {
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `orgues-${key()}`;
  const [pic, near] = [basaltPicture(), rimTexture(map)];
  const walls = near.image.data as Uint8Array, inland = inlandOf(map);
  near.dispose();
  // (With a low chasm's broken crest, lowCrest: a third value, 1 at a point with it on all sides.)
  const crest = (map as { crest?: Uint8Array }).crest, W = map.width + 1;
  const low = (i: number) => ([0, 1, W, W + 1].every((d) => { const [x, y] = [(i % W) - (d % W), Math.floor(i / W) - (d >= W ? 1 : 0)]; return x >= 0 && y >= 0 && x < map.width && y < map.height && crest![y * map.width + x]; }) ? 255 : 0);
  const rim = crest
    ? new DataTexture(Uint8Array.from({ length: walls.length * 4 }, (_, i) => [walls[i >> 2], inland[i >> 2], low(i >> 2), 255][i % 4]), W, map.height + 1, RGBAFormat)
    : new DataTexture(Uint8Array.from({ length: walls.length * 2 }, (_, i) => (i % 2 ? inland : walls)[i >> 1]), W, map.height + 1, RGFormat);
  rim.magFilter = rim.minFilter = LinearFilter;
  rim.unpackAlignment = 1;
  rim.needsUpdate = true;
  m.addEventListener('dispose', () => rim.dispose());
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    shader.uniforms.basaltMap = { value: pic };
    shader.uniforms.rimMap = { value: rim };
    if (B.high) shader.uniforms.highMap = { value: highPicture(B.high.picture) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vLevel;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLevel = position.y / ${LEVEL_HEIGHT.toFixed(3)};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vLevel;\nuniform sampler2D basaltMap;\nuniform sampler2D rimMap;\nfloat gBasalt = 0.0;\nfloat gHigh = 0.0;\nfloat gBank = 0.0;\nfloat gSeam = 0.0;${B.high ? '\nuniform sampler2D highMap;' : ''}`)
      .replace('diffuseColor *= texelColor;', `vec3 columns = texture2D(basaltMap, vGround / 10.0).rgb;
        float heads = smoothstep(0.1, 0.42, dot(columns, vec3(0.3333)));
        float nearWall = texture2D(rimMap, (vGround + 0.5) / (mapSize + 1.0)).r;
        // along the walls, wider here and narrower there, broken in places; in the middle, a few patches
        float band = nearWall * 1.25 + (gFbm(vGround * 0.3 + 7.0) - 0.5) * 1.9 - 0.52;
        float patches = (gFbm(vGround * 0.24 + 31.0) - 0.635) * 3.4;
        float stand = max(band, patches) + (gNoise(vGround * 2.3) - 0.5) * 0.22 - smoothstep(0.12, 0.4, abs(vLevel - 1.0)) * 2.0;
        gBasalt = smoothstep(0.0, 0.3, stand + (heads - 0.6) * 0.34);
        // Magma in the joints between the columns alone (the user, 26/12: « dans les interstices des plaques de basalte »), fuller here, gone there.
        gSeam = (1.0 - smoothstep(0.006, 0.03, dot(columns, vec3(0.3333)))) * smoothstep(0.5, 0.75, gNoise(vGround * 1.3 + 21.0));
        texelColor.rgb = mix(texelColor.rgb * (1.0 - 0.18 * smoothstep(-0.25, 0.0, stand)), mix(texelColor.rgb, columns, 0.55 + 0.45 * smoothstep(0.1, 0.5, stand)), gBasalt);
        ${B.high ? `// The heights' own ground (the user, 26/12: « il nous manque un terrain spécifique pour les niveaux supérieurs »): the
        // whole of the upper plateaus (the middle level keeps its columns). Its light is painted,
        // from the screen's upper left: laid along the screen's axes (45° yaw), two samples by patches, never turned.
        vec2 sc = vec2(vGround.x - vGround.y, -vGround.x - vGround.y) * 0.70711 / vec2(${B.high.size.map((n) => n.toFixed(2)).join(', ')});
        // Its alpha: the magma down its own cracks (tools/biomes/seams.py).
        vec4 hi4 = texture2D(highMap, sc), lo4 = texture2D(highMap, sc * 1.18 + vec2(0.37, 0.61));
        vec3 hi = hi4.rgb, lo = lo4.rgb;
        float swap = smoothstep(0.42, 0.58, gFbm(vGround * 0.19 + 53.0) + (dot(hi - lo, vec3(0.3333))) * 0.6);
        vec3 high = mix(hi, lo, swap)${isLite() ? ' * vec3(1.3, 0.97, 0.69)' : ''}; // painted cold, against the warm grade the basse level has not
        // Between it and all that ends it (its cliff's top, the ramps, the ash beyond the map; the user, 26/12: « la transition vers sa
        // falaise et les autres terrains ne se fait pas bien »): the ash bites its slabs, their joints first, paler and paler, then
        // its broken pieces lie on the ash (rubbleEdge), and no line follows the grid. off: tiles in from that end, below 0 down a ramp.
        float off = texture2D(rimMap, (vGround + 0.5) / (mapSize + 1.0)).g * ${INLAND.toFixed(1)} - 1.8 * clamp(1.9 - vLevel, 0.0, 1.0);
        off += ((gFbm(vGround * 0.34 + 61.0) - 0.46) * 4.6 + (gNoise(vGround * 2.1 + 9.0) - 0.5) * 0.7) * smoothstep(-0.4, 1.4, off);
        float tone = dot(high, vec3(0.3333)) / ${B.high.mean.toFixed(3)} - 1.0;
        gDust = 1.0 - smoothstep(0.3, 4.4, off);
        float grit = (gNoise(vGround * 5.3 + 2.0) - 0.5) * 0.5 + (gNoise(vGround * 13.0) - 0.5) * 0.3;
        gHigh = smoothstep(0.0, 0.3, off - 0.8 + clamp(tone, -1.0, 0.8) * 0.8 + grit * 0.5); // whole slabs of it left alone in the ash
        gBank = 1.0 - smoothstep(0.3, 1.8, abs(off - 0.6));
        high = mix(high * mix(vec3(1.0), vec3(1.6, 1.36, 1.1), gDust), texelColor.rgb * 0.9, 0.9 * smoothstep(0.0, 0.35, gDust * 1.55 - 0.72 - clamp(tone, -1.0, 1.0) * 0.55 + grit) + 0.7 * gDust * (1.0 - gDust));
        texelColor.rgb = mix(texelColor.rgb, high, gHigh);
        gSeam = mix(gSeam, smoothstep(0.08, 1.15, (1.0 - mix(hi4.a, lo4.a, swap)) / 0.6), gHigh);` : ''}
        diffuseColor *= texelColor;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, max(gBasalt, gHigh) * 0.85));`)
      // Matte: on so dark a rock the ground's sheen weighed as much as its own colour, a brown veil over it.
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 1.0 - gHigh;\nmaterial.specularColorBlended *= 1.0 - gHigh;')
      .replace('totalEmissiveRadiance *= glow;', `// On the basalt, in the same broad patches, only what runs in its cracks; none over the cliffs' bare rock and its pieces.
        float lit = smoothstep(0.5, 0.68, texture2D(emissiveMap, patchUv).g + (gNoise(vGround * 0.9 + 33.0) - 0.5) * 0.12 - gHigh * 0.025);
        glow = mix(glow, gSeam * lit, max(gBasalt, gHigh))${B.wall?.rubble ? ' * (1.0 - max(gBare, smoothstep(0.1, 0.5, max(vStone, gBank))))' : ''};
        totalEmissiveRadiance *= glow;`);
  };
}

/** The strange world's zones, one texel per tile corner: red the glowing cracks, green the broken plates, blue the bare dark rock. Dust elsewhere and on the ramps.
 * Worked out once per map, as desertZones: the editor asks for each of its pieces. */
const strangeZonesOf = new WeakMap<GameMap, Uint8Array>();
function strangeZones(map: GameMap): DataTexture {
  const w = map.width + 1, h = map.height + 1;
  const known = strangeZonesOf.get(map);
  const d = known ?? new Uint8Array(w * h * 4);
  if (!known) strangeZonesOf.set(map, d);
  for (let z = 0; z < h && !known; z++)
    for (let x = 0; x < w; x++) {
      const around = [-2, -1, 0, 1].flatMap((dz) => [-2, -1, 0, 1].map((dx) => tileAt(map, x + dx, z + dz)));
      if (around.some((t) => t?.ramp)) continue;
      // Broken ground along the cliffs and chasms, wide here and gone there; a few banks of it in the open.
      const wall = around.some((t, i) => t && (t.level !== around[5]?.level || pitAt(map, (z - 2 + ((i / 4) | 0)) * map.width + x - 2 + (i % 4))));
      // A natural bridge: plates all along it, running out raggedly over the banks, and no glowing crack.
      let far = 5;
      for (let dz = -5; dz < 5 && map.arch; dz++) for (let dx = -5; dx < 5; dx++) if (tileAt(map, x + dx, z + dz) && map.arch[(z + dz) * map.width + x + dx]) far = Math.min(far, Math.hypot(dx + 0.5, dz + 0.5));
      const span = 1 - smooth01((far - 1.2 + (noise(x, z, 3, 47) - 0.5) * 3) / 2.6);
      const plates = Math.max(span, smooth01((noise(x, z, 11, 41) - (wall ? 0.36 : 0.52)) / 0.12));
      const cracks = smooth01((noise(x, z, 13, 71) - 0.5) / 0.1) * (1 - span);
      const i = (z * w + x) * 4;
      d[i] = cracks * 255;
      d[i + 1] = plates * (1 - cracks) * 255;
      // Bare rock on the high ground, from the brink of its cliffs and of the chasms inwards, in broad ragged stretches (the user, 24/12).
      const own = tileAt(map, x, z) ?? tileAt(map, x - 1, z - 1);
      const top = Math.max(...[0, 1].flatMap((dz) => [0, 1].map((dx) => tileAt(map, x - dx, z - dz)?.level ?? 0)));
      const wide = bareWide(x, z);
      let brink = 9;
      for (let dz = -5; dz < 5 && own; dz++)
        for (let dx = -5; dx < 5; dx++) {
          const t = tileAt(map, x + dx, z + dz);
          if (t && (t.level < top || pitAt(map, (z + dz) * map.width + x + dx))) brink = Math.min(brink, Math.hypot(dx + 0.5, dz + 0.5));
        }
      d[i + 2] = smooth01((1 - brink / (1 + 6 * wide) + (noise(x, z, 8, 83) - 0.55) * 1.5) / 0.3) * smooth01(wide / 0.4) * (1 - span) * 255;
      // The low land of the chasms (landed): mostly that rock, none of the ground's cracks; red, the light its streams and faults throw on it (render/streams.ts).
      if (top < 0) [d[i], d[i + 2]] = [lowLight(map, x, z) * 255, smooth01((noise(x, z, 6, 83) - 0.36) / 0.1) * 255];
    }
  const t = new DataTexture(d, w, h);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}
let bareTexture: Texture | undefined;
export const bareRock = () => (bareTexture ??= picture('etrange-roche', false)); // slopes, not a colour
const strangePictures = new Map<string, Texture>();
const strangePicture = (name: string) => strangePictures.get(name) ?? strangePictures.set(name, picture(`etrange-${name}`, true, 1, 'webp')).get(name)!;
/**
 * The strange world's ground (after StarCraft II's Ulaan, the user's main reference, 24/12): lanes of pale dust between
 * banks of broken plates and stretches of dark crust whose cracks glow. All of it painted, light included
 * (tools/biomes/etrange.py): ten plain reads a pixel, no pattern worked out there. Chained after untile.
 */
function strangeGround(m: MeshStandardMaterial, map: GameMap, stony = false): void {
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `etrange${stony ? '-bord' : ''}${low ? '-bas' : ''}-${key()}`;
  const zones = strangeZones(map);
  m.addEventListener('dispose', () => zones.dispose());
  const low = !!B.chasm.land && map.level.some((l) => l < 0); // land in the chasms (landed)
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    if (low) shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vLow;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvLow = -position.y / ${LEVEL_HEIGHT.toFixed(3)};`);
    Object.assign(shader.uniforms, { zoneMap: { value: zones }, platesMap: { value: strangePicture('plaques') }, cracksMap: { value: strangePicture('fissures') }, bareMap: { value: bareRock() } });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D zoneMap;\nuniform sampler2D platesMap;\nuniform sampler2D cracksMap;\nfloat gLight = 0.0;' + (low ? '\nvarying float vLow;' : '') + STRANGE_ROCK)
      .replace('diffuseColor *= texelColor;', `vec3 zone = texture2D(zoneMap, (vGround + 0.5) / (mapSize + 1.0)).rgb;
        vec3 plates = texture2D(platesMap, vGround / vec2(22.0, 15.3)).rgb;
        vec4 cracked = texture2D(cracksMap, vGround / vec2(15.0, 11.1));
        vec3 crust = cracked.rgb;
        // The light down in its cracks, drawn sharp whatever the distance: dark walls, the matter, its brighter middle.
        float inLight = (cracked.a - 0.751) * 32.0, crisp = max(0.35, fwidth(inLight) * 0.6);
        float lit = smoothstep(-crisp, crisp, inLight);
        crust *= mix(1.0, 0.22, smoothstep(-3.4, -1.0, inLight));
        crust = mix(crust, mix(vec3(0.0, 0.34, 0.42), vec3(0.16, 0.95, 0.92), smoothstep(0.4, 3.2, inLight)), lit);
        // The dust's own cracks: laid half and half with the same picture elsewhere (untile), they came out pale.
        texelColor.rgb = mix(vec3(0.036, 0.038, 0.09), texelColor.rgb, smoothstep(0.17, 0.31, dot(texelColor.rgb, vec3(0.3333))));
        // The dust lies over both, deeper and deeper towards their edge: it covers the low parts first.
        float dustT = dot(texelColor.rgb, vec3(0.3333)) - 0.42;
        float plateT = dot(plates, vec3(0.3333));
        float overPlates = smoothstep(0.35, 0.6, zone.g + (0.42 - plateT) * 0.7 * step(0.01, zone.g));
        // Its cracks silt up towards that edge, thinner and thinner: read blurred, they are darkest along their middle.
        float plateMid = dot(texture2D(platesMap, vGround / vec2(22.0, 15.3), 3.0).rgb, vec3(0.3333));
        overPlates *= mix(1.0, smoothstep(0.55, 0.95, zone.g + (0.24 - plateMid) * 1.5), smoothstep(0.36, 0.2, plateT));
        // Drifts of dust run out over the crust: the dust's own picture, read very large, breaks up the edge.
        float drift = dot(texture2D(map, vGround / 23.0).rgb + texture2D(map, vGround / 6.1).rgb, vec3(0.3333)) - 0.84;
        float overCrust = ${low ? 'step(vLow, 0.7) * ' : ''}smoothstep(0.36, 0.7, zone.r + (drift * 1.6 - dustT * 0.6 + (0.2 - dot(crust, vec3(0.3333))) * 0.5) * 4.0 * zone.r * (1.0 - zone.r));
        ${stony ? `// Along the cliffs, the dust their lip and foot wear (pictureWalls), in tongues: no line where the two meet.
        float bank = 1.0 - smoothstep(0.4, 0.85, abs(vStone) + drift * 0.5 - dustT * 0.4);
        overPlates *= bank;
        overCrust *= bank;` : ''}
        texelColor.rgb = mix(mix(texelColor.rgb, plates, overPlates), crust, overCrust);
        // The painted light: where the picture turns turquoise.
        gLight = clamp((crust.g - crust.r) * 1.5 - 0.03, 0.0, 1.0) * overCrust;
        // The bare rock shows through all of it, its ledges first.
        vec4 bare = bareRock(vGround);
        float overBare = smoothstep(0.42, 0.56, zone.b + (drift * 1.2 - dustT * 0.4 + (bare.z - 0.34) * 2.6) * 4.0 * zone.b * (1.0 - zone.b));
        texelColor.rgb = mix(texelColor.rgb * (1.0 - 0.3 * smoothstep(0.1, 0.5, zone.b)), bareColour(bare.z), overBare);
        gSlope = bare.xy * overBare;
        gLight *= 1.0 - overBare;
        diffuseColor *= texelColor;`)
      // The slabs' own relief is painted: the dust's pits are not pressed into them.
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, max(overPlates * (1.0 - overCrust) * 0.75, overBare * 0.9)) - (viewMatrix * vec4(gSlope.x, 0.0, gSlope.y, 0.0)).xyz * 4.5);')
      // No sheen down in the cracks: the sun's turned their cold dark brown.
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= mix(smoothstep(0.04, 0.16, dot(texelColor.rgb, vec3(0.3333))), smoothstep(0.1, 0.3, plateT), overPlates * (1.0 - overCrust)) * (1.0 - 0.6 * overBare);')
      .replace('totalEmissiveRadiance *= glow;', `totalEmissiveRadiance *= gLight;${low ? '\n// The matter\'s light on the rock round it.\ntotalEmissiveRadiance += texelColor.rgb / (0.25 + 3.0 * dot(texelColor.rgb, vec3(0.333))) * (0.3 + 1.4 * bare.z) * vec3(0.0, 0.27, 0.42) * zone.r * smoothstep(0.7, 0.95, vLow);' : ''}`);
  };
}

/** No glowing vein under the bases' seals nor in their gaps (render/basemarks.ts; the user, 22/12). Chained after untile. */
function coolSpots(m: MeshStandardMaterial, sites: NonNullable<GameMap['sites']>): void {
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `spots${sites.length}-${key()}`;
  const spots = { value: sites.map(({ hq }) => new Vector2(hq[0] + 2, hq[1] + 2)) };
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    shader.uniforms.spots = spots;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec2 spots[${sites.length}];`)
      .replace('totalEmissiveRadiance *= glow;', `for (int i = 0; i < ${sites.length}; i++) glow *= smoothstep(3.3, 4.3, distance(vGround, spots[i]));
        totalEmissiveRadiance *= glow;`);
  };
}

/** The strange world's shadows kept violet: the picture's warm ones (render/ink.ts `warmShadows`, up to 0.035 of red) turned its
 * grey dust olive wherever the sun does not reach. A floor to its blue, which that red then lands on; what is lit is above it. */
function violetShade(m: MeshStandardMaterial): void {
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `violet-${key()}`;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight.b = max(outgoingLight.b, outgoingLight.r * 1.2 + 0.044 * smoothstep(0.0, 0.04, dot(outgoingLight, vec3(0.299, 0.587, 0.114))));
      #include <opaque_fragment>`);
  };
}

/** Blends the colour texture with a second, rotated and larger sample of itself, so its repetition does not show. */
function untile(m: MeshStandardMaterial, rock: Texture, slab: Color, grid = false, roads?: Texture, map?: GameMap): void {
  // grid: deck plates, kept aligned (no rotated second sample, no bedrock slabs, only darker grimy plates).
  // A ground picture (B.ground) has its own rock and stones: no painted bedrock slabs over it.
  const plain = !!B.ground || !!B.sanctuary; // the sanctuary's paving: no bedrock either
  // The basse level reads the same noise from a texture (render/textures.ts): the slabs and gravel are as many and as
  // large, laid out differently.
  const lite = isLite();
  const sand = !grid && !plain && !!map && (B.id === 'desert' || B.id === 'lune') ? B.id : '';
  const sandMask = sand ? sandTexture(map!, sand) : null;
  if (sandMask) m.addEventListener('dispose', () => sandMask.dispose());
  const desert = sand === 'desert';
  m.userData.sand = sandMask; // the walls' foot and lip wear the same sand (pictureWalls)
  m.customProgramCacheKey = () => (grid ? 'untile-grid' : 'untile') + (roads ? '-roads' : '') + (plain ? '-plain' : '') + (lite ? '-lite' : '') + (B.sanctuary ? '-paved' : '') + (sand ? '-sable-' + sand : '');
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    shader.uniforms.rockMap = { value: rock };
    shader.uniforms.slabColor = { value: slab };
    shader.uniforms.roadMap = { value: roads ?? null };
    if (sand) shader.uniforms.sandMap = { value: sandMask };
    if (sand) shader.uniforms.dunePic = { value: dunePicture(sand) };
    if (desert) Object.assign(shader.uniforms, { ridesPic: { value: desertPicture('rides') }, regPic: { value: desertPicture('reg') }, screePic: { value: desertPicture('rocaille') } });
    shader.uniforms.mapSize = { value: new Vector2(map?.width ?? 1, map?.height ?? 1) };
    if (lite || desert) shader.uniforms.noiseMap = { value: noiseTexture() };
    quakeUniforms(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vGround;\n${QUAKE_GLSL}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position.xz;\ntransformed.y += quakeShift(position.xz);');
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      varying vec2 vGround;
      ${QUAKE_GLSL}
      uniform sampler2D rockMap;
      uniform vec3 slabColor;
      uniform sampler2D roadMap;
      uniform vec2 mapSize;
      ${sand ? 'uniform sampler2D sandMap;\n      float sandAt() { return texture2D(sandMap, (vGround + 0.5) / (mapSize + 1.0)).r; }\n      uniform sampler2D dunePic;' : ''}
      ${lite || desert ? `uniform sampler2D noiseMap;
      float gNoise(vec2 p) { return texture2D(noiseMap, p / 64.0).r; }
      float gFbm(vec2 p) { return texture2D(noiseMap, p / 16.0).g; }` : `float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float gNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(gHash(i), gHash(i + vec2(1, 0)), f.x), mix(gHash(i + vec2(0, 1)), gHash(i + vec2(1, 1)), f.x), f.y);
      }
      float gFbm(vec2 p) { return gNoise(p) * 0.55 + gNoise(p * 2.03) * 0.3 + gNoise(p * 4.1) * 0.15; }`}
      ${desert ? DESERT_LAY : ''}`,
    ).replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
        vec2 uv2 = mat2(0.8, -0.6, 0.6, 0.8) * vMapUv * 0.37 + 0.31;
        vec4 texelColor = mix(texture2D(map, vMapUv), texture2D(map, uv2), ${grid ? '0.0' : '0.45'});
        // Second material: flat slabs of bedrock breaking through the dirt, outlined like a painting.
        // The slabs' edges follow the rock's own relief (StarCraft II's height blending): never a smooth curve.
        vec4 rockTex = texture2D(rockMap, vGround * 0.33);
        float n = gFbm(vGround * 0.16) + (dot(rockTex.rgb, vec3(0.3, 0.59, 0.11)) - 0.45) * 0.18;
        float slab = ${plain ? '0.0' : 'smoothstep(0.6, 0.62, n)'};
        float rim = ${plain ? '0.0' : 'smoothstep(0.585, 0.6, n) - slab'};
        // The outline only round a real slab: a noise bump just short of a slab's level left a lone dark blot, its outline
        // with nothing inside, read as a shadow on the ground (14/12). Kept where the slab's level is reached uphill within 1.2 tiles.
        ${plain ? '' : `vec2 up = normalize(vec2(gFbm((vGround + vec2(0.25, 0.0)) * 0.16), gFbm((vGround + vec2(0.0, 0.25)) * 0.16)) - n + 1e-6);
        float ahead = max(gFbm((vGround + up * 0.4) * 0.16), max(gFbm((vGround + up * 0.8) * 0.16), gFbm((vGround + up * 1.2) * 0.16)));
        rim *= smoothstep(0.602, 0.608, ahead);`}
        texelColor.rgb = ${grid ? 'texelColor.rgb * (1.0 - slab * 0.3)' : 'mix(texelColor.rgb, rockTex.rgb * slabColor * 1.6, slab)'};
        texelColor.rgb *= 1.0 - rim * 0.55;
        // Small scattered gravel; on the sanctuary's paving none, only some wide zones of darker slabs.
        ${B.sanctuary ? 'texelColor.rgb *= 1.0 - smoothstep(0.58, 0.68, gFbm(vGround * 0.06)) * 0.24;' : 'texelColor.rgb *= 1.0 - smoothstep(0.82, 0.86, gNoise(vGround * 3.7)) * 0.25;'}
        ${roads ? `// Streets: worn asphalt, faded white dashes and yellow edge lines, paint gone in patches.
        vec3 road = texture2D(roadMap, vGround / mapSize).rgb;
        float wear = smoothstep(0.3, 0.55, gNoise(vGround * 1.7));
        texelColor.rgb = mix(texelColor.rgb, vec3(0.075, 0.08, 0.09) * (0.8 + texelColor.g * 0.5), road.r * 0.9);
        texelColor.rgb = mix(texelColor.rgb, vec3(0.62, 0.62, 0.58), road.g * wear * 0.75);
        texelColor.rgb = mix(texelColor.rgb, vec3(0.7, 0.55, 0.15), road.b * wear * 0.8);` : ''}
        ${sand ? `{
          // The dune painting, with its own colour and light (see DUNES); never close to a ramp.
          float sm = sandAt();
          ${dunePaint(sand, 'vGround', 'texture2D(map, vMapUv, 6.0).rgb')}
          ${sand === 'lune' ? 'texelColor.rgb = mix(texelColor.rgb, paint, sm);' : '// desert: the same sand lies on, its dunes flattened, so no seam shows by a ramp\n          texelColor.rgb = mix(calm * mix(1.0, dot(texelColor.rgb, vec3(0.3333)) / dot(texture2D(map, vMapUv, 6.0).rgb, vec3(0.3333)), 0.35), paint, sm);'}
        }` : ''}
        ${desert ? DESERT_GROUND : ''}
        // Hammer blows: the rolling ring is lit on its near side, shaded behind; fading cracks round the blow.
        vec2 quake = quakeLift(vGround);
        texelColor.rgb *= 1.0 + quake.y;
        diffuseColor *= texelColor;
      #endif`,
    ).replace(
      '#include <emissivemap_fragment>',
      `#ifdef USE_EMISSIVEMAP
        // Glowing veins only in some areas: cracks (red) masked by large patches (green) sampled at another scale.
        vec2 patchUv = mat2(0.6, 0.8, -0.8, 0.6) * vEmissiveMapUv * 0.23 + 0.17;
        float glow = texture2D(emissiveMap, vEmissiveMapUv).r * smoothstep(0.58, 0.78, texture2D(emissiveMap, patchUv).g);
        ${roads ? 'glow *= 1.0 - texture2D(roadMap, vGround / mapSize).r;' : ''}
        totalEmissiveRadiance *= glow;
      #endif`,
    );
    // The desert: the ground's pits smoothed out of the sand, the ripples' relief in their place.
    if (desert) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `vec3 smoothN = normal;
      #include <normal_fragment_maps>
      normal = normalize(mix(smoothN, normal, sandN.z) - (viewMatrix * vec4(sandN.x, 0.0, sandN.y, 0.0)).xyz * 0.55);`);
  };
}

/** How far the land goes on beyond the map's edges, in tiles: past the fade to black (see fogMaterial). */
const OUT_R = 6; // a multiple of the outskirts' grid step
/** The same, further by the volcano's rivers of lava (render/lavariver.ts). */
const landOut = (map: GameMap) => (lavaFlows(map) ? RIVER_LAND : OUT_R);
export const lavaFlows = (map: GameMap): boolean => B.ground === 'volcan' && hasLavaRiver(map);
const smooth01 = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};
/** Distance from a point to the map's rectangle (0 inside). */
const outDist = (map: GameMap, x: number, z: number) => Math.hypot(Math.max(0, -x, x - map.width), Math.max(0, -z, z - map.height));

/** The ground's height as drawn at a tile corner on the map's edge (the lower ground, where a cliff ends there). */
function edgeHeight(map: GameMap, vx: number, vz: number): number {
  let h = Infinity;
  // The tiles that have this corner as their nw, ne, se, sw corner (see CORNER_POS).
  [[0, 0], [-1, 0], [-1, -1], [0, -1]].forEach(([dx, dy], i) => {
    if (tileAt(map, vx + dx, vz + dy)) h = Math.min(h, cornerHeights(map, vx + dx, vz + dy)[i]);
  });
  return h + bumpAt(map, vx, vz) + reliefAt(map, vx, vz);
}

/**
 * Ground height outside the map (rendering only): the map's own edge carried on, dunes and all, then rolling land.
 * On the edge itself it is the ground's height, so the two meet with no step.
 */
export function outskirtHeight(map: GameMap, x: number, z: number): number {
  const d = outDist(map, x, z);
  const cx = Math.min(map.width, Math.max(0, x));
  const cz = Math.min(map.height, Math.max(0, z));
  const [ix, iz] = [Math.min(map.width - 1, Math.floor(cx)), Math.min(map.height - 1, Math.floor(cz))];
  const [u, v] = [cx - ix, cz - iz];
  const edge =
    (edgeHeight(map, ix, iz) * (1 - u) + edgeHeight(map, ix + 1, iz) * u) * (1 - v) + (edgeHeight(map, ix, iz + 1) * (1 - u) + edgeHeight(map, ix + 1, iz + 1) * u) * v;
  const t = smooth01(d / 9);
  const far = (noise(x, z, 9, 81) * 2.4 - 0.75) * LEVEL_HEIGHT + (noise(x, z, 3, 83) - 0.5) * 0.5;
  const cut = d > 0 && lavaFlows(map) ? lavaBed(map, x, z)[0] : 0;
  return edge * (1 - t * (1 - cut)) + far * t * (1 - cut) - cut * LEVEL_HEIGHT; // (a river's bed a level under the edge beside it)
}

/** What lies on the ground (render/basemarks.ts) rises with it under Thor's blows, or the wave would pass over it. */
export function liftedWithGround(m: Material): void {
  m.customProgramCacheKey = () => 'lifted';
  m.onBeforeCompile = (shader) => {
    quakeUniforms(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${QUAKE_GLSL}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += quakeShift(position.xz);');
  };
}

/** Thor's blows lift a bridge's flank as they do its top (bridgeDeck), by its `fuse`: all of it at the top row, none a level down. */
function shaken(m: Material): void {
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `shaken${key()}`;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    quakeUniforms(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float fuse;\n${QUAKE_GLSL}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nif (fuse > 0.0) transformed.y += quakeShift(position.xz) * fuse;');
  };
}

/**
 * A giant natural bridge's top (Les Ponts): the rock of its arch seen from above, same grain and colour (the user's pick, piste C), so
 * the bridge reads as one block of stone (`plated`, over a wing: split in broad plates); over the rims it springs from, laid on the ground and fading into it (`fuse`).
 */
function* bridgeDeck(deck: Builder, plated: boolean): Steps<Mesh> {
  const [rock, bumps] = plated ? [layeredRock(), null] : rockTopTextures();
  const mat = new MeshStandardMaterial({ vertexColors: true, map: rock, normalMap: bumps, normalScale: new Vector2(WING_RELIEF, WING_RELIEF), color: plated ? PLATED_TINT : BRIDGE_TINT, roughness: 0.9, transparent: true });
  // Laid over the ground on the rims: drawn in front of it, never fighting it.
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -1;
  mat.polygonOffsetUnits = -4;
  mat.customProgramCacheKey = () => `bridge-deck${plated ? '-plated' : ''}`;
  mat.onBeforeCompile = (shader) => {
    // Thor's blows shake it as they do the ground under and round it (quakeLift).
    quakeUniforms(shader);
    if (plated) shader.uniforms.plates = { value: platedRock() };
    shader.uniforms.rootMap = rootMap;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float fuse;\nvarying float vRock;\nvarying vec2 vQuake;\n${QUAKE_GLSL}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = fuse;\nvQuake = position.xz;\ntransformed.y += quakeShift(position.xz);');
    // The rock's edge follows its own picture (its ridges show first), not a soft cross-fade.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vRock;\nvarying vec2 vQuake;\n${QUAKE_GLSL}\n${ROOTS}`)
      .replace('#include <map_pars_fragment>', `#include <map_pars_fragment>\n${plated ? PLATES : ''}`)
      .replace('#include <map_fragment>', `${plated ? 'diffuseColor.rgb *= bridgeRock(vQuake);' : '#include <map_fragment>'}\n` + 'diffuseColor.rgb *= 1.0 + quakeLift(vQuake).y;\ndiffuseColor.a *= vRock >= 0.999 ? 1.0 : smoothstep(0.3, 0.5, rootAt(vQuake, vRock) + (dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) - 0.25) * 1.2 * vRock * (1.0 - vRock) * 4.0);');
  };
  const m = yield* deck.mesh(mat, true);
  m.receiveShadow = true;
  return m;
}
/** bridgeRoots as a picture, so the rock's edge on the ground is read at each pixel: by the triangles, it ran along their sides. */
const rootMap = { value: fadeTexture(new Uint8Array([0]), 1, 1) };
/** The rock's cover at a point, wandering where the ground shows; as the vertices have it by the span, where it is whole. */
const ROOTS = `uniform sampler2D rootMap;
float rootAt(vec2 at, float drawn) {
  vec2 size = vec2(textureSize(rootMap, 0));
  vec2 w = vec2(sin(at.y * 2.3 + sin(at.x * 1.7) * 1.4) + 0.5 * sin(at.y * 5.9 + at.x * 3.1), sin(at.x * 2.1 + sin(at.y * 1.9) * 1.6) + 0.5 * sin(at.x * 6.3 - at.y * 2.7));
  vec2 p = (at + 0.5 + w * 0.28 * (1.0 - drawn)) / size;
  vec2 o = 0.45 / size;
  float k = (texture2D(rootMap, p + o).r + texture2D(rootMap, p - o).r + texture2D(rootMap, p + vec2(o.x, -o.y)).r + texture2D(rootMap, p + vec2(-o.x, o.y)).r) * 0.25;
  return mix(k, 1.0, smoothstep(0.8, 1.0, drawn));
}`;
/** A natural bridge's top: bare rock split in broad plates, the beds' own grain on them, lighter and darker by place. */
const PLATES = `
uniform sampler2D plates;
vec3 bridgeRock(vec2 at) {
  vec2 p = vec2(at.x - at.y, at.x + at.y) * 0.7071; // across the view, then towards it
  vec3 c = texture2D(plates, vec2(p.x / 10.0, -p.y / 8.0)).rgb;
  c = pow(c * vec3(4.6, 4.9, 4.1), vec3(1.5)); // its joints deeper
  float grain = dot(texture2D(map, vec2(p.x / 4.3, -p.y / 2.6)).rgb, vec3(0.3333)) / 0.21;
  float broad = texture2D(map, vec2(p.x + p.y, p.y - p.x) / 23.0, 5.0).g / 0.19;
  return c * mix(1.0, grain, 0.22) * mix(1.0, broad, 0.8);
}`;
const PLATED_TINT = WING_ROCK.clone().multiplyScalar(1.08);
const BRIDGE_TINT = new Color(0x8f7d83).multiplyScalar(1.25); // the arch's rock, over the ground's lit vertex colours
const BRIDGE_FLANK = new Color(0x8f7d83);
/** The layered rock's picture is dark by itself: brought back to the colour it is laid on. */
const LAYERED = new Color(3.9, 4.15, 3.5);
/** What brings the arch's rock to the cliffs' own on their picture (render/crags.ts): greyer, darker. */
const CLIFFS = new Color(0.66, 0.68, 0.82);
/** What turns the arch's rock into the planet's own (the violet gardens': as it is), as wide as its feet show now. */
const archRock = () => (B.mixed ? new Color(1, 1, 1) : new Color(B.rock.r / WING_ROCK.r, B.rock.g / WING_ROCK.g, B.rock.b / WING_ROCK.b).multiplyScalar(0.7));
/** How far (tiles) a natural bridge's bare rock spreads over the rims it springs from. */
const BRIDGE_ROOTS = 3.5;

/** Per grid corner, how much of a natural bridge's rock covers it: 1 on the span, fading out over the rims, ragged. */
function bridgeRoots(map: GameMap): Float32Array {
  const { width: W, height: H } = map;
  const d = new Float32Array(W * H).fill(Infinity);
  const q: number[] = [];
  for (let i = 0; i < W * H; i++) if (map.arch?.[i]) (d[i] = 0), q.push(i);
  for (let k = 0; k < q.length; k++) {
    const i = q[k];
    const [x, y] = [i % W, Math.floor(i / W)];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const [a, b] = [x + dx, y + dy];
      if (a < 0 || b < 0 || a >= W || b >= H || map.chasm?.[b * W + a]) continue;
      const nd = d[i] + (dx && dy ? 1.41 : 1);
      if (nd >= d[b * W + a] || nd > BRIDGE_ROOTS + 2) continue;
      d[b * W + a] = nd;
      q.push(b * W + a);
    }
  }
  const out = new Float32Array((W + 1) * (H + 1));
  for (let vz = 0; vz <= H; vz++) {
    for (let vx = 0; vx <= W; vx++) {
      let m = Infinity;
      for (const [x, y] of [[vx - 1, vz - 1], [vx, vz - 1], [vx - 1, vz], [vx, vz]]) if (x >= 0 && y >= 0 && x < W && y < H) m = Math.min(m, d[y * W + x]);
      out[vz * (W + 1) + vx] = m === 0 ? 1 : Math.min(1, Math.max(0, 1 - (m - 0.5 + (noise(vx, vz, 4, 71) - 0.5) * 4 + (noise(vx, vz, 1.5, 73) - 0.5) * 1.5) / BRIDGE_ROOTS));
    }
  }
  return out;
}

/** How much of a natural bridge's rock covers a point (1 on the span, fading over the rims), read between grid corners. */
function rootsAt(x: number, z: number): number {
  if (!bridges?.roots) return 0;
  const { roots, map: { width: W, height: H } } = bridges;
  const [ix, iz] = [Math.min(W - 1, Math.max(0, Math.floor(x))), Math.min(H - 1, Math.max(0, Math.floor(z)))];
  const [u, w] = [Math.min(1, Math.max(0, x - ix)), Math.min(1, Math.max(0, z - iz))];
  const at = (a: number, b: number) => roots[b * (W + 1) + a];
  return (at(ix, iz) * (1 - u) + at(ix + 1, iz) * u) * (1 - w) + (at(ix, iz + 1) * (1 - u) + at(ix + 1, iz + 1) * u) * w;
}

/** Whether the map's edge nearest to this outside point is chasm: no land is drawn beyond it (see outskirts). */
export const overVoid = (map: GameMap, x: number, z: number) =>
  !!map.chasm?.[Math.min(map.height - 1, Math.max(0, Math.floor(z))) * map.width + Math.min(map.width - 1, Math.max(0, Math.floor(x)))];

/** A short band of land beyond the map's edges, under the edge's fog, fading to black (see fogMaterial). Not playable. */
/** How far the low ground runs past a border, going dark: the border is as far as a unit at the map's edge sees, nothing is drawn
 *  for its own sake beyond (the user, 29/12: « Pas besoin d'aller aussi loin. La limite nécessaire : ce qu'une unité collée au bord peut voir. »). */
const FAR_OUT = 4;
const bordered = new WeakMap<GameMap, GameMap>();

/** The map a drawing with its border is of, and the border's width (withBorder). */
/**
 * In a map drawn with its border, whether a tile of a river of lava's land (in the drawing's tiles) is drawn as any tile is, the
 * bed's own a level down and cliffs round it as round any plateau (backlog 718: its bank was the plateau's ground dug in a slope, its
 * picture drawn out down it). Where the border stands a level high or more: lower, the bed stays dug in the land (bankTile).
 */
const riverWalls = (map: GameMap, X: number, Y: number): boolean => !!(map as { walled?: Uint8Array }).walled?.[Y * map.width + X];
/** A tile the lava's own floor reaches, in the map's own tiles: one of the bed's. */
const riverBed = (map: GameMap, x: number, z: number): boolean => [0, 0.5, 1].some((b) => [0, 0.5, 1].some((a) => lavaBed(map, x + a, z + b)[0] >= 0.9));
const innerOf = (map: GameMap) => (map as { inner?: { of: GameMap; by: number } }).inner;
const riverLands = new WeakMap<GameMap, Map<number, boolean>>();
/**
 * In a map drawn with its border (withBorder), whether a tile beyond the map (in the drawing's tiles; beyond the border too) is a
 * river of lava's own land: the river borders the map (the user, 29/12: « la lave devient une rivière qui borde la carte »), its
 * bed dug finer than tiles are, so that land is drawn with it (outskirts) and the border's tiles there are not.
 */
export function riverLand(map: GameMap, X: number, Y: number): boolean {
  const inner = innerOf(map);
  if (!inner || !lavaFlows(inner.of)) return false;
  const [x, y] = [X - inner.by, Y - inner.by];
  if (x >= 0 && y >= 0 && x < inner.of.width && y < inner.of.height) return false;
  let known = riverLands.get(map);
  if (!known) riverLands.set(map, (known = new Map()));
  const key = (Y + 64) * 4096 + X + 64;
  let is = known.get(key);
  if (is === undefined) known.set(key, (is = lavaTile(inner.of, x, y)));
  return is;
}

/** A map with its border round it (map.ts Border), for drawing alone: the border's tiles, the map's own in the middle. */
export function withBorder(map: GameMap): GameMap {
  const made = bordered.get(map);
  if (made) return made;
  const { width: w, tiles } = map.border!;
  const [W, H] = [map.width + 2 * w, map.height + 2 * w];
  const big: GameMap = { width: W, height: H, level: new Uint8Array(W * H), ramp: new Array(W * H).fill(null), rampStep: new Uint8Array(W * H), chasm: new Uint8Array(W * H), bottomless: new Uint8Array(W * H) };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (x >= w && y >= w && x < W - w && y < H - w) {
        const j = (y - w) * map.width + x - w;
        [big.level[i], big.ramp[i], big.rampStep[i], big.chasm![i], big.bottomless![i]] = [map.level[j], map.ramp[j], map.rampStep[j], map.chasm?.[j] ?? 0, map.bottomless?.[j] ?? 0];
        continue;
      }
      const c = tiles[y][x];
      if (c === 'x' || c === 'v') [big.chasm![i], big.bottomless![i]] = [1, c === 'v' ? 1 : 0]; // (to the last tile round: a chasm drawn to the border's end runs on into the dark)
      else if (x === 0 || y === 0 || x === W - 1 || y === H - 1) continue; // the last tile round is low ground, as all the land beyond: a height left there would run on to the horizon as one straight slope
      else big.level[i] = Number(c) || 0;
    }
  }
  if (!big.chasm!.includes(1)) delete big.chasm; // (a map with none has no such list: the planet's look reads it)
  if (lavaFlows(map)) {
    // A river's bed a level down (riverWalls). How far in the upper plateaus' ground lies (inlandOf) read before that:
    // their ground stays as it was; along the bed's cliffs it wears their rubble, as along any (the user, 29/12: « Essai option B »).
    inlandOf(big);
    const walled = ((big as { walled?: Uint8Array }).walled = new Uint8Array(W * H));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if ((x >= w && y >= w && x < W - w && y < H - w) || big.chasm?.[i] || !lavaTile(map, x - w, y - w)) continue;
      if (!big.level[i]) { walled[i] = 1; if (riverBed(map, x - w, y - w)) (big.chasm ??= new Uint8Array(W * H))[i] = 1; continue; }
      walled[i] = 1;
      if (riverBed(map, x - w, y - w)) { walled[i] = 2; big.level[i]--; }
    }
  }
  if (B.ground === 'volcan' && big.chasm) {
    // Round a low chasm of the border (a river's, or any on the volcano: another map played on it by an older link) the brinks
    // wear the heights' broken crest (lowCrest): the ground's rounded lip was drawn out down them (the user, 29/12). Never the
    // playable land, whose look stays.
    const walled = (big as { walled?: Uint8Array }).walled;
    const crest = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!big.chasm[y * W + x] || (walled ? walled[y * W + x] !== 1 : x >= w && y >= w && x < W - w && y < H - w)) continue;
      for (let Y = Math.max(0, y - 2); Y <= Math.min(H - 1, y + 2); Y++) for (let X = Math.max(0, x - 2); X <= Math.min(W - 1, x + 2); X++)
        if (!(X >= w && Y >= w && X < W - w && Y < H - w)) crest[Y * W + X] = X >= w - 1 && Y >= w - 1 && X <= W - w && Y <= H - w ? 2 : 1; // (2: the ground alone, a wall's would run on half a tile)
    }
    if (crest.includes(1) || crest.includes(2)) (big as { crest?: Uint8Array }).crest = crest; // (none on a map whose border has no chasm: its look stays)
  }
  // What else the ground reads of a map: its arches, in the border's numbers; its base spots (the volcano's cooled ground).
  if (map.arch) {
    big.arch = new Uint8Array(W * H);
    for (let y = 0; y < map.height; y++) big.arch.set(map.arch.subarray(y * map.width, (y + 1) * map.width), (y + w) * W + w);
  }
  if (map.sites && B.ground === 'volcan') big.sites = map.sites; // (in the map's own tiles, as the ground is set back, inMapTiles; the volcano alone: the scenery of the other planets' borders stays as it was sown)
  if (!big.bottomless!.includes(1)) delete big.bottomless;
  (big as { inner?: { of: GameMap; by: number } }).inner = { of: landed(map), by: w }; // (render/streams.ts: the map's own streams)
  (big as { flat?: true }).flat = true; // (kept by the map as drawn, landed: a copy)
  bordered.set(map, big);
  return big;
}

function* outskirts(map: GameMap, gMap: Texture, gNormal: Texture, rMap: Texture): Steps<Group> {
  const b = new Builder();
  const up = new Vector3(0, 1, 0);
  const flat = !!(map as { flat?: true }).flat;
  const OUT = flat ? 0 : landOut(map);
  const STEP = lavaFlows(map) ? 0.5 : 1; // the map's own step, so each vertex on the edge is one of the ground's (or halfway between two: the edge is straight there); finer for a river's broken banks
  const cache = new Map<number, [Vector3, Color]>();
  const vert = (x: number, z: number): [Vector3, Color] => {
    const key = (z + OUT) * 4096 + x + OUT;
    const hit = cache.get(key);
    if (hit) return hit;
    const h = outskirtHeight(map, x, z);
    // The edge's dunes carry on (their paler crests too), fading as the height does.
    const dune = reliefAt(map, x, z) * (1 - smooth01(outDist(map, x, z) / 9));
    const lv = Math.min(2, Math.max(0, Math.round((h - dune) / LEVEL_HEIGHT)));
    const c = B.levels[lv].clone().lerp(B.patch, Math.max(0, noise(x, z, 9, 3) - 0.3) * 1.6 * (1 - smooth01(outDist(map, x, z) / 20) * 0.6) * (B.id === 'desert' ? 0.25 : 1)).lerp(B.sand, Math.max(0, noise(x, z, 14, 9) - 0.55) * 1.8 * (B.id === 'desert' ? 0.25 : 1));
    c.multiplyScalar((0.94 + noise(x, z, 2, 5) * 0.12) * (1 + (dune / (B.dunes ?? 1)) * 0.25));
    if (flat && h < -0.5 * LEVEL_HEIGHT) c.multiplyScalar(LAND_LIGHT).setRGB(c.r, c.g * 0.92, c.b * 1.15); // a border's low land run on beyond it: as dark as it is drawn (groundVertex)
    // A river's banks are dark rock, the lava's light at their foot alone.
    if (outDist(map, x, z) > 0 && lavaFlows(map)) { const [deep, near] = lavaBed(map, x, z); c.multiplyScalar(1 - 0.62 * Math.min(1, deep * 1.6)); c.r += near * 1.5; c.g += near * 0.27; }
    const v: [Vector3, Color] = [new Vector3(x, h, z), c];
    cache.set(key, v);
    return v;
  };
  // Drawn with its border (flat), a river's land: a point of it, on the ground the tiles around have, down in the bed.
  const inner = innerOf(map);
  const river = flat && inner && lavaFlows(inner.of) ? inner : null;
  const banks = new Map<number, [Vector3, Color]>();
  const bank = (x: number, z: number): [Vector3, Color] => {
    const key = (z + 64) * 8192 + x + 64;
    let v = banks.get(key);
    if (!v) {
      const [p, c] = vert(Math.min(map.width, Math.max(0, x)), Math.min(map.height, Math.max(0, z)));
      const [deep, near] = lavaBed(river!.of, x - river!.by, z - river!.by);
      const lit = c.clone().multiplyScalar(1 - 0.62 * Math.min(1, deep * 1.6)); // (dark rock, the lava's light at its foot alone: as below)
      [lit.r, lit.g] = [lit.r + near * 1.5, lit.g + near * 0.27];
      banks.set(key, (v = [new Vector3(x, p.y - deep * LEVEL_HEIGHT, z), lit]));
    }
    return v;
  };
  for (let z = -OUT; z < map.height + OUT; z += STEP) {
    yield;
    for (let x = -OUT; x < map.width + OUT; x += STEP) {
      if (x >= 0 && z >= 0 && x + STEP <= map.width && z + STEP <= map.height) continue;
      if (voidOf(map) && overVoid(map, x, z)) continue; // a bottomless chasm goes on under the edge, into the dark
      const v = [vert(x, z), vert(x + STEP, z), vert(x + STEP, z + STEP), vert(x, z + STEP)];
      b.quad(v.map((p) => p[0]), v.map((p) => p[1]), up);
    }
  }
  if (flat) {
    // Each tile of the edge, one long piece at its own height and colour; the corners, a square each.
    const { width: W, height: H } = map;
    const at = (x: number, z: number): [Vector3, Color] => {
      const [p, c] = vert(Math.min(W, Math.max(0, x)), Math.min(H, Math.max(0, z)));
      return [new Vector3(x, p.y, z), c];
    };
    const piece = (x0: number, z0: number, x1: number, z1: number) => {
      if (overVoid(map, x0, z0)) return; // a chasm at the border's end: no land beyond it
      const v = [at(x0, z0), at(x1, z0), at(x1, z1), at(x0, z1)];
      b.quad(v.map((p) => p[0]), v.map((p) => p[1]), up);
    };
    if (!river) {
      for (let k = 0; k < W; k++) (piece(k, -FAR_OUT, k + 1, 0), piece(k, H, k + 1, H + FAR_OUT));
      for (let k = 0; k < H; k++) (piece(-FAR_OUT, k, 0, k + 1), piece(W, k, W + FAR_OUT, k + 1));
      for (const [x, z] of [[-FAR_OUT, -FAR_OUT], [W, -FAR_OUT], [-FAR_OUT, H], [W, H]]) piece(x, z, x + FAR_OUT, z + FAR_OUT);
    } else {
      // Beyond the border, tile by tile: a river of lava's own land there (riverLand) cut finer, its bed dug a level down.
      for (let z = -FAR_OUT; z < H + FAR_OUT; z++) {
        yield;
        for (let x = -FAR_OUT; x < W + FAR_OUT; x++) {
          const beyond = x < 0 || z < 0 || x >= W || z >= H;
          if (!beyond) continue; // (in the border: the ground's own, terrainOf)
          if (!riverLand(map, x, z)) { piece(x, z, x + 1, z + 1); continue; }
          for (const [i, k] of [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]]) {
            const v = [bank(x + i, z + k), bank(x + i + 0.5, z + k), bank(x + i + 0.5, z + k + 0.5), bank(x + i, z + k + 0.5)];
            b.quad(v.map((p) => p[0]), v.map((p) => p[1]), up);
          }
        }
      }
    }
  }
  // The ground's own look (see buildTerrain), or the edge would show as a change of grain.
  const mat = new MeshStandardMaterial({ vertexColors: true, map: gMap, normalMap: gNormal, normalScale: new Vector2(B.ground ? 1.5 : 0.8, B.ground ? 1.5 : 0.8), roughness: 0.95 });
  untile(mat, rMap, B.rock.clone().lerp(new Color(B.greyStones || B.style ? 0x86888d : 0x8a8378), 0.55), false, undefined, map);
  if (B.ground === 'etrange') strangeGround(mat, map);
  if (B.mixed) mixedGround(mat, map);
  const g = new Group();
  const land = yield* b.mesh(mat);
  land.userData.noPick = true;
  if (river) {
    const { position: p, uv } = land.geometry.attributes;
    for (let i = 0; i < p.count; i++) { const [a, b] = lavaSlide(river.of, p.getX(i) - river.by, p.getZ(i) - river.by); if (a || b) uv.setXY(i, uv.getX(i) + a / 5, uv.getY(i) + b / 5); }
  }
  if (lavaFlows(map)) {
    const { position: p, uv } = land.geometry.attributes;
    for (let i = 0; i < p.count; i++) if (outDist(map, p.getX(i), p.getZ(i)) > 0) { const [a, b] = lavaSlide(map, p.getX(i), p.getZ(i)); uv.setXY(i, uv.getX(i) + a / 5, uv.getY(i) + b / 5); }
  }
  // Beyond the land, a plain black sheet, so the background never shows.
  const sheet = new Mesh(new PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: B.chasm.void ?? 0x000000, toneMapped: false, fog: !B.sanctuary }) /* (its haze stood paler than the land's end) */);
  // Under a natural bridge's flanks too (Les Ponts), so it does not cut them off before they fade into the dark.
  const bridges = !!B.chasm.void && !!map.arch?.includes(1) && !B.space;
  sheet.position.set(map.width / 2, Math.min(-6, -B.chasm.depth * LEVEL_HEIGHT - 0.5, bridges ? -WING_DEPTH - 0.5 : 0), map.height / 2);
  sheet.material.userData.fogged = true;
  sheet.userData.noPick = true;
  g.add(land, sheet);
  if (lavaFlows(map)) {
    // On the land as drawn, its corners' heights evened out between them.
    const flat = (x: number, z: number) => { const [i, k] = [Math.floor(x / STEP) * STEP, Math.floor(z / STEP) * STEP]; const [u, v] = [(x - i) / STEP, (z - k) / STEP]; const y = (a: number, b: number) => vert(a, b)[0].y; return (y(i, k) * (1 - u) + y(i + STEP, k) * u) * (1 - v) + (y(i, k + STEP) * (1 - u) + y(i + STEP, k + STEP) * u) * v; };
    const lava = lavaMesh(map, flat);
    if (lava) g.add(lava);
  }
  if (river) {
    const laid = (y: (a: number, b: number) => number) => (x: number, z: number) => { const [i, k] = [Math.floor(x * 2) / 2, Math.floor(z * 2) / 2]; const [u, v] = [(x - i) * 2, (z - k) * 2]; return (y(i, k) * (1 - u) + y(i + 0.5, k) * u) * (1 - v) + (y(i, k + 0.5) * (1 - u) + y(i + 0.5, k + 0.5) * u) * v; };
    const dug = laid((a, b) => bank(a + river.by, b + river.by)[0].y);
    // (on a tile drawn as any, riverWalls: at its own height, the bed's a level down already; it falls at such a tile's end, not before)
    const beds = (map as { walled?: Uint8Array }).walled;
    const flat = (x: number, z: number) => { const [tx, tz] = [Math.floor(x) + river.by, Math.floor(z) + river.by]; const i = tz * map.width + tx; return map.chasm?.[i] ? 0.3 - depthOf(map) * LEVEL_HEIGHT : riverWalls(map, tx, tz) ? 0.3 + (map.level[i] - (beds![i] === 1 ? 1 : 0)) * LEVEL_HEIGHT : dug(x, z); }; // (0.3 deep in its bed: over the broken top of a cliff across it, where the bed steps down) // (under a bank's own ground, at its bed's height: the lava runs on under it, hidden)
    // Past the end of a bed a level up it runs down in its bed, a level every tile and a half, before that bed's last cliff: a fall, not a sheet cut by a wall.
    const turned = (j: number) => [1, -1, map.width, -map.width].filter((d) => map.chasm?.[j + d]).length > 1; // a corner of land the chasm turns round
    const on = (x: number, z: number) => {
      const low = flat(x, z);
      let y = low, side = 9, sheer = false;
      const [tx, tz] = [Math.floor(x) + river.by, Math.floor(z) + river.by];
      const bank = beds?.[tz * map.width + tx] === 1 && !map.chasm?.[tz * map.width + tx]; // (never over a bank, but round a sheer fall's sides)
      if (bank && map.level[tz * map.width + tx]) return y;
      for (let b = tz - 3; beds && b <= tz + 3; b++) for (let a = tx - 3; a <= tx + 3; a++) {
        const far0 = Math.hypot(Math.max(a - river.by - x, 0, x - (a + 1 - river.by)), Math.max(b - river.by - z, 0, z - (b + 1 - river.by)));
        if (beds[b * map.width + a] !== 2 && !map.chasm?.[b * map.width + a]) side = Math.min(side, far0); // a bank, or the land past the river's
        if (beds[b * map.width + a] !== 2) continue;
        const far = Math.hypot(Math.max(a - river.by - x, 0, x - (a + 1 - river.by)), Math.max(b - river.by - z, 0, z - (b + 1 - river.by)));
        // From a bed above the land into a chasm in it, it falls sheer down the bed's last cliff: run down over a tile and a half a level, it stood in the air over the chasm, a tongue with straight flanks (the user, 29/12).
        if ((bank || map.chasm?.[tz * map.width + tx]) && map.level[b * map.width + a]) {
          // Out as it falls, to the land's height a tile out and on over a corner of the land the chasm turns round (spill), then down.
          const top = map.level[b * map.width + a] * LEVEL_HEIGHT;
          // (over the corner's land its lip is rounded, the brink no angle against the sky: the user, 30/12, « Tout cela devrait être courbe, pas rectiligne. »)
          const round = Math.min(1, Math.min(Math.max(a - river.by - x, 0, x - (a + 1 - river.by)), Math.max(b - river.by - z, 0, z - (b + 1 - river.by))) / 0.2);
          // (and there it eases onto the land's height and off it again, no angle where it reached it and left it: the user's three strokes, 30/12, « rectification de l'arrête pour éliminer les accrocs »)
          const eased = far < 0.2 ? 0 : far < 0.7 ? (far - 0.2) ** 2 : far < 0.8 ? far - 0.45 : far < 1.2 ? 0.55 - (1.2 - far) ** 2 / 0.8 : 0.55, off = Math.min(1, Math.max(0, far - 1.2) / 0.5);
          const straight = far < 1 ? 0.3 + top - Math.max(0, far - 0.45) / 0.55 * (top + 0.15) : 0.15 - Math.max(0, far - 1.2) / 0.45 * (0.15 - low);
          const curved = far < 1.2 ? 0.3 + top - eased / 0.55 * (top + 0.15) : 0.15 - off * off * (3 - 2 * off) * (0.15 - low);
          sheer = true; y = Math.max(y, straight + (curved - straight) * round); continue;
        }
        if (!bank) y = Math.max(y, 0.3 + (map.level[b * map.width + a] - far / 1.5) * LEVEL_HEIGHT);
      }
      // Along its bed's sides it stays under their brink, the fall a tongue down the bed's middle: as high as the fall all across, its sides stood over the banks in straight edges.
      return sheer || bank ? y : Math.min(y, low + LEVEL_HEIGHT - 0.55 + Math.max(0, side - 0.3) * 3);
    };
    // Where it falls sheer, the sides the user drew (29/12, « Une chute devrait avoir cette forme là », « Ici, cela devrait suivre cette forme »): over a corner of
    // the land the chasm turns round it fans out a little past its bed's side, more as it falls out; along land that runs on it draws in as it falls.
    // Above 0 where the lava is, 9 where it does not fall.
    const spill = (x: number, z: number) => {
      const [tx, tz] = [Math.floor(x) + river.by, Math.floor(z) + river.by];
      let [bank, bed, up, pit, by, beside, out, top, flank] = [9, 9, 9, 9, -1, 0, 0, -1, 9];
      for (let b = Math.max(0, tz - 3); beds && b <= Math.min(map.height - 1, tz + 3); b++) for (let a = Math.max(0, tx - 3); a <= Math.min(map.width - 1, tx + 3); a++) {
        const j = b * map.width + a, far = Math.hypot(Math.max(a - river.by - x, 0, x - (a + 1 - river.by)), Math.max(b - river.by - z, 0, z - (b + 1 - river.by)));
        if (beds[j] === 2 || map.chasm?.[j]) { bed = Math.min(bed, far); if (beds[j] === 2 && map.level[j] && far < up) { const [u, v] = [Math.max(a - river.by - x, 0, x - (a + 1 - river.by)), Math.max(b - river.by - z, 0, z - (b + 1 - river.by))]; [up, beside, out, top] = [far, Math.min(u, v), Math.max(u, v), j]; } if (map.chasm?.[j]) pit = Math.min(pit, far); }
        else if (!map.level[j]) { if (far < bank) [bank, by] = [far, j]; if (!turned(j)) flank = Math.min(flank, far); }
      }
      if (up > 3 || pit > 1.2 || bank > 1.2) return 9;
      const side = bed > 0 ? -bed : flank; // (its flank: not a corner of land in the fall's way)
      const corner = turned(by) && by % map.width !== top % map.width && Math.floor(by / map.width) !== Math.floor(top / map.width);
      if (!corner && side >= 9) return 9; // (no flank found: it does not fall there, not a little under 9)
      if (bed > 0 && turned(by) && !corner && flank > 0.35) return 0.25; // (over the rim of a corner in its way)
      const ease = (a: number, b: number) => { const t = Math.min(1, Math.max(0, (out - a) / (b - a))); return t * t * (3 - 2 * t); };
      // (the corner's flank one waving curve, no long straight line, no hook: the user, 30/12, « La grande ligne droite ne fait pas naturel »)
      const wide = 0.05 + 0.2 * ease(0, 0.5) - 0.2 * ease(0.95, 1.2) + 0.5 * ease(1.15, 1.6) + 0.08 * Math.sin(out * 12) + 0.045 * Math.sin(out * 25);
      // (at the lip it leaves along the bed's own side, no shoulder out past the bank's foot; under the rock's angle halfway down no tooth: the user's strokes, 30/12)
      const dip = (c: number, w: number) => Math.max(0, 1 - ((out - c) / w) ** 2) ** 2;
      const kept = wide * ease(0.28, 0.58) - 0.115 * dip(1.06, 0.13) - 0.06 * dip(1.33, 0.17), d = Math.max(0, out - 1.38);
      // (by the lip its edge a little inside the bed's side, where the bank's foot hid it: no step at that foot's end)
      const [ax, az] = [top % map.width - river.by, Math.floor(top / map.width) - river.by], inside = x > ax && x < ax + 1 ? Math.min(x - ax, ax + 1 - x) : Math.min(z - az, az + 1 - z), trim = 0.07 * dip(0.28, 0.17);
      return corner ? (beside ? kept - beside : trim ? Math.min(0.25, 0.025 + (inside - trim) * 4) : 0.25) + Math.max(0, up - 1.7) * 3 + (d < 0.12 ? d * d * 41.7 : d * 10 - 0.6) : side - Math.min(0.35, Math.max(0, 1.75 * (up - 0.75))) + Math.max(0, up - 1.4) * 3;
    };
    const lava = lavaMesh(river.of, on, beds && ((x, z) => { const i = (Math.floor(z) + river.by) * map.width + Math.floor(x) + river.by; return !riverWalls(map, Math.floor(x) + river.by, Math.floor(z) + river.by) ? 0 : beds[i] === 2 || map.chasm?.[i] ? 1 : 2; }), beds && spill); // (its bed and cliffs are the land's own there, riverWalls: the lava fills it to them, none painted in front of them)
    if (lava) g.add((lava.geometry.translate(river.by, 0, river.by), lava)); // (in the drawing's tiles, as the rest: set back with it, inMapTiles)
  }
  return g;
}

/** Fog-of-war texture, one texel per tile. */
export function createFog(map: GameMap): DataTexture {
  const fog = new DataTexture(new Uint8Array(map.width * map.height), map.width, map.height, RedFormat);
  fog.magFilter = LinearFilter;
  fog.minFilter = LinearFilter;
  fog.needsUpdate = true;
  return fog;
}

/** Upload the fog again only when a texel changes. */
export function updateFogTexture(fog: DataTexture, tiles: Uint8Array): void {
  const data = fog.image.data as Uint8Array;
  let changed = false;
  for (let i = 0; i < tiles.length; i++) {
    const value = tiles[i] === VISIBLE ? 255 : tiles[i] === EXPLORED ? 128 : 0;
    if (data[i] === value) continue;
    data[i] = value;
    changed = true;
  }
  if (changed) fog.needsUpdate = true;
}

/**
 * The two levels of the fog of war, from the fog texture's value `f` (0 never explored, 0.5 explored, 1 in sight):
 * black where never explored, grey and dim where explored but out of sight, full colour in sight.
 */
export const FOG_GLSL = (f: string) => `{
  float fogF = ${f};
  float fogLum = dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11));
  gl_FragColor.rgb = mix(vec3(fogLum) * 0.55, gl_FragColor.rgb, smoothstep(0.55, 0.95, fogF)) * smoothstep(0.08, 0.45, fogF);
}`;

/** The dark beyond the map's edges, as each fogged material draws it (render/bains.ts fades its outer water instead). */
export const EDGE_FADE = 'gl_FragColor.rgb *= 1.0 - smoothstep(edgeFade.x, edgeFade.y, length((vFogUv - clamp(vFogUv, 0.0, 1.0)) * mapSize));';

/** Where a material reads its fog (a piece in one fog of its own, render/bains.ts afloat(), reads it elsewhere). */
export const FOG_AT = 'texture2D(fogMap, clamp(vFogUv, fogLo, 1.0 - fogLo)).r';

const borderFogs = new WeakMap<GameMap, DataTexture>();
/** The fog of a map and its border together, a texel a tile: what fogMaterial() reads on a map with a border. */
function borderFogOf(map: GameMap): DataTexture {
  let t = borderFogs.get(map);
  if (!t) {
    const w = map.border!.width;
    t = Object.assign(new DataTexture(new Uint8Array((map.width + 2 * w) * (map.height + 2 * w)), map.width + 2 * w, map.height + 2 * w, RedFormat), { magFilter: LinearFilter, minFilter: LinearFilter, needsUpdate: true });
    borderFogs.set(map, t);
  }
  return t;
}

/** The fog over a map's border (the user, 28/12: « les bords doivent apparaître comme le reste de la carte en dehors du
 *  brouillard »): the map's own inside it; beyond its edges, in sight within each eye's reach ([x, z, radius], in tiles),
 *  explored where it once was. shortcut: no cliff hides the border from an eye below, upgrade if a border gets high ground worth hiding. */
export function updateBorderFog(map: GameMap, tiles: Uint8Array, eyes: [number, number, number][], all: boolean): void {
  if (!map.border) return;
  const fog = borderFogOf(map);
  const [W, H, P] = [map.width, map.height, map.border.width];
  const w = W + 2 * P;
  const d = fog.image.data as Uint8Array;
  for (let i = 0; i < d.length; i++) d[i] = all ? 255 : d[i] ? 128 : 0; // seen a moment ago: explored now, unless still in reach
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[(y + P) * w + x + P] = tiles[y * W + x] === VISIBLE ? 255 : tiles[y * W + x] === EXPLORED ? 128 : 0;
  for (const [ex, ey, r] of all ? [] : eyes) {
    for (let y = Math.max(-P, Math.floor(ey - r)); y <= Math.min(H + P - 1, Math.ceil(ey + r)); y++) {
      for (let x = Math.max(-P, Math.floor(ex - r)); x <= Math.min(W + P - 1, Math.ceil(ex + r)); x++) {
        if ((x < 0 || y < 0 || x >= W || y >= H) && (x + 0.5 - ex) ** 2 + (y + 0.5 - ey) ** 2 <= r * r) d[(y + P) * w + x + P] = 255;
      }
    }
  }
  fog.needsUpdate = true;
}

/** Makes a material darker where the player has no vision (works for instanced meshes too). */
export function fogMaterial(mat: Material, fog: DataTexture, map: GameMap): void {
  if (mat.userData.fogged) return;
  mat.userData.fogged = true;
  if (DA) mat.defines = { ...mat.defines, DA_SCENERY: '' }; // on trial: the scenery told from the models (render/da.ts)
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    prev?.call(mat, shader, r);
    shader.uniforms.fogMap = { value: map.border ? borderFogOf(map) : fog };
    const pad = map.border?.width ?? 0;
    shader.uniforms.edgeFade = { value: new Vector2(...(map.border ? [map.border.width * (B.sanctuary ? 0.4 : 1), map.border.width + FAR_OUT] as const : lavaFlows(map) ? RIVER_FADE : [2, 4] as const)) }; // (a border, and the land beyond it, as lit as the map; the sanctuary's sinks slowly into its night, no line where it ends)
    shader.uniforms.mapSize = { value: new Vector2(map.width, map.height) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFogUv;\nuniform vec2 mapSize;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 fogWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          fogWorld = instanceMatrix * fogWorld;
        #endif
        vFogUv = (modelMatrix * fogWorld).xz / mapSize;`,
      );
    shader.fragmentShader = shader.fragmentShader
      // mapSize is already declared on the ground (untile).
      .replace('#include <common>', `#include <common>\nvarying vec2 vFogUv;\nuniform vec2 edgeFade;\nuniform sampler2D fogMap;${shader.fragmentShader.includes('uniform vec2 mapSize') ? '' : '\nuniform vec2 mapSize;'}`)
      // The tile's fog; beyond the map's edges (the land out there, its rocks), the nearest edge tile's, then black
      // two to four tiles out: the map ends in the dark.
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        vec2 fogLo = 0.5 / mapSize;
        ${FOG_GLSL(pad ? `texture2D(fogMap, (clamp(vFogUv * mapSize, vec2(${(0.5 - pad).toFixed(1)}), mapSize + ${(pad - 0.5).toFixed(1)}) + ${pad.toFixed(1)}) / (mapSize + ${(2 * pad).toFixed(1)})).r` : FOG_AT)}
        ${EDGE_FADE}`,
      );
  };
}

/** Applies the fog to every material of an object tree. */
export function addFog(root: Object3D, fog: DataTexture, map: GameMap): void {
  root.traverse((o) => {
    if (o instanceof Mesh) fogMaterial(o.material as Material, fog, map);
  });
}
