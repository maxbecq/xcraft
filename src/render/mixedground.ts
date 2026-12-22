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
export function mixedGround(m: MeshStandardMaterial): void {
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
    shader.uniforms.gardenMap = gardenMap;
    shader.uniforms.gardenSize = gardenSize;
    // One sample of the sand, not untile's two crossed ones (which blur its ripples).
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D paveMap;\nuniform sampler2D gravelMap;\nuniform sampler2D rubbleMap;\nuniform sampler2D mossMap;\nuniform sampler2D rampMap;\nuniform sampler2D gardenMap;\nuniform vec2 gardenSize;\n${BLEND}\n// Pictures cut square to the mock-up screens, turned by the camera yaw.\nconst mat2 gRot = mat2(0.7071, 0.7071, -0.7071, 0.7071);`)
      .replace(/vec4 texelColor = mix\(texture2D\(map, vMapUv\), texture2D\(map, uv2\), [0-9.]+\);/, `vec4 texelColor = texture2D(map, gRot * vGround / ${SAND});`)
      // No bedrock slabs, outlines nor dark grit of untile's: the mock-ups' sand alone.
      .replace('float slab = smoothstep(0.6, 0.62, n);', 'float slab = 0.0;')
      .replace('float rim = smoothstep(0.585, 0.6, n) - slab;', 'float rim = 0.0;')
      .replace('texelColor.rgb *= 1.0 - smoothstep(0.82, 0.86, gNoise(vGround * 3.7)) * 0.25;', '')
      .replace(
        '#include <color_fragment>',
        `{
        vec2 gp = vGround;
        // The ramp marker as a share of the grey, so the levels' brightness and the walls' dark foot leave it as it is.
        float rampMark = (vColor.b - vColor.g) / max(vColor.g, 0.05) * 0.816;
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
        // Ramps keep the sand alone, as StarCraft II's are the ground they join: the patches fade out round them, the
        // fade broken up by noise and the pictures' relief, never on the ramp's straight edge. A blue marker on the
        // corners a ramp touches (terrain.ts); the rest of the colour is a plain grey.
        float bare = 1.0 - clamp(rampMark / 0.2 + (gNoise(gp * 0.9) - 0.5) * 0.8, 0.0, 1.0);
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
        // The ramps paved, as on mock-up 1, so they read: inside the marker, the edge broken up by noise and the
        // stones' own relief (the ramp's sides are jagged walls, terrain.ts edgeJag).
        vec3 rampStone = texture2D(rampMap, gr / ${RAMP}).rgb;
        float zq = smoothstep(0.3, 0.85, rampMark / 0.11 + (gNoise(gp * 1.1 + 5.3) - 0.5) * 0.6); // a wide fade, as an airbrush's (StarCraft II)
        diffuseColor.rgb = mix(diffuseColor.rgb, rampStone, heightBlend(zq, diffuseColor.rgb, rampStone));
        diffuseColor.rgb *= vColor.ggg;
      }`,
      )
      // Ramps and cliff edges lit as flat ground, as the walls' sand is (layeredWalls): no line of light where a ramp's
      // slope or a wall's foot meets the level ground.
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), 0.6 * clamp((vColor.b - vColor.g) / max(vColor.g, 0.05) * 8.16, 0.0, 1.0))); // 40 % of the slope light kept: the ramp reads');
  };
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

/** How far the beds of the chasm's rocks dip towards the view, per tile of x and of z. */
export const ROCK_DIP = 0.28;
/**
 * The chasm's rocks (render/crags.ts, told by their `sink`): the picture across the view, which they all face, its beds
 * dipping towards it, so seen from above they run on nearly level round every corner and over the tops, there fainter.
 */
const ROCKS = `if (vSink > 50.0) {
          vec2 across = vec2((vWall.x - vWall.z) * 0.7071, vWall.y - (vWall.x + vWall.z) * ${ROCK_DIP}) * sc;
          diffuseColor.rgb = mix(texture2D(map, across).rgb, texture2D(map, across, 4.0).rgb, 0.5 * smoothstep(0.25, 0.6, normalize(vWallN).y));
        }`;
/** Hewn faces under the ground: most of each triangle's own normal, the rest smooth. */
const HEWN = `
normal = normalize(mix(normal, normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), 0.65 * smoothstep(-0.1, -0.5, vWall.y)));`;

/**
 * The violet gardens' cliff walls: the mock-ups' layered rock, smooth-shaded; along their worn top, the ground's sand
 * drifting over it (rows told by a lower blue, terrain.ts cliffWall), so the edge is no ruled line between two pictures.
 * `craggy`: under the ground (y < 0), blocks and ledges (render/crags.ts), hewn faces.
 */
export function layeredWalls(m: MeshStandardMaterial, sand: Texture, craggy = false): void {
  m.flatShading = false;
  m.map = violetPictures().cliff;
  m.map.repeat.set(0.7, 0.7); // the walls' uv run 1 per 3 tiles: the picture over 4.3 tiles, about six strata a level high, as on mock-up 1
  m.normalMap = null;
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `walls${craggy ? 'crags' : ''}${key()}`;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    shader.uniforms.sandMap = { value: sand };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWall;\nvarying vec3 vWallN;${craggy ? '\nattribute float sink;\nvarying float vSink;' : ''}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWallN = mat3(modelMatrix) * objectNormal;' + (craggy ? '\nvSink = sink;' : ''));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWall;\nvarying vec3 vWallN;${craggy ? '\nvarying float vSink;' : ''}\nuniform sampler2D sandMap;\nconst mat2 gRot = mat2(0.7071, 0.7071, -0.7071, 0.7071);\nfloat gSandK = 0.0;\n${BLEND}`)
      // The picture projected along the wall by its own facing, blended where it turns (terrain.ts: uv by position only,
      // so a corner's points merge): no seam where a wall turns, the strata run on round it.
      .replace(
        '#include <map_fragment>',
        `{
        vec2 wq = pow(abs(normalize(vWallN).xz), vec2(3.0));
        wq /= max(wq.x + wq.y, 1e-4);
        float sc = ${(0.7 / 3).toFixed(4)};
        diffuseColor *= texture2D(map, vec2(vWall.z, vWall.y) * sc) * wq.x + texture2D(map, vec2(vWall.x, vWall.y) * sc) * wq.y;
        ${craggy ? ROCKS : ''}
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
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), gSandK));' + (craggy ? HEWN : ''));
  };
}
