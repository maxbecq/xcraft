import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshLambertMaterial, PlaneGeometry, Vector3 } from 'three';

/** Wisps at once, all blades together: about 90 a cut. */
const MAX = 640;
/** How long a wisp lasts (s), give or take a quarter. */
const LIFE = 2;
/** Metres of the point's path per wisp. */
const STEP = 0.05;
const TAU = Math.PI * 2;

/** The blade as it cuts: its point and its middle (world). */
export type Blade = [Vector3, Vector3];

/** From `a` to `b` round `hub`, at `u` of the way: along the arc, not the chord (a frame is a good part of the cut). */
export function roundArc(a: Vector3, b: Vector3, hub: Vector3, u: number): Vector3 {
  const [ax, az, bx, bz] = [a.x - hub.x, a.z - hub.z, b.x - hub.x, b.z - hub.z];
  const turn = ((((Math.atan2(bz, bx) - Math.atan2(az, ax)) % TAU) + TAU * 1.5) % TAU) - Math.PI;
  const w = Math.atan2(az, ax) + turn * u;
  const [ra, rb] = [Math.hypot(ax, az), Math.hypot(bx, bz)];
  const r = ra + (rb - ra) * u;
  return new Vector3(hub.x + Math.cos(w) * r, a.y + (b.y - a.y) * u, hub.z + Math.sin(w) * r);
}

/**
 * The smoke a poisoned blade leaves (the user 23/12: « dans le sillage de la lance quand elle fait ses coups latéraux,
 * plus comme une fumée qui stagne dans la suite de la lance », and later: « Retire la dissipation de la fumée vers le
 * haut »). Wisps laid along the point's path, drawn out the way it went: they hang there in the shape of the arc, swell
 * and curl, and are eaten away from their edges where they are, never climbing. Lit by the scene's lights as matter, never a light of its own; hidden by the bodies in
 * front of it. Each wisp is laid once, its whole life then drawn by the shader.
 */
export class Miasma {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshLambertMaterial>;
  private readonly now = { value: 0 };
  private readonly at: InstancedBufferAttribute;
  private readonly way: InstancedBufferAttribute;
  private readonly info: InstancedBufferAttribute;
  private next = 0;
  private lumps = 0;
  private lastEnd = -1;

  constructor() {
    const geo = new InstancedBufferGeometry();
    const quad = new PlaneGeometry(2, 2);
    geo.setIndex(quad.getIndex());
    for (const n of ['position', 'normal', 'uv']) geo.setAttribute(n, quad.getAttribute(n));
    const slot = (n: string, size: number) => {
      const a = new InstancedBufferAttribute(new Float32Array(MAX * size), size).setUsage(DynamicDrawUsage);
      geo.setAttribute(n, a);
      return a;
    };
    this.at = slot('aAt', 3);
    this.way = slot('aWay', 3);
    this.info = slot('aInfo', 4); // born, life, size, seed
    geo.instanceCount = MAX;
    const mat = new MeshLambertMaterial({ transparent: true, depthWrite: false });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.now = this.now;
      sh.vertexShader = `uniform float now;\nattribute vec3 aAt;\nattribute vec3 aWay;\nattribute vec4 aInfo;\nvarying vec2 vQ;\nvarying vec4 vWisp;\nvarying vec2 vAlong;\n${sh.vertexShader}`.replace(
        '#include <project_vertex>',
        `float age = now - aInfo.x;
        float k = age / aInfo.y;
        float s = aInfo.w * 6.2831;
        // it follows the blade a little, then hangs there, turning over slowly
        vec3 p = aAt + aWay * 0.3 * (1.0 - exp(-5.0 * age)) + vec3(sin(s + age * 2.1), 0.5 * sin(s * 2.3 + age * 1.5), cos(s * 1.7 + age * 1.8)) * 0.05 * age;
        vec4 mvPosition = viewMatrix * vec4(p, 1.0);
        vec2 way = (viewMatrix * vec4(aWay, 0.0)).xy;
        float run = length(way);
        vec2 a = run > 1e-3 ? way / run : vec2(1.0, 0.0);
        float size = aInfo.z * (0.5 + 1.3 * sqrt(max(k, 0.0)));
        if (k < 0.0 || k >= 1.0) size = 0.0;
        mvPosition.xy += a * position.x * size * (1.2 + 1.2 * min(1.0, run)) + vec2(-a.y, a.x) * position.y * size;
        gl_Position = projectionMatrix * mvPosition;
        vQ = position.xy;
        vWisp = vec4(k, aInfo.w, 0.0, 0.0);
        vAlong = a;`,
      );
      sh.fragmentShader = `varying vec2 vQ;\nvarying vec4 vWisp;\nvarying vec2 vAlong;
        float mHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float mNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mHash(i), mHash(i + vec2(1, 0)), f.x), mix(mHash(i + vec2(0, 1)), mHash(i + vec2(1, 1)), f.x), f.y); }
        float mFbm(vec2 p) { return 0.55 * mNoise(p) + 0.29 * mNoise(p * 2.1 + 7.0) + 0.16 * mNoise(p * 4.3 + 3.0); }
        // how thick the wisp is here: a drawn-out heap of smoke, torn by its noise
        float mThick(vec2 q) { vec2 o = vec2(vWisp.y * 91.0, vWisp.y * 37.0);
          vec2 c = q + (mFbm(q * 1.3 + o + vWisp.x) - 0.5) * 0.9;
          return (1.0 - dot(q, q)) * (0.25 + 1.3 * mFbm(c * vec2(1.1, 1.7) + o)); }
        ${sh.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          `float thick = mThick(vQ);
          float gone = mix(0.08, 0.7, vWisp.x * vWisp.x * 0.55 + vWisp.x * 0.45);
          float body = smoothstep(gone, gone + 0.6, thick);
          // dark green venom where it is thick, paler and yellower where it thins
          diffuseColor.rgb = mix(vec3(0.29, 0.38, 0.12), vec3(0.08, 0.17, 0.03), body);
          diffuseColor.a = body * 0.27 * (1.0 - smoothstep(0.6, 1.0, vWisp.x));
          if (diffuseColor.a < 0.004) discard;`,
        )
        .replace(
          '#include <normal_fragment_begin>',
          `#include <normal_fragment_begin>
          vec2 slope = vec2(mThick(vQ + vec2(0.12, 0.0)) - thick, mThick(vQ + vec2(0.0, 0.12)) - thick) / 0.12;
          slope = vAlong * slope.x + vec2(-vAlong.y, vAlong.x) * slope.y;
          normal = normalize(vec3(-slope, 0.9));`,
        );
    };
    this.mesh = new Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** The blade went from `was` to `now` round `hub` in `dt`: wisps along its way, thinner where it goes slower. */
  cut(was: Blade, now: Blade, hub: Vector3, dt: number, share: number): void {
    const far = roundArc(was[0], now[0], hub, 0.5);
    const long = was[0].distanceTo(far) + far.distanceTo(now[0]);
    const speed = long / Math.max(dt, 1e-3);
    const n = Math.min(60, Math.floor((long / STEP) * share + Math.random()));
    for (let i = 0; i < n; i++) {
      const u = (i + Math.random()) / n;
      const tip = roundArc(was[0], now[0], hub, u);
      const ahead = roundArc(was[0], now[0], hub, u + 0.05).sub(tip).normalize();
      // most of it off the point, less and thinner towards the middle of the shaft
      const w = Math.random() ** 2.2;
      // thick here, all but torn through there: the lumps are the place's own, so each cut has its own
      const a = Math.atan2(tip.z - hub.z, tip.x - hub.x);
      const lump = 0.78 + 0.32 * Math.sin(a * 4.3 + this.lumps) * Math.sin(a * 7.9 - this.lumps * 1.7);
      const size = (0.12 + 0.2 * Math.random()) * lump * (1 - 0.4 * w) * (0.55 + 0.45 * Math.min(1, speed / 8));
      tip.lerp(roundArc(was[1], now[1], hub, u), w);
      tip.y += (Math.random() - 0.5) * 0.16;
      const k = this.next;
      this.next = (k + 1) % MAX;
      this.at.setXYZ(k, tip.x, tip.y, tip.z);
      this.way.setXYZ(k, ahead.x, ahead.y, ahead.z);
      const life = LIFE * (0.75 + Math.random() * 0.5);
      this.info.setXYZW(k, this.now.value - (1 - u) * dt, life, size, Math.random());
      this.lastEnd = Math.max(this.lastEnd, this.now.value + life);
      for (const a of [this.at, this.way, this.info]) a.needsUpdate = true;
    }
  }

  step(dt: number): void {
    this.now.value += dt;
    this.lumps += dt * 0.7;
    this.mesh.visible = this.now.value < this.lastEnd;
  }
}
