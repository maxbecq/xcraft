import { BufferAttribute, BufferGeometry, Color, Mesh, MeshLambertMaterial, type Object3D, Sphere, Vector3 } from 'three';

/**
 * Gaïa's roots (board E2d, the user 03/12: "traîne et racines comme sur la séquence"): woody strands round her hem.
 * Standing, all spread and planted, their tips in the ground. Walking, with her gait (godrig Rig phase and walk), the
 * front ones shoot out ahead and dig in, the back ones draw back under the hem as she glides on. All in the vertex
 * shader: each strand a tube along s (position.x, 0 at the hem, 1 at the tip), its ring in position.yz; aRoot its
 * way round (angle), length and seed. Render only.
 */
const COUNT = 34, SEGS = 9, SIDES = 5;

function rootGeometry(hem: number): BufferGeometry {
  const pos: number[] = [], root: number[] = [], idx: number[] = [];
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < COUNT; i++) {
    const a = ((i + rnd() * 0.6) / COUNT) * Math.PI * 2, len = 0.8 + rnd() * 0.9, sd = rnd() * 6.28;
    const base = pos.length / 3;
    for (let k = 0; k <= SEGS; k++)
      for (let j = 0; j < SIDES; j++) {
        const th = (j / SIDES) * Math.PI * 2;
        pos.push(k / SEGS, Math.cos(th), Math.sin(th));
        root.push(a, len, sd, hem);
      }
    for (let k = 0; k < SEGS; k++)
      for (let j = 0; j < SIDES; j++) {
        const p = base + k * SIDES + j, q = base + k * SIDES + ((j + 1) % SIDES);
        idx.push(p, q, q + SIDES, p, q + SIDES, p + SIDES);
      }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  // Overwritten in the shader; three wants one for lighting.
  g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length), 3));
  g.setAttribute('aRoot', new BufferAttribute(new Float32Array(root), 4));
  g.setIndex(idx);
  g.boundingSphere = new Sphere(new Vector3(0, 0.2, 0), hem + 1.4);
  return g;
}

function rootMaterial(): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ color: new Color(0x3d3024) });
  m.name = 'gaiaroots';
  m.userData.uniforms = { uPhase: { value: 0 }, uWalk: { value: 0 } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, m.userData.uniforms);
    shader.vertexShader = `uniform float uPhase;\nuniform float uWalk;\nattribute vec4 aRoot;\nvarying float vS;\n${shader.vertexShader}`
      .replace(
        '#include <beginnormal_vertex>',
        `float s = position.x;
        vec3 dir = vec3(sin(aRoot.x), 0.0, cos(aRoot.x));
        vec3 side = vec3(dir.z, 0.0, -dir.x);
        // How far out this strand reaches (0 drawn in under the hem, 1 spread and planted).
        float f = dir.z; // +z ahead
        float cyc = fract(uPhase / 6.2832 + aRoot.z * 0.05);
        float ahead = smoothstep(0.0, 0.55, cyc);
        float behind = 1.0 - smoothstep(0.15, 0.9, cyc);
        float moving = mix(behind, ahead, smoothstep(-0.35, 0.35, f));
        float e = mix(0.85 + 0.15 * sin(aRoot.z), moving, uWalk);
        float plant = smoothstep(0.55, 1.0, e);
        float d = aRoot.w * 0.85 + s * e * aRoot.y;
        // Out from under the hem, bending down; the tip in the ground once planted; a twist of its own.
        vec3 c = dir * d + side * (sin(s * 4.0 + aRoot.z) * 0.16 + sin(s * 9.0 + aRoot.z * 3.0) * 0.04) * s * e;
        c.y = 0.1 * (1.0 - s) - s * s * (0.04 + 0.14 * plant) + 0.05 * sin(s * 5.0 + aRoot.z) * s * (1.0 - s);
        float r = mix(0.05, 0.007, sqrt(s)) * mix(0.35, 1.0, e);
        vec3 objectNormal = side * position.y + vec3(0.0, 1.0, 0.0) * position.z;
        vS = s;
        #ifdef USE_TANGENT
        vec3 objectTangent = vec3(0.0);
        #endif`,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = c + objectNormal * r;');
    shader.fragmentShader = `varying float vS;\n${shader.fragmentShader}`.replace(
      '#include <color_fragment>',
      // Darker where it leaves the hem, paler bark toward the tips.
      `#include <color_fragment>
      diffuseColor.rgb *= 0.7 + 0.35 * vS;`,
    );
  };
  m.customProgramCacheKey = () => 'gaiaroots';
  return m;
}

/** Adds the roots to Gaïa's model, round a hem of radius `hem` (model units) at its feet. */
export function gaiaRoots(scene: Object3D, hem: number): Mesh {
  const mesh = new Mesh(rootGeometry(hem), rootMaterial());
  mesh.name = 'fx_roots';
  mesh.castShadow = true;
  mesh.userData.noAo = true;
  scene.add(mesh);
  return mesh;
}

/**
 * This copy's roots in step with its gait: each Gaïa draws them with a material of her own (made on her first frame),
 * the phase and walk being hers.
 */
const OWN = new WeakMap<Object3D, Mesh | null>();
export function stepRoots(model: Object3D, phase: number, walk: number): void {
  let mesh = OWN.get(model);
  if (mesh === undefined) {
    // Not in userData: a copy's userData is cloned as JSON.
    mesh = (model.getObjectByName('fx_roots') as Mesh | undefined) ?? null;
    if (mesh) mesh.material = rootMaterial();
    OWN.set(model, mesh);
  }
  if (!mesh) return;
  const u = (mesh.material as MeshLambertMaterial).userData.uniforms;
  u.uPhase.value = phase;
  u.uWalk.value = walk;
}
