import { AdditiveBlending, type Material, Mesh, type Object3D, ShaderMaterial, Sprite, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';

/**
 * A god as a hologram (Retour à Asgaard, the user 06/12: « pendant les deux secondes, les dieux apparaissent comme des
 * hologrammes »): its own materials swapped for see-through cyan copies, lit along its edges, crossed by scan lines and
 * a bright band running up it, flickering. The copies keep the model's skinning and shapes (each is its material's clone,
 * its colour taken over at the end of the shader). One set per model while it lasts, freed after.
 *
 * And a god taking shape (Gaïa's Téléportation, the user 06/12 on run 5: « elle apparaît comme un hologramme verdâtre
 * du bas vers le haut et se matérialise progressivement »): the same copies in green, not added as light but drawn
 * see-through over the scene, nothing above a line that climbs the body (`top`), a brighter edge along that line,
 * then turning into the body's own colours as `solid` goes to 1. Its lights (the halo behind its head and round it, its
 * small lights, wisp, fireflies) are out while it is a hologram and come up with `solid`, not at once at the end (the
 * user 06/12, on run 6: « les effets de halo et de lumière autour d'elle apparaissent d'un coup, cela modifie ses
 * couleurs d'un coup. Il faut que ça apparaisse aussi progressivement »).
 */
interface Shaping {
  /** World height above which nothing of it shows yet. */
  top: number;
  /** 0 the hologram, 1 its own colours. */
  solid: number;
  /** Its hologram's look (told from its first call on): green (Gaïa's of 06/12), cyan (the Retour à Asgaard's, taking
   * shape by the Porte or coming undone before it), or none, its own colours fading in and out with `solid` (Gaïa's
   * Téléportation, the user 19/12 on the audit: « Pas d'effet hologramme : la disparition et l'apparition doivent se
   * faire sans "scan" »). */
  look?: 'green' | 'cyan' | 'plain';
}

interface Holo {
  saved: [Mesh, Material | Material[]][];
  copies: Material[];
  k: { value: number };
  time: { value: number };
  top: { value: number };
  solid: { value: number };
  shaping: boolean;
  look: NonNullable<Shaping['look']>;
  /** Taking shape: its halo sprites and their own opacity, coming up with `solid`. */
  sprites: [Sprite, number][];
}

const RIM = new Set(['MeshStandardMaterial', 'MeshPhysicalMaterial', 'MeshPhongMaterial', 'MeshLambertMaterial', 'MeshToonMaterial']);

function holoOf(m: Material, h: Holo): Material {
  const c = m.clone();
  // Taking shape: the material's own shader changes too (a clone leaves them out), or its colours jump as it gets its
  // own material back (Gaïa's foliage, lit from inside, went from dark to bright in one frame). The Retour's look is left as it was.
  const prev = h.shaping ? m.onBeforeCompile : c.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  c.transparent = true;
  // Taking shape: its front alone, see-through, so it can become solid. Else light added, all its layers.
  if (!h.shaping) (c.depthWrite = false), (c.blending = AdditiveBlending);
  // Both faces in one draw, as the body's own material draws them: in two, its leaf cards came out darker, and jumped back.
  else c.forceSinglePass = true;
  const rim = RIM.has(m.type);
  c.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms, r: WebGLRenderer) => {
    prev.call(c, sh, r);
    sh.uniforms.uHoloK = h.k;
    sh.uniforms.uHoloTime = h.time;
    sh.uniforms.uHoloTop = h.top;
    sh.uniforms.uHoloSolid = h.solid;
    sh.vertexShader = `varying float vHoloY;\n${sh.vertexShader}`.replace('#include <project_vertex>', '#include <project_vertex>\n  vHoloY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = `uniform float uHoloK;\nuniform float uHoloTime;\nuniform float uHoloTop;\nuniform float uHoloSolid;\nvarying float vHoloY;\n${sh.fragmentShader}`.replace(
      /}\s*$/,
      `  float holoL = dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11));
  float holoScan = 0.45 + 0.55 * sin(vHoloY * 28.0 - uHoloTime * 6.0);
  float holoBand = smoothstep(0.12, 0.0, abs(fract(vHoloY * 0.45 - uHoloTime * 0.8) - 0.5));
  float holoRim = ${rim ? 'pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.0)' : '0.3'};
  // Faint, as additive layers of a whole body pile up: its shading a little, its edges and the band more.
  ${h.shaping && h.look === 'plain' ? `gl_FragColor.a *= uHoloSolid;` : h.shaping ? `if (vHoloY > uHoloTop) discard;
  float holoEdge = smoothstep(0.22, 0.0, uHoloTop - vHoloY) * (1.0 - uHoloSolid);
  vec3 holoG = ${h.look === 'cyan' ? 'vec3(0.06, 0.42, 0.8)' : 'vec3(0.16, 0.62, 0.3)'} * (0.35 + 0.65 * holoL) * (0.7 + 0.3 * holoScan) + ${h.look === 'cyan' ? 'vec3(0.4, 0.85, 1.0)' : 'vec3(0.45, 1.0, 0.6)'} * (0.4 * holoRim + 0.15 * holoBand + 0.8 * holoEdge);
  float holoA = clamp(0.38 + 0.35 * holoRim + 0.5 * holoEdge, 0.0, 1.0) * uHoloK;
  gl_FragColor = vec4(mix(holoG, gl_FragColor.rgb, uHoloSolid), mix(holoA, gl_FragColor.a, uHoloSolid));` : `vec3 holoC = vec3(0.04, 0.45, 0.85) * (0.05 + 0.2 * holoL) * holoScan + vec3(0.08, 0.6, 1.0) * (0.35 * holoRim * holoScan + 0.2 * holoBand);
  gl_FragColor = vec4(holoC * uHoloK, 1.0);`}
}`,
    );
  };
  c.customProgramCacheKey = () => `${key()}-holo${rim ? 'r' : ''}${h.shaping ? 's' + h.look : ''}`;
  h.copies.push(c);
  return c;
}

/** A light of a body taking shape (not lit: its small lights, wisp, fireflies): its copy, coming up with `solid`. */
function lightOf(m: Material, h: Holo): Material {
  const c = m.clone();
  const fade = (f: string) => `uniform float uHoloSolid;\n${f}`.replace(/}\s*$/, '  gl_FragColor *= uHoloSolid;\n}');
  if (c instanceof ShaderMaterial) {
    // the original's uniforms themselves (a clone copies them: its time would stand still)
    c.uniforms = { ...(m as ShaderMaterial).uniforms, uHoloSolid: h.solid };
    c.fragmentShader = fade(c.fragmentShader);
  } else {
    const prev = m.onBeforeCompile; // the material's own (a clone leaves it out)
    const key = m.customProgramCacheKey.bind(m);
    c.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms, r: WebGLRenderer) => {
      prev.call(c, sh, r);
      sh.uniforms.uHoloSolid = h.solid;
      sh.fragmentShader = fade(sh.fragmentShader);
    };
    c.customProgramCacheKey = () => `${key()}-hololight`;
  }
  h.copies.push(c);
  return c;
}

export function restoreHolo(model: Object3D): Material[] {
  const h = model.userData.holo as Holo | undefined;
  if (!h) return [];
  for (const [o, m] of h.saved) o.material = m;
  for (const [o, a] of h.sprites) o.material.opacity = a;
  model.userData.holo = undefined;
  return h.copies;
}

/** The model as a hologram of strength k (0 to 1; 0 puts its own materials back), at time t (seconds); `shaping`: taking shape in green (told from its first call on). */
export function setHolo(model: Object3D, k: number, t: number, shaping?: Shaping): void {
  if (k <= 0) {
    for (const c of restoreHolo(model)) c.dispose();
    return;
  }
  let h = model.userData.holo as Holo | undefined;
  if (!h) {
    h = { saved: [], copies: [], k: { value: 0 }, time: { value: 0 }, top: { value: 1e9 }, solid: { value: 0 }, shaping: !!shaping, look: shaping?.look ?? 'green', sprites: [] };
    const holo = h;
    model.traverse((o) => {
      if (holo.shaping && o instanceof Sprite) return void holo.sprites.push([o, o.material.opacity]);
      if (!(o instanceof Mesh) || !o.visible) return;
      const of = holo.shaping && !RIM.has((Array.isArray(o.material) ? o.material[0] : o.material).type) ? lightOf : holoOf;
      holo.saved.push([o, o.material]);
      o.material = Array.isArray(o.material) ? o.material.map((m) => of(m, holo)) : of(o.material, holo);
    });
    model.userData.holo = h;
  }
  h.k.value = k;
  h.time.value = t;
  if (shaping) {
    h.top.value = shaping.top;
    h.solid.value = shaping.solid;
    for (const [o, a] of h.sprites) o.material.opacity = a * shaping.solid;
  }
}
