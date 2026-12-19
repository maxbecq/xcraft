import type { MeshStandardMaterial } from 'three';

/**
 * The ground mixed in patches (Biome.mixed, backlog 76): over the planet's sand, wide patches of worn hexagonal paving
 * (frayed slab by slab, cracked, sand drifting over their edges), of gravel and of violet moss, each fading softly into
 * the sand. Chained after terrain.ts untile(), whose vGround, gNoise and gFbm it reads; a few noise reads per pixel,
 * from a texture at the basse level as untile's are.
 */
export function mixedGround(m: MeshStandardMaterial): void {
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `mixed${key()}`;
  // The sand's ripples (mock-up 1): fine, a few to a tile, the picture spread over two; their shading
  // is in the picture, so no normal map (it would not follow the warp below).
  m.map?.repeat.setScalar(0.45);
  m.normalMap = null;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    // One sample of the picture, its ripples bent by a slow warp, in place of untile's two crossed ones (which blur them),
    // their contrast raised.
    shader.fragmentShader = shader.fragmentShader.replace(
      /vec4 texelColor = mix\(texture2D\(map, vMapUv\), texture2D\(map, uv2\), [0-9.]+\);/,
      `vec4 texelColor = texture2D(map, vMapUv + (vec2(gFbm(vGround * 0.11), gFbm(vGround * 0.11 + 9.1)) - 0.5) * 0.14);
        texelColor.rgb = max((texelColor.rgb - 0.33) * 1.6 + 0.33, 0.0);`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `{
        vec2 gp = vGround;
        // Hexagonal slabs about half a tile across, as the mock-ups' paving: the nearest centre of two offset grids.
        vec2 hs = vec2(1.0, 1.7320508);
        vec2 hp = gp / 0.3;
        vec4 hc = floor(vec4(hp, hp - vec2(0.5, 1.0)) / hs.xyxy) + 0.5;
        vec4 hl = vec4(hp - hc.xy * hs, hp - (hc.zw + 0.5) * hs);
        bool first = dot(hl.xy, hl.xy) < dot(hl.zw, hl.zw);
        vec2 loc = first ? hl.xy : hl.zw;
        vec2 cell = first ? hc.xy * hs : (hc.zw + 0.5) * hs;
        float edge = 0.5 - max(dot(abs(loc), vec2(0.5, 0.8660254)), abs(loc.x));
        float id = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
        // Paving where the wide zone noise, read at the slab's centre, clears a threshold a little different for each:
        // the patch's edge frays slab by slab; sand drifts over the slabs' edges there.
        float zp = gFbm(cell * 0.024);
        float pave = step(0.58 + id * 0.06, zp) * smoothstep(0.0, 0.12, zp - 0.58 - id * 0.06 + gNoise(gp * 1.3) * 0.08 - 0.02);
        vec3 slab = vec3(0.17 + id * 0.04) * (0.8 + 0.3 * gNoise(gp * 2.3 + id * 9.0)) * (0.75 + 0.5 * diffuseColor.g);
        float crack = 1.0 - smoothstep(0.0, 0.025, abs(gNoise(gp * 4.0 + id * 7.0) - 0.5));
        slab *= 1.0 - crack * 0.45 * step(0.45, id);
        slab *= mix(0.3, 1.0, smoothstep(0.015, 0.045, edge)) * mix(0.85, 1.0, smoothstep(0.0, 0.2, edge)); // dark joints
        // Raised edges, lit from the sun's side (north-west), and sand drifted over part of the slabs.
        slab *= 1.0 + smoothstep(0.09, 0.02, edge) * dot(normalize(loc + 1e-4), vec2(-0.55, -0.83)) * 0.22;
        float drift = smoothstep(0.5, 0.72, gFbm(gp * 0.7 + id * 5.0) + (0.1 - zp + 0.58) * 1.5);
        slab = mix(slab, diffuseColor.rgb, drift * 0.85);
        // Gravel and moss in their own zones, never on the paving; moss creeps into the paving's joints near it.
        float gravel = smoothstep(0.69, 0.74, gFbm(gp * 0.11 + 17.3) + (gNoise(gp * 1.7) - 0.5) * 0.12) * 0.8 * (1.0 - pave);
        float mz = gFbm(gp * 0.1 + 41.7) + (gNoise(gp * 2.1) - 0.5) * 0.16;
        float moss = smoothstep(0.67, 0.73, mz) * smoothstep(0.35, 0.6, gNoise(gp * 4.7)) * (1.0 - pave);
        float jointMoss = pave * (1.0 - smoothstep(0.0, 0.05, edge)) * smoothstep(0.64, 0.72, mz);
        float grain = gNoise(gp * 19.0);
        vec3 grit = diffuseColor.rgb * (0.82 - 0.4 * smoothstep(0.62, 0.72, grain) + 0.3 * smoothstep(0.3, 0.2, grain));
        vec3 mossC = vec3(0.4, 0.31, 0.5) * (0.55 + 0.6 * gNoise(gp * 9.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, grit, gravel);
        diffuseColor.rgb = mix(diffuseColor.rgb, slab, pave);
        diffuseColor.rgb = mix(diffuseColor.rgb, mossC, max(moss, jointMoss * 0.6));
      }
      #include <color_fragment>`,
    );
  };
}

/**
 * The violet gardens' cliff walls (mock-up 1): smooth-shaded, pale grey rock in horizontal beds all along, light and
 * dark, with finer beds in them, gently wavy. Chained after weathering, as terrain.ts strata() for the volcano.
 */
export function layeredWalls(m: MeshStandardMaterial): void {
  m.flatShading = false;
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `beds${key()}`;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBeds;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBeds = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBeds;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec3 p = vBeds;
          float y = p.y + 0.08 * sin(p.x * 1.3 + p.z * 1.1) + 0.03 * sin(p.x * 3.7 - p.z * 3.1);
          float bed = smoothstep(0.25, 0.75, 0.5 + 0.5 * sin(y * 11.0));
          float fine = 0.5 + 0.5 * sin(y * 41.0 + sin(p.x * 2.1 + p.z * 2.7) * 1.5);
          diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.4) * mix(0.72, 1.15, bed) * (0.9 + 0.2 * fine);
        }`,
      );
  };
}
