import { Color, ShaderChunk, Vector2 } from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { Biome } from './biome';

/**
 * On trial (backlog 726, the user 30/12): another art direction, « dessin animé plus réaliste », after his two chosen
 * pictures (a desert late in the afternoon, a volcano by night). Matte worn matter, no ink line, walls turned from
 * the light one quiet mass of coloured shade, details only where the light falls, a palette drawn together.
 * Behind `localStorage['xcraft.essai.da'] = '1'` (or `?da=1`); without it nothing here runs.
 */
export const DA: boolean = (() => {
  try {
    return new URLSearchParams(location.search).get('da') === '1' || (new URLSearchParams(location.search).get('da') !== '0' && localStorage.getItem('xcraft.essai.da') === '1');
  } catch {
    return false; // no page (tests)
  }
})();

/** The trial's light and palette for the planets it draws; any other planet as it is. */
export function daBiome(b: Biome): Biome {
  if (!DA) return b;
  // Late afternoon: a low orange sun from the upper left of the screen, long shadows, slate-blue shade; ochre and dusty rose ground.
  if (b.id === 'desert')
    return {
      ...b,
      levels: [new Color(0xb9805a), new Color(0xb27c5e), new Color(0xc69a78)],
      patch: new Color(0x80604e),
      sand: new Color(0xd09c74),
      ramp: new Color(0xc8926c),
      rock: new Color(0xa87662),
      rockDark: new Color(0x3c3446),
      wall: b.wall && { ...b.wall, top: new Color(1.0, 0.88, 0.8), foot: new Color(0.3, 0.25, 0.3) },
      sun: { color: 0xffb070, intensity: 4.2 },
      sky: { color: 0x6078c0, ground: 0x4a3c50, intensity: 0.75 },
      sunFrom: [-36, 21, 2],
      exposure: 1.0,
      warmShadows: 0,
      chasm: { ...b.chasm, floor: new Color(0x4a3440), void: new Color(0x0c0a14), mist: new Color(0x7a6a80) },
    };
  // A clear blue night: faint moonlight from the upper left, deep blue never black; the lava the one strong light.
  if (b.id === 'volcan')
    return {
      ...b,
      sun: { color: 0x9db8ff, intensity: 1.7 },
      sky: { color: 0x34509c, ground: 0x5a2812, intensity: 1.0 },
      sunFrom: [-34, 26, 0],
      exposure: 1.15,
      warmShadows: 0,
      decorTint: new Color(0.42, 0.42, 0.5),
    };
  return b;
}

let patched = false;
/**
 * Every lit material at once, through three's own shader chunks (before any material compiles): matte, hardly any
 * metal shine; and out of the direct light a surface shows its picture blurred to a quiet mass (a high mip of it),
 * its details coming in with the light.
 */
export function daShaders(): void {
  if (!DA || patched) return;
  patched = true;
  ShaderChunk.roughnessmap_fragment += '\nroughnessFactor = max(roughnessFactor, 0.78);\n';
  ShaderChunk.metalnessmap_fragment += '\nmetalnessFactor *= 0.3;\n';
  ShaderChunk.lights_fragment_end += /* glsl */ `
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
        c.rgb = mix(vec3(l), c.rgb, mix(0.92, 1.12, lit));
        c.rgb *= mix(vec3(0.84, 0.92, 1.16), vec3(1.05, 1.0, 0.92), lit);
        c.rgb += vec3(0.006, 0.008, 0.014) * (1.0 - lit) * smoothstep(0.0, 0.01, l); // the dark past the map's edge stays black
        vec2 v = vUv - 0.5;
        c.rgb *= 1.0 - dot(v, v) * 0.3;
        gl_FragColor = c;
      }`,
  });
}
