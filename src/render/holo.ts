import { AdditiveBlending, type Material, Mesh, type Object3D, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';

/**
 * A god as a hologram (Retour à Asgaard, the user 06/12: « pendant les deux secondes, les dieux apparaissent comme des
 * hologrammes »): its own materials swapped for see-through cyan copies, lit along its edges, crossed by scan lines and
 * a bright band running up it, flickering. The copies keep the model's skinning and shapes (each is its material's clone,
 * its colour taken over at the end of the shader). One set per model while it lasts, freed after.
 */
interface Holo {
  saved: [Mesh, Material | Material[]][];
  copies: Material[];
  k: { value: number };
  time: { value: number };
}

const RIM = new Set(['MeshStandardMaterial', 'MeshPhysicalMaterial', 'MeshPhongMaterial', 'MeshLambertMaterial', 'MeshToonMaterial']);

function holoOf(m: Material, h: Holo): Material {
  const c = m.clone();
  const prev = c.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  c.transparent = true;
  c.depthWrite = false;
  c.blending = AdditiveBlending;
  const rim = RIM.has(m.type);
  c.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms, r: WebGLRenderer) => {
    prev.call(c, sh, r);
    sh.uniforms.uHoloK = h.k;
    sh.uniforms.uHoloTime = h.time;
    sh.vertexShader = `varying float vHoloY;\n${sh.vertexShader}`.replace('#include <project_vertex>', '#include <project_vertex>\n  vHoloY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = `uniform float uHoloK;\nuniform float uHoloTime;\nvarying float vHoloY;\n${sh.fragmentShader}`.replace(
      /}\s*$/,
      `  float holoL = dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11));
  float holoScan = 0.45 + 0.55 * sin(vHoloY * 28.0 - uHoloTime * 6.0);
  float holoBand = smoothstep(0.12, 0.0, abs(fract(vHoloY * 0.45 - uHoloTime * 0.8) - 0.5));
  float holoRim = ${rim ? 'pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.0)' : '0.3'};
  // Faint, as additive layers of a whole body pile up: its shading a little, its edges and the band more.
  vec3 holoC = vec3(0.04, 0.45, 0.85) * (0.05 + 0.2 * holoL) * holoScan + vec3(0.08, 0.6, 1.0) * (0.35 * holoRim * holoScan + 0.2 * holoBand);
  gl_FragColor = vec4(holoC * uHoloK, 1.0);
}`,
    );
  };
  c.customProgramCacheKey = () => `${key()}-holo${rim ? 'r' : ''}`;
  h.copies.push(c);
  return c;
}

/** The model as a hologram of strength k (0 to 1; 0 puts its own materials back), at time t (seconds). */
export function setHolo(model: Object3D, k: number, t: number): void {
  let h = model.userData.holo as Holo | undefined;
  if (k <= 0) {
    if (!h) return;
    for (const [o, m] of h.saved) o.material = m;
    for (const c of h.copies) c.dispose();
    model.userData.holo = undefined;
    return;
  }
  if (!h) {
    h = { saved: [], copies: [], k: { value: 0 }, time: { value: 0 } };
    const holo = h;
    model.traverse((o) => {
      if (!(o instanceof Mesh) || !o.visible) return;
      holo.saved.push([o, o.material]);
      o.material = Array.isArray(o.material) ? o.material.map((m) => holoOf(m, holo)) : holoOf(o.material, holo);
    });
    model.userData.holo = h;
  }
  h.k.value = k;
  h.time.value = t;
}
