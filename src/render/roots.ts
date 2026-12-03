import { BufferAttribute, BufferGeometry, Color, Mesh, MeshLambertMaterial, type Object3D, Sphere, Vector3 } from 'three';

/**
 * Gaïa's roots (board E2d, the user 03/12: "traîne et racines comme sur la séquence"). Two meshes round her hem, all
 * shaped in the vertex shader, render only:
 * - the hem roots: woody strands spread and planted round her while she stands, drawn in under the hem as she walks;
 * - the walking roots (the user 03/12: "des racines plongeraient dans le sol devant et se déferaient derrière"): a few
 *   thick ones shoot out ahead from the front of the robe, dig in, stay fixed in the ground as she is drawn on past
 *   them, then tear out behind and draw back into the train, a burst of earth where they go in and come out. Driven
 *   by the distance she walks (model units), so a planted tip holds its place on the ground.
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
  m.userData.uniforms = { uWalk: { value: 0 } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, m.userData.uniforms);
    shader.vertexShader = `uniform float uWalk;\nattribute vec4 aRoot;\nvarying float vS;\n${shader.vertexShader}`
      .replace(
        '#include <beginnormal_vertex>',
        `float s = position.x;
        vec3 dir = vec3(sin(aRoot.x), 0.0, cos(aRoot.x));
        vec3 side = vec3(dir.z, 0.0, -dir.x);
        // How far out this strand reaches: spread and planted standing, drawn in under the hem walking (the walking
        // roots do the stepping).
        float e = mix(0.85 + 0.15 * sin(aRoot.z), 0.3, uWalk);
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

/** Walking roots: how many, their tube, the lumps of earth each throws up. */
const WALKERS = 8, WSEGS = 14, WSIDES = 6, LUMPS = 8;
/**
 * A walking root's life, as parts of it: growing out ahead (to GROW), planted (to TEAR), tearing out and drawing back in
 * (to GONE), then hidden. Planted, its tip holds its place on the ground as she walks on: it slides back from AHEAD
 * beyond the hem to BACK behind her centre (model units), so the life is that way over the planted part.
 */
const AHEAD = 2.0, BACK = 0.6, GROW = 0.15, TEAR = 0.75, GONE = 0.88;
const life = (hem: number) => (hem + AHEAD + BACK) / (TEAR - GROW);

function walkGeometry(hem: number): BufferGeometry {
  const pos: number[] = [], walk: number[] = [], idx: number[] = [];
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // An octahedron, a lump of earth.
  const OCT = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const OCT_IDX = [0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4, 2, 0, 5, 1, 2, 5, 3, 1, 5, 0, 3, 5];
  for (let i = 0; i < WALKERS; i++) {
    // Left and right in turn, out beside the robe so a tip slides past it in the open; evenly spread in time.
    const x = (i % 2 ? 1 : -1) * hem * (1.2 + rnd() * 0.4), off = i / WALKERS + rnd() * 0.04, sd = rnd() * 6.28;
    let base = pos.length / 3;
    for (let k = 0; k <= WSEGS; k++)
      for (let j = 0; j < WSIDES; j++) {
        const th = (j / WSIDES) * Math.PI * 2;
        pos.push(k / WSEGS, Math.cos(th), Math.sin(th));
        walk.push(0, x, off, sd);
      }
    for (let k = 0; k < WSEGS; k++)
      for (let j = 0; j < WSIDES; j++) {
        const p = base + k * WSIDES + j, q = base + k * WSIDES + ((j + 1) % WSIDES);
        idx.push(p, q, q + WSIDES, p, q + WSIDES, p + WSIDES);
      }
    for (let l = 0; l < LUMPS; l++) {
      // kind 1 + its way round (0..1) and size.
      const a = (l + rnd() * 0.7) / LUMPS, sz = 0.6 + rnd() * 0.8;
      base = pos.length / 3;
      for (const v of OCT) {
        pos.push(v[0] * sz, v[1] * sz * 0.7, v[2] * sz);
        walk.push(1 + a * 0.99, x, off, sd);
      }
      for (const n of OCT_IDX) idx.push(base + n);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length), 3));
  g.setAttribute('aWalk', new BufferAttribute(new Float32Array(walk), 4));
  g.setIndex(idx);
  g.boundingSphere = new Sphere(new Vector3(0, 0.3, 0.4), hem * 1.6 + AHEAD + 0.8);
  return g;
}

function walkMaterial(hem: number): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ color: new Color(0x4a3a2a) });
  m.name = 'gaiawalkroots';
  m.userData.uniforms = { uDist: { value: 0 }, uWalk: { value: 0 } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, m.userData.uniforms);
    shader.vertexShader = `uniform float uDist;\nuniform float uWalk;\nattribute vec4 aWalk;\nvarying float vS;\nvarying float vEarth;
      const float HEM = ${hem.toFixed(3)}, PLANT = ${(hem + AHEAD).toFixed(3)}, LIFE = ${life(hem).toFixed(4)};
      const float GROW = ${GROW}, TEAR = ${TEAR}, GONE = ${GONE};
      // Where a planted tip is on the ground (model frame, +z ahead) at this point of its life: still in the world.
      float plantedZ(float u) { return PLANT - (u - GROW) * LIFE; }
      ${shader.vertexShader}`
      .replace(
        '#include <beginnormal_vertex>',
        `float u = fract(uDist / LIFE + aWalk.z);
        float xs = aWalk.y;
        float show = smoothstep(0.05, 0.6, uWalk);
        vec3 c; vec3 objectNormal; float r;
        vS = 0.0; vEarth = 0.0;
        if (aWalk.x < 0.5) {
          float s = position.x;
          // The tip: out ahead and down into the ground; held there; torn up and drawn back to the hem.
          float tz = plantedZ(clamp(u, GROW, TEAR));
          vec3 tip = vec3(xs, -0.22, tz);
          vec3 anchor0 = vec3(normalize(vec2(xs, tz)) * HEM * 0.92, 0.0);
          vec3 anchor = vec3(anchor0.x, 0.18, anchor0.y);
          float grow = smoothstep(0.0, GROW, u);
          float back = smoothstep(TEAR, GONE, u);
          vec3 out0 = mix(anchor, tip + vec3(0.0, 0.5 * (1.0 - grow), 0.0), grow);
          vec3 t = mix(out0, anchor + vec3(0.0, 0.25, 0.0), back);
          t.y += 0.35 * smoothstep(TEAR, TEAR + 0.05, u) * (1.0 - back);
          t = mix(anchor, t, show);
          float alive = (u < GONE ? 1.0 : 0.0) * show;
          vec3 d = t - anchor;
          float len = length(d);
          vec3 fw = len > 1e-4 ? d / len : vec3(0.0, 0.0, 1.0);
          vec3 side = normalize(cross(fw, vec3(0.0, 1.0, 0.0)) + vec3(1e-4));
          vec3 up = cross(side, fw);
          // An arch over the ground, a writhe of its own, the tip diving in.
          c = anchor + d * s + vec3(0.0, (0.3 + 0.12 * len) * sin(3.1416 * s) * (1.0 - 0.6 * s), 0.0)
            + side * sin(s * 6.0 + aWalk.w + uDist * 0.7) * 0.1 * sin(3.1416 * s) * min(len, 1.0);
          r = mix(0.24, 0.045, pow(s, 0.8)) * alive * min(1.0, 0.4 + len);
          objectNormal = side * position.y + up * position.z;
          vS = s;
        } else {
          // A lump of earth thrown up where a tip goes in, and again where it tears out: still on the ground.
          float a = (aWalk.x - 1.0) * 6.2832;
          float bin = clamp((u - GROW + 0.02) / 0.1, 0.0, 1.0), bout = clamp((u - TEAR) / 0.1, 0.0, 1.0);
          float b = u < TEAR - 0.05 ? bin : bout;
          float on = (b > 0.0 && b < 1.0 ? 1.0 : 0.0) * show;
          vec3 at = vec3(xs, 0.0, plantedZ(u));
          float spread = (0.25 + 0.6 * b) * (0.7 + 0.3 * sin(a * 3.0 + aWalk.w));
          c = at + vec3(cos(a) * spread, 0.55 * b * (1.0 - b) * (1.2 + sin(a * 5.0)), sin(a) * spread);
          r = 0.0;
          objectNormal = normalize(position);
          c += position * 0.15 * (1.0 - 0.6 * b) * on;
          c = on > 0.0 ? c : vec3(0.0);
          vEarth = 1.0;
        }
        #ifdef USE_TANGENT
        vec3 objectTangent = vec3(0.0);
        #endif`,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = aWalk.x < 0.5 ? c + objectNormal * r : c;');
    shader.fragmentShader = `varying float vS;\nvarying float vEarth;\n${shader.fragmentShader}`.replace(
      '#include <color_fragment>',
      // Bark darker at the hem, paler toward the tip; earth a warm brown.
      `#include <color_fragment>
      diffuseColor.rgb = vEarth > 0.5 ? vec3(0.26, 0.18, 0.11) : diffuseColor.rgb * (0.75 + 0.4 * vS);`,
    );
  };
  m.customProgramCacheKey = () => 'gaiawalkroots';
  return m;
}

/** Adds both sets of roots to Gaïa's model, round a hem of radius `hem` (model units) at its feet. */
export function gaiaRoots(scene: Object3D, hem: number): Mesh {
  const mesh = new Mesh(rootGeometry(hem), rootMaterial());
  mesh.name = 'fx_roots';
  mesh.castShadow = true;
  mesh.userData.noAo = true;
  scene.add(mesh);
  const walk = new Mesh(walkGeometry(hem), walkMaterial(hem));
  walk.name = 'fx_walkroots';
  walk.userData.noAo = true;
  walk.userData.hem = hem;
  scene.add(walk);
  return mesh;
}

/**
 * This copy's roots in step with her: each Gaïa draws them with materials of her own (made on her first frame), her walk
 * and the ground she has covered (world x, z; `scale` the world size of a model unit) being hers.
 */
type Own = { hem?: Mesh; walk?: Mesh; dist: number; at?: [number, number] };
const OWN = new WeakMap<Object3D, Own>();
export function stepRoots(model: Object3D, x: number, z: number, scale: number, walk: number): void {
  let o = OWN.get(model);
  if (!o) {
    // Not in userData: a copy's userData is cloned as JSON.
    const hem = model.getObjectByName('fx_roots') as Mesh | undefined;
    const w = model.getObjectByName('fx_walkroots') as Mesh | undefined;
    if (hem) hem.material = rootMaterial();
    if (w) w.material = walkMaterial(w.userData.hem as number);
    o = { hem, walk: w, dist: 0 };
    OWN.set(model, o);
  }
  // A jump (teleport, first frame) is not a step.
  const moved = o.at ? Math.hypot(x - o.at[0], z - o.at[1]) : 0;
  o.at = [x, z];
  if (moved < 1 && scale > 0) o.dist += moved / scale;
  if (o.hem) (o.hem.material as MeshLambertMaterial).userData.uniforms.uWalk.value = walk;
  if (o.walk) {
    const u = (o.walk.material as MeshLambertMaterial).userData.uniforms;
    // Kept small for the shader's float precision; a whole number of lives so no root jumps.
    const l = life(o.walk.userData.hem as number) * 100;
    u.uDist.value = o.dist % l;
    u.uWalk.value = walk;
  }
}
