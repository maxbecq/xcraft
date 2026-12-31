import { DynamicDrawUsage, type BufferGeometry, InstancedBufferAttribute, InstancedBufferGeometry, type Material, Mesh, MeshLambertMaterial, MeshStandardMaterial, OctahedronGeometry, PlaneGeometry, type Scene, Vector3 } from 'three';

/** Wisps and grains at once, all clouds together: four clouds' worth. */
const MAX_WISPS = 1400;
const MAX_GRAINS = 9600;
/** Wisps and grains of one cloud, and the seconds it takes to come out. */
const WISPS = 350;
const GRAINS = 2400;
export const GAS_OUT = 1.1;
/** Seconds it waits at most for its cannon to be turned to the zone. */
export const GAS_WAIT = 0.8;
/** How far inside the zone's edge the outermost ones settle: what they spread past their own middle. */
const WISP_IN = 0.42;
const GRAIN_IN = 0.1;
/** Seconds from the cannon's mouth to a place `d` tiles away. */
const flight = (d: number) => 0.5 + 0.08 * d;

/**
 * Where each one is, `age` seconds out of the mouth: off along the bore, bending over to its own place in the zone, so the
 * plume is a point at the mouth and opens as it goes; the whole of it swaying on the way; then turning over slowly there.
 */
const WAY = /* glsl */ `uniform float now;
attribute vec3 aFrom; attribute vec4 aDir; attribute vec3 aTo; attribute vec4 aInfo;
vec3 gasAt(float age, out float u) {
  float k = clamp(age / aInfo.y, 0.0, 1.0);
  u = 1.0 - pow(1.0 - k, 1.6);
  vec3 bend = aFrom + aDir.xyz * distance(aFrom, aTo) * 0.45;
  vec3 p = mix(mix(aFrom, bend, u), mix(bend, aTo, u), u);
  vec3 side = normalize(vec3(-aDir.z, 0.0, aDir.x));
  float sway = 4.0 * u * (1.0 - u), s = aInfo.w * 6.2831;
  p += (side * sin(u * 8.0 - now * 4.0) * 0.26 + vec3(0.0, sin(u * 6.5 - now * 3.1 + 1.0) * 0.16, 0.0)) * sway;
  float there = u * u;
  p += vec3(sin(s + age * 1.3), 0.6 * sin(s * 2.3 + age * 1.1), cos(s * 1.7 + age * 1.2)) * 0.16 * there;
  return p;
}
`;

/** `n` slots for one kind of matter: born, flight, life, seed in aInfo; the bore's axis and the size in aDir. */
class Matter {
  readonly mesh: Mesh<InstancedBufferGeometry, Material>;
  private readonly slots: InstancedBufferAttribute[];
  private next = 0;

  constructor(shape: BufferGeometry, material: Material, private readonly n: number) {
    const geo = new InstancedBufferGeometry();
    geo.setIndex(shape.getIndex());
    for (const a of ['position', 'normal', 'uv']) geo.setAttribute(a, shape.getAttribute(a));
    this.slots = ([['aFrom', 3], ['aDir', 4], ['aTo', 3], ['aInfo', 4]] as const).map(([name, size]) => {
      const a = new InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(DynamicDrawUsage);
      geo.setAttribute(name, a);
      return a;
    });
    geo.instanceCount = n;
    this.mesh = new Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.userData.noPick = this.mesh.userData.noAo = true; // the occlusion's pass would draw it where its shape is, not where its shader puts it
  }

  lay(from: Vector3, dir: Vector3, size: number, to: Vector3, born: number, fly: number, life: number, seed: number): void {
    const i = this.next;
    this.next = (i + 1) % this.n;
    const [f, d, t, info] = this.slots;
    f.setXYZ(i, from.x, from.y, from.z);
    d.setXYZW(i, dir.x, dir.y, dir.z, size);
    t.setXYZ(i, to.x, to.y, to.z);
    info.setXYZW(i, born, fly, life, seed);
    for (const a of this.slots) a.addUpdateRange(i * a.itemSize, a.itemSize), (a.needsUpdate = true);
  }
}

/** The cannon as it is now: its mouth, and the way its bore points. */
export type Bore = { mouth: Vector3; axis: Vector3 };
/** How far the bore points to the side of `at` (rad). */
const off = (b: Bore, at: Vector3) => {
  const [x, z] = [at.x - b.mouth.x, at.z - b.mouth.z];
  return Math.abs(Math.atan2(b.axis.x * z - b.axis.z * x, b.axis.x * x + b.axis.z * z));
};
type Gas = { bore: () => Bore | undefined; at: Vector3; R: number; share: number; wait: number; age: number; laid: [number, number]; turn: number };

/**
 * The Réservoir's Gaz euphorisants (746, the user 31/12: « il faudrait qu'il prenne la forme d'un nuage sortant également du
 * canon »): a pink cloud pumped out of its cannon, a point at the mouth, swaying and opening as it goes, settling over the
 * spell's zone and no further, then eaten away from its edges. Matter, no light: soft wisps shaded by the scene's lights,
 * and in them thousands of small tumbling grains lit as the ground is. Each is laid once as it leaves the mouth; the
 * shader draws the rest of its life. With the ground.
 */
export class GasClouds {
  private readonly now = { value: 0 };
  private readonly live: Gas[] = [];
  private lastEnd = -1;
  private readonly wisps: Matter;
  private readonly grains: Matter;

  constructor(scene: Scene, private readonly ground: (x: number, z: number) => number) {
    const soft = new MeshLambertMaterial({ transparent: true, depthWrite: false });
    soft.onBeforeCompile = (sh) => {
      sh.uniforms.now = this.now;
      sh.vertexShader = `${WAY}varying vec2 vQ;\nvarying vec4 vGas;\nvarying float vThin;\n${sh.vertexShader}`.replace(
        '#include <project_vertex>',
        `float age = now - aInfo.x, u;
        vec4 mvPosition = viewMatrix * vec4(gasAt(age, u), 1.0);
        float k = age / aInfo.z;
        float size = k < 0.0 || k >= 1.0 ? 0.0 : aDir.w * (0.1 + 0.45 * u + 0.45 * u * u);
        // drawn out along the way it goes, its two ends tapering
        vec2 way = (viewMatrix * vec4(gasAt(age + 0.05, u) - gasAt(age, u), 0.0)).xy;
        vec2 along = normalize(way + 0.004 * vec2(sin(aInfo.w * 40.0), cos(aInfo.w * 40.0)));
        mvPosition.xy += (along * position.x * 1.45 + vec2(-along.y, along.x) * position.y * 0.8) * size;
        gl_Position = projectionMatrix * mvPosition;
        vQ = position.xy;
        vGas = vec4(k, aInfo.w, along);
        // settled, it thins out into billows with gaps between them, so that who stands in it is still seen
        float billow = 0.5 + 0.5 * sin(aTo.x * 2.1 + sin(aTo.z * 1.3)) * sin(aTo.z * 1.9 + aTo.x * 0.6);
        vThin = mix(1.0, 0.18 + 0.82 * billow * billow, smoothstep(0.5, 1.0, u));`,
      );
      sh.fragmentShader = `varying vec2 vQ;\nvarying vec4 vGas;\nvarying float vThin;
        float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float gNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(gHash(i), gHash(i + vec2(1, 0)), f.x), mix(gHash(i + vec2(0, 1)), gHash(i + vec2(1, 1)), f.x), f.y); }
        float gFbm(vec2 p) { return 0.55 * gNoise(p) + 0.29 * gNoise(p * 2.1 + 7.0) + 0.16 * gNoise(p * 4.3 + 3.0); }
        // how thick the wisp is here: a heap of vapour torn by its noise, which drifts as it ages
        float gThick(vec2 q) { vec2 o = vec2(vGas.y * 91.0, vGas.y * 37.0);
          return (1.0 - dot(q, q)) * (0.3 + 1.3 * gFbm(q * 1.6 + (gFbm(q * 1.2 + o + vGas.x * 1.5) - 0.5) * 1.1 + o)); }
        ${sh.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          `float thick = gThick(vQ);
          float gone = mix(0.1, 0.85, smoothstep(0.45, 1.0, vGas.x));
          float body = smoothstep(gone, gone + 0.55, thick);
          diffuseColor.rgb = mix(vec3(0.6, 0.27, 0.43), vec3(0.42, 0.09, 0.26), body);
          diffuseColor.rgb *= 0.45 + 0.95 * vGas.y;
          diffuseColor.a = body * 0.14 * vThin * (1.0 - smoothstep(0.75, 1.0, vGas.x));
          if (diffuseColor.a < 0.004) discard;`,
        )
        .replace(
          '#include <normal_fragment_begin>',
          `#include <normal_fragment_begin>
          vec2 slope = vec2(gThick(vQ + vec2(0.12, 0.0)) - thick, gThick(vQ + vec2(0.0, 0.12)) - thick) / 0.12;
          normal = normalize(vec3(-(vGas.zw * slope.x + vec2(-vGas.w, vGas.z) * slope.y), 0.55));`,
        );
    };
    const grit = new MeshStandardMaterial({ roughness: 0.8, metalness: 0, flatShading: true });
    grit.onBeforeCompile = (sh) => {
      sh.uniforms.now = this.now;
      sh.vertexShader = `${WAY}varying float vSeed;\n${sh.vertexShader}`.replace(
        '#include <project_vertex>',
        `float age = now - aInfo.x, u;
        vec3 at = gasAt(age, u);
        float k = age / aInfo.z, s = aInfo.w * 6.2831;
        float size = k < 0.0 || k >= 1.0 ? 0.0 : aDir.w * (0.45 + 0.55 * u) * (1.0 - smoothstep(0.6, 1.0, k));
        // a flat chip, tumbling
        vec3 q = position * vec3(1.0, 0.4, 0.7) * size, ax = normalize(vec3(sin(s), cos(s * 3.0), sin(s * 5.0 + 1.0)));
        float w = s + age * (2.0 + 5.0 * fract(aInfo.w * 7.0));
        q = q * cos(w) + cross(ax, q) * sin(w) + ax * dot(ax, q) * (1.0 - cos(w));
        vec4 mvPosition = viewMatrix * vec4(at + q, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        vSeed = fract(aInfo.w * 13.0);`,
      );
      sh.fragmentShader = `varying float vSeed;\n${sh.fragmentShader}`.replace('#include <color_fragment>', 'diffuseColor.rgb = mix(vec3(0.26, 0.04, 0.15), vec3(0.38, 0.09, 0.23), vSeed);');
    };
    this.wisps = new Matter(new PlaneGeometry(2, 2), soft, MAX_WISPS);
    this.grains = new Matter(new OctahedronGeometry(1, 0), grit, MAX_GRAINS);
    this.wisps.mesh.renderOrder = 4;
    scene.add(this.wisps.mesh, this.grains.mesh);
  }

  /** A cloud for the zone `R` round `at`, out of `bore` (asked every frame while it comes out; none any more: it stops). */
  cast(bore: Gas['bore'], at: Vector3, R: number, share: number): void {
    this.live.push({ bore, at: at.clone(), R, share, wait: 0, age: 0, laid: [0, 0], turn: Math.random() * 6.2832 });
  }

  step(dt: number): void {
    this.now.value += dt;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const g = this.live[i];
      const b = g.bore();
      if (b && !g.age && (g.wait += dt) < GAS_WAIT && off(b, g.at) > 0.12) continue; // still turning to the zone
      g.age = Math.min(GAS_OUT, g.age + dt);
      if (b) {
        this.pour(g, b, dt, 0, this.wisps, WISPS, WISP_IN);
        this.pour(g, b, dt, 1, this.grains, GRAINS, GRAIN_IN);
      }
      if (!b || g.age >= GAS_OUT) this.live.splice(i, 1);
    }
    this.wisps.mesh.visible = this.grains.mesh.visible = this.now.value < this.lastEnd;
  }

  /** What leaves the mouth in this frame, each to a place of its own: laid out evenly over the zone, whatever their number. */
  private pour(g: Gas, b: Bore, dt: number, kind: 0 | 1, into: Matter, all: number, inside: number): void {
    const due = Math.round(all * g.share * (g.age / GAS_OUT));
    const n = due - g.laid[kind];
    for (let j = 0; j < n; j++) {
      const i = g.laid[kind]++;
      const a = g.turn + i * 2.39996;
      const r = (g.R - inside) * Math.sqrt((i * 0.754878 + 0.5) % 1);
      const up = Math.random(); // how high in the cloud: its seed too, the top of it paler than its underside
      const x = g.at.x + Math.cos(a) * r, z = g.at.z + Math.sin(a) * r;
      const to = new Vector3(x, this.ground(x, z) + 0.2 + (1.3 - 0.85 * (r / g.R) ** 2) * (0.6 + 0.6 * Math.sin(x * 1.9 + g.turn) * Math.sin(z * 1.7 - g.turn)) * up, z);
      const fly = flight(b.mouth.distanceTo(to)) * (0.85 + 0.35 * Math.random());
      const life = fly + 1.7 + Math.random() * 1.1;
      const size = kind ? 0.028 + 0.036 * Math.random() ** 2 : (0.55 + 0.4 * Math.random()) / Math.sqrt(Math.max(0.35, g.share));
      into.lay(b.mouth, b.axis, size, to, this.now.value - ((j + Math.random()) / n) * dt, fly, life, up);
      this.lastEnd = Math.max(this.lastEnd, this.now.value + life);
    }
  }
}
