import type { Box3, MeshStandardMaterial } from 'three';
import { veinTime } from './models';

/**
 * The Sphinx's nemes (the user, 06/12: gold and blue stripes, rich metal gold, readable facets, no animation; the nemes
 * alone, nothing else of the body changes). The stripes are painted in its texture (tools/meshy/nemes.py) in two marked
 * colours no other texel of the model has: a gold almost without blue, a lapis of its own blue range. On its head only:
 *   - the lapis kept its own blue: teamSkin would read any frank blue as team paint;
 *   - the gold polished and metallic, a touch of its own glow so it stays gold where little light reaches it;
 *   - the headdress facets lit flat, so each one reads.
 * Checked texel by texel against the model: no texel but the nemes' is caught by either mark. Its head is found in the
 * mesh's rest pose (its box: +Y up, head towards +Z), so it follows the body.
 *
 * Then (the user, 06/12) a magic on the nemes, and eyes:
 *   - a band of light running down its gold stripes every few seconds, its lapis breathing a deep blue glow, a few
 *     glints flashing in turn on the gold;
 *   - thin yellow eyes, very bright (the bloom takes them): a slit in the middle of each painted eye, its dark lids
 *     round it. The eyes' places come off the model (the dark texels of its face), in the box's 0..1 coordinates;
 *     their sizes in the mesh's own units (its box is 2 long for a model 1.64 m long).
 * The Forme de statue's grey copy has none of it (views.ts stoneOf: a plain material).
 */
// the two eyes' middles, and the slit's half-length and half-height (mesh units)
const EYES = ['vec3(0.7004, 0.8329, 0.9811)', 'vec3(0.8376, 0.8352, 0.9458)'];
const SLIT = [0.024, 0.0045];
export function sphinxNemes(m: MeshStandardMaterial, box: Box3): void {
  if (m.userData.sphinxNemes) return;
  m.userData.sphinxNemes = true;
  const size = box.max.clone().sub(box.min);
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    compile.call(m, shader, r);
    shader.uniforms.nemMin = { value: box.min };
    shader.uniforms.nemSize = { value: size };
    shader.uniforms.veinTime = veinTime;
    shader.vertexShader = `uniform vec3 nemMin;\nuniform vec3 nemSize;\nvarying vec3 vNem;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vNem = (position - nemMin) / nemSize;`,
    );
    // paint and teamMask come from teamSkin's map_fragment.
    shader.fragmentShader = `varying vec3 vNem;\nuniform vec3 nemSize;\nuniform float veinTime;\nfloat nemHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }\n${shader.fragmentShader}`
      .replace(
        '#include <alphamap_fragment>',
        `#include <alphamap_fragment>
      float nemHead = smoothstep(0.48, 0.52, vNem.y) * smoothstep(0.66, 0.7, vNem.z);
      // the lapis leans green of red, the cape's purple (team paint, kept so) red of green
      float nemBlue = teamMask * nemHead * smoothstep(0.03, 0.04, paint.g - paint.r) * smoothstep(0.15, 0.2, paint.b) * (1.0 - smoothstep(0.33, 0.36, paint.b));
      diffuseColor.rgb = mix(diffuseColor.rgb, paint, nemBlue);
      teamMask *= 1.0 - nemBlue;
      float nemGold = nemHead * (1.0 - smoothstep(0.008, 0.016, paint.b / max(paint.r, 1e-3))) * smoothstep(0.3, 0.5, paint.r);
      float nemCloth = max(nemGold, nemBlue);
      // the eyes: a thin slit, widest in the middle, only on the eye's dark paint (not the fur round it)
      float nemEye = 0.0;
      ${EYES.map((c) => `{
        vec3 d = (vNem - ${c}) * nemSize;
        float r = length(d.xz) / ${SLIT[0]};
        float h = ${SLIT[1]} * max(0.0, 1.0 - r * r);
        nemEye = max(nemEye, 1.0 - smoothstep(h * 0.55, h + 1e-5, abs(d.y)));
      }`).join('\n')}
      nemEye *= 1.0 - smoothstep(0.12, 0.2, max(paint.r, max(paint.g, paint.b)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.7, 0.0), nemEye);`,
      )
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.4, nemGold);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      metalnessFactor = mix(metalnessFactor, 0.85, nemGold);`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      normal = normalize(mix(normal, normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), nemCloth * 0.85));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += paint * nemGold * 0.08;
      // the magic: a band of light down the headdress every 4 s, the lapis breathing, glints on the gold
      float nemRun = fract(veinTime / 4.0) * 1.4;
      float nemBand = exp(-pow((vNem.y - (1.02 - nemRun * 0.45)) / 0.02, 2.0));
      totalEmissiveRadiance += vec3(1.0, 0.7, 0.2) * nemGold * nemBand * 0.9;
      totalEmissiveRadiance += vec3(0.01, 0.04, 0.12) * nemBlue * (0.6 + 0.4 * sin(veinTime * 1.7));
      vec3 nemCell = floor(vNem * vec3(70.0, 90.0, 70.0));
      float nemFlash = fract(veinTime * 0.4 + nemHash(nemCell));
      totalEmissiveRadiance += vec3(1.0, 0.95, 0.75) * nemGold * step(0.93, nemHash(nemCell + 7.0)) * smoothstep(0.9, 0.95, nemFlash) * (1.0 - smoothstep(0.95, 1.0, nemFlash)) * 1.6;
      totalEmissiveRadiance += vec3(1.0, 0.62, 0.0) * nemEye * 2.6;`);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `nemes-${key()}`;
}
