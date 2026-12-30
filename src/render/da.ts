import { Color, ShaderChunk, Vector2 } from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { DA } from '../da';
import type { Biome } from './biome';

/**
 * On trial (backlog 726, the user 30/12): another art direction, « dessin animé plus réaliste », after his two chosen
 * pictures (a desert late in the afternoon, a volcano by night). Matte worn matter, no ink line, walls turned from
 * the light one quiet mass of coloured shade, details only where the light falls, a palette drawn together.
 * Behind the trial key (src/da.ts); without it nothing here runs.
 */
export { DA };

/** The trial's light and palette for the planets it draws; any other planet as it is. */
export function daBiome(b: Biome): Biome {
  if (!DA) return b;
  // Late afternoon: a low orange sun from the upper left of the screen, long shadows, slate-blue shade; ochre and dusty rose ground.
  if (b.id === 'desert')
    return {
      ...b,
      levels: [new Color(0xc4a48e), new Color(0xbc9e8e), new Color(0xd0b8a4)],
      patch: new Color(0x8a6c60),
      sand: new Color(0xd2aa8c),
      ramp: new Color(0xc8a084),
      rock: new Color(0xa87662),
      rockDark: new Color(0x3c3446),
      wall: b.wall && { ...b.wall, top: new Color(1.0, 0.88, 0.8), foot: new Color(0.3, 0.25, 0.3) },
      sun: { color: 0xffd6b0, intensity: 4.4 },
      sky: { color: 0x7484d4, ground: 0x5a4a66, intensity: 1.0 },
      sunFrom: [-30, 22, 18],
      exposure: 1.08,
      warmShadows: 0,
      decorTint: new Color(0.8, 0.72, 0.62), // the pale trees and bushes brought down into the palette
      chasm: { ...b.chasm, floor: new Color(0x4a3440), void: new Color(0x0c0a14), mist: new Color(0x7a6a80) },
    };
  // A clear blue night: faint moonlight from the upper left, deep blue never black; the lava the one strong light.
  if (b.id === 'volcan')
    return {
      ...b,
      sun: { color: 0xa8c0ff, intensity: 3.8 },
      sky: { color: 0x3a56a8, ground: 0x8a3a14, intensity: 1.05 },
      sunFrom: [-30, 26, 18],
      exposure: 1.25,
      warmShadows: 0,
      decorTint: new Color(0.42, 0.42, 0.5),
      veins: new Color(0xd04c10),
    };
  return b;
}

let patched = false;
/**
 * Every lit material at once, through three's own shader chunks (before any material compiles): matte, hardly any
 * metal shine; and out of the direct light a surface shows its picture blurred to a quiet mass (a high mip of it),
 * its details coming in with the light. `night`: the volcano's night.
 */
export function daShaders(night = false): void {
  if (!DA || patched) return;
  patched = true;
  // By night the volcano's near-black basalt is lifted to a blue one can read (« deep blue but never black »).
  if (night) ShaderChunk.roughnessmap_fragment += '\n#ifdef DA_SCENERY\n  diffuseColor.rgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(0.72)) * 1.1;\n#else\n  diffuseColor.rgb *= 0.72; // the models sink into the night, marble too\n#endif\n';
  ShaderChunk.roughnessmap_fragment += '\nroughnessFactor = max(roughnessFactor, 0.92);\n';
  ShaderChunk.metalnessmap_fragment += '\nmetalnessFactor *= 0.3;\n';
  // The models (all but the scenery, which the fog of war marks: terrain.ts fogMaterial): their paint faded and worn,
  // a little paler, with slow stains.
  // (in the roughness chunk: after the models' own repainting of their picture, the team colour's too)
  ShaderChunk.roughnessmap_fragment += /* glsl */ `
  #ifndef DA_SCENERY
  {
    vec3 daC = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(0.86)); // (a repainted picture can dip under zero: a NaN would black the whole frame out)
    float daL = dot(daC, vec3(0.3, 0.6, 0.1));
    daC = mix(daC, vec3(daL) * vec3(1.04, 1.0, 0.94), 0.2) / (1.0 + 0.4 * daL); // whites held under the sun's colour, not burnt out
    #ifdef USE_MAP
      vec2 daP = vMapUv * 23.0;
      daC *= 1.0 + 0.07 * sin(daP.x + 1.7 * sin(daP.y * 0.7)) * sin(daP.y * 1.3 + 1.3 * sin(daP.x * 0.9));
    #endif
    diffuseColor.rgb = daC + 0.035 * (1.0 - daL); // dark paint faded: a wall in the shade is a slate mass, not a black one
  }
  #endif
  `;
  ShaderChunk.lights_fragment_end += /* glsl */ `
  #ifndef DA_SCENERY
    // the lamps put out: warm ones (windows, lanterns) by half, cold ones (cyan lines, team glow) nearly whole
    totalEmissiveRadiance *= mix(0.14, 0.5, smoothstep(-0.02, 0.08, totalEmissiveRadiance.r - totalEmissiveRadiance.b));
  #endif
  #ifdef USE_MAP
  {
    float daLit = smoothstep(0.04, 0.32, dot(reflectedLight.directDiffuse, vec3(0.3, 0.6, 0.1)) / max(dot(material.diffuseColor, vec3(0.3, 0.6, 0.1)), 0.02));
    vec3 daFlat = textureLod(map, vMapUv, 4.0).rgb / max(texture2D(map, vMapUv).rgb, vec3(0.02));
    reflectedLight.indirectDiffuse *= mix(clamp(daFlat, 0.0, 3.0), vec3(1.0), daLit);
  }
  #endif
  `;
}

/**
 * The trial's grade in place of the ink lines (render/ink.ts): no line, no paper grain; shade pulled to slate blue,
 * light to a warm ochre, blacks lifted a little (matte), a soft vignette. Before tone mapping, as the ink pass.
 */
export function daPass(): ShaderPass {
  return new ShaderPass({
    uniforms: { tDiffuse: { value: null }, resolution: { value: new Vector2(1, 1) }, warmShadows: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; varying vec2 vUv;
      void main() {
        vec4 c = texture2D(tDiffuse, vUv);
        float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
        float lit = smoothstep(0.02, 0.3, l);
        c.rgb = mix(vec3(l), c.rgb, mix(0.92, 0.97, lit));
        c.rgb *= mix(vec3(0.8, 0.92, 1.3), vec3(1.05, 1.0, 0.92), lit);
        c.rgb += vec3(0.011, 0.014, 0.028) * (1.0 - lit) * smoothstep(0.0, 0.01, l); // the dark past the map's edge stays black
        vec2 v = vUv - 0.5;
        c.rgb *= 1.0 - dot(v, v) * 0.3;
        gl_FragColor = c;
      }`,
  });
}
