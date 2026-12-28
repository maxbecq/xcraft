import { type LightShadow, type Material, type MeshDepthMaterial, ShaderChunk } from 'three';
import type { Biome } from './biome';

/**
 * How many times as deep the shadow a unit casts lies on the pool rooms' floors (the user, 28/12), where a weak sun under a
 * white sky left the units next to none (a 9 % darker floor). The units' depth materials sign their shadow in the shadow
 * map's colour, which three fills and never reads: the rooms' own shadows stay as they are, and no pass nor draw is added.
 */
export const castDepth = (biome: Pick<Biome, 'id'>): number | undefined => (biome.id === 'bains' ? 3.6 : undefined);

/** Signs what a unit's depth material draws: alpha 0, where all else, and the cleared map, leaves 1. */
export function signCast(depth: MeshDepthMaterial): MeshDepthMaterial {
  depth.customProgramCacheKey = () => 'unit cast';
  depth.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(/}\s*$/, '\tgl_FragColor.a = 0.0;\n}\n');
  };
  return depth;
}

/** Deepens the units' cast shadow on a material: past 1, it eats into the sky's light too. */
export function deepenCast(m: Material, times: number, shadow: () => LightShadow | undefined): void {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}|cast ${times}`; // no other material takes this shader
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    // Read at each draw: three makes the map at the first shadow, and again when its size changes.
    shader.uniforms.castMap = { get value() { return shadow()?.map?.texture ?? null; } };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  uniform sampler2D castMap;
  float castDeeper( vec4 at, vec2 size ) {
    // The five taps reach as far as the shadow's own soft edge.
    vec2 p = at.xy / at.w, d = 1.5 / size;
    float a = min( min( texture2D( castMap, p + d ).a, texture2D( castMap, p - d ).a ),
      min( texture2D( castMap, p + vec2( d.x, - d.y ) ).a, texture2D( castMap, p + vec2( - d.x, d.y ) ).a ) );
    return mix( ${times.toFixed(2)}, 1.0, min( a, texture2D( castMap, p ).a ) );
  }
#endif`)
      .replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replace(
        'directionalLightShadow.shadowIntensity,',
        'directionalLightShadow.shadowIntensity * castDeeper( vDirectionalShadowCoord[ i ], directionalLightShadow.shadowMapSize ),',
      ));
  };
}
