import { Color, type Material, Mesh, type MeshStandardMaterial, type Object3D } from 'three';

/**
 * A god's own light (the user, 05/12: « que de la lumière émane d'eux […] sans éblouir »; his pick of three trials,
 * « la lueur intérieure pour distinguer les dieux »): its own texture lit from within in its colour, a faint edge, breathing
 * slowly on the shared clock. Kept under the bloom's threshold and off white: the white rim (04cc4596) and the strong
 * additive halos were taken off the Dieux for veiling them. No dynamic light. `?lueur=0` goes without, to compare.
 */
const LUEUR = typeof location === 'undefined' || new URLSearchParams(location.search).get('lueur') !== '0';

/** Each god's colour: Apollon's gold, Thor's storm blue, Gaïa's sap green… */
const GOD_HUE: Record<string, number> = {
  apollon: 0xffc35a, thor: 0x5f9cff, gaia: 0x8ee06a, seth: 0xff8a45, odin: 0xa9b6ff,
  athena: 0xe8dcae, isis: 0x4fe6dc, frigg: 0xa6e6ff, hades: 0xa07aff, osiris: 0x3fd69a,
};

/** Gods without the faint edge: Athéna's beige one lit the sides of her navy robe's folds as they opened in her walk
 * (the user, 16/12: « Ça crée juste des reflets étranges ici »). */
const NO_EDGE = new Set(['athena']);

const bodyLit = new Map<string, Map<Material, Material>>();
/** The body's lit copy of a material, one per god and material (its program shared by every copy). */
function lit(m: Material, type: string, time: { value: number }): Material {
  if (!(m as MeshStandardMaterial).isMeshStandardMaterial || m.name.startsWith('ether')) return m;
  let byType = bodyLit.get(type);
  if (!byType) bodyLit.set(type, (byType = new Map()));
  let c = byType.get(m);
  if (c) return c;
  c = m.clone();
  const hue = { value: new Color(GOD_HUE[type] ?? 0xffffff) };
  c.onBeforeCompile = (shader, r) => {
    m.onBeforeCompile.call(c, shader, r);
    Object.assign(shader.uniforms, { godHue: hue, godT: time });
    shader.fragmentShader = `uniform vec3 godHue;\nuniform float godT;\n${shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
{
  float b = 0.5 + 0.5 * sin(godT * 1.2);
  vec3 godV = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
  float f = pow(1.0 - clamp(abs(dot(normal, godV)), 0.0, 1.0), 2.5);
  totalEmissiveRadiance += godHue * ${NO_EDGE.has(type) ? '0.0' : '0.08'} * f + diffuseColor.rgb * godHue * (0.2 + 0.16 * b);
}`,
    )}`;
  };
  c.customProgramCacheKey = () => `${m.customProgramCacheKey()}godshine${NO_EDGE.has(type) ? 'noedge' : ''}`;
  byType.set(m, c);
  return c;
}

/** Lights a god's freshly made model `g` from within: its body's materials (the meshes casting a shadow). */
export function godShine(g: Object3D, type: string, time: { value: number }): void {
  if (!LUEUR) return;
  g.traverse((o) => {
    if (!(o instanceof Mesh) || !o.castShadow) return;
    o.material = Array.isArray(o.material) ? o.material.map((x) => lit(x, type, time)) : lit(o.material, type, time);
  });
}
