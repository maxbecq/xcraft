import { AdditiveBlending, BufferGeometry, type DataTexture, DataTexture as Data, DoubleSide, Float32BufferAttribute, Group, Mesh, NearestFilter, NormalBlending, RedFormat, ShaderMaterial, Vector2, Vector3 } from 'three';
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

/** Segments round each veil, sparkles per geode, smoke puffs per well. */
const SEGMENTS = 8;
const SPARKLES = 3;

/**
 * Over the mineral fields, an aurora: from the hollow of each geode a thin veil of amber light rises, flaring and
 * rippling as if the light escaped from the stone, with now and then a spark drifting up and twinkling out. Over
 * the energy wells, slow tall plumes of mist. Two meshes (light added, mist laid over) and so two draw calls for the
 * whole map, animated on the graphics card from the clock. Shown only where the player has sight (the mist where the
 * well is known and free, dimmed by the fog), the veils fading as a field runs dry and going out with each small
 * geode as it is mined away. `veils` false (the basse level): the mist only, thinner.
 */
export class Aurora {
  readonly root = new Group();
  private readonly time = { value: 0 };
  /** One texel per field (amount left, 0..255) then per well (255 free, 0 taken or unknown). */
  private readonly left: Data;
  private readonly fields: number[] = [];
  private readonly wells: number[] = [];

  constructor(map: GameMap, private readonly world: World, fog: DataTexture, veils = true) {
    const all = [...world.entities.values()];
    if (veils) for (const e of all) if (e.type === 'minerai') this.fields.push(e.id);
    for (const e of all) if (e.type === 'puits') this.wells.push(e.id);
    const n = Math.max(1, this.fields.length + this.wells.length);
    this.left = new Data(new Uint8Array(n), n, 1, RedFormat);
    this.left.magFilter = this.left.minFilter = NearestFilter;
    const texel = (i: number) => (i + 0.5) / n;
    const uniforms = { time: this.time, fogMap: { value: fog }, left: { value: this.left }, mapSize: { value: new Vector2(map.width, map.height) } };
    const light = new Shape();
    const mist = new Shape();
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
        const ring: number[] = [];
        for (let k = 0; k <= SEGMENTS; k++) {
          const a = (k / SEGMENTS) * Math.PI * 2;
          const d = s1.clone().multiplyScalar(Math.cos(a)).addScaledVector(s2, Math.sin(a));
          for (const v of [0, 1]) {
            light.vertex(c, o.at, o.axis, d, [k / SEGMENTS, v, seed, 0], [o.r * 0.45, height, thr, texel(f)]);
            ring.push(light.count - 1);
          }
          if (k) light.quad(ring[k * 2 - 2], ring[k * 2 - 1], ring[k * 2], ring[k * 2 + 1]);
        }
        for (let k = 0; k < SPARKLES; k++) light.billboard(c, o.at, o.axis, [(seed + k * 0.37) % 1, 1], [o.r * 0.3, height, thr, texel(f)]);
      });
    });
    this.wells.forEach((id, w) => {
      const c = centre(map, world.entities.get(id)!);
      const puffs = veils ? 14 : 7;
      for (let k = 0; k < puffs; k++) mist.billboard(c, new Vector3(0, 0.2, 0), new Vector3(0, 1, 0), [((id * 13 + k * 0.618) % 1 + 1) % 1, 2], [0.45, 4.2, 0, texel(this.fields.length + w)]);
    });
    if (light.count) this.root.add(light.mesh(uniforms, AdditiveBlending));
    if (mist.count) this.root.add(mist.mesh(uniforms, NormalBlending));
    this.root.userData.noPick = true;
  }

  /** Each frame: seconds elapsed, and whether a well is known and free as the player last saw it. No allocation. */
  update(dt: number, free: (well: Entity) => boolean): void {
    this.time.value += dt;
    const data = this.left.image.data as Uint8Array;
    let changed = false;
    const set = (i: number, k: number) => {
      if (data[i] === k) return;
      data[i] = k;
      changed = true;
    };
    for (let i = 0; i < this.fields.length; i++) {
      const e = this.world.entities.get(this.fields[i]);
      set(i, e ? Math.round(255 * Math.min(1, e.amount / (e.def as { amount: number }).amount)) : 0);
    }
    for (let i = 0; i < this.wells.length; i++) {
      const e = this.world.entities.get(this.wells[i]);
      set(this.fields.length + i, e && free(e) ? 255 : 0);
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

  /** A camera-facing square, its corners in the side attribute: kind 1 a spark, 2 a puff of mist. */
  billboard(c: Vector3, at: Vector3, axis: Vector3, [seed, kind]: number[], size: number[]): void {
    const i = this.count;
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.vertex(c, at, axis, new Vector3(x, y, 0), [x, y, seed, kind], size);
    this.quad(i, i + 1, i + 2, i + 3);
  }

  mesh(uniforms: Record<string, { value: unknown }>, blending: typeof AdditiveBlending | typeof NormalBlending): Mesh {
    const g = new BufferGeometry();
    for (const [name, values] of Object.entries(this.a)) g.setAttribute(name, new Float32BufferAttribute(values, name === 'look' || name === 'size' ? 4 : 3));
    g.setIndex(this.index);
    const m = new ShaderMaterial({ uniforms, transparent: true, depthWrite: false, side: DoubleSide, blending, vertexShader: VERTEX, fragmentShader: FRAGMENT });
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
  varying float vGlow, vT;
  void main() {
    float seed = look.z, kind = look.w;
    float amount = texture2D(left, vec2(size.w, 0.5)).r;
    float seen = texture2D(fogMap, position.xz / mapSize).r;
    // The field shrinks as it is mined (as units.ts scales the model), and the veils with it.
    float k = kind > 1.5 ? 1.0 : 0.7 + 0.3 * amount;
    vec3 o = position + offset * k;
    vec3 p;
    vec2 corner = vec2(0.0);
    float t = 0.0;
    if (kind < 0.5) {
      // A veil: from the hollow (a little below the cut face) up along the opening's axis, flaring, rippling and
      // swaying; each side of the ring a little taller or shorter in turn, so it reads as flickering curtains.
      float u = look.x * 6.2832, v = look.y;
      float h = size.y * k * (0.75 + 0.25 * sin(u * 2.0 + time * 0.9 + seed * 20.0));
      float r = size.x * k * (1.0 + v * 1.4) * (1.0 + 0.15 * sin(u * 3.0 + time * 0.7 + seed * 9.0));
      vec3 sway = vec3(sin(time * 0.37 + seed * 6.0), 0.0, cos(time * 0.29 + seed * 4.0)) * 0.12 * v * v;
      p = o - axis * size.x * 0.25 + side * r + axis * h * v + sway;
      vGlow = smoothstep(0.6, 0.95, seen) * (0.3 + 0.7 * amount) * step(size.z + 0.004, amount);
    } else if (kind < 1.5) {
      // A spark: drifts up out of the hollow, wobbling, and twinkles now and then.
      t = fract(time * (0.12 + seed * 0.1) + seed * 7.0);
      vec3 wob = vec3(sin(t * 9.0 + seed * 40.0), 0.0, cos(t * 7.0 + seed * 23.0)) * size.x * 0.6;
      p = o + axis * t * size.y * k + wob;
      corner = side.xy * 0.045;
      float tw = pow(max(0.0, sin(time * (2.0 + seed * 3.0) + seed * 50.0)), 6.0);
      vGlow = smoothstep(0.6, 0.95, seen) * step(size.z + 0.004, amount) * tw * sin(t * 3.1416);
    } else {
      // A puff of mist from a well: slow, tall, widening, drifting with the wind.
      t = fract(time * (0.045 + seed * 0.03) + seed * 11.0);
      p = o + vec3(t * 1.1 + sin(t * 4.0 + seed * 9.0) * 0.25, t * size.y, t * 0.5 + cos(t * 3.0 + seed * 5.0) * 0.25);
      corner = side.xy * size.x * (1.0 + t * 3.2);
      vGlow = amount * smoothstep(0.3, 0.6, seen) * (seen > 0.9 ? 1.0 : 0.6);
    }
    vLook = look;
    vT = t;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    mv.xy += corner;
    gl_Position = projectionMatrix * mv;
  }`;

const FRAGMENT = `
  uniform float time;
  varying vec4 vLook;
  varying float vGlow, vT;
  void main() {
    float kind = vLook.w;
    if (kind < 0.5) {
      float u = vLook.x * 6.2832, v = vLook.y;
      // Brighter just above the hollow, gone at the top; slow rays round the ring.
      float hem = smoothstep(0.0, 0.1, v) * pow(1.0 - v, 1.8);
      float rays = 0.5 + 0.5 * sin(u * 3.0 + time * 0.8 + vLook.z * 30.0) * sin(u * 5.0 - time * 0.55);
      vec3 colour = mix(vec3(1.0, 0.55, 0.16), vec3(1.0, 0.82, 0.45), v);
      gl_FragColor = vec4(colour * (0.2 * hem * rays * vGlow), 1.0);
    } else if (kind < 1.5) {
      // A four-pointed glint.
      vec2 c = vLook.xy;
      float g = pow(max(0.0, 1.0 - length(c)), 3.0) + max(0.0, 1.0 - abs(c.y) * 10.0) * (1.0 - abs(c.x)) * 0.6 + max(0.0, 1.0 - abs(c.x) * 10.0) * (1.0 - abs(c.y)) * 0.6;
      gl_FragColor = vec4(vec3(1.0, 0.85, 0.55) * g * vGlow * 0.9, 1.0);
    } else {
      // Soft round mist, a little ragged, pale and faint.
      vec2 c = vLook.xy;
      float d = length(c) * (1.0 + 0.12 * sin(atan(c.y, c.x) * 5.0 + vLook.z * 20.0 + vT * 6.0));
      float a = (1.0 - smoothstep(0.2, 1.0, d)) * 0.3 * sin(vT * 3.1416) * (1.0 - vT * 0.4) * vGlow;
      gl_FragColor = vec4(vec3(0.74, 0.71, 0.68), a);
    }
  }`;
