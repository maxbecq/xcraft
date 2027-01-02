import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, LinearFilter, type Material, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhysicalMaterial, MeshStandardMaterial, type Object3D, RGBAFormat, RepeatWrapping, SRGBColorSpace, ShaderChunk, type ShaderMaterial, SpotLight, SpriteMaterial, UnsignedByteType, Vector2, Vector3 } from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { DA } from '../da';
import type { Biome } from './biome';
import { type GameMap, heightAt } from '../map';
import { canvas2d } from './canvas';
import { KeptTexture } from './kept';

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
      sky: { color: 0x7484d4, ground: 0x86665c, intensity: 1.0 }, // (the sand's warm bounce in the shade)
      sunFrom: [-30, 22, 18],
      exposure: 1.08,
      warmShadows: 0,
      decorTint: new Color(0.8, 0.72, 0.62), // the pale trees and bushes brought down into the palette
      chasm: { ...b.chasm, floor: new Color(0x4a3440), void: new Color(0x0c0a14), mist: new Color(0x7a6a80) },
    };
  // A clear night: the ground a dark slate blue, never black; a pale moon from the upper left whose shadows show; the
  // lava and the windows the strong lights (their glow on the ground and the walls: DaGlow below).
  if (b.id === 'volcan')
    return {
      ...b,
      sun: { color: 0xb4c6ff, intensity: 2.8 },
      sky: { color: 0x3a4c7a, ground: 0x242a48, intensity: 3.2 },
      sunFrom: [-30, 26, 18],
      exposure: 1.15,
      warmShadows: 0,
      decorTint: new Color(0.42, 0.42, 0.5),
      veins: new Color(0xd86410),
      chasm: { ...b.chasm, floor: new Color(0xff7a22), glow: new Color(0xff5a10) },
    };
  // A polar morning: a low cold sun grazing the snow, never burnt out, long blue shadows; the ice's cracks fainter.
  if (b.id === 'glace')
    return {
      ...b,
      levels: [new Color(0xb4c2cf), new Color(0xc2ced9), new Color(0xd6dfe8)],
      patch: new Color(0x8699ab),
      sand: new Color(0xe0e9f2),
      ramp: new Color(0xb8c8d8),
      wall: b.wall && { ...b.wall, top: new Color(1.62, 1.72, 1.86), foot: new Color(0.62, 0.7, 0.84) },
      veins: new Color(0x255c77),
      relief: 0.4,
      sun: { color: 0xf8f5ee, intensity: 4.6 },
      sky: { color: 0x9cadc4, ground: 0x848c95, intensity: 2.3 },
      sunFrom: [-30, 22, 18],
      exposure: 1.0,
      warmShadows: 0,
      decorTint: new Color(0.72, 0.8, 0.94),
      chasm: { ...b.chasm, floor: new Color(0x587a8a), glow: new Color(0x1c3c4c), drifts: 0.2 },
    };
  // The sanctuary by a clear night (the user 31/12: « une version sombre, plus nocturne, avec des verts profonds »): a cold
  // low moon and its long shadows, emerald stone, its braziers the one warm light (DaGlow below).
  if (b.id === 'sanctuaire')
    return {
      ...b,
      sun: { color: 0xcedcec, intensity: 4.1 },
      sky: { color: 0x4a40a8, ground: 0x383066, intensity: 2.7 },
      sunFrom: [-30, 24, 18],
      exposure: 1.2,
      decorTint: new Color(0.74, 0.66, 0.5),
    };
  return b;
}

/**
 * The Z's and the gods' own share of the trial (daShaders reads DA_CAMP): their warm paint, rust and gold, stays warm in
 * the shade, and the Z's screens stay lit (the user's picture of the night: rust hulls, cyan windows). `DA_DIM`: their
 * additive halos and auras, held back so the body reads. Called on each copy of a model (models.ts); a material shared
 * with the other camps (the team colours', unnamed, the plain parts' `surface`) is left as it is.
 */
export function daCamp(g: Object3D, faction: string | undefined, dark = false): void {
  if (!DA || (faction !== 'z' && faction !== 'dieux')) return;
  g.traverse((o) => {
    for (const m of [(o as Mesh).material ?? []].flat()) {
      if (m.blending === AdditiveBlending) {
        if (m.defines?.DA_DIM !== undefined) continue;
        m.defines = { ...m.defines, DA_DIM: '' };
        const s = m as ShaderMaterial;
        if (s.isShaderMaterial) s.fragmentShader = s.fragmentShader.replace(/\}\s*$/, '  gl_FragColor.rgb *= 0.7;\n}');
      } else if (m.name && m.name !== 'surface' && !m.name.startsWith('team')) {
        (m.defines ??= {}).DA_CAMP = faction === 'z' ? 1 : 2;
        if (dark) m.defines.DA_DARK = '';
      }
    }
  });
}

let patched = false;
let nightMode = false;
let planet = '';
/** The trial's night (the volcano): its glow takes a picture's place in every material, the grey room's reflection gives its own up (render/post.ts). */
export const daNight = (): boolean => nightMode;
/**
 * Every lit material at once, through three's own shader chunks (before any material compiles): matte, hardly any
 * metal shine; and out of the direct light a surface shows its picture blurred to a quiet mass (a high mip of it),
 * its details coming in with the light. `id`: the planet's; the volcano's is a night.
 */
export function daShaders(id = ''): void {
  const night = id === 'volcan';
  if (!DA || patched) return;
  patched = true;
  const moon = id === 'sanctuaire';
  nightMode = night || moon;
  planet = id;
  // A copy keeps its camp's mark: three's own copies drop the defines.
  for (const { prototype: p } of [MeshStandardMaterial, MeshPhysicalMaterial, MeshLambertMaterial, MeshBasicMaterial, SpriteMaterial] as { prototype: Material }[]) {
    const copy = p.copy;
    p.copy = function (this: Material, from: Material) {
      copy.call(this, from);
      for (const k of ['DA_CAMP', 'DA_DIM', 'DA_DARK']) if (from.defines?.[k] !== undefined) (this.defines ??= {})[k] = from.defines[k];
      return this;
    };
  }
  ShaderChunk.opaque_fragment += '\n#ifdef DA_DIM\n  gl_FragColor.rgb *= 0.5;\n#endif\n';
  // The scenery: the Humans' paving quiet slate flags; and the slopes one walks (the ramps) cut in steps, a dark riser
  // at each (the user's picture of the desert: stairs hewn up the cliff).
  ShaderChunk.roughnessmap_fragment += /* glsl */ `
  #ifdef DA_PAVING
    diffuseColor.rgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(0.55)) * vec3(0.4, 0.41, 0.47);
  #endif
  #if defined( DA_SCENERY ) && !defined( FLAT_SHADED )
  {
    mat3 daR = transpose(mat3(viewMatrix));
    float daUp = (daR * normalize(vNormal)).y;
    float daS = fract((daR * (-vViewPosition - viewMatrix[3].xyz)).y * 6.4);
    float daRamp = smoothstep(0.995, 0.975, daUp) * smoothstep(0.86, 0.92, daUp);
    diffuseColor.rgb *= 1.0 + daRamp * (0.1 * daS - ${id === 'sanctuaire' ? '0.0' : id === 'glace' ? '0.2' : '0.42'} * smoothstep(0.82, 0.96, daS));
  }
  #endif
  `;
  // By night the volcano's ground, its near-black basalt and its pale slabs alike, is drawn together into one dark
  // slate blue one can read (« deep blue but never black »); the models keep their colours under the moon.
  if (night) ShaderChunk.roughnessmap_fragment += /* glsl */ `
  #ifndef DA_SCENERY
    diffuseColor.rgb *= 0.74; // the models under the moon: no daylight on them
  #endif
  #ifdef DA_SCENERY
  {
    vec3 daN = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(0.55)) * 0.42;
    diffuseColor.rgb = mix(daN, dot(daN, vec3(0.3, 0.6, 0.1)) * vec3(0.8, 0.9, 1.15), 0.6);
  }
  #endif
  `;
  // The sanctuary's stone keeps its green, softened (the user 31/12: « Oui, mais tu peux adoucir la couleur »), paler for the low sun; its plants still green, its dark water still dark, the Z's blue circuits kept.
  if (id === 'sanctuaire') ShaderChunk.roughnessmap_fragment += /* glsl */ `
  #ifdef DA_SCENERY
  {
    vec3 daO = diffuseColor.rgb;
    float daL = max(dot(daO, vec3(0.3, 0.6, 0.1)), 0.0);
    // each matter its own colour (the user 31/12: « elle est devenue trop monocolore »): told apart by the pictures' own hues
    float daGreen = (daO.g - daO.b) / max(daO.g, 0.01);
    float daLeaf = smoothstep(0.13, 0.27, daGreen) * smoothstep(-0.06, 0.06, (daO.g - daO.r) / max(daO.g, 0.01)) * (roughnessFactor < 0.85 ? 0.25 : 1.0) * (1.0 - 0.75 * smoothstep(0.16, 0.26, daL)); // (not the bronze's patina, nor the pale plinths)
    float daBlue = smoothstep(1.12, 1.4, daO.b / max(daO.g, 0.01));
    float daRed = smoothstep(1.15, 1.5, daO.r / max(daO.b, 0.01)) * (1.0 - daLeaf); // the base marks' mosaic, the wood
    // the stone: a grey green, its dark flags cooler, its pale ones warmer
    vec3 daStone = pow(daL, 0.9) * mix(vec3(0.68, 1.0, 0.27), vec3(1.0, 1.26, 0.34), smoothstep(0.08, 0.3, daL));
    vec3 daMoss = pow(min(daL, 0.12), 0.8) * vec3(0.78, 1.7, 0.02);
    vec3 daC = mix(daStone, daO * vec3(1.25, 0.95, 0.72), max(daBlue * 0.9, daRed));
    if (daBlue > daRed) daC = mix(daStone, daO, daBlue);
    daC = mix(daC, daMoss, daLeaf);
    if (roughnessFactor < 0.2) daC = daO * vec3(0.04, 1.65, 0.5); // the basins: deep emerald
    diffuseColor.rgb = daC;
  }
  #endif
  `;
  // Its blues softened (the user 31/12: « une version avec la glace un peu adoucie »), the Z's own blue circuits kept.
  if (id === 'glace') ShaderChunk.roughnessmap_fragment += /* glsl */ `
  #ifdef DA_SCENERY
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), 0.3 * (1.0 - smoothstep(2.0, 2.8, diffuseColor.b / max(diffuseColor.g, 0.01))));
  #endif
  `;
  // The ice planet's frozen lake (its scenery's one smooth sheet) read as a hole onto the sky: pale cracks across it, wide plates.
  if (id === 'glace') ShaderChunk.roughnessmap_fragment += /* glsl */ `
  #if defined( DA_SCENERY ) && !defined( USE_MAP )
  if (roughnessFactor < 0.3) {
    vec2 daQ = (transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz)).xz;
    float daGone = smoothstep(-0.5, 0.7, sin(daQ.x * 0.43 + 1.7 * sin(daQ.y * 0.31)) * sin(daQ.y * 0.37 + 1.3 * sin(daQ.x * 0.23 + 1.0)) + 0.3 * sin(daQ.x * 1.3 + daQ.y * 0.9)); // healed in places
    daQ = mat2(0.86, 0.5, -0.32, 0.55) * daQ * 0.21 + 0.022 * sin(daQ.yx * 3.1) + 0.012 * sin(daQ.yx * 7.7);
    vec2 daI = floor(daQ), daF = fract(daQ);
    float d1 = 9.0, d2 = 9.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(i, j), h = fract(sin(vec2(dot(daI + o, vec2(127.1, 311.7)), dot(daI + o, vec2(269.5, 183.3)))) * 43758.5453);
      float d = length(o + h - daF);
      if (d < d1) { d2 = d1; d1 = d; } else d2 = min(d2, d);
    }
    float e = d2 - d1;
    diffuseColor.rgb += vec3(0.2, 0.26, 0.28) * (0.3 * smoothstep(0.02, 0.002, e) + 0.12 * smoothstep(0.3, 0.0, e)) * daGone;
  }
  #endif
  `;
  ShaderChunk.roughnessmap_fragment += id === 'sanctuaire' ? '\nroughnessFactor = roughnessFactor < 0.2 ? 0.3 : max(roughnessFactor, 0.92);\n' : '\nroughnessFactor = max(roughnessFactor, 0.92);\n';
  ShaderChunk.metalnessmap_fragment += '\nmetalnessFactor *= 0.3;\n';
  // The models (all but the scenery, which the fog of war marks: terrain.ts fogMaterial): their paint faded and worn,
  // a little paler, with slow stains.
  // (in the roughness chunk: after the models' own repainting of their picture, the team colour's too)
  ShaderChunk.roughnessmap_fragment += /* glsl */ `
  #ifdef DA_CAMP
    float daWarm = 0.0;
  #endif
  #ifndef DA_SCENERY
  {
    vec3 daC = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(0.86)); // (a repainted picture can dip under zero: a NaN would black the whole frame out)
    float daL = dot(daC, vec3(0.3, 0.6, 0.1));
    daC = mix(daC, vec3(daL) * vec3(1.04, 1.0, 0.94), 0.3) / (1.0 + 0.4 * daL); // whites held under the sun's colour, not burnt out
    #ifdef USE_MAP
      vec2 daP = vMapUv * 23.0;
      daC *= 1.0 + 0.07 * sin(daP.x + 1.7 * sin(daP.y * 0.7)) * sin(daP.y * 1.3 + 1.3 * sin(daP.x * 0.9));
    #endif
    #ifndef FLAT_SHADED
    {
      // weather on the walls: streaks run down them, blotches lie on what faces the sky, dust gathers; no smooth plastic
      mat3 daR = transpose(mat3(viewMatrix));
      vec3 daW = daR * (-vViewPosition - viewMatrix[3].xyz);
      float daUp = (daR * normalize(vNormal)).y;
      vec2 daQ = mix(vec2((daW.x - daW.z) * 21.0 + 4.0 * sin(daW.y * 2.3 + daW.x), daW.y * 2.4), daW.xz * 9.0, smoothstep(0.5, 0.8, daUp));
      float daN = sin(daQ.x + 2.1 * sin(daQ.y * 1.3 + 0.7)) * sin(daQ.x * 0.37 + 1.9 * sin(daQ.y * 0.61)) + 0.5 * sin(daQ.x * 2.9 + daQ.y * 1.7);
      daC *= 1.0 + 0.09 * daN * smoothstep(0.12, 0.5, daL);
      daC = mix(daC, daC * vec3(1.0, 0.93, 0.84), 0.5 * smoothstep(0.2, 0.9, daN)); // the pale paint yellowed where it weathers
    }
    #endif
    vec3 daLift = vec3(${moon ? '0.075' : '0.035'});
    #ifdef DA_CAMP
      // rust and gold (the gods' cream marble left out): the paint's own colour kept, its dark faded to brown, not to slate
      daWarm = smoothstep(DA_CAMP == 1 ? 0.04 : 0.34, DA_CAMP == 1 ? 0.3 : 0.62, (diffuseColor.r - diffuseColor.b) / max(diffuseColor.r, 0.02)) * smoothstep(-0.25, 0.0, (diffuseColor.r - diffuseColor.g) / max(diffuseColor.r, 0.02));
      vec3 daOwn = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(0.86));
      daC = mix(daC, daOwn * dot(daC, vec3(0.3, 0.6, 0.1)) / max(dot(daOwn, vec3(0.3, 0.6, 0.1)), 0.001), 0.85 * daWarm);
      daLift = mix(daLift, DA_CAMP == 1 ? vec3(0.085, 0.048, 0.028) : vec3(0.05, 0.03, 0.016), daWarm);
    #endif
    ${moon ? `#ifdef DA_DARK
      daC = pow(max(daC, vec3(0.0)), vec3(0.7)) * 1.5 + 0.1; // the near-black drones, told from the creep by night
    #endif` : ''}
    diffuseColor.rgb = daC + daLift * (1.0 - daL); // dark paint faded: a wall in the shade is a slate mass, not a black one
  }
  #endif
  `;
  // DaGlow's spotlight only carries its picture: of no intensity, it lit nothing, yet three worked its whole light out for
  // every pixel (most of what the night cost, backlog 765). No other spotlight in the game.
  ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin.replace('( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )', '0');
  ShaderChunk.lights_fragment_end += /* glsl */ `
  #ifndef DA_SCENERY
    // the lamps put out: warm ones (windows, lanterns) by half, cold ones (cyan lines, team glow) nearly whole
    float daLamp = mix(${night ? '0.3, 1.3' : moon ? '0.45, 1.1' : '0.14, 0.5'}, smoothstep(-0.02, 0.08, totalEmissiveRadiance.r - totalEmissiveRadiance.b));
    #ifdef DA_CAMP
      // (a screen's cyan, not the team's blue, is told by its green)
      daLamp = max(daLamp, ${night || moon ? '0.95' : '0.6'} * smoothstep(0.55, 0.8, totalEmissiveRadiance.g / max(totalEmissiveRadiance.b, 0.001)));
    #endif
    ${id === 'glace' || id === 'sanctuaire' ? `#ifdef DA_CREEP
      daLamp = 0.8; // the creep's circuits, on pale snow and stone
    #endif` : ''}
    totalEmissiveRadiance *= daLamp;
    ${id === 'glace' ? 'reflectedLight.indirectDiffuse *= vec3(1.05, 0.98, 0.9); // the snow all round lights their shaded sides' : id === 'sanctuaire' ? 'reflectedLight.indirectDiffuse *= vec3(2.0, 2.7, 0.48); reflectedLight.directDiffuse *= vec3(1.35, 1.2, 1.08); // no small unit lost in the night, nor turned green by it' : ''}
  #endif
  ${moon ? `#if defined( DA_SCENERY ) && defined( STANDARD ) && defined( USE_NORMALMAP )
    // the moon on the basins' ripples
    if (material.roughness < 0.6) {
      vec2 daT = (normal - nonPerturbedNormal).xy, daQ = (transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz)).xz;
      reflectedLight.directSpecular += vec3(0.3, 0.42, 0.55) * smoothstep(0.045, 0.11, dot(daT, vec2(-0.6, 0.8))) * smoothstep(-0.1, 0.8, sin(daQ.x * 0.5 + 1.3 * sin(daQ.y * 0.4)) * sin(daQ.y * 0.6));
    }
  #endif` : ''}
  #if NUM_SPOT_LIGHT_MAPS > 0
  {
    // the night's glow (DaGlow): the lava's and the windows' light on whatever stands near, ground and walls
    vec4 daLight = texture2D(spotLightMap[0], vSpotLightCoord[0].xy / vSpotLightCoord[0].w);
    vec3 daGlow = daLight.rgb;
    #ifdef DA_SCENERY
      reflectedLight.directDiffuse += daGlow * daGlow * (${moon ? 'material.diffuseColor * 0.35 + dot(material.diffuseColor, vec3(0.3, 0.6, 0.1)) * vec3(1.15, 0.85, 0.7)' : 'material.diffuseColor * 1.7'} + 0.03 + daLight.a); // (the braziers' orange kept on the emerald stone)
    #else
      reflectedLight.directDiffuse += daGlow * daGlow * material.diffuseColor * 0.8; // the buildings stay dark masses, their windows the light
    #endif
  }
  #endif
  #ifdef USE_MAP
  {
    float daLit = smoothstep(0.04, 0.32, dot(reflectedLight.directDiffuse, vec3(0.3, 0.6, 0.1)) / max(dot(material.diffuseColor, vec3(0.3, 0.6, 0.1)), 0.02));
    vec3 daOwnMap = texture2D(map, vMapUv).rgb; // (read here: in the branch its mip would be undefined)
    #ifdef USE_SHADOWMAP
      if (daLit < 1.0) // in full light it changes nothing; at the basse level, with no shadows, the test costs more than it saves
    #endif
    reflectedLight.indirectDiffuse *= mix(clamp(textureLod(map, vMapUv, 4.0).rgb / max(daOwnMap, vec3(0.02)), 0.0, 3.0), vec3(1.0), daLit);
  }
  #endif
  #if defined( DA_CAMP ) && defined( STANDARD )
    // the shade's blue sky turned rust and gold to slate: the ground's warm bounce on them
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), ${night ? 'vec3(3.4, 1.5, 0.7)' : 'vec3(2.6, 1.35, 0.7)'}, daWarm);
    ${night ? 'reflectedLight.directDiffuse *= mix(vec3(1.0), vec3(1.5, 1.0, 0.6), daWarm);' : ''}
  #endif
  `;
}

/**
 * The trial's grade in place of the ink lines (render/ink.ts): no line, no paper grain; shade pulled to slate blue,
 * light to a warm ochre, blacks lifted a little (matte), a soft vignette. Before tone mapping, as the ink pass.
 */
export function daPass(): ShaderPass {
  return new ShaderPass({
    uniforms: { tDiffuse: { value: null }, resolution: { value: new Vector2(1, 1) }, warmShadows: { value: 0 }, night: { value: planet === 'volcan' ? 1 : 0 }, shade: { value: new Vector3(...(planet === 'glace' ? [0.96, 0.98, 1.04] : planet === 'sanctuaire' ? [0.94, 0.94, 1.12] : [0.8, 0.92, 1.3])) }, light: { value: new Vector3(...(planet === 'glace' ? [1.02, 1.0, 0.98] : planet === 'sanctuaire' ? [1.0, 1.0, 1.0] : [1.05, 1.0, 0.92])) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; uniform float night; uniform vec3 shade, light; varying vec2 vUv;
      void main() {
        vec4 c = texture2D(tDiffuse, vUv);
        float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
        float lit = smoothstep(0.02, 0.3, l);
        c.rgb = mix(vec3(l), c.rgb, mix(0.92, 0.97, lit));
        c.rgb *= mix(mix(shade, vec3(0.9, 0.96, 1.14), night), mix(light, vec3(1.0), night), lit);
        c.rgb += vec3(0.011, 0.014, 0.028) * (1.0 - lit) * smoothstep(0.0, 0.01, l); // the dark past the map's edge stays black
        vec2 v = vUv - 0.5;
        c.rgb *= 1.0 - dot(v, v) * 0.3;
        gl_FragColor = c;
      }`,
  });
}

/** The air of the trial's sanctuary, in place of its teal haze. */
export const DA_HAZE = new Color(0x10182c);

/** A warm or cold light on the night's ground: where (tiles), how far it carries (tiles), its colour; `pool`: how much of it shows whatever the ground's own dark colour. */
export type Glow = [x: number, z: number, reach: number, r: number, g: number, b: number, pool?: number];
/** What a building throws round it by night: the Humans' windows, the Isdaris' cold lines, the Z's screens and the amber of
 * their Intelligence's door (south of it), the gods' forge, crystals and portal. `x`, `z`, `size` in tiles. */
export function daGlowOf(type: string, faction: string, x: number, z: number, size: number): Glow[] {
  if (faction === 'humains') return [[x, z, 2.2 + size / 2, 0.55, 0.3, 0.1]];
  if (faction === 'isdaris') return [[x, z, 1.6 + size / 2, 0.08, 0.2, 0.3]];
  if (faction === 'z') return type === 'intelligence' || type === 'supreme' ? [[x, z + size / 2 + 0.6, 3.4, 1.0, 0.5, 0.12, 0.3], [x, z, 1.8 + size / 2, 0.06, 0.24, 0.3]] : [[x, z, 1.8 + size / 2, 0.1, 0.42, 0.5]];
  if (type === 'artefacterie') return [[x, z, 2.2 + size / 2, 0.95, 0.42, 0.1]];
  if (type === 'puitsdivin' || type === 'fontaine' || type === 'asgaard' || type === 'antre') return [[x, z, 2.2 + size / 2, 0.14, 0.42, 0.56]];
  return faction === 'dieux' ? [[x, z, 1.6 + size / 2, 0.4, 0.29, 0.12]] : [];
}
const FIRE: [number, number, number] = [1.0, 0.48, 0.18];
const LAVA: [number, number, number] = [1.0, 0.36, 0.07];
/**
 * The night's glow: the light the lava and the buildings' windows throw on the ground and the walls round them, as
 * one small picture of the map (two texels a tile) every lit material reads. Carried to them all by a dark spotlight
 * high over the map with the picture as its cookie: three then hands every material the picture and where it stands
 * in it, and daShaders' chunk adds the light. Null without the trial key or by day.
 */
export class DaGlow {
  readonly light = new SpotLight(0x000000, 0);
  private readonly n: number;
  private readonly lava: Float32Array;
  private readonly tex: DataTexture;
  private key = '';
  /** `fires`: the sanctuary's braziers (x, height, z), whose chasms hold water, not lava. */
  constructor(map: GameMap, fires?: [number, number, number][]) {
    const side = Math.max(map.width, map.height), n = (this.n = side * 2), H = 400;
    this.light.position.set(side / 2, H, side / 2);
    this.light.target.position.set(side / 2, 0, side / 2);
    this.light.angle = Math.atan(side / 2 / H);
    this.light.shadow.camera.up.set(0, 0, -1); // looking straight down: the picture's top to the north
    this.lava = new Float32Array(n * n * 3);
    for (const [x, , z] of fires ?? []) this.splat(this.lava, x, z, 4.2, FIRE, 0.8);
    if (!fires) for (let i = 0; i < map.width * map.height; i++) if (map.chasm?.[i]) this.splat(this.lava, i % map.width + 0.5, Math.floor(i / map.width) + 0.5, 3.0, LAVA, 0.3);
    this.tex = new DataTexture(new Uint8Array(n * n * 4), n, n, RGBAFormat, UnsignedByteType);
    this.tex.magFilter = this.tex.minFilter = LinearFilter;
    this.light.map = this.tex;
    this.update([]);
  }
  private splat(to: Float32Array, x: number, z: number, reach: number, [r, g, b]: readonly number[], k = 1): void {
    const n = this.n, R = Math.ceil(reach * 2);
    for (let j = Math.max(0, Math.floor(z * 2) - R); j <= Math.min(n - 1, Math.floor(z * 2) + R); j++)
      for (let i = Math.max(0, Math.floor(x * 2) - R); i <= Math.min(n - 1, Math.floor(x * 2) + R); i++) {
        const d = Math.hypot((i + 0.5) / 2 - x, (j + 0.5) / 2 - z) / reach;
        if (d >= 1) continue;
        const f = k * (1 - d * d) ** 2, o = (j * n + i) * 3;
        to[o] += r * f; to[o + 1] += g * f; to[o + 2] += b * f;
      }
  }
  /** The buildings' lights as they stand now (only those the player sees); redrawn only when they change. */
  update(glows: Glow[]): void {
    const key = glows.join(';');
    if (key === this.key && this.tex.version) return;
    this.key = key;
    const n = this.n, f = this.lava.slice(), px = this.tex.image.data as Uint8Array;
    const pools = new Float32Array(n * n * 3);
    for (const [x, z, reach, r, g, b, pool] of glows) {
      this.splat(f, x, z, reach, [r, g, b]);
      if (pool) this.splat(pools, x, z, reach, [pool, 0, 0]);
    }
    // (its square root kept: eight bits hold the faint end; the picture's rows run south to north)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const o = (j * n + i) * 3, k = 1 / Math.max(1, f[o], f[o + 1], f[o + 2]); // many lights together keep their colour
      for (let c = 0; c < 3; c++) px[((n - 1 - j) * n + i) * 4 + c] = 255 * Math.sqrt(f[o + c] * k);
      px[((n - 1 - j) * n + i) * 4 + 3] = 255 * Math.min(1, pools[o]);
    }
    this.tex.needsUpdate = true;
  }
}

/** Wheel tracks worn into the trial's desert map (the user's picture: ruts curving between the buildings): where they run, in tiles. */
const TRACKS: [number, number][][] = [
  [[18, 9], [22, 11], [24, 15], [23, 19], [26, 20], [31, 18], [36, 17], [41, 17.5], [45, 19], [49, 18]],
  [[23, 19], [20, 23], [17.5, 28], [17, 33], [17, 39], [15.5, 43], [16, 48]],
  [[41, 17.5], [44, 23], [43, 30], [46, 36], [50, 40], [50, 46], [46, 51], [45, 58]],
];
/**
 * The ruts, as ribbons laid on the ground along TRACKS and their half-turn; null off the trial's desert map.
 * `fogged`: the fog of war's hand on a material (terrain.ts fogMaterial).
 */
export function daTracks(map: GameMap, id: string, fogged: (m: Material) => void): Mesh | null {
  if (!DA || id !== 'essai-crepuscule') return null;
  const [c, g] = canvas2d(256);
  // two ruts, broken here and there, a little dust thrown between
  for (let y = 0; y < 256; y++) for (const [x, w, a] of [[72, 9, 0.7], [184, 9, 0.7], [128, 40, 0.1]] as const) {
    const k = 0.55 + 0.45 * Math.sin(y * 0.11 + x) * Math.sin(y * 0.043 + x * 0.3);
    g.fillStyle = `rgba(52,34,30,${(a * Math.max(0, k + 0.35)).toFixed(3)})`;
    g.fillRect(x - w / 2 + 3 * Math.sin(y * 0.05), y, w, 1);
  }
  const tex = new KeptTexture(c);
  tex.wrapT = RepeatWrapping;
  tex.colorSpace = SRGBColorSpace;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const half of [false, true]) for (const line of TRACKS) {
    const pts = line.map(([x, z]) => (half ? [map.width - x, map.height - z] : [x, z]));
    let first = true, run = 0;
    for (let i = 0; i + 1 < pts.length; i++) for (let t = 0; t < 1; t += 0.05) {
      // Catmull-Rom through the points
      const p = [0, 1].map((k) => { const [a, b, c2, d] = [pts[Math.max(0, i - 1)][k], pts[i][k], pts[i + 1][k], pts[Math.min(pts.length - 1, i + 2)][k]];
        return [0.5 * (2 * b + (c2 - a) * t + (2 * a - 5 * b + 4 * c2 - d) * t * t + (3 * b - a - 3 * c2 + d) * t ** 3), 0.5 * (c2 - a + 2 * (2 * a - 5 * b + 4 * c2 - d) * t + 3 * (3 * b - a - 3 * c2 + d) * t * t)]; });
      const [x, z, dx, dz] = [p[0][0], p[1][0], p[0][1], p[1][1]], l = Math.hypot(dx, dz) || 1, [nx, nz] = [-dz / l * 0.55, dx / l * 0.55];
      run += l * 0.05;
      const n = pos.length / 3;
      for (const s of [-1, 1]) { pos.push(x + nx * s, heightAt(map, x + nx * s, z + nz * s) + 0.04, z + nz * s); uv.push(s < 0 ? 0 : 1, run / 3); }
      if (!first) idx.push(n - 2, n, n - 1, n - 1, n, n + 1);
      first = false;
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geo.setIndex(idx);
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const mat = new MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 1, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
  fogged(mat);
  const mesh = new Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}
