import type { MeshStandardMaterial, Texture } from 'three';
import { picture } from './textures';

/**
 * The violet gardens' pictures, taken from the validated mock-ups (made seamless and seen from above; tools/biomes/
 * textures.sh): the sand is the planet's ground picture (violet-sol); here the paving, gravel and moss mixed into it,
 * the ramps' cobbles and the cliffs' rock. Loaded once.
 */
let pics: Record<'pave' | 'rubble' | 'gravel' | 'moss' | 'ramp' | 'cliff', Texture> | undefined;
export function violetPictures(): NonNullable<typeof pics> {
  return (pics ??= {
    pave: picture('violet-pavage', true),
    rubble: picture('violet-rocaille', true),
    gravel: picture('violet-gravier', true),
    moss: picture('violet-mousse', true),
    ramp: picture('violet-rampe', true),
    cliff: picture('violet-falaise', true),
  });
}

/** The stones' grey: mock-up 1's boulders, averaged, lifted to their brightness under the game's light. */
export const STONE_GREY = 0x7a7684;

/** World tiles one repeat of each picture covers (across, deep): the mock-ups' own scale, about 54 px a tile. */
const SAND = 'vec2(9.3, -4.85)'; // deep axis flipped: the pictures' rows run down the screen
const PAVE = 'vec2(3.5, -2.97)';
const GRAVEL = 'vec2(2.5)';
const RUBBLE = 'vec2(5.2, -5.5)';
const MOSS = 'vec2(2.5)';
const RAMP = 'vec2(1.2, -1.05)';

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
    // One sample of the sand, not untile's two crossed ones (which blur its ripples).
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D paveMap;\nuniform sampler2D gravelMap;\nuniform sampler2D rubbleMap;\nuniform sampler2D mossMap;\nuniform sampler2D rampMap;\n${BLEND}\n// Pictures cut square to the mock-up screens, turned by the camera yaw.\nconst mat2 gRot = mat2(0.7071, 0.7071, -0.7071, 0.7071);`)
      .replace(/vec4 texelColor = mix\(texture2D\(map, vMapUv\), texture2D\(map, uv2\), [0-9.]+\);/, `vec4 texelColor = texture2D(map, gRot * vGround / ${SAND});`)
      // No bedrock slabs, outlines nor dark grit of untile's: the mock-ups' sand alone.
      .replace('float slab = smoothstep(0.6, 0.62, n);', 'float slab = 0.0;')
      .replace('float rim = smoothstep(0.585, 0.6, n) - slab;', 'float rim = 0.0;')
      .replace('texelColor.rgb *= 1.0 - smoothstep(0.82, 0.86, gNoise(vGround * 3.7)) * 0.25;', '')
      .replace(
        '#include <color_fragment>',
        `{
        vec2 gp = vGround;
        vec2 gr = gRot * gp;
        vec3 sand = diffuseColor.rgb;
        vec3 gravel = texture2D(gravelMap, gr / ${GRAVEL}).rgb;
        vec3 pave = texture2D(paveMap, gr / ${PAVE}).rgb;
        vec3 rubble = texture2D(rubbleMap, gr / ${RUBBLE}).rgb;
        vec3 moss = texture2D(mossMap, gr / ${MOSS}).rgb;
        // Each zone where a slow noise clears its threshold, its edge broken up by a finer one, then by the pictures'
        // own relief (heightBlend).
        float fp = gFbm(gp * 0.08) + (gNoise(gp * 1.4) - 0.5) * 0.1;
        float zp = smoothstep(0.56, 0.69, fp);
        // Round each paving patch, a wider ring of mock-up 5's rocaille: broken slabs, grit and chips in the cracks.
        float zr = smoothstep(0.47, 0.58, fp);
        float zg = smoothstep(0.62, 0.76, gFbm(gp * 0.1 + 17.3) + (gNoise(gp * 1.7) - 0.5) * 0.12);
        float zm = smoothstep(0.64, 0.77, gFbm(gp * 0.1 + 41.7) + (gNoise(gp * 2.1) - 0.5) * 0.14);
        diffuseColor.rgb = mix(diffuseColor.rgb, gravel, heightBlend(zg, diffuseColor.rgb, gravel));
        diffuseColor.rgb = mix(diffuseColor.rgb, rubble, heightBlend(zr, diffuseColor.rgb, rubble));
        diffuseColor.rgb = mix(diffuseColor.rgb, pave, heightBlend(zp, diffuseColor.rgb, pave));
        diffuseColor.rgb = mix(diffuseColor.rgb, moss, heightBlend(zm, diffuseColor.rgb, moss));
        // Ramps: the mock-ups' cobbled tracks, with neither sand ripples nor patches. A ramp's vertices carry a blue
        // marker (the biome's ramp colour); the rest of the colour is a plain grey.
        diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(rampMap, gr / ${RAMP}).rgb, smoothstep(0.06, 0.16, vColor.b - vColor.g));
        diffuseColor.rgb *= vColor.ggg;
      }`,
      );
  };
}

/** The violet gardens' cliff walls: the mock-ups' layered rock, smooth-shaded. */
export function layeredWalls(m: MeshStandardMaterial): void {
  m.flatShading = false;
  m.map = violetPictures().cliff;
  m.map.repeat.set(1.36, 2.6); // the walls' uv run 1 per 3 tiles: the picture over 2.2 tiles across, 1.15 high, as on mock-up 1
  m.normalMap = null;
}
