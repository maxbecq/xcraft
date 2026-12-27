import { type GameMap, tileAt } from '../map';
import { DataTexture, LinearFilter, type MeshStandardMaterial, RedFormat, type Texture, Vector2 } from 'three';
import { picture } from './textures';

/**
 * The violet gardens' pictures, taken from the validated mock-ups (made seamless and seen from above; tools/biomes/
 * textures.sh): the sand is the planet's ground picture (violet-sol); here the paving, gravel and moss mixed into it,
 * and the cliffs' rock. Loaded once.
 */
let pics: Record<'pave' | 'rubble' | 'gravel' | 'moss' | 'ramp' | 'cliff', Texture> | undefined;
function violetPictures(): NonNullable<typeof pics> {
  return (pics ??= {
    pave: picture('violet-pavage', true),
    rubble: picture('violet-rocaille', true),
    gravel: picture('violet-gravier', true),
    moss: picture('violet-mousse', true),
    ramp: picture('violet-rampe', true),
    cliff: picture('violet-falaise', true),
  });
}

/** The layered rock's picture (its walls, and the top of a natural bridge). */
export const layeredRock = (): Texture => violetPictures().cliff;
/** Its plates, seen from above. */
export const platedRock = (): Texture => violetPictures().ramp;

/** World tiles one repeat of each picture covers (across, deep): the mock-ups' own scale, about 54 px a tile. */
const SAND = 'vec2(9.3, -4.85)'; // deep axis flipped: the pictures' rows run down the screen
const RAMP = 'vec2(1.5, -1.5)'; // drawn from above (codex imagegen), not foreshortened as the mock-ups' crops
const PAVE = 'vec2(1.95, -1.65)'; // slabs the size of mock-up 1's
const GRAVEL = 'vec2(2.5)';
const RUBBLE = 'vec2(5.2, -5.5)';
const MOSS = 'vec2(2.5)';

/**
 * Terrain blending as StarCraft II's (its terrain textures each carry a height in their alpha): the weight a zone's
 * picture takes from its broad mask is pushed by how much higher its own relief stands than what lies under it, read
 * from brightness here. So a transition follows the pictures, gravel's stones and paving's slabs showing first through
 * the sand, its joints last, instead of a soft cross-fade of two colours.
 */
const BLEND = `float heightBlend(float m, vec3 under, vec3 over) {
  float dh = dot(over - under, vec3(0.3, 0.59, 0.11));
  return smoothstep(0.42, 0.58, m + dh * 10.0 * m * (1.0 - m)); // the relief only counts within the transition
}`;

/**
 * The ground mixed in patches (Biome.mixed, backlog 76; mock-up 5): over the sand, wide patches of the mock-ups' hexagonal
 * paving, of their gravel and of their violet moss, each fading softly into the next. Chained after terrain.ts untile(),
 * whose vGround, gNoise and gFbm it reads: a few noise reads and four picture reads per pixel (noise from a texture at
 * the basse level, as untile's).
 */
export function mixedGround(m: MeshStandardMaterial, map: GameMap): void {
  const near = rampNear(map);
  m.addEventListener('dispose', () => near.dispose());
  const { pave, rubble, gravel, moss, ramp } = violetPictures();
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `mixed${key()}`;
  // The sand picture as it is on the mock-up: its shading is in the picture, so no normal map.
  m.normalMap = null;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    shader.uniforms.paveMap = { value: pave };
    shader.uniforms.gravelMap = { value: gravel };
    shader.uniforms.rubbleMap = { value: rubble };
    shader.uniforms.mossMap = { value: moss };
    shader.uniforms.rampMap = { value: ramp };
    shader.uniforms.rampNear = { value: near };
    shader.uniforms.rampSize = { value: new Vector2(map.width, map.height) };
    shader.uniforms.gardenMap = gardenMap;
    shader.uniforms.gardenSize = gardenSize;
    // One sample of the sand, not untile's two crossed ones (which blur its ripples).
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D paveMap;\nuniform sampler2D gravelMap;\nuniform sampler2D rubbleMap;\nuniform sampler2D mossMap;\nuniform sampler2D rampMap;\nuniform sampler2D gardenMap;\nuniform sampler2D rampNear;\nuniform vec2 rampSize;\nuniform vec2 gardenSize;\n${BLEND}\n// Pictures cut square to the mock-up screens, turned by the camera yaw.\nconst mat2 gRot = mat2(0.7071, 0.7071, -0.7071, 0.7071);`)
      .replace(/vec4 texelColor = mix\(texture2D\(map, vMapUv\), texture2D\(map, uv2\), [0-9.]+\);/, `vec4 texelColor = texture2D(map, gRot * vGround / ${SAND});`)
      // No bedrock slabs, outlines nor dark grit of untile's: the mock-ups' sand alone.
      .replace('float slab = smoothstep(0.6, 0.62, n);', 'float slab = 0.0;')
      .replace('float rim = smoothstep(0.585, 0.6, n) - slab;', 'float rim = 0.0;')
      .replace('texelColor.rgb *= 1.0 - smoothstep(0.82, 0.86, gNoise(vGround * 3.7)) * 0.25;', '')
      .replace(
        '#include <color_fragment>',
        `{
        vec2 gp = vGround;
        // How far out of the ramps, in tiles (under 0 on them), read at a place pushed about by two noises: their squares never show.
        vec2 astray = (vec2(gNoise(gp * 0.55 + 12.1), gNoise(gp * 0.55 + 71.7)) - 0.5) * 2.2 + (vec2(gNoise(gp * 1.7 + 31.3), gNoise(gp * 1.7 + 3.9)) - 0.5) * 0.8;
        float off = texture2D(rampNear, (gp + astray) / rampSize).r * 8.0 - 3.0;
        vec2 gr = gRot * gp;
        vec3 sand = diffuseColor.rgb;
        vec3 gravel = texture2D(gravelMap, gr / ${GRAVEL}).rgb;
        vec3 pave = texture2D(paveMap, gr / ${PAVE}).rgb;
        vec3 rubble = texture2D(rubbleMap, gr / ${RUBBLE}).rgb;
        vec3 moss = texture2D(mossMap, gr / ${MOSS}).rgb;
        moss = mix(vec3(dot(moss, vec3(0.3, 0.59, 0.11))), moss, 0.25); // mock-up 1: a faint violet, not a vivid one
        // Each zone where a slow noise clears its threshold, its edge broken up by a finer one, then by the pictures'
        // own relief (heightBlend).
        float fp = gFbm(gp * 0.08) + (gNoise(gp * 1.4) - 0.5) * 0.1;
        float zp = smoothstep(0.56, 0.69, fp);
        // Round each paving patch, a wider ring of mock-up 5's rocaille: broken slabs, grit and chips in the cracks.
        float zr = smoothstep(0.47, 0.58, fp);
        float zg = smoothstep(0.62, 0.76, gFbm(gp * 0.1 + 17.3) + (gNoise(gp * 1.7) - 0.5) * 0.12);
        float zm = smoothstep(0.69, 0.8, gFbm(gp * 0.1 + 41.7) + (gNoise(gp * 2.1) - 0.5) * 0.14);
        // Ramps keep the sand alone, as StarCraft II's are the ground they join: the patches fade out round them.
        float bare = smoothstep(0.6, 3.2, off + (gNoise(gp * 0.9) - 0.5) * 1.2);
        // Round the gardens' planters and trees, their island of paving, its edge broken up as any patch's.
        float gm = texture2D(gardenMap, gp / gardenSize).r;
        zp = max(zp, smoothstep(0.4, 0.6, gm + ((gNoise(gp * 0.9 + 3.7) - 0.5) * 0.8 + (gNoise(gp * 2.6 + 1.9) - 0.5) * 0.4) * smoothstep(0.0, 0.15, gm)));
        zp *= bare;
        zr *= bare;
        zg *= bare;
        zm *= bare;
        diffuseColor.rgb = mix(diffuseColor.rgb, gravel, heightBlend(zg, diffuseColor.rgb, gravel));
        diffuseColor.rgb = mix(diffuseColor.rgb, rubble, heightBlend(zr, diffuseColor.rgb, rubble));
        diffuseColor.rgb = mix(diffuseColor.rgb, pave, heightBlend(zp, diffuseColor.rgb, pave));
        diffuseColor.rgb = mix(diffuseColor.rgb, moss, heightBlend(zm, diffuseColor.rgb, moss));
        // The ramps paved, as on mock-up 1, so they read; the sand runs up over them in tongues and lies in drifts on them,
        // and gravel strews their edge (the user, 26/12: « trop carré », « de manière plus organique »).
        vec3 rampStone = texture2D(rampMap, gr / ${RAMP}).rgb;
        float worn = off + (gFbm(gp * 0.4 + 5.3) - 0.5) * 3.0;
        float zq = (1.0 - smoothstep(-1.1, 1.3, worn)) * (1.0 - 0.9 * smoothstep(0.44, 0.6, gFbm(vec2((gp.x - gp.y) * 0.36, (gp.x + gp.y) * 0.8) + 9.4)));
        float strewn = smoothstep(2.2, 0.6, worn) * smoothstep(0.42, 0.7, gFbm(gp * 0.7 + 27.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, gravel, 0.7 * heightBlend(strewn * 0.8, diffuseColor.rgb, gravel));
        float over = dot(rampStone - diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
        diffuseColor.rgb = mix(diffuseColor.rgb, rampStone, smoothstep(0.15, 0.85, zq + over * 5.0 * zq * (1.0 - zq)));
        diffuseColor.rgb *= vColor.ggg;
      }`,
      )
      // Ramps and cliff edges lit as flat ground, as the walls' sand is (layeredWalls): no line of light where a ramp's
      // slope or a wall's foot meets the level ground.
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), 0.6 * clamp((vColor.b - vColor.g) / max(vColor.g, 0.05) * 8.16, 0.0, 1.0))); // 40 % of the slope light kept: the ramp reads');
  };
}

/** How far each point is out of the ramps, two texels a tile: 0 to 1 from three tiles inside to five out. */
function rampNear(map: GameMap): DataTexture {
  const [k, R] = [2, 5];
  const [w, h] = [map.width * k, map.height * k];
  const [out, inn] = [new Float32Array(w * h).fill(R), new Float32Array(w * h).fill(3)];
  const on = (x: number, y: number) => !!tileAt(map, x, y)?.ramp;
  for (let ty = 0; ty < map.height; ty++) for (let tx = 0; tx < map.width; tx++) {
    const ramp = on(tx, ty);
    // Only a ramp's own rim counts, and the ground against it.
    if (![-1, 0, 1].some((j) => [-1, 0, 1].some((i) => on(tx + i, ty + j) !== ramp))) continue;
    const d = ramp ? out : inn;
    const r = ramp ? R : 3;
    for (let y = Math.max(0, (ty - r) * k); y < Math.min(h, (ty + 1 + r) * k); y++) for (let x = Math.max(0, (tx - r) * k); x < Math.min(w, (tx + 1 + r) * k); x++) {
      const [px, py] = [(x + 0.5) / k, (y + 0.5) / k];
      d[y * w + x] = Math.min(d[y * w + x], Math.hypot(px - Math.min(tx + 1, Math.max(tx, px)), py - Math.min(ty + 1, Math.max(ty, py))));
    }
  }
  const data = Uint8Array.from(out, (d, i) => Math.round(((on(((i % w) / k) | 0, (((i / w) | 0) / k) | 0) ? -inn[i] : d) + 3) / 8 * 255));
  const t = new DataTexture(data, w, h, RedFormat);
  t.unpackAlignment = 1; // rows of any width
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** The islands of paving the gardens' planters and trees stand on (garden.ts), as a map-wide mask the ground reads. */
const gardenMap = { value: new DataTexture(new Uint8Array(1), 1, 1, RedFormat) };
const gardenSize = { value: new Vector2(1, 1) };
gardenMap.value.needsUpdate = true;

/** Lays the gardens' islands: a disc `r` tiles round each spot, two texels a tile, soft at its edge. */
export function gardenPaving(spots: { x: number; z: number; r: number }[], w: number, h: number): void {
  const k = 2;
  const data = new Uint8Array(w * k * h * k);
  for (const { x, z, r } of spots)
    for (let j = Math.max(0, Math.floor((z - r) * k)); j < Math.min(h * k, Math.ceil((z + r) * k)); j++)
      for (let i = Math.max(0, Math.floor((x - r) * k)); i < Math.min(w * k, Math.ceil((x + r) * k)); i++) {
        const d = Math.hypot((i + 0.5) / k - x, (j + 0.5) / k - z) / r;
        const o = j * w * k + i;
        data[o] = Math.max(data[o], Math.round(Math.min(1, Math.max(0, (1 - d) * 2.5)) * 255));
      }
  const t = new DataTexture(data, w * k, h * k, RedFormat);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  gardenMap.value.dispose();
  gardenMap.value = t;
  gardenSize.value.set(w, h);
}

/**
 * The violet gardens' cliff walls: the mock-ups' layered rock, smooth-shaded; along their worn top, the ground's sand
 * drifting over it (rows told by a lower blue, terrain.ts cliffWall), so the edge is no ruled line between two pictures.
 */
export function layeredWalls(m: MeshStandardMaterial, sand: Texture): void {
  m.flatShading = false;
  m.map = violetPictures().cliff;
  m.map.repeat.set(0.7, 0.7); // the walls' uv run 1 per 3 tiles: the picture over 4.3 tiles, about six strata a level high, as on mock-up 1
  m.normalMap = null;
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `walls${key()}`;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    shader.uniforms.sandMap = { value: sand };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWall;\nvarying vec3 vWallN;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWallN = mat3(modelMatrix) * objectNormal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWall;\nvarying vec3 vWallN;\nuniform sampler2D sandMap;\nconst mat2 gRot = mat2(0.7071, 0.7071, -0.7071, 0.7071);\nfloat gSandK = 0.0;\n${BLEND}`)
      // The picture projected along the wall by its own facing, blended where it turns (terrain.ts: uv by position only,
      // so a corner's points merge): no seam where a wall turns, the strata run on round it.
      .replace(
        '#include <map_fragment>',
        `{
        vec2 wq = pow(abs(normalize(vWallN).xz), vec2(3.0));
        wq /= max(wq.x + wq.y, 1e-4);
        float sc = ${(0.7 / 3).toFixed(4)};
        diffuseColor *= texture2D(map, vec2(vWall.z, vWall.y) * sc) * wq.x + texture2D(map, vec2(vWall.x, vWall.y) * sc) * wq.y;
      }`,
      )
      .replace(
        '#include <color_fragment>',
        `{
        vec3 sand = texture2D(sandMap, gRot * vWall.xz / ${SAND}).rgb;
        // How far down the sand reaches, broken up by the rock's own relief and a little noise along the wall.
        float k = clamp((vColor.g - vColor.b) / max(vColor.g, 0.01) * 2.0, 0.0, 1.0);
        // Deeper in places, shallower in others, along the wall: its line never the wall's straight top.
        float w = 0.5 + 0.3 * sin(vWall.x * 1.3 + vWall.z * 0.9) * sin(vWall.x * 0.7 - vWall.z * 1.6) + 0.2 * sin(vWall.x * 3.7 - vWall.z * 2.9);
        k = clamp(k * (0.4 + w) * 1.3 - 0.15, 0.0, 1.0);
        gSandK = heightBlend(k, diffuseColor.rgb, sand);
        diffuseColor.rgb = mix(diffuseColor.rgb, sand, gSandK);
        diffuseColor.rgb *= vColor.ggg;
      }`,
      )
      // The sand lit as the ground it runs on from, facing up: no line of light where the wall leaves the ground.
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), gSandK));');
  };
}
