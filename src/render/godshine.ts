import {
  AdditiveBlending, Box3, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, type Material, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, type Object3D, PlaneGeometry, ShaderMaterial, Sphere, Vector3,
} from 'three';

/**
 * A god's own light (the user, 05/12: « que de la lumière émane d'eux […] sans éblouir »), in trial: `?lueur=a|b|c`.
 * Kept under the bloom's threshold and off white: the white rim (04cc4596) and the strong additive halos were taken off
 * the Dieux for veiling them. No dynamic light; each breathes slowly on the shared clock.
 * - a: a soft edge light in the god's colour (fresnel), its silhouette and texture untouched inside.
 * - b: an inner glow, the god's own texture lit from within in its colour, a faint edge.
 * - c: nothing on the body: a soft pool of its light on the ground and a few motes rising from it.
 */
export type Lueur = 'a' | 'b' | 'c';
export const LUEUR: Lueur | undefined = (() => {
  const v = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('lueur');
  return v === 'a' || v === 'b' || v === 'c' ? v : undefined;
})();

/** Each god's colour: Apollon's gold, Thor's storm blue, Gaïa's sap green… */
export const GOD_HUE: Record<string, number> = {
  apollon: 0xffc35a, thor: 0x5f9cff, gaia: 0x8ee06a, seth: 0xff8a45, odin: 0xa9b6ff,
  athena: 0xe8dcae, isis: 0x4fe6dc, frigg: 0xa6e6ff, hades: 0xa07aff, osiris: 0x3fd69a,
};

const BREATH = 'float godBreath(float t) { return 0.5 + 0.5 * sin(t * 1.2); }';

const bodyLit = new Map<string, Map<Material, Material>>();
/** The body's lit copy of a material, one per god and material (its program shared by every copy). */
function lit(m: Material, type: string, way: 'a' | 'b', time: { value: number }): Material {
  if (!(m as MeshStandardMaterial).isMeshStandardMaterial || m.name.startsWith('ether')) return m;
  let byType = bodyLit.get(type);
  if (!byType) bodyLit.set(type, (byType = new Map()));
  let c = byType.get(m);
  if (c) return c;
  c = m.clone();
  const hue = { value: new Color(GOD_HUE[type] ?? 0xffffff) };
  const edge = way === 'a' ? '(0.4 + 0.3 * b) * f' : '0.08 * f';
  const inner = way === 'b' ? 'diffuseColor.rgb * godHue * (0.2 + 0.16 * b)' : 'vec3(0.0)';
  c.onBeforeCompile = (shader, r) => {
    m.onBeforeCompile.call(c, shader, r);
    Object.assign(shader.uniforms, { godHue: hue, godT: time });
    shader.fragmentShader = `uniform vec3 godHue;\nuniform float godT;\n${BREATH}\n${shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
{
  float b = godBreath(godT);
  vec3 godV = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
  float f = pow(1.0 - clamp(abs(dot(normal, godV)), 0.0, 1.0), 2.5);
  totalEmissiveRadiance += godHue * ${edge} + ${inner};
}`,
    )}`;
  };
  c.customProgramCacheKey = () => `${m.customProgramCacheKey()}godshine${way}`;
  byType.set(m, c);
  return c;
}

let poolTexture: CanvasTexture | undefined;
const pools = new Map<string, MeshBasicMaterial>();
const moteMaterials = new Map<string, ShaderMaterial>();

/** Its pool of light on the ground (c), breathing. */
function pool(type: string, time: { value: number }): MeshBasicMaterial {
  let m = pools.get(type);
  if (m) return m;
  if (!poolTexture) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const x = cv.getContext('2d')!;
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.4)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    poolTexture = new CanvasTexture(cv);
  }
  m = new MeshBasicMaterial({ map: poolTexture, color: GOD_HUE[type] ?? 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.godT = time;
    shader.fragmentShader = `uniform float godT;\n${BREATH}\n${shader.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a *= 0.6 + 0.4 * godBreath(godT);\n#include <opaque_fragment>')}`;
  };
  m.customProgramCacheKey = () => 'godpool';
  pools.set(type, m);
  return m;
}

const MOTES = 10;
/** A few motes of its light rising round it and fading (c): camera-facing cards in one mesh, moved in the shader. */
function motes(type: string, time: { value: number }, height: number, radius: number): Mesh {
  const corner = new Float32Array(MOTES * 8);
  const seed = new Float32Array(MOTES * 12);
  const index: number[] = [];
  for (let i = 0; i < MOTES; i++) {
    const a = (i / MOTES) * Math.PI * 2 + Math.sin(i * 12.9898) * 0.6;
    const r = radius * (0.45 + 0.5 * Math.abs(Math.sin(i * 78.233)));
    const s = [Math.cos(a) * r, Math.sin(a) * r, Math.abs(Math.sin(i * 37.719)) % 1];
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([u, v], k) => {
      corner.set([u, v], (i * 4 + k) * 2);
      seed.set(s, (i * 4 + k) * 3);
    });
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(MOTES * 12), 3));
  geo.setAttribute('corner', new BufferAttribute(corner, 2));
  geo.setAttribute('seed', new BufferAttribute(seed, 3));
  geo.setIndex(index);
  geo.boundingSphere = new Sphere(new Vector3(0, height / 2, 0), Math.max(height, radius * 2));
  let m = moteMaterials.get(type);
  if (!m) {
    m = new ShaderMaterial({
      uniforms: { godT: time, godHue: { value: new Color(GOD_HUE[type] ?? 0xffffff) }, godH: { value: height }, godS: { value: height * 0.04 } },
      vertexShader: `attribute vec2 corner; attribute vec3 seed; uniform float godT; uniform float godH; uniform float godS;
varying vec2 vUv; varying float vA;
void main() {
  float ph = fract(seed.z + godT * 0.09 * (0.8 + 0.4 * seed.z));
  vec3 p = vec3(seed.x + 0.05 * godH * sin(godT * 0.7 + seed.z * 31.0), ph * godH * 0.95, seed.y + 0.05 * godH * cos(godT * 0.6 + seed.z * 17.0));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  mv.xy += corner * godS;
  vUv = corner;
  vA = smoothstep(0.0, 0.15, ph) * (1.0 - smoothstep(0.6, 1.0, ph));
  gl_Position = projectionMatrix * mv;
}`,
      fragmentShader: `uniform vec3 godHue; varying vec2 vUv; varying float vA;
void main() { float d = dot(vUv, vUv); gl_FragColor = vec4(godHue * exp(-d * 5.0) * vA * 0.9, 1.0); }`,
      transparent: true, depthWrite: false, blending: AdditiveBlending,
    });
    moteMaterials.set(type, m);
  }
  const mesh = new Mesh(geo, m);
  mesh.name = 'fx_god_motes';
  return mesh;
}

/** Adds the trial's light to a god's freshly made model `g`. Its added parts are marked godFx (gone at its death). */
export function godShine(g: Object3D, type: string, time: { value: number }, way: Lueur | undefined = LUEUR): void {
  if (!way) return;
  if (way === 'a' || way === 'b') {
    g.traverse((o) => {
      if (!(o instanceof Mesh) || !o.castShadow) return;
      o.material = Array.isArray(o.material) ? o.material.map((x) => lit(x, type, way, time)) : lit(o.material, type, way, time);
    });
    return;
  }
  g.updateMatrixWorld(true);
  const box = new Box3();
  g.traverse((o) => o instanceof Mesh && o.castShadow && box.expandByObject(o));
  if (box.isEmpty()) return;
  box.applyMatrix4(g.matrixWorld.clone().invert());
  const height = box.max.y - Math.max(0, box.min.y);
  const radius = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 0.5;
  const disc = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), pool(type, time));
  disc.scale.setScalar(Math.max(radius * 2.6, height * 0.7));
  disc.position.y = 0.02;
  disc.name = 'fx_god_pool';
  const fx = [disc, motes(type, time, height, radius)];
  for (const o of fx) {
    o.castShadow = o.receiveShadow = false;
    o.userData.noPick = o.userData.godFx = o.userData.noAo = true;
    o.raycast = () => {};
    g.add(o);
  }
}
