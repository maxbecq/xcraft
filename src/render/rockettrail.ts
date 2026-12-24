import { DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshLambertMaterial, type Vector3 } from 'three';

/** The looks to choose from (point 604); 0 on Effects.rocketTrail is the trail of round puffs as it was. */
export type TrailLook = 1 | 2 | 3;

/** Trails at once, all launchers together; past it the oldest is taken over. */
const MAX = 256;
/** How long the smoke lasts once laid (s), by look. */
export const TRAIL_LIFE: Record<TrailLook, number> = { 1: 2.1, 2: 2.3, 3: 2.4 };
const SEGMENTS = 56;
const STRANDS = 4;
const WISPS = 44;

/** The pieces of one trail: `position` = (where along it 0..1, across -1..1, along its own piece -1..1), `strand` its
 * strand or its wisp's own chance. */
function pieces(look: TrailLook): InstancedBufferGeometry {
  const at: number[] = [], strand: number[] = [], index: number[] = [];
  if (look === 3) {
    for (let i = 0; i < WISPS; i++) {
      const n = at.length / 3;
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) at.push((i + 0.5) / WISPS, y, x), strand.push((i * 0.618) % 1);
      index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
  } else {
    for (let s = 0; s < (look === 2 ? STRANDS : 1); s++)
      for (let i = 0; i <= SEGMENTS; i++) {
        const n = at.length / 3;
        at.push(i / SEGMENTS, -1, 0, i / SEGMENTS, 1, 0);
        strand.push(s, s);
        if (i < SEGMENTS) index.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
      }
  }
  const g = new InstancedBufferGeometry();
  g.setIndex(index);
  g.setAttribute('position', new Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new Float32BufferAttribute(at.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setAttribute('aStrand', new Float32BufferAttribute(strand, 1));
  return g;
}

/**
 * The smoke behind the Z's rockets (point 604: « Traînée des roquettes Z à améliorer »): one unbroken trail laid along
 * the rocket's own arc, thin and dense at its tail, widening, tearing and thinning out as it ages, with a live flame at
 * its head, longest as the rocket leaves. Matter, lit by the scene's lights and hidden by what stands before it. A
 * rocket's path is known as it leaves, so a trail is written once and the shader draws its whole life.
 */
export class RocketTrails {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshLambertMaterial>;
  private readonly now = { value: 0 };
  private readonly from: InstancedBufferAttribute; // xyz, when it leaves
  private readonly to: InstancedBufferAttribute; // xyz, seconds of flight
  private readonly info: InstancedBufferAttribute; // height of the arc, seed
  private next = 0;
  private lastEnd = -1;

  constructor(private readonly look: TrailLook) {
    const geo = pieces(look);
    const slot = (n: string, size: number) => {
      const a = new InstancedBufferAttribute(new Float32Array(MAX * size), size).setUsage(DynamicDrawUsage);
      geo.setAttribute(n, a);
      return a;
    };
    this.from = slot('aFrom', 4);
    this.to = slot('aTo', 4);
    this.info = slot('aLob', 2);
    geo.instanceCount = 0;
    const mat = new MeshLambertMaterial({ transparent: true, depthWrite: false, side: 2 });
    mat.defines = { LOOK: look };
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.now = this.now;
      sh.vertexShader = `uniform float now;
        attribute float aStrand; attribute vec4 aFrom; attribute vec4 aTo; attribute vec2 aLob;
        varying vec3 vQ; varying vec4 vAge; varying vec3 vAlong;
        const float LIFE = ${TRAIL_LIFE[look].toFixed(2)};
        // Effects.flyLob's own path
        vec3 lobAt(float k) { vec3 p = mix(aFrom.xyz, aTo.xyz, k); p.y += 4.0 * aLob.x * k * (1.0 - k); return p; }
        // where the smoke laid at k of the way is now: drawn a little after the rocket, then wandering where it hangs
        vec3 smokeAt(float k, float run) {
          vec3 p = lobAt(k);
          float age = max(0.0, now - aFrom.w - k * aTo.w);
          float s = k * run, seed = aLob.y * 6.2831;
          vec3 way = normalize(lobAt(k + 0.01) - lobAt(k - 0.01));
          p += way * 0.22 * (1.0 - exp(-6.0 * age));
          vec3 side = normalize(vec3(-way.z, 0.0, way.x) + vec3(1e-4, 0.0, 0.0)), top = cross(side, way);
          float loose = age / (age + 0.9);
          p += (side * sin(s * 1.9 + seed + age * 0.8) + top * sin(s * 2.7 + seed * 1.7 - age * 0.6)) * 0.17 * loose;
          p.y += 0.1 * age;
          #if LOOK == 2
            // one thread at the rocket, its strands parting as they age, each wandering its own way
            float w = aStrand * 2.4 + seed;
            p += (side * (sin(s * (0.9 + 0.31 * aStrand) + w) + 0.45 * sin(s * 2.9 - w * 1.7 + age))
                + top * (sin(s * (1.2 + 0.23 * aStrand) - w * 1.3) + 0.45 * sin(s * 3.3 + w + age * 0.8))) * (0.012 + 0.3 * loose * loose + 0.06 * loose);
          #endif
          return p;
        }
        ${sh.vertexShader}`.replace(
        '#include <project_vertex>',
        `float run = distance(aFrom.xyz, aTo.xyz) + 2.0 * aLob.x;
        // from the rocket's tail, not its middle
        float flown = clamp((now - aFrom.w) / aTo.w - 0.24 / run, 0.0, 1.0);
        float oldest = clamp((now - aFrom.w - LIFE) / aTo.w, 0.0, 1.0);
        #if LOOK == 3
          // each wisp hangs where it was laid
          float chance = fract(aStrand * 7.31 + aLob.y), other = fract(aStrand * 13.7 + aLob.y * 3.0);
          float k = position.x + (chance - 0.5) * 2.2 / ${WISPS.toFixed(1)};
          bool out3 = k > flown || k < oldest;
        #else
          float k = mix(oldest, flown, position.x);
          bool out3 = now < aFrom.w || oldest >= flown;
        #endif
        float age = max(0.0, now - aFrom.w - k * aTo.w);
        float old = age / LIFE;
        // the flame, long as the rocket leaves, then a short live one at its tail; gone once it has struck
        float burn = (0.045 + 0.09 * exp(-6.0 * max(0.0, now - aFrom.w))) * step(now, aFrom.w + aTo.w);
        vec4 mvPosition = viewMatrix * vec4(smokeAt(k, run), 1.0);
        vec4 ahead = viewMatrix * vec4(smokeAt(k + 0.012, run), 1.0), behind = viewMatrix * vec4(smokeAt(k - 0.012, run), 1.0);
        vec2 way = ahead.xy - behind.xy;
        vec2 a = way / max(length(way), 1e-4);
        float s = k * run;
        float lump = 0.82 + 0.3 * sin(s * 3.7 + aLob.y * 40.0) * sin(s * 1.3 + aLob.y * 17.0);
        // it starts thin, where the rocket left its rack
        float start = mix(0.45, 1.0, smoothstep(0.0, 0.7, s));
        #if LOOK == 1
          float wide = (0.07 + 0.42 * sqrt(old)) * mix(1.0, lump, min(1.0, old * 5.0)) * start;
          mvPosition.xy += vec2(-a.y, a.x) * position.y * wide;
        #elif LOOK == 2
          float wide = (0.045 + (aStrand < 0.5 ? 0.3 : 0.19) * sqrt(old)) * mix(1.0, lump, min(1.0, old * 5.0)) * start;
          mvPosition.xy += vec2(-a.y, a.x) * position.y * wide;
        #else
          float wide = (0.07 + 0.42 * sqrt(old)) * (0.55 + 0.8 * other) * start;
          // laid off the path a little, each turned its own way as it opens
          mvPosition.xy += vec2(-a.y, a.x) * (chance - 0.5) * wide * 1.1;
          float turn = (other - 0.5) * 2.0 * min(1.0, old * 4.0);
          a = a * cos(turn) + vec2(-a.y, a.x) * sin(turn);
          float gap = max(0.12, run / ${WISPS.toFixed(1)});
          // a fresh one trails behind its place, or its flame would cover the rocket
          mvPosition.xy += a * (position.z - max(0.0, 1.0 - age / 0.12)) * (gap * 1.6 + wide * 0.9) + vec2(-a.y, a.x) * position.y * wide;
        #endif
        if (out3) mvPosition = vec4(0.0, 0.0, 1e3, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        vQ = vec3(s, position.y, position.z);
        vAge = vec4(old, aLob.y + aStrand * 0.37, age / max(burn, 1e-3), aStrand);
        vAlong = vec3(a, wide);`,
      );
      sh.fragmentShader = `varying vec3 vQ; varying vec4 vAge; varying vec3 vAlong;
        float rHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float rNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(rHash(i), rHash(i + vec2(1, 0)), f.x), mix(rHash(i + vec2(0, 1)), rHash(i + vec2(1, 1)), f.x), f.y); }
        float rFbm(vec2 p) { return 0.55 * rNoise(p) + 0.29 * rNoise(p * 2.1 + 7.0) + 0.16 * rNoise(p * 4.3 + 3.0); }
        // how thick the smoke is here: full in the middle, torn by its noise towards its edges
        float rThick(vec2 q) {
          vec2 o = vec2(vAge.y * 91.0, vAge.y * 37.0);
          #if LOOK == 3
            vec2 c = q + (rFbm(q * 1.3 + o + vAge.x) - 0.5) * 0.9;
            return (1.0 - dot(q, q)) * (0.25 + 1.2 * rFbm(c * 1.1 + o));
          #else
            #if LOOK == 1
              vec2 c = vec2(q.x * 1.9, q.y * vAlong.z * 4.2) + o;
            #else
              vec2 c = vec2(q.x * 1.6, q.y * vAlong.z * 4.0 + vAge.w * 9.0) + o; // drawn out into threads
            #endif
            c += (rFbm(c * 0.8 + vAge.x * 1.5) - 0.5) * 1.4;
            return (1.0 - q.y * q.y) * (0.2 + 1.35 * rFbm(c));
          #endif
        }
        ${sh.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          `#if LOOK == 3
            vec2 q = vQ.zy;
          #else
            vec2 q = vQ.xy;
          #endif
          float thick = rThick(q);
          float old = vAge.x;
          float gone = mix(0.03, 0.75, old * old * 0.5 + old * 0.5);
          float body = smoothstep(gone, gone + (LOOK == 1 ? 0.75 : 0.95), thick);
          #if LOOK == 1
            diffuseColor.rgb = mix(vec3(0.17, 0.165, 0.166), vec3(0.105, 0.1, 0.102), body);
            diffuseColor.a = min(1.0, body * 1.3) * 0.92 * (1.0 - smoothstep(0.35, 1.0, old));
          #elif LOOK == 2
            diffuseColor.rgb = mix(vec3(0.46, 0.45, 0.45), vec3(0.24, 0.235, 0.24), body) * (vAge.w < 0.5 ? 0.7 : 1.0);
            diffuseColor.a = body * 0.8 * (1.0 - smoothstep(0.4, 1.0, old));
          #else
            diffuseColor.rgb = mix(vec3(0.022, 0.021, 0.023), vec3(0.16, 0.152, 0.152), pow(fract(vAge.w * 5.7 + vAge.y), 2.0)) * (1.15 - 0.4 * body);
            diffuseColor.a = body * 0.6 * (1.0 - smoothstep(0.45, 1.0, old));
          #endif
          diffuseColor.a *= smoothstep(0.0, 0.3, vQ.x);
          // the flame: burning matter, opaque, white-hot at the rocket then orange, red as it turns to smoke
          float heat = 1.0 - smoothstep(0.0, 1.0, vAge.z + (rNoise(vec2(vQ.x * 9.0, vQ.y * 2.0) + vAge.y * 50.0) - 0.5) * 0.5 + 0.5 * q.y * q.y);
          vec3 fire = mix(vec3(0.75, 0.10, 0.01), vec3(1.0, 0.45, 0.05), smoothstep(0.0, 0.45, heat));
          fire = mix(fire, vec3(1.0, 0.9, 0.55), smoothstep(0.45, 0.95, heat));
          float lit = smoothstep(0.0, 0.3, heat);
          diffuseColor.a = max(diffuseColor.a, lit * smoothstep(1.0, 0.45, length(LOOK == 3 ? q : vec2(0.0, q.y))));
          if (diffuseColor.a < 0.004) discard;`,
        )
        .replace(
          '#include <normal_fragment_begin>',
          `#include <normal_fragment_begin>
          // rounded as a roll of smoke; its grain is painted, a slope worked out from it costs more than it shows
          vec2 slope = LOOK == 3 ? q * 0.25 : vec2(0.0, q.y * 0.6);
          slope = vAlong.xy * slope.x + vec2(-vAlong.y, vAlong.x) * slope.y;
          normal = normalize(vec3(slope, 1.1));`,
        )
        .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, fire * 1.05, lit);\n#include <opaque_fragment>');
    };
    mat.customProgramCacheKey = () => `rockettrail${look}`;
    this.mesh = new Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** A rocket leaves in `wait` seconds, `flight` seconds from `from` to `to`, `arc` high mid-way. */
  launch(from: Vector3, to: Vector3, arc: number, flight: number, wait: number): void {
    const k = this.next;
    this.next = (k + 1) % MAX;
    const t = this.now.value + wait;
    this.from.setXYZW(k, from.x, from.y, from.z, t);
    this.to.setXYZW(k, to.x, to.y, to.z, flight);
    this.info.setXY(k, arc, Math.random());
    for (const a of [this.from, this.to, this.info]) a.needsUpdate = true;
    this.mesh.geometry.instanceCount = Math.max(this.mesh.geometry.instanceCount, k + 1);
    this.lastEnd = Math.max(this.lastEnd, t + flight + TRAIL_LIFE[this.look]);
  }

  step(dt: number): void {
    this.now.value += dt;
    this.mesh.visible = this.now.value < this.lastEnd;
    if (!this.mesh.visible) this.mesh.geometry.instanceCount = this.next = 0; // all gone: nothing left to go through
  }
}
