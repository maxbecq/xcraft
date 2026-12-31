import { BufferAttribute, type BufferGeometry, type Material, type MeshStandardMaterial, type Texture } from 'three';

/**
 * The Sanctuaire abandonné's basins come alive (the user, backlog 243: « améliorer les animations de bassin, avec des
 * nénuphars et de l'eau, ainsi que des chutes d'eau »), each thing on its own beat though they are merged into one mesh
 * a material, as the fires are (ownfire.ts).
 */

/** `geo` as a part of the thing at (x, y, z) (a lily pad, a puff of spray, a ring of foam): where it is and its beat. */
export function ofLife<G extends BufferGeometry>(geo: G, x: number, y: number, z: number, shift = 0): G {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  const beat = [x, y, z, (s - Math.floor(s)) * 40 + shift];
  const n = geo.getAttribute('position').count;
  return geo.setAttribute('life', new BufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => beat[i % 4]), 4));
}

/**
 * A material whose things (see ofLife) move each on its own beat. `time`: the scene's clock, in seconds. 'pad': a lily
 * pad (or its flower) turning slowly and drifting a little on the water, bobbing; 'puff': spray rising from a fall's foot,
 * swelling as it goes, in and out; 'drop': a drop of water thrown up from a fall's foot, falling back (each its own
 * way, from its beat); 'ring': a ring of foam spreading from a fall's foot and fading. The meshes stand at
 * the world's origin: their vertices are world places.
 */
export function alive<M extends Material>(m: M, time: { value: number }, kind: 'pad' | 'puff' | 'ring' | 'drop'): M {
  const move = {
    pad: `vec3 rel = transformed - life.xyz;
      float a = sin(lt * 0.21) * 0.45 + sin(lt * 0.67) * 0.08;
      rel.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * rel.xz;
      transformed = life.xyz + rel + vec3(sin(lt * 0.29) * 0.05, sin(lt * 1.3) * 0.006, cos(lt * 0.23) * 0.05);`,
    puff: `float k = fract(uLifeTime * 0.38 + life.w);
      vLife = k;
      transformed = life.xyz + (transformed - life.xyz) * (0.6 + k * 0.9) + vec3(0.0, k * 0.75, 0.0);`,
    ring: `float k = fract(uLifeTime * 0.55 + life.w);
      vLife = k;
      vec3 rel = transformed - life.xyz;
      transformed = life.xyz + vec3(rel.x * (0.35 + k * 1.3), rel.y, rel.z * (0.35 + k * 1.3));`,
    drop: `float k = fract(uLifeTime * 0.9 + life.w);
      vLife = k;
      float sd = life.w + floor(uLifeTime * 0.9 + life.w) * 7.13; // a new way each time round
      float h1 = fract(sin(sd * 91.7) * 4375.85), h2 = fract(sin(sd * 47.3) * 2531.7);
      float a = h1 * 6.2832, ow = 0.35 + h2 * 0.55, up = 1.3 + h2 * 0.9, tt = k * up / 4.9; // back on the water at the end of its beat
      transformed = life.xyz + (transformed - life.xyz) + vec3(cos(a) * ow * tt, up * tt - 4.9 * tt * tt, sin(a) * ow * tt);`,
  }[kind];
  const fade = {
    pad: '',
    puff: 'diffuseColor.a *= sin(vLife * 3.14159);',
    ring: 'diffuseColor.a *= smoothstep(0.0, 0.12, vLife) * pow(1.0 - vLife, 1.5);',
    drop: 'diffuseColor.a *= smoothstep(0.0, 0.05, vLife) * (1.0 - smoothstep(0.85, 1.0, vLife));',
  }[kind];
  m.onBeforeCompile = (s) => {
    s.uniforms.uLifeTime = time;
    s.vertexShader = `attribute vec4 life;\nuniform float uLifeTime;\nvarying float vLife;\n${s.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float lt = uLifeTime + life.w;
      vLife = 0.0;
      ${move}`,
    );
    s.fragmentShader = `varying float vLife;\n${s.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>\n${fade}`);
  };
  m.customProgramCacheKey = () => `life-${kind}`;
  return m;
}

/** A small value noise, for the shaders below. */
const NOISE = `
  float wlHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float wlNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(wlHash(i), wlHash(i + vec2(1.0, 0.0)), f.x), mix(wlHash(i + vec2(0.0, 1.0)), wlHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }`;

/**
 * A basin's still water, as in the user's pictures (07/12: « plus loin dans le réalisme ») : dark and deep in the middle,
 * clear and green by the walls, where the sunken paving shows through it (`bed`, the walls' own dressed blocks, wobbling
 * under the ripples), a wet dark band at the walls' feet; its surface a mirror broken by fine ripples drifting both ways
 * (the material's normal map and a second sample of it), a faint glint where they meet, light threads on the shallow
 * bed. `depth`: how far each tile of the map is from a bank, in tiles over 4 (red), sampled at the world's x, z over
 * `size` (the map's width and height, its border's `out` tiles each side in); null for a small basin, its water all of a middling depth. `time`: the clock.
 */
export function basin<M extends MeshStandardMaterial>(m: M, time: { value: number }, bed: Texture, depth: Texture | null, size: [number, number], out = 0): M {
  const second = 'texture2D(normalMap, vNormalMapUv * 0.61 + vec2(-uStirTime * 0.009, uStirTime * 0.014)).xyz * 2.0 - 1.0';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uStirTime: time, uBed: { value: bed }, uDepth: { value: depth }, uSize: { value: size }, uOut: { value: out } });
    s.vertexShader = `varying vec3 vWaterW;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>\n  vWaterW = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    s.fragmentShader = `uniform float uStirTime;\nuniform sampler2D uBed;\n${depth ? 'uniform sampler2D uDepth;\n' : ''}uniform vec2 uSize;\nuniform float uOut;\nvarying vec3 vWaterW;\n${NOISE}\n${s.fragmentShader}`
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float wDep = ${depth ? 'texture2D(uDepth, (vWaterW.xz + uOut) / uSize).r * 4.0' : '1.3'};
        float wShallow = 1.0 - smoothstep(0.5, 1.7, wDep);
        vec2 wWob = (texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0) * 0.05;
        vec3 wBed = texture2D(uBed, vWaterW.xz * vec2(0.351, -0.483) + wWob).rgb;
        // the light on the bed, threads of it drifting where it is shallow
        vec2 wq = vWaterW.xz * 1.7 + wWob * 6.0;
        float wC = pow(1.0 - min(1.0, abs(wlNoise(wq + uStirTime * 0.21) - wlNoise(wq * 1.3 - uStirTime * 0.17 + 3.7)) * 3.0), 6.0);
        vec3 wSeen = wBed * vec3(0.20, 0.38, 0.27) + vec3(0.04, 0.10, 0.06) * wC;
        diffuseColor.rgb = mix(vec3(0.006, 0.026, 0.022), wSeen, wShallow * 0.75);
        ${depth ? 'diffuseColor.rgb *= 1.0 - smoothstep(0.66, 0.5, wDep) * 0.55; // wet and dark at the walls\' feet' : ''}`,
      )
      .replace(
        'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
        `vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
        vec3 mapN2 = ${second};
        mapN = vec3(mapN.xy + mapN2.xy, mapN.z * mapN2.z);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 stirA = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
        vec3 stirB = ${second};
        totalEmissiveRadiance += vec3(0.10, 0.17, 0.15) * pow(max(0.0, dot(stirA.xy, stirB.xy)), 3.0) * 2.0;`,
      );
  };
  m.customProgramCacheKey = () => `basin-${depth ? 'deep' : 'small'}`;
  return m;
}

/**
 * A waterfall's sheet (uv.x across it, uv.y 1 at the lip and 0 at its foot), alive as the Fontaine du Nil's stream is
 * (render/unitfx.ts nileStream): long streaks and light bands running down it fast, clear green-blue at the lip, whiter
 * and breaking into threads as it falls, its sides ragged. Each fall on its own beat (ofLife's w). `time`: the clock; `clear`, `foam`: its colours.
 */
export function falling<M extends Material>(m: M, time: { value: number }, clear = '0.13, 0.36, 0.34', foam = '0.84, 0.96, 0.93'): M {
  m.onBeforeCompile = (s) => {
    s.uniforms.uLifeTime = time;
    s.vertexShader = `attribute vec4 life;\nvarying vec2 vFall;\nvarying float vBeat;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>\n  vFall = uv;\n  vBeat = life.w;`);
    s.fragmentShader = `uniform float uLifeTime;\nvarying vec2 vFall;\nvarying float vBeat;\n${NOISE}\n${s.fragmentShader}`.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float t = uLifeTime + vBeat, u = vFall.x, v = vFall.y, down = 1.0 - v;
      float str = wlNoise(vec2(u * 15.0, (v + t * 1.25) * 2.2)) * 0.6 + wlNoise(vec2(u * 33.0 + 3.0, (v + t * 1.8) * 4.5)) * 0.4;
      float bands = pow(0.5 + 0.5 * sin((v + t * 1.05) * 26.0 + str * 5.0), 6.0);
      float white = clamp(smoothstep(0.45, 0.85, str) + bands * 0.22 + smoothstep(0.45, 1.0, down) * 0.55, 0.0, 1.0);
      diffuseColor.rgb = mix(vec3(${clear}), vec3(${foam}), white);
      float side = min(u, 1.0 - u);
      float a = smoothstep(0.0, 0.1 + 0.12 * wlNoise(vec2(v * 7.0 + t * 2.4, u * 3.0)), side);
      // threads parting lower down, the clear water between them gone
      a *= mix(1.0, smoothstep(0.3, 0.65, wlNoise(vec2(u * 11.0, (v + t * 1.5) * 3.0)) + 0.15), down * 0.8);
      diffuseColor.a *= a * (0.5 + 0.5 * white) * smoothstep(0.0, 0.06, v);`,
    );
  };
  m.customProgramCacheKey = () => `falling ${clear} ${foam}`;
  return m;
}

/**
 * The white water churning at a fall's foot, on a disc (uv its square): foam boiling and running outward, thinning to
 * nothing at its rim. Each on its own beat (ofLife's w). `time`: the clock.
 */
export function churning<M extends Material>(m: M, time: { value: number }): M {
  m.onBeforeCompile = (s) => {
    s.uniforms.uLifeTime = time;
    s.vertexShader = `attribute vec4 life;\nvarying vec2 vChurn;\nvarying float vBeat;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>\n  vChurn = uv * 2.0 - 1.0;\n  vBeat = life.w;`);
    s.fragmentShader = `uniform float uLifeTime;\nvarying vec2 vChurn;\nvarying float vBeat;\n${NOISE}\n${s.fragmentShader}`.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float t = uLifeTime + vBeat, r = length(vChurn), a = atan(vChurn.y, vChurn.x);
      float boil = wlNoise(vec2(a * 3.0, r * 6.0 - t * 2.2)) * 0.55 + wlNoise(vChurn * 9.0 + vec2(t * 1.3, -t * 0.9)) * 0.45;
      float f = smoothstep(0.3, 0.75, boil + 0.3 * (1.0 - r)) * pow(max(0.0, 1.0 - r), 1.6);
      diffuseColor.a *= f;`,
    );
  };
  m.customProgramCacheKey = () => 'churning';
  return m;
}
