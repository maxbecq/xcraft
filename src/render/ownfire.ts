import { BufferAttribute, type BufferGeometry, type Material } from 'three';

/**
 * A fire's own beat, from where it stands (the same every game, on every machine): where it is in the flicker, in
 * seconds, and how fast it runs through it, 0.8 to 1.25 of the common pace. All the braziers of the Sanctuaire
 * abandonné flickered as one (the user, 06/12: « désynchroniser les animations de feu pour ajouter de la variété »).
 */
export function fireBeat(x: number, z: number): [phase: number, rate: number] {
  const hash = (n: number) => {
    const s = Math.sin(n) * 43758.5453;
    return s - Math.floor(s);
  };
  return [hash(x * 127.1 + z * 311.7) * 40, 0.8 + hash(x * 269.5 + z * 183.3) * 0.45];
}

/** `geo` as a part of the fire at (x, z): its beat on every vertex (the fires are merged into one mesh). */
export function ofFire<G extends BufferGeometry>(geo: G, x: number, z: number): G {
  const beat = fireBeat(x, z);
  const n = geo.getAttribute('position').count;
  return geo.setAttribute('fire', new BufferAttribute(Float32Array.from({ length: n * 2 }, (_, i) => beat[i % 2]), 2));
}

/**
 * A material shared by every fire (its flames, or its pools of light) made to flicker each fire on its own beat (the
 * `fire` attribute, see ofFire), still in one draw call. `time`: the scene's clock, in seconds. 'flame': the colour
 * dims and the picture scrolls upwards; 'pool': the opacity breathes with the flame.
 */
export function ownFire<M extends Material>(m: M, time: { value: number }, kind: 'flame' | 'pool'): M {
  m.onBeforeCompile = (s) => {
    s.uniforms.uFireTime = time;
    s.vertexShader = `attribute vec2 fire;\nuniform float uFireTime;\nvarying float vFire;\n${s.vertexShader}`.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      float fireT = uFireTime * fire.y + fire.x;
      vFire = 0.85 + sin(fireT * 9.3) * 0.06 + sin(fireT * 23.7) * 0.05 + sin(fireT * 3.1) * 0.04;
      ${kind === 'flame' ? '#ifdef USE_MAP\n vMapUv.y -= fract(fireT * 0.9);\n#endif' : ''}`,
    );
    s.fragmentShader = `varying float vFire;\n${s.fragmentShader}`.replace(
      '#include <color_fragment>',
      // The flame's level was set on its sRGB colour: the same curve here, on the linear one.
      `#include <color_fragment>\n${kind === 'flame' ? 'diffuseColor.rgb *= pow(vFire, 2.2);' : 'diffuseColor.a *= 1.0 + (vFire - 0.85) * 0.6 / 0.38;'}`,
    );
  };
  m.customProgramCacheKey = () => `fire-${kind}`;
  return m;
}
