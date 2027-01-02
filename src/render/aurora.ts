import { DA } from '../da';
import { brokenAt, CRAZE, type Fault, oreAt } from './faults';
import { AdditiveBlending, BufferGeometry, type DataTexture, DataTexture as Data, DoubleSide, Float32BufferAttribute, Group, Mesh, NearestFilter, RedFormat, ShaderMaterial, Vector2, Vector3 } from 'three';
import { type GameMap, heightAt } from '../map';
import { FP } from '../sim/fixed';
import type { Entity, World } from '../sim/world';

/**
 * The geodes of each mineral model, as tools/blender/models.py lays them out (`minerai`, `minerai_1`..`_3`, chosen by
 * entity id like units.ts does): [field seed, big geodes, small geodes], each geode [radius, x, y] in Blender's frame.
 * Keep in step with geode_field() there.
 */
const FIELDS: [number, [number, number, number][], [number, number, number][]][] = [
  [1, [[0.4, -0.05, 0.05]], [[0.26, 0.48, -0.22], [0.22, -0.45, -0.35], [0.16, 0.12, 0.55]]],
  [2, [[0.34, 0.15, 0.1], [0.24, -0.35, 0.3]], [[0.22, -0.3, -0.35], [0.18, 0.5, -0.3], [0.14, 0.55, 0.35]]],
  [3, [[0.44, 0.0, 0.0]], [[0.2, -0.5, 0.15], [0.24, 0.35, -0.4], [0.15, -0.15, -0.55]]],
  [4, [[0.32, -0.2, 0.0], [0.3, 0.3, 0.2]], [[0.2, 0.25, -0.45], [0.17, -0.55, -0.2], [0.13, -0.1, 0.55]]],
];

/** One geode's opening in its field's frame (three.js axes, field turned and sized as units.ts does). */
export type Opening = { at: Vector3; axis: Vector3; r: number; part: number };

/** The openings of a mineral field's geodes: where each cut face lies, which way it looks, how wide it is, and which
 * small part it belongs to (-1 for the big geodes, which stay till the field is dry). */
export function openings(id: number): Opening[] {
  const [seed, big, small] = FIELDS[id % FIELDS.length];
  const turn = ((id * 2654435761) % 1000) / 1000 * Math.PI * 2;
  const base = 0.85 + ((id * 40503) % 100) / 330;
  const rnd = (k: number) => ((seed * 7919 + k * 104729) % 1000) / 1000;
  const list = [
    ...big.map(([r, x, y], i) => ({ r, x, y, gseed: seed * 10 + i, lean: 0.25 + 0.15 * rnd(i), part: -1 })),
    ...small.map(([r, x, y], i) => ({ r, x, y, gseed: seed * 10 + 5 + i, lean: 0.3 + 0.2 * rnd(i + 9), part: i })),
  ];
  // Blender (x, y, z up) to three.js (x, z up, -y), then the field's turn about the vertical.
  const toThree = (x: number, y: number, z: number) => new Vector3(x, z, -y).applyAxisAngle(new Vector3(0, 1, 0), turn);
  return list.map(({ r, x, y, gseed, lean, part }) => {
    const a = gseed * 2.4;
    const n = [Math.cos(a) * Math.sin(lean), Math.sin(a) * Math.sin(lean), Math.cos(lean)];
    // The cut face lies 0.22 of the radius out along its normal from the geode's centre, itself 0.4 r up.
    const at = toThree(x + n[0] * 0.22 * r, y + n[1] * 0.22 * r, 0.4 * r + n[2] * 0.22 * r).multiplyScalar(base);
    return { at, axis: toThree(n[0], n[1], n[2]), r: r * base, part };
  });
}

/** Segments round each veil, sparkles per geode. */
const SEGMENTS = 8;
const SPARKLES = 3;
/** A full field's (or a free well's) texel: 240 makes the small geodes' thresholds (0.25, 0.5, 0.75) whole steps. */
const FULL = 240;
const WELL_SPARKLES = 14;
/** Segments along each drapery over a well: enough for smooth folds. */
const RIBBON = 48;

/**
 * Over the mineral fields, an aurora: from the hollow of each geode a thin veil of amber light rises, flaring and
 * rippling as if the light escaped from the stone, with now and then a spark drifting up and twinkling out. Over
 * each energy well, in violet, draperies of an aurora over its basin and small veils from the fissures round it. One
 * additive mesh and one draw call for the whole map, animated on the graphics card from the clock. Shown only where
 * the player has sight (a well also only while known and free as last seen), the veils fading as a field runs dry
 * and going out with each small geode as it is mined away.
 */
export class Aurora {
  readonly root = new Group();
  private readonly time = { value: 0 };
  /** One texel per field (amount left in FULL steps, rounded up: above a small geode's threshold exactly when units.ts
   * still shows it) then per well (FULL free, 0 taken or unknown). */
  private readonly left: Data;
  private readonly fields: number[] = [];
  private readonly wells: number[] = [];

  constructor(map: GameMap, private readonly world: World, fog: DataTexture, faults = false) {
    const all = [...world.entities.values()];
    for (const e of all) if (e.type === 'minerai') this.fields.push(e.id);
    for (const e of all) if (e.type === 'puits') this.wells.push(e.id);
    const n = Math.max(1, this.fields.length + this.wells.length);
    this.left = new Data(new Uint8Array(n), n, 1, RedFormat);
    this.left.magFilter = this.left.minFilter = NearestFilter;
    const texel = (i: number) => (i + 0.5) / n;
    const uniforms = { time: this.time, fogMap: { value: fog }, left: { value: this.left }, mapSize: { value: new Vector2(map.width, map.height) } };
    const light = new Shape();
    this.fields.forEach((id, f) => {
      const e = world.entities.get(id)!;
      const c = centre(map, e);
      openings(id).forEach((o, g) => {
        const thr = o.part < 0 ? 0 : 0.75 - o.part * 0.25; // as units.ts hides the small geodes
        const height = 0.45 + o.r * 2.2;
        const seed = ((id * 31 + g * 17) % 101) / 101;
        // A side vector across the opening's axis, and its partner: the ring the veil rises from.
        const s1 = new Vector3(0, 1, 0).cross(o.axis).normalize();
        if (s1.lengthSq() < 1e-6) s1.set(1, 0, 0);
        const s2 = o.axis.clone().cross(s1);
        light.veil(c, o.at, o.axis, s1, s2, seed, 0, [o.r * 0.45, height, thr, texel(f)]);
        for (let k = 0; k < SPARKLES; k++) light.billboard(c, o.at, o.axis, [(seed + k * 0.37) % 1, 1], [o.r * 0.3, height, thr, texel(f)]);
      });
      if (faults) oreAt(map, c.x, c.z)?.faults.forEach((g, i) => light.breath(map, g, ((id * 31 + i * 13) % 101) / 101, texel(f), 0.2, 7));
    });
    // A well (puits in models.py, never turned): a tall veil from its sunken pool (0.38 wide), a small one where each
    // of its seven fissures leaves the pool, sparks from the pool. Violet: kinds 3 and 4.
    const up = new Vector3(0, 1, 0);
    const [s1, s2] = [new Vector3(1, 0, 0), new Vector3(0, 0, -1)];
    this.wells.forEach((id, w) => {
      const c = centre(map, world.entities.get(id)!);
      const t = texel(this.fields.length + w);
      const seed = ((id * 31) % 101) / 101;
      // Three aurora draperies over the basin: upright ribbons whose path on the ground folds and unfolds, at
      // different radii, heights and phases. [radius, arc, start angle, fold depth, bottom, height]
      for (const [i, [r, arc, a0, fold, bottom, height]] of ([[0.55, 4.4, 0.3, 0.16, 0.15, 2.7], [0.9, 3.6, 2.6, 0.2, 0.5, 2.2], [0.32, 3.0, 4.4, 0.1, 0.9, 2.9]] as const).entries()) {
        light.ribbon(c, (seed + i * 0.31) % 1, r, arc, a0, fold, bottom, height, t);
      }
      const split = faults ? brokenAt(map, c.x, c.z) : undefined;
      split?.faults.forEach((f, i) => { if (f.seed < CRAZE) light.breath(map, f, (seed + i * 0.13) % 1, t, 0.1); });
      if (!split) for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.47;
        light.veil(c, new Vector3(Math.cos(a) * 0.85, 0.05, -Math.sin(a) * 0.85), up, s1, s2, (seed + i * 0.13) % 1, 3, [0.09, 1.0, 0, t]);
      }
      for (let k = 0; k < WELL_SPARKLES; k++) light.billboard(c, new Vector3(0, 0.1, 0), up, [(seed + k * 0.29) % 1, 4], [0.5, 2.6, 0, t]);
    });
    if (light.count) this.root.add(light.mesh(uniforms));
    this.root.userData.noPick = true;
  }

  /** Each frame: seconds elapsed, and whether a well is known and free as the player last saw it. No allocation. */
  update(dt: number, free: (well: Entity) => boolean): void {
    this.time.value += dt;
    const data = this.left.image.data as Uint8Array;
    let changed = false;
    for (let i = 0; i < this.fields.length + this.wells.length; i++) {
      const field = i < this.fields.length;
      const e = this.world.entities.get(field ? this.fields[i] : this.wells[i - this.fields.length]);
      const k = !e ? 0 : field ? Math.ceil(FULL * Math.min(1, e.amount / (e.def as { amount: number }).amount)) : free(e) ? FULL : 0;
      if (data[i] !== k) {
        data[i] = k;
        changed = true;
      }
    }
    if (changed) this.left.needsUpdate = true;
  }
}

function centre(map: GameMap, e: Entity): Vector3 {
  const x = e.x / FP;
  const z = e.y / FP;
  return new Vector3(x, heightAt(map, x, z), z);
}

/** Vertices for the shader below: the spot's ground centre, the opening (offset from it, along the shrinking field),
 * its axis, a side direction, then [u, v, seed, kind] and [width, height, amount threshold, texel]. */
class Shape {
  count = 0;
  private readonly a: Record<string, number[]> = { position: [], offset: [], axis: [], side: [], look: [], size: [] };
  private readonly index: number[] = [];

  vertex(c: Vector3, at: Vector3, axis: Vector3, side: Vector3, look: number[], size: number[]): void {
    this.a.position.push(c.x, c.y, c.z);
    this.a.offset.push(at.x, at.y, at.z);
    this.a.axis.push(axis.x, axis.y, axis.z);
    this.a.side.push(side.x, side.y, side.z);
    this.a.look.push(...look);
    this.a.size.push(...size);
    this.count++;
  }

  quad(a: number, b: number, c: number, d: number): void {
    this.index.push(a, b, c, b, d, c);
  }

  /** A ring of `segments` rising along `axis` (sides s1, s2 across it): a veil, kind 0 amber or 3 violet. */
  veil(c: Vector3, at: Vector3, axis: Vector3, s1: Vector3, s2: Vector3, seed: number, kind: number, size: number[], segments = SEGMENTS): void {
    const first = this.count;
    for (let k = 0; k <= segments; k++) {
      const a = (k / segments) * Math.PI * 2;
      const d = s1.clone().multiplyScalar(Math.cos(a)).addScaledVector(s2, Math.sin(a));
      for (const v of [0, 1]) this.vertex(c, at, axis, d, [k / segments, v, seed, kind], size);
      if (k) this.quad(first + k * 2 - 2, first + k * 2 - 1, first + k * 2, first + k * 2 + 1);
    }
  }

  /** An aurora drapery over a well (kind 5): an upright ribbon of RIBBON segments along an arc of radius `r` and
   * angle `arc` from `a0`, folding by `fold`, from `bottom` up `height` (the shader lays it out). */
  ribbon(c: Vector3, seed: number, r: number, arc: number, a0: number, fold: number, bottom: number, height: number, texel: number): void {
    const first = this.count;
    for (let k = 0; k <= RIBBON; k++) {
      for (const v of [0, 1]) this.vertex(c, new Vector3(0, bottom, 0), new Vector3(r, arc, a0), new Vector3(fold, 0, 0), [k / RIBBON, v, seed, 5], [0, height, 0, texel]);
      if (k) this.quad(first + k * 2 - 2, first + k * 2 - 1, first + k * 2, first + k * 2 + 1);
    }
  }

  /** What a fault in the ground breathes out (kind 6, or 7 amber, render/faults.ts): a veil along its line, leaning to one side, lower to its end. */
  breath(map: GameMap, f: Fault, seed: number, texel: number, lean: number, kind = 6): void {
    const first = this.count;
    const widest = Math.max(...f.half);
    let run = 0;
    f.pts.forEach(([x, z], k) => {
      const at = new Vector3(x, heightAt(map, x, z), z);
      const [a, b] = [f.pts[Math.max(0, k - 1)], f.pts[Math.min(f.pts.length - 1, k + 1)]];
      const across = new Vector3(-(b[1] - a[1]), 0, b[0] - a[0]).normalize();
      const left = 1 - k / (f.pts.length - 1);
      if (k) run += Math.hypot(x - a[0], z - a[1]);
      for (const v of [0, 1]) this.vertex(at, new Vector3(0, -0.15, 0), new Vector3(0, 1, 0).addScaledVector(across, lean), across, [run, v, seed, kind], [widest, (0.4 + 0.9 * left) * (0.5 + 4 * widest), left, texel]);
      if (k) this.quad(first + k * 2 - 2, first + k * 2 - 1, first + k * 2, first + k * 2 + 1);
    });
  }

  /** A camera-facing square, its corners in the side attribute: a spark, kind 1 amber or 4 violet. */
  billboard(c: Vector3, at: Vector3, axis: Vector3, [seed, kind]: number[], size: number[]): void {
    const i = this.count;
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.vertex(c, at, axis, new Vector3(x, y, 0), [x, y, seed, kind], size);
    this.quad(i, i + 1, i + 2, i + 3);
  }

  mesh(uniforms: Record<string, { value: unknown }>): Mesh {
    const g = new BufferGeometry();
    for (const [name, values] of Object.entries(this.a)) g.setAttribute(name, new Float32BufferAttribute(values, name === 'look' || name === 'size' ? 4 : 3));
    g.setIndex(this.index);
    const m = new ShaderMaterial({ uniforms, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, vertexShader: VERTEX, fragmentShader: DA ? FRAGMENT.replace(/\}\s*$/, '  gl_FragColor.rgb *= 0.35; // on trial (render/da.ts): the veils of light fainter\n}') : FRAGMENT });
    const mesh = new Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    return mesh;
  }
}

const VERTEX = `
  attribute vec3 offset, axis, side;
  attribute vec4 look, size;
  uniform float time;
  uniform sampler2D fogMap, left;
  uniform vec2 mapSize;
  varying vec4 vLook;
  varying float vGlow;
  void main() {
    float seed = look.z, kind = mod(look.w, 3.0); // 3 and up: a well's, violet
    float q = texture2D(left, vec2(size.w, 0.5)).r * 255.0; // steps of 240 (FULL)
    float amount = q / 240.0;
    float shown = step(size.z * 240.0 + 0.5, q); // left above the part's threshold, as units.ts shows it
    float seen = texture2D(fogMap, position.xz / mapSize).r;
    // The field shrinks as it is mined (as units.ts scales the model), and the veils with it.
    float k = look.w > 2.5 ? 1.0 : 0.7 + 0.3 * amount;
    vec3 o = position + offset * k;
    vec3 p;
    vec2 corner = vec2(0.0);
    float t = 0.0;
    if (look.w > 5.5) {
      // A fault's breath: straight up out of it, its top wavering like heat, taller here and there as it runs along.
      float u = look.x, v = look.y;
      float h = size.y * (0.7 + 0.3 * sin(u * 5.0 - time * 0.5 + seed * 20.0) * sin(u * 2.3 + time * 0.31 + seed * 7.0));
      p = position + offset + axis * v * h + side * v * v * 0.1 * sin(u * 4.0 + time * 0.7 + seed * 30.0);
      vGlow = smoothstep(0.6, 0.95, seen) * amount * smoothstep(0.0, 0.35, size.z) * mix(1.0, 0.45, smoothstep(0.16, 0.2, size.x)); // (a wide fault's would veil its own depth)
    } else if (look.w > 4.5) {
      // A drapery: upright, its path on the ground an arc that folds in and out, the folds travelling along it and
      // slowly growing and shrinking; its top edge rises and falls a little.
      float u = look.x, v = look.y;
      float a = axis.z + (u - 0.5) * axis.y + sin(time * 0.04 + seed * 6.0) * 0.5;
      float breathe = 0.6 + 0.4 * sin(time * 0.23 + seed * 11.0);
      float f = side.x * breathe * (sin(u * 15.0 - time * 0.55 + seed * 20.0) + 0.5 * sin(u * 31.0 + time * 0.37 + seed * 7.0));
      float h = size.y * (0.85 + 0.15 * sin(u * 9.0 + time * 0.3 + seed * 4.0));
      p = position + vec3(cos(a), 0.0, -sin(a)) * (axis.x + f) + vec3(0.0, offset.y + v * h, 0.0);
      vGlow = smoothstep(0.6, 0.95, seen) * amount;
    } else if (kind < 0.5) {
      // A veil: from the hollow (a little below the cut face) up along the opening's axis, flaring, rippling and
      // swaying; each side of the ring a little taller or shorter in turn, so it reads as flickering curtains.
      float u = look.x * 6.2832, v = look.y;
      float h = size.y * k * (0.75 + 0.25 * sin(u * 2.0 + time * 0.9 + seed * 20.0));
      // A well's veils stand straight: no flare, no sway, only the shimmer of their height.
      bool well = look.w > 2.5;
      float r = size.x * k * (well ? 1.0 : (1.0 + v * 1.4) * (1.0 + 0.15 * sin(u * 3.0 + time * 0.7 + seed * 9.0)));
      vec3 sway = well ? vec3(0.0) : vec3(sin(time * 0.37 + seed * 6.0), 0.0, cos(time * 0.29 + seed * 4.0)) * 0.12 * v * v;
      p = o - axis * size.x * 0.25 + side * r + axis * h * v + sway;
      vGlow = smoothstep(0.6, 0.95, seen) * (0.3 + 0.7 * amount) * shown;
    } else {
      // A spark: drifts up out of the hollow, wobbling, and twinkles now and then.
      t = fract(time * (0.12 + seed * 0.1) + seed * 7.0);
      vec3 wob = vec3(sin(t * 9.0 + seed * 40.0), 0.0, cos(t * 7.0 + seed * 23.0)) * size.x * 0.6;
      p = o + axis * t * size.y * k + wob;
      corner = side.xy * 0.045;
      float tw = pow(max(0.0, sin(time * (2.0 + seed * 3.0) + seed * 50.0)), 6.0);
      vGlow = smoothstep(0.6, 0.95, seen) * shown * tw * sin(t * 3.1416);
    }
    vLook = look;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    mv.xy += corner;
    gl_Position = projectionMatrix * mv;
  }`;

const FRAGMENT = `
  uniform float time;
  varying vec4 vLook;
  varying float vGlow;
  void main() {
    float kind = mod(vLook.w, 3.0);
    bool violet = vLook.w > 2.5;
    if (vLook.w > 5.5) {
      // A fault's breath: dense in the opening, torn into wisps as it rises, gone well before its top.
      float u = vLook.x, v = vLook.y;
      float wisp = 0.5 + 0.5 * sin(u * 13.0 + vLook.z * 40.0 + 1.7 * sin(v * 4.0 - time * 0.9)) * sin(u * 7.0 - time * 0.23 + v * 2.0);
      float hem = smoothstep(0.0, 0.25, v) * pow(1.0 - v, 2.2);
      vec3 colour = vLook.w > 6.5 ? vec3(0.6, 0.24, 0.05) : mix(vec3(0.5, 0.18, 1.0), vec3(0.8, 0.62, 1.0), v);
      gl_FragColor = vec4(colour * (1.5 * hem * (0.25 + 0.75 * wisp) * vGlow), 1.0);
    } else if (vLook.w > 4.5) {
      // An aurora curtain: a bright violet hem fading upwards through lavender to pale pink, shimmering vertical
      // rays drifting along it, slow pulses of brightness, soft at both ends.
      float u = vLook.x, v = vLook.y;
      float hem = (0.35 + 0.65 * exp(-v * 5.0)) * smoothstep(0.0, 0.06, v) * (1.0 - smoothstep(0.55, 1.0, v));
      float rays = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(u * 90.0 + time * 0.5 + vLook.z * 40.0) * sin(u * 37.0 - time * 0.33), 2.0);
      float pulse = 0.8 + 0.2 * sin(time * 0.6 + u * 6.0 + vLook.z * 9.0);
      float ends = smoothstep(0.0, 0.12, u) * smoothstep(1.0, 0.88, u);
      vec3 colour = mix(vec3(0.55, 0.22, 1.0), vec3(0.82, 0.68, 1.0), smoothstep(0.0, 0.45, v));
      colour = mix(colour, vec3(1.0, 0.72, 0.9), smoothstep(0.45, 0.95, v));
      gl_FragColor = vec4(colour * (0.42 * hem * rays * pulse * ends * vGlow), 1.0);
    } else if (kind < 0.5) {
      float u = vLook.x * 6.2832, v = vLook.y;
      // Brighter just above the hollow, gone at the top; slow rays round the ring.
      float hem = smoothstep(0.0, 0.1, v) * pow(1.0 - v, 1.8);
      float rays = 0.5 + 0.5 * sin(u * 3.0 + time * 0.8 + vLook.z * 30.0) * sin(u * 5.0 - time * 0.55);
      if (violet) {
        // A well's column: a lower, longer hem (its peak kept down, the bloom of wellFx is under it) and sharper rays.
        hem = smoothstep(0.0, 0.25, v) * (1.0 - v) * 0.8;
        rays = 1.3 * rays * rays;
      }
      vec3 colour = violet ? mix(vec3(0.62, 0.28, 1.0), vec3(0.85, 0.7, 1.0), v) : mix(vec3(1.0, 0.55, 0.16), vec3(1.0, 0.82, 0.45), v);
      gl_FragColor = vec4(colour * ((violet ? 0.5 : 0.2) * hem * rays * vGlow), 1.0);
    } else {
      // A four-pointed glint.
      vec2 c = vLook.xy;
      float g = pow(max(0.0, 1.0 - length(c)), 3.0) + max(0.0, 1.0 - abs(c.y) * 10.0) * (1.0 - abs(c.x)) * 0.6 + max(0.0, 1.0 - abs(c.x) * 10.0) * (1.0 - abs(c.y)) * 0.6;
      gl_FragColor = vec4((violet ? vec3(0.9, 0.78, 1.0) : vec3(1.0, 0.85, 0.55)) * g * vGlow * 0.9, 1.0);
    }
  }`;
