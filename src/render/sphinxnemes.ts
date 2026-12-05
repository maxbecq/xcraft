import type { Box3, MeshStandardMaterial } from 'three';

/**
 * The Sphinx's nemes (the user, 06/12: gold and blue stripes, rich metal gold, readable facets, no animation). The
 * stripes are painted in its texture (tools/meshy/nemes.py); here, on its head only:
 *   - the stripes' lapis kept its own blue: teamSkin would read any frank blue as team paint;
 *   - the gold polished and metallic, a touch of its own glow so it stays gold where little light reaches it;
 *   - headdress facets lit flat, so each one reads.
 * Its head is found in the mesh's rest pose (its box: +Y up, head towards +Z), so it follows the body.
 */
export function sphinxNemes(m: MeshStandardMaterial, box: Box3): void {
  if (m.userData.sphinxNemes) return;
  m.userData.sphinxNemes = true;
  const size = box.max.clone().sub(box.min);
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    compile.call(m, shader, r);
    shader.uniforms.nemMin = { value: box.min };
    shader.uniforms.nemSize = { value: size };
    shader.vertexShader = `uniform vec3 nemMin;\nuniform vec3 nemSize;\nvarying vec3 vNem;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vNem = (position - nemMin) / nemSize;`,
    );
    // paint and teamMask come from teamSkin's map_fragment.
    shader.fragmentShader = `varying vec3 vNem;\n${shader.fragmentShader}`
      .replace(
        '#include <alphamap_fragment>',
        `#include <alphamap_fragment>
      float nemHead = smoothstep(0.48, 0.52, vNem.y) * smoothstep(0.66, 0.7, vNem.z);
      // the lapis leans green of red, the cape's purple (team paint, kept so) red of green
      float nemBlue = teamMask * nemHead * smoothstep(0.025, 0.04, paint.g - paint.r);
      diffuseColor.rgb = mix(diffuseColor.rgb, paint, nemBlue);
      teamMask *= 1.0 - nemBlue;
      float nemGold = nemHead * (1.0 - smoothstep(0.1, 0.22, paint.b / max(paint.r, 1e-3))) * smoothstep(0.3, 0.5, paint.r);
      float nemCloth = max(nemGold, nemBlue);`,
      )
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.4, nemGold);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      metalnessFactor = mix(metalnessFactor, 0.85, nemGold);`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      normal = normalize(mix(normal, normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), nemCloth * 0.85));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += paint * nemGold * 0.08;`);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `nemes-${key()}`;
}
