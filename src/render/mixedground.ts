import type { MeshStandardMaterial, Texture } from 'three';
import { picture } from './textures';

/**
 * The violet gardens' pictures, taken from the validated mock-ups (made seamless and seen from above; tools/biomes/
 * textures.sh): the sand is the planet's ground picture (violet-sol); here the paving, gravel and moss mixed into it,
 * the cliffs' rock and the stones'. Loaded once.
 */
let pics: Record<'pave' | 'gravel' | 'moss' | 'cliff' | 'stone', Texture> | undefined;
export function violetPictures(): NonNullable<typeof pics> {
  return (pics ??= {
    pave: picture('violet-pavage', true),
    gravel: picture('violet-gravier', true),
    moss: picture('violet-mousse', true),
    cliff: picture('violet-falaise', true),
    stone: picture('violet-roche', true),
  });
}

/** World tiles one repeat of each picture covers (across, deep): the mock-ups' own scale, about 54 px a tile. */
const SAND = 'vec2(9.3, -4.85)'; // deep axis flipped: the pictures' rows run down the screen
const PAVE = 'vec2(3.5, -2.97)';
const GRAVEL = 'vec2(2.5)';
const MOSS = 'vec2(2.5)';

/**
 * The ground mixed in patches (Biome.mixed, backlog 76; mock-up 5): over the sand, wide patches of the mock-ups' hexagonal
 * paving, of their gravel and of their violet moss, each fading softly into the next. Chained after terrain.ts untile(),
 * whose vGround, gNoise and gFbm it reads: a few noise reads and four picture reads per pixel (noise from a texture at
 * the basse level, as untile's).
 */
export function mixedGround(m: MeshStandardMaterial): void {
  const { pave, gravel, moss } = violetPictures();
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `mixed${key()}`;
  // The sand picture as it is on the mock-up: its shading is in the picture, so no normal map.
  m.normalMap = null;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    shader.uniforms.paveMap = { value: pave };
    shader.uniforms.gravelMap = { value: gravel };
    shader.uniforms.mossMap = { value: moss };
    // One sample of the sand, not untile's two crossed ones (which blur its ripples).
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D paveMap;\nuniform sampler2D gravelMap;\nuniform sampler2D mossMap;\n// Pictures cut square to the mock-up screens, turned by the camera yaw.\nconst mat2 gRot = mat2(0.7071, 0.7071, -0.7071, 0.7071);')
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
        // Each zone where a slow noise clears its threshold, its edge broken up by a finer one.
        float pave = smoothstep(0.6, 0.65, gFbm(gp * 0.08) + (gNoise(gp * 1.4) - 0.5) * 0.1);
        float gravel = smoothstep(0.66, 0.72, gFbm(gp * 0.1 + 17.3) + (gNoise(gp * 1.7) - 0.5) * 0.12);
        float moss = smoothstep(0.68, 0.73, gFbm(gp * 0.1 + 41.7) + (gNoise(gp * 2.1) - 0.5) * 0.14);
        diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(gravelMap, gr / ${GRAVEL}).rgb, gravel);
        diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(paveMap, gr / ${PAVE}).rgb, pave);
        diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(mossMap, gr / ${MOSS}).rgb, moss);
      }
      #include <color_fragment>`,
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
