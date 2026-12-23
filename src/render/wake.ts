import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, NormalBlending, type Scene, ShaderMaterial, Vector3 } from 'three';

/**
 * The Transporteur's Boost (Adrien 22/12, backlog 549: « il faut faire des traînées d'énergie derrière ses réacteurs »):
 * behind each engine a stream of energy that stays where it was blown, so it bends with the hull's turns, and a short
 * plume while it hovers. One strip an engine, turned to the camera: a blue bed that keeps its colour on pale ground, cyan
 * strands running back along it and a white heart by the nozzle, its width, edges and glow never still. Render only.
 */
const STEPS = 36;
/** How long a bit of the stream lasts (s; 0.75 until the user 23/12: « moins long »), and how fast it leaves the engine (tiles/s). */
const LIFE = 0.45;
const BLOWN = 1.7;

const VERTEX = /* glsl */ `
  attribute vec3 aDir;
  attribute vec2 aAt; // across (-1..1), age (0 at the engine, 1 gone)
  attribute float aAlong;
  uniform float uW, uT, uSeed;
  varying vec2 vAt;
  varying float vAlong;
  float h1(float p) { return fract(sin(p * 127.1) * 43758.5453); }
  float n1(float p) { float i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(h1(i), h1(i + 1.0), f); }
  void main() {
    vec3 side = normalize(cross(aDir, normalize(cameraPosition - position)) + vec3(1e-5));
    float t = aAt.y;
    float wide = mix(1.0, 1.5, smoothstep(0.0, 0.25, t)) * (1.0 - smoothstep(0.35, 1.0, t) * 0.75) * (0.8 + 0.4 * n1(aAlong * 2.5 + uSeed));
    float sway = (n1(aAlong * 1.7 - uT * 3.0 + uSeed) - 0.5) * 1.3 * t;
    vAt = aAt;
    vAlong = aAlong;
    gl_Position = projectionMatrix * viewMatrix * vec4(position + side * (aAt.x * wide + sway) * uW, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform float uT, uSeed, uK;
  varying vec2 vAt;
  varying float vAlong;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) { return 0.5 * noise(p) + 0.3 * noise(p * 2.1 + 3.7) + 0.2 * noise(p * 4.3 + 7.1); }
  void main() {
    float t = vAt.y;
    float x = abs(vAt.x);
    float strands = fbm(vec2(vAlong * 2.2 + uSeed, vAt.x * 4.0 + uT * 0.8));
    float fine = noise(vec2(vAlong * 5.0 - uT * 6.0 + uSeed, vAt.x * 9.0));
    float edge = 0.55 + 0.4 * fbm(vec2(vAlong * 3.0 + uSeed, uT * 4.0 + vAt.x));
    float body = 1.0 - smoothstep(edge - 0.35, edge, x);
    // coming apart as it ages: only its densest strands last
    body *= smoothstep(t * 0.75 - 0.15, t * 0.75 + 0.2, strands + 0.12);
    float fade = 1.0 - smoothstep(0.45, 1.0, t);
    float beat = 0.85 + 0.3 * noise(vec2(uT * 16.0, uSeed));
    float heart = exp(-x * x * 26.0) * (1.0 - smoothstep(0.0, 0.5, t)) * (0.7 + 0.5 * fine);
    float halo = exp(-x * x * 4.0) * fade;
    vec3 c = mix(vec3(0.0, 0.2, 0.75), vec3(0.0, 0.66, 0.95), smoothstep(0.3, 0.7, strands)) * body;
    c = (c * (0.7 + 0.5 * fine) + vec3(0.8, 0.97, 1.0) * heart * 0.8 + vec3(0.0, 0.35, 0.6) * halo * 0.3) * beat * fade;
    float a = clamp((body * 0.75 + heart * 0.4) * fade, 0.0, 1.0);
    gl_FragColor = vec4(c, a) * uK; // laid over the ground by its alpha, its light added (premultiplied)
  }
`;

interface Puff { p: Vector3; v: Vector3; age: number; along: number }
interface Stream { mesh: Mesh<BufferGeometry, ShaderMaterial>; puffs: Puff[]; k: number; lit: boolean }

export class Wakes {
  private readonly live = new Map<string, Stream>();
  /** Strips no longer drawn, kept with their programs for the next Boost. */
  private readonly spare: Mesh<BufferGeometry, ShaderMaterial>[] = [];

  constructor(private readonly scene: Scene) {
    // One hidden in the scene from the start: the warm-up compiles its program, not the first Boost.
    const m = this.strip();
    m.visible = false;
    scene.add(m);
    this.spare.push(m);
  }

  private strip(): Mesh<BufferGeometry, ShaderMaterial> {
    const g = new BufferGeometry();
    const n = (STEPS + 1) * 2;
    for (const [name, size] of [['position', 3], ['aDir', 3], ['aAt', 2], ['aAlong', 1]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(n * size), size).setUsage(DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i < STEPS; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(index);
    const material = new ShaderMaterial({
      uniforms: { uW: { value: 0.2 }, uT: { value: 0 }, uSeed: { value: 0 }, uK: { value: 0 } },
      vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: 2, blending: NormalBlending, premultipliedAlpha: true,
    });
    const m = new Mesh(g, material);
    m.frustumCulled = false;
    m.renderOrder = 9;
    return m;
  }

  /** Engine `key`'s stream this frame: out of `at`, blown toward `back` (unit), `width` its half-width there (tiles). */
  blow(key: string, at: Vector3, back: Vector3, width: number, seed: number): void {
    let s = this.live.get(key);
    if (!s) {
      const mesh = this.spare.pop() ?? this.strip();
      mesh.visible = true;
      mesh.material.uniforms.uSeed.value = (seed * 7.31) % 50;
      this.scene.add(mesh);
      this.live.set(key, (s = { mesh, puffs: [], k: 0, lit: true }));
    }
    s.lit = true;
    s.mesh.material.uniforms.uW.value = width;
    const last = s.puffs[0];
    s.puffs.unshift({ p: at.clone(), v: back.clone().multiplyScalar(BLOWN), age: 0, along: last ? last.along - last.p.distanceTo(at) : 0 });
  }

  /** Ages the streams; one not blown this frame burns out from its engine back. */
  step(dt: number): void {
    const now = performance.now() / 1000;
    for (const [key, s] of this.live) {
      for (const q of s.puffs) (q.age += dt), q.p.addScaledVector(q.v, dt);
      while (s.puffs.length && s.puffs[s.puffs.length - 1].age > LIFE) s.puffs.pop();
      s.k = Math.max(0, Math.min(1, s.k + (s.lit ? dt / 0.2 : -dt / 0.5)));
      if (!s.puffs.length || (!s.lit && s.k === 0)) {
        s.mesh.visible = false;
        this.spare.push(s.mesh);
        this.live.delete(key);
        continue;
      }
      s.lit = false;
      s.mesh.material.uniforms.uT.value = now;
      s.mesh.material.uniforms.uK.value = s.k;
      this.lay(s);
    }
  }

  /** The strip through the stream's bits, at even ages, whatever the frame rate. */
  private lay({ mesh, puffs }: Stream): void {
    const [pos, dir, at, along] = ['position', 'aDir', 'aAt', 'aAlong'].map((n) => mesh.geometry.getAttribute(n) as BufferAttribute);
    const [first, end] = [puffs[0].age, puffs[puffs.length - 1].age];
    let j = 0;
    for (let i = 0; i <= STEPS; i++) {
      const age = first + ((end - first) * i) / STEPS;
      while (j < puffs.length - 2 && puffs[j + 1].age < age) j++;
      const [a, b] = [puffs[j], puffs[Math.min(j + 1, puffs.length - 1)]];
      const f = b.age > a.age ? Math.min(1, (age - a.age) / (b.age - a.age)) : 0;
      const [dx, dy, dz] = a === b ? [a.v.x, a.v.y, a.v.z] : [b.p.x - a.p.x, b.p.y - a.p.y, b.p.z - a.p.z];
      for (const k of [0, 1]) {
        const v = i * 2 + k;
        pos.setXYZ(v, a.p.x + (b.p.x - a.p.x) * f, a.p.y + (b.p.y - a.p.y) * f, a.p.z + (b.p.z - a.p.z) * f);
        dir.setXYZ(v, dx, dy, dz);
        along.setX(v, a.along + (b.along - a.along) * f);
      }
    }
    // Its far end is always its oldest look, thinned to nothing over its last stretch, by length as by age: a stream just
    // lit, all of it young or its old bits heaped at the start, ended in a square cut (the user 23/12: « les flammes
    // commencent fortes mais coupées nettes »).
    const run = [0]; // from its far end (tiles)
    const p = (i: number) => new Vector3().fromBufferAttribute(pos, i * 2);
    for (let i = STEPS - 1; i >= 0; i--) run.unshift(run[0] + p(i).distanceTo(p(i + 1)));
    const thin = Math.min(1.2, run[0] * 0.8) || 1;
    for (let i = 0; i <= STEPS; i++) {
      const u = i / STEPS;
      const look = Math.max(u + (first / LIFE) * (1 - u), 1 - run[i] / thin);
      at.setXY(i * 2, -1, look);
      at.setXY(i * 2 + 1, 1, look);
    }
    for (const x of [pos, dir, at, along]) x.needsUpdate = true;
  }
}
