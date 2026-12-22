import { AdditiveBlending, BackSide, Color, Mesh, MeshBasicMaterial, NormalBlending, type Object3D, SkinnedMesh, Vector3 } from 'three';
import { haloShape } from './models';

/**
 * A glow round a unit (backlog 411, an option the user asked for on 23/12: « un effet de "glow" autour de l'unité qui
 * reçoit le soin, à la manière de l'effet de survol qu'on avait implémenté pour les bâtiments au tout début »): the
 * hover halo of old (a5ba7d1a, then Apollon's aura c0ac5a4a, the ghost of render/place-ghost.ts), each of its meshes
 * drawn again as a shell pushed out along its normals and seen from inside, added, so only a fringe of light shows
 * just past its outline, brightest at the edge. A skinned body's shell rides its skeleton. Render only.
 */

/** World units the shell stands out from the body (the hover halo stood 0.22 out from a building's walls). */
const PUSH = 0.05;

type Shell = { mesh: Mesh; strength: { value: number } };
/** Each model's shells, out of its userData: a model's clone (Object3D.copy) would serialise them whole (Fable review 22/12). */
const SHELLS = new WeakMap<Object3D, Shell[]>();

/** A model's glow at `k` (0 to 1) this frame, in `color`; made the first time, hidden at 0. */
export function glow(model: Object3D, color: number, k: number): void {
  let shells = SHELLS.get(model);
  if (!shells) {
    if (k <= 0) return;
    shells = [];
    const bodies: Mesh[] = [];
    model.updateWorldMatrix(true, true);
    // its body only: meshes drawn as solids, of a sensible scale, not its glows, rings and other effects (an additive
    // shell of one scaled to almost nothing was pushed out over the whole view)
    model.traverse((o) => {
      if (!(o instanceof Mesh) || !o.visible || o.userData.noPick || o.name.startsWith('fx_')) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      // (nor a box no one sees, there to catch clicks: the Discobole's, units.ts PICK_PROXY, was lit as a glowing box)
      if (mats.some((m) => !m.visible || m.blending !== NormalBlending || m.depthWrite === false)) return;
      if (!(o instanceof SkinnedMesh) && o.getWorldScale(new Vector3()).x < 0.05) return;
      bodies.push(o);
    });
    for (const body of bodies) {
      const strength = { value: 0 };
      const material = shellMaterial(color, strength);
      material.userData.owned = true; // freed with its unit (models.ts free)
      let mesh: Mesh;
      if (body instanceof SkinnedMesh) {
        const s = new SkinnedMesh(body.geometry, material);
        s.bindMode = body.bindMode;
        s.bind(body.skeleton, body.bindMatrix);
        s.userData.godRig = body.userData.godRig;
        mesh = s;
      } else mesh = new Mesh(haloShape(body.geometry), material); // smoothed normals: a hard-edged body's shell stays whole
      mesh.name = 'fx_glow';
      Object.assign(mesh.userData, { noPick: true, noShadow: true, noAo: true });
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      body.add(mesh);
      shells.push({ mesh, strength });
    }
    // none found (all see-through while cloaked or phased): not kept, tried again once it is solid (Fable review 22/12)
    if (shells.length) SHELLS.set(model, shells);
  }
  for (const s of shells) {
    s.strength.value = k;
    s.mesh.visible = k > 0;
  }
}

function shellMaterial(color: number, strength: { value: number }): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ color: new Color(color), side: BackSide, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uGlow = strength;
    // pushed out in view space, after skinning, so by world units whatever the bones' and the model's scales
    shader.vertexShader = `varying float vGlowRim;\n${shader.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>
        #ifdef USE_SKINNING
          vec3 glowN = normalize(normalMatrix * objectNormal);
        #else
          vec3 glowN = normalize(normalMatrix * normal);
        #endif
        mvPosition.xyz += glowN * ${PUSH.toFixed(3)};
        gl_Position = projectionMatrix * mvPosition;
        vGlowRim = 1.0 - abs(glowN.z);`);
    shader.fragmentShader = `uniform float uGlow;\nvarying float vGlowRim;\n${shader.fragmentShader}`.replace(
      '#include <opaque_fragment>',
      'gl_FragColor = vec4(diffuseColor.rgb * pow(vGlowRim, 3.0) * uGlow, 1.0);',
    );
  };
  m.customProgramCacheKey = () => 'rechargeglow';
  return m;
}
