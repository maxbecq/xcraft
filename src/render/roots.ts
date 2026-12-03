import { BufferAttribute, BufferGeometry, Color, Mesh, MeshLambertMaterial, type Object3D, Sphere, Vector3 } from 'three';

/**
 * Gaïa's roots (board E2d, the user 03/12: "traîne et racines comme sur la séquence"). Two meshes round her hem, all
 * shaped in the vertex shader, render only:
 * - the hem roots: woody strands spread and planted round her while she stands, drawn in under the hem as she walks;
 * - the walking roots: a few grow from low on her robe down into the ground ahead, hold still there as she is drawn on, and
 *   pull out behind her and draw back in (walkMaterial). Driven by the distance she walks (model units), so a planted
 *   tip holds its place on the ground.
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

/**
 * Walking roots (the user 03/12: not legs; they grow from her and plunge into the ground ahead, hold still and
 * draw her on, and those she leaves behind pull out and come back to her; calm and slow). A few at a time, each grows
 * out of her flank low on her robe, little by little and gently waving, slanting down to a spot of ground ahead of her.
 * Once in, both its ends hold: its spot in the world, its root on her flank (the user 03/12: the point in the ground does
 * not move but the root stays attached to her), so it leans from forward to upright to back as she glides on past it;
 * behind her it pulls out and draws back up into her. Which side each comes from is drawn afresh at every life, so
 * there is no rhythm of steps.
 */
const WALKERS = 3, WSEGS = 18, WSIDES = 6, LUMPS = 7;
/**
 * A walking root's life, as parts of it: growing to the ground (to GROW), planted (to TEAR), drawing back in (to GONE),
 * then hidden. Its spot of ground is PLANT in front of her centre when it goes in and BACK behind when it tears out
 * (model units), so the planted part of its life is that way. Rooted on her flank low on her robe (LOW high, LRAD out);
 * the user 03/12: short and close to her, slanting down to the ground.
 */
const PLANT = 1.4, BACK = 1.4, GROW = 0.3, TEAR = 0.75, GONE = 0.97, LOW = 0.9, LRAD = 1.0;
const life = () => (PLANT + BACK) / (TEAR - GROW);
const AHEAD = PLANT + GROW * life();

function walkGeometry(hem: number): BufferGeometry {
  const pos: number[] = [], walk: number[] = [], idx: number[] = [];
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // An octahedron, a lump of earth.
  const OCT = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const OCT_IDX = [0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4, 2, 0, 5, 1, 2, 5, 3, 1, 5, 0, 3, 5];
  for (let i = 0; i < WALKERS; i++) {
    // Evenly spread in time, a little off.
    const off = i / WALKERS + rnd() * 0.05, sd = rnd() * 6.28;
    let base = pos.length / 3;
    for (let k = 0; k <= WSEGS; k++)
      for (let j = 0; j < WSIDES; j++) {
        const th = (j / WSIDES) * Math.PI * 2;
        pos.push(k / WSEGS, Math.cos(th), Math.sin(th));
        walk.push(0, hem, off, sd);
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
        walk.push(1 + a * 0.99, hem, off, sd);
      }
      for (const n of OCT_IDX) idx.push(base + n);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length), 3));
  g.setAttribute('aWalk', new BufferAttribute(new Float32Array(walk), 4));
  g.setIndex(idx);
  g.boundingSphere = new Sphere(new Vector3(0, 0.5, 0.5), AHEAD + 0.8);
  return g;
}

function walkMaterial(): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ color: new Color(0x4a3a2a) });
  m.name = 'gaiawalkroots';
  m.userData.uniforms = { uDist: { value: 0 }, uWalk: { value: 0 } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, m.userData.uniforms);
    shader.vertexShader = `uniform float uDist;\nuniform float uWalk;\nattribute vec4 aWalk;\nvarying float vS;\nvarying float vEarth;
      const float AHEAD = ${AHEAD.toFixed(3)}, LIFE = ${life().toFixed(4)}, LOW = ${LOW.toFixed(3)}, LRAD = ${LRAD.toFixed(3)};
      const float GROW = ${GROW}, TEAR = ${TEAR}, GONE = ${GONE};
      float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
      ${shader.vertexShader}`
      .replace(
        '#include <beginnormal_vertex>',
        `float cyc = uDist / LIFE + aWalk.z;
        float u = fract(cyc), n = floor(cyc);
        // This life's spot of ground: off to one side or the other, by chance; still in the world (+z ahead).
        float hem = aWalk.y;
        float sideSign = hash(n + aWalk.w) < 0.5 ? -1.0 : 1.0;
        float xs = sideSign * hem * (0.95 + 0.25 * hash(n * 1.7 + aWalk.w));
        float tz = AHEAD - u * LIFE;
        float show = smoothstep(0.05, 0.6, uWalk);
        vec3 c; vec3 objectNormal; float r;
        vS = 0.0; vEarth = 0.0;
        if (aWalk.x < 0.5) {
          // Rooted on her flank (moving with her), its tip on its spot (still in the world): it leans as she goes by.
          vec3 A = vec3(sideSign * LRAD, LOW, 0.1);
          float pull = smoothstep(TEAR, TEAR + 0.08, u);
          vec3 T = vec3(xs, -0.3 + 0.32 * pull, tz);
          vec3 C = mix(A, T, 0.5) + vec3(sideSign * 0.08, 0.0, 0.0);
          // How much of it is out: growing out of her little by little, all of it while planted, drawn back in from the tip.
          float g = pow(smoothstep(0.0, GROW, u), 1.3) * (1.0 - smoothstep(TEAR + 0.04, GONE, u));
          float alive = (u < GONE ? 1.0 : 0.0) * show;
          float s = position.x * g;
          float t1 = 1.0 - s;
          vec3 P = t1 * t1 * A + 2.0 * t1 * s * C + s * s * T;
          vec3 fw = normalize(2.0 * t1 * (C - A) + 2.0 * s * (T - C) + vec3(0.0, -1e-4, 0.0));
          vec3 side = normalize(cross(fw, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0));
          vec3 up = cross(side, fw);
          // A gentle wave along it, creeping while it grows or draws back in, nearly taut while planted.
          float planted = smoothstep(GROW - 0.04, GROW + 0.04, u) * (1.0 - pull);
          float wave = mix(0.1, 0.035, planted);
          c = P + (side * sin(s * 9.4 + aWalk.w - uDist * 2.0 * (1.0 - planted)) + up * 0.5 * cos(s * 7.0 + aWalk.w)) * wave * sin(3.1416 * s);
          // Thin as it first comes out of her, its full girth once grown.
          r = mix(0.11, 0.025, pow(position.x, 0.7)) * alive * mix(0.35, 1.0, smoothstep(0.0, GROW * 0.6, u));
          objectNormal = side * position.y + up * position.z;
          vS = s;
        } else {
          // A little earth turned up where it goes in, and again where it pulls out: on its spot.
          float a = (aWalk.x - 1.0) * 6.2832;
          float bin = clamp((u - GROW + 0.03) / 0.12, 0.0, 1.0), bout = clamp((u - TEAR) / 0.12, 0.0, 1.0);
          float b = u < TEAR - 0.05 ? bin : bout;
          float on = (b > 0.0 && b < 1.0 ? 1.0 : 0.0) * show;
          float spread = (0.1 + 0.2 * b) * (0.7 + 0.3 * sin(a * 3.0 + aWalk.w));
          c = vec3(xs, 0.0, tz) + vec3(cos(a) * spread, 0.25 * b * (1.0 - b), sin(a) * spread);
          r = 0.0;
          objectNormal = normalize(position);
          c += position * 0.07 * (1.0 - 0.6 * b) * on;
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
      // Bark darker where it leaves her, paler toward the tip; earth a warm brown.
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
  const walk = new Mesh(walkGeometry(hem), walkMaterial());
  walk.name = 'fx_walkroots';
  walk.userData.noAo = true;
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
    if (w) w.material = walkMaterial();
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
    const l = life() * 100;
    u.uDist.value = o.dist % l;
    u.uWalk.value = walk;
  }
}
