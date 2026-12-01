import { BoxGeometry, Color, Mesh, type Object3D, ShaderMaterial, type SkinnedMesh } from 'three';
import { haloShape } from './models';

/** How far the glass stands out from the walls, world units. */
const PUSH = 0.1;

/**
 * Bouclier de plasma (the user's ask, 2026-12-01): the building shut in a case of glass, of its own shape. The
 * building's meshes drawn again as a shell pushed out along smoothed normals (as the hover halo was, 2026-11-18), a
 * pane of glass rather than a glow: little tint across its face, a bright rim where it turns away (fresnel), a sharp
 * reflection sliding over it, light caught on its top. `k` (0 to 1) brings it in and out; `end` (0 to 1) whitens its
 * rim just before it goes. One shader program for every building; a material per building, for its own k.
 */
const glass = new ShaderMaterial({
  uniforms: { k: { value: 1 }, end: { value: 0 }, time: { value: 0 }, tint: { value: new Color(0xbfefff) } },
  transparent: true,
  depthWrite: false,
  vertexShader: /* glsl */ `
    varying vec3 vN;
    varying vec3 vW;
    varying vec3 vView;
    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      vec3 n = normalize(mat3(modelMatrix) * normal);
      world.xyz += n * ${PUSH.toFixed(2)};
      vW = n;
      vN = normalize((viewMatrix * vec4(n, 0.0)).xyz);
      vec4 mv = viewMatrix * world;
      vView = mv.xyz;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform float k;
    uniform float end;
    uniform float time;
    uniform vec3 tint;
    varying vec3 vN;
    varying vec3 vW;
    varying vec3 vView;
    void main() {
      vec3 n = normalize(vN);
      // The camera is orthographic, looking down -z in view space: side-on at the silhouette.
      float rim = pow(1.0 - abs(n.z), 2.5);
      // A sharp streak of reflection across the pane, and a thinner one beside it, sliding slowly.
      float s = fract((vView.x + vView.y) * 0.22 - time * 0.07);
      float streak = smoothstep(0.045, 0.0, abs(s - 0.5)) + 0.6 * smoothstep(0.015, 0.0, abs(s - 0.58));
      // Light caught where the glass faces the sky.
      float sky = pow(max(normalize(vW).y, 0.0), 6.0) * 0.25;
      float a = 0.07 + 0.55 * rim + 0.45 * streak + sky + end * rim * 0.6;
      vec3 col = mix(tint * 0.85, vec3(1.0), clamp(streak + rim * 0.4 + end, 0.0, 1.0));
      gl_FragColor = vec4(col, clamp(a, 0.0, 1.0) * k);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

/** A sample for the warm-up (render/prewarm.ts): its program compiled before play. */
export function glassSample(): Mesh {
  const m = new Mesh(new BoxGeometry(1, 1, 1), glass);
  m.userData.keep = true;
  return m;
}

interface Glass {
  material: ShaderMaterial;
  shells: Mesh[];
}

/** The case of glass on this building's model: `k` 0 takes it away; time in seconds. */
export function setGlass(model: Object3D, k: number, end: number, time: number): void {
  let g = model.userData.glass as Glass | undefined;
  if (k <= 0) {
    if (g) dropGlass(model);
    return;
  }
  if (!g) {
    const material = glass.clone();
    const pairs: [Mesh, Mesh][] = [];
    model.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh || !m.visible || (m as SkinnedMesh).isSkinnedMesh || m.userData.noPick || !m.geometry.attributes.position) return;
      const shell = new Mesh(haloShape(m.geometry), material);
      shell.userData.noPick = shell.userData.glass = true;
      shell.renderOrder = 2;
      shell.castShadow = shell.receiveShadow = false;
      shell.layers.mask = m.layers.mask;
      pairs.push([m, shell]);
    });
    // Children of their mesh, so they follow it; added after the walk, which they would join.
    for (const [m, shell] of pairs) m.add(shell);
    model.userData.glass = g = { material, shells: pairs.map(([, s]) => s) };
  }
  const u = g.material.uniforms;
  u.k.value = k;
  u.end.value = end;
  u.time.value = time;
}

/** Takes the glass away (before the model's materials are swapped: a ghost, a corpse). */
export function dropGlass(model: Object3D): void {
  const g = model.userData.glass as Glass | undefined;
  if (!g) return;
  for (const s of g.shells) s.removeFromParent();
  g.material.dispose();
  model.userData.glass = undefined;
}
