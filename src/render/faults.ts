import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, CustomBlending, DataTexture, DoubleSide, Float32BufferAttribute, FloatType, Mesh, MeshBasicMaterial, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, type Texture, Vector3 } from 'three';
import { type GameMap, tileAt } from '../map';
import { landed } from '../terrain';
import { floats, shorts } from './numbers';

/**
 * The ground broken open round the energy wells and the mineral fields (backlog 768, the user 01/01: « il faudrait que ces
 * branches violettes apparaissent en relief comme de vraies failles dans le sol qui exhalent un halo »): a well's pit, the
 * faults that run out of it between the torn ground's plates (volcan-holes.ts), and the light that comes out of them all.
 * Rendering only.
 */
/** What the broken ground takes of its planet: the tint of a well's rocks over their grey picture, the cliffs' picture its broken sides
 * and its pits wear, and, on ground that fills its own faults, the tints of those sides, top and bottom, and of that ground in the shade. `day`: pale ground, washed
 * with the light's colour where a light added would burn it out. */
export interface Look { rock: Color; picture: string; crust?: Crust; day?: boolean; /** How bright the light in a well's faults is, of 1. */ dim?: number }
export type Crust = [top: Color, bottom: Color, bed: Color];
const LOOKS: Record<string, Look> = {
  volcan: { rock: new Color(0.3, 0.29, 0.3), picture: 'volcan-eboulis' },
  desert: { rock: new Color(1.1, 0.5, 0.25), picture: 'gres', crust: [new Color(1, 0.94, 0.86), new Color(0.42, 0.36, 0.33), new Color(1, 0.84, 0.72)], day: true },
  lune: { rock: new Color(0.36, 0.38, 0.42), picture: 'lune', crust: [new Color(0.95, 0.96, 1), new Color(0.36, 0.37, 0.4), new Color(0.84, 0.86, 0.92)], day: true },
  glace: { rock: new Color(0.72, 0.92, 1.15), picture: 'glace', crust: [new Color(1.5, 1.62, 1.75), new Color(0.42, 0.56, 0.8), new Color(0.72, 0.86, 1)], day: true },
  alien: { rock: new Color(0.34, 0.32, 0.52), picture: 'etrange', crust: [new Color(0.9, 0.84, 0.97), new Color(0.3, 0.27, 0.42), new Color(0.86, 0.84, 1)] },
  asteroides: { rock: new Color(0.27, 0.27, 0.28), picture: 'asteroides', crust: [new Color(1, 0.99, 0.97), new Color(0.36, 0.35, 0.4), new Color(0.88, 0.87, 0.9)], dim: 0.4 }, // (seen down its length, a fault's light came out in pink patches)
  violet: { rock: new Color(0.33, 0.31, 0.42), picture: 'asteroides', crust: [new Color(0.95, 0.92, 1.02), new Color(0.34, 0.32, 0.4), new Color(0.86, 0.84, 0.92)] },
  sanctuaire: { rock: new Color(0.24, 0.34, 0.31), picture: 'asteroides', crust: [new Color(0.72, 0.9, 0.86), new Color(0.24, 0.32, 0.32), new Color(0.8, 0.95, 0.92)] },
  ville: { rock: new Color(0.3, 0.32, 0.37), picture: 'asteroides', crust: [new Color(0.6, 0.65, 0.76), new Color(0.2, 0.22, 0.28), new Color(0.85, 0.9, 1)] },
};
/** How a planet's ground is broken about its resources: not the baths, whose floor is broken by its own means (bains-holes.ts), nor the night city, all one painting. */
export const faultLook = (b: { id: string }): Look | undefined => LOOKS[b.id];
/** The tint of a well's rocks: where the ground cannot be broken open too, they stand about the well as it was (the user, 02/01: « améliorer les pierres en reprenant les nouvelles »). */
export const wellRock = (b: { id: string }): Color => LOOKS[b.id]?.rock ?? (b.id === 'bains' ? PALE : CONCRETE);
const PALE = new Color(1.55, 1.62, 1.72);
const CONCRETE = new Color(0.66, 0.76, 0.82);
export const faultsOn = (b: { id: string }): boolean => !!LOOKS[b.id];

export type P = [number, number];
/** A fault's line: its points, each with the half-width of the opening there (0 at the end). */
export interface Fault { pts: P[]; half: number[]; seed: number }
/** The seeds of a well's hair-thin cracks, from here on. */
export const CRAZE = 20;
/** `faults`: filled in by the plates they run between (volcan-holes.ts). */
export interface Broken { at: P; rim: P[]; faults: Fault[]; /** With no room for a fault. */ tight?: boolean; ore?: boolean; /** Its place in the map's `fields`. */ field: number }
/** A point of the ground as drawn: where, its tint, how much of the cliffs' stones it wears. */
export type Vert = [Vector3, Color, number];
interface Ground { tri(p: Vector3[], c: Color[], facing: Vector3, wallUv: boolean, f?: number[]): void }

const TAU = Math.PI * 2;
/** The gaps between the rocks a fault may leave by (sources-3d/ressources-768/rochers.py), and the pit's mean radius. */
const COUNT = 7;
const PIT = 0.95;
/** How deep the pit's light lies. */
export const PIT_DEPTH = 0.2;
/** How wide a fault is open where its light lies deepest. */
const WIDE = 0.16;
/** The angle of a gap between two rocks. */
export const gap = (i: number) => -((i / COUNT) * TAU + 0.47);

export const smooth = (t: number, a = 0, b = 1) => { const c = Math.min(1, Math.max(0, (t - a) / (b - a))); return c * c * (3 - 2 * c); };
/** 0 to 1, from whole numbers. */
export function hash(a: number, b: number, c: number): number {
  let h = Math.imul(a + 1013, 374761393) ^ Math.imul(b + 2027, 668265263) ^ Math.imul(c + 7, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Whether a tile is flat, at the height of the ground about that point. */
export function level(map: GameMap, [x, z]: P, tx: number, tz: number): boolean {
  const t = tileAt(map, tx, tz);
  return !!t && !t.ramp && t.level === tileAt(map, Math.floor(x), Math.floor(z))?.level && !map.chasm?.[tz * map.width + tx];
}

/** The pit of the well whose first tile is (fx, fz), or null where the ground under it is no flat ground. */
function broken(map: GameMap, fx: number, fz: number): Broken | null {
  const at: P = [fx + 1.5, fz + 1.5];
  if (!level(map, at, fx + 1, fz + 1)) return null;
  // (a cliff's foot in its very ground: a pit and no fault, the cliff left standing over it)
  const tight = Array.from({ length: 9 }, (_, i) => [fx + (i % 3), fz + ((i / 3) | 0)]).some(([x, z]) => !level(map, at, x, z));
  const rnd = (i: number, s: number) => hash(fx * 64 + i, fz, s);
  const ragged = (a: number) => PIT * (1 + 0.25 * 0.09 * Math.sin(a * 3 + rnd(0, 11) * TAU) + 0.25 * 0.06 * Math.sin(a * 7 + rnd(0, 12) * TAU));
  const angle = ([x, z]: P) => Math.atan2(z - at[1], x - at[0]);
  const rim = Array.from({ length: 40 }, (_, k): P => { const a = ((k + 0.7 * rnd(k, 13)) / 40) * TAU; const r = ragged(a) * (0.97 + 0.06 * rnd(k, 14)); return [at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r]; }).sort((p, q) => angle(p) - angle(q));
  return { at, faults: [], tight, field: (map.fields ?? []).findIndex((f) => f[0] === fx && f[1] === fz), rim };
}

/** A fault's two edges, left then right. */
function sides(f: Fault): [P[], P[]] {
  const [left, right]: [P[], P[]] = [[], []];
  f.pts.forEach(([x, z], k) => {
    const [a, b] = [f.pts[Math.max(0, k - 1)], f.pts[Math.min(f.pts.length - 1, k + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [nx, nz] = [(-(b[1] - a[1]) / l) * f.half[k], ((b[0] - a[0]) / l) * f.half[k]];
    left.push([x + nx, z + nz]);
    right.push([x - nx, z - nz]);
  });
  return [left, right];
}

const wells = new WeakMap<GameMap, Broken[]>();
/** The broken wells of a map, in its own tiles; worked out once, as its ground is drawn (`landed`: some maps are drawn from a copy, whose light and faults must be the ones the game asks for). */
export function brokenWells(map: GameMap): Broken[] {
  map = landed(map);
  let list = wells.get(map);
  if (!list) wells.set(map, (list = (map.fields ?? []).filter((f) => f[2] === 3).flatMap(([x, z]) => broken(map, x, z) ?? [])));
  return list;
}
/** The broken ground of the well standing at this point, if it has one. */
export const brokenAt = (map: GameMap, x: number, z: number): Broken | undefined => brokenWells(map).find(({ at }) => Math.abs(at[0] - x) < 0.6 && Math.abs(at[1] - z) < 0.6);

const ores = new WeakMap<GameMap, Broken[]>();
/** The mineral fields of a map, as the wells above but with no pit: orange light in the gaps round each. */
export function brokenOres(map: GameMap): Broken[] {
  map = landed(map);
  let list = ores.get(map);
  if (!list) ores.set(map, (list = (map.fields ?? []).flatMap(([x, z, s], field): Broken[] => (s === 1 ? [{ at: [x + 0.5, z + 0.5], rim: [], faults: [], ore: true, field }] : []))));
  return list;
}
/** The mineral field's broken ground at this point, if light comes out of it. */
export const oreAt = (map: GameMap, x: number, z: number): Broken | undefined => brokenOres(map).find(({ at, faults }) => faults.length && Math.abs(at[0] - x) < 0.6 && Math.abs(at[1] - z) < 0.6);

/** How far from a fault its light is seen: past it, under what `Spill` draws. */
const FAR = 0.55;
/** A resource's faults as `cast` reads them (`thin`: how wide its hair-thin cracks count), in one run of numbers (from, along, squared length, half-widths), and the ground its light may reach. */
interface Lit extends Broken { runs: Float64Array; /** Each fault's own: where its numbers end, and its ground. */ parts: number[][]; /** How far from its middle a resource's own light is seen. */ pit: number; box: number[] }
export function litBy(w: Broken, thin = 1): Lit {
  let end = 0;
  const parts = w.faults.map(({ pts }) => { const [xs, zs] = [0, 1].map((i) => pts.map((p) => p[i])); return [(end += (pts.length - 1) * 7), Math.min(...xs) - FAR, Math.min(...zs) - FAR, Math.max(...xs) + FAR, Math.max(...zs) + FAR]; });
  const runs = w.faults.map((f) => (f.seed < CRAZE ? f : { ...f, half: f.half.map((h) => h * thin) })).flatMap((f) => f.pts.slice(1).flatMap(([x, z], k) => { const [a, b] = f.pts[k]; return [a, b, x - a, z - b, (x - a) ** 2 + (z - b) ** 2 || 1, f.half[k], f.half[k + 1]]; }));
  const pts = w.faults.flatMap((f) => f.pts);
  const pit = w.ore ? (pts.length ? 1 : 0) : PIT + 0.75;
  const [xs, zs] = [0, 1].map((i) => pts.map((p) => p[i]));
  return { ...w, runs: new Float64Array(runs), parts, pit, box: [Math.min(w.at[0] - pit, ...xs.map((x) => x - FAR)), Math.min(w.at[1] - pit, ...zs.map((z) => z - FAR)), Math.max(w.at[0] + pit, ...xs.map((x) => x + FAR)), Math.max(w.at[1] + pit, ...zs.map((z) => z + FAR))] };
}
/** The light the pit and the faults cast on the ground about them, at a point (map's tiles): strong on the brinks, then a soft reach. */
export function cast({ at, runs, parts, ore }: Lit, x: number, z: number, pit = 0.5): number {
  let near = 0, far = 0, i = 0;
  for (const part of parts) {
    const end = part[0];
    if (x < part[1] || z < part[2] || x > part[3] || z > part[4]) { i = end; continue; }
    for (; i < end; i += 7) {
      const dx = x - runs[i], dz = z - runs[i + 1], u = runs[i + 2], w = runs[i + 3];
      const t = Math.min(1, Math.max(0, (dx * u + dz * w) / runs[i + 4]));
      const ex = dx - u * t, ez = dz - w * t, dd = ex * ex + ez * ez;
      if (dd > FAR * FAR) continue;
      const half = runs[i + 5] * (1 - t) + runs[i + 6] * t;
      const wide = smooth(half, -0.02, 0.09);
      near = Math.max(near, wide * Math.exp(-Math.max(0, Math.sqrt(dd) - half) / 0.1));
      far = Math.max(far, wide * Math.exp(-dd / 0.16));
    }
  }
  const d = Math.sqrt((x - at[0]) ** 2 + (z - at[1]) ** 2);
  if (ore) return 0.5 * near + 0.1 * far + (runs.length ? 0.2 * Math.exp(-((d / 0.7) ** 2)) : 0);
  return 0.44 * near + 0.07 * far + pit * Math.exp(-Math.max(0, d - PIT) / 0.18);
}

/** What a well's light and a mineral field's add to the ground; and, painted in a wound's own tints, to its dark rock (volcan-holes.ts). */
const CAST = { well: [0.34, 0.085, 0.95], ore: [0.62, 0.17, 0.02] };
export const GLOW = { well: [1.9, 0.5, 4.2], ore: [4.6, 1.25, 0.18] };

/**
 * How much light each resource of a map still gives, 0 to 1, by its place in `map.fields`: every mesh its light falls on reads it
 * from one texture, so that a well taken or a field mined out goes dark without a mesh touched. Row 0: its colour on the ground and,
 * last, how much; row 1: its colour in the wounds. Full until told otherwise (the editor, the previews).
 */
export class Lights {
  readonly texture: DataTexture;
  private readonly data: Float32Array;
  private readonly now: Float32Array;
  private first = true;
  constructor(private readonly fields: readonly (readonly number[])[]) {
    const n = Math.max(1, fields.length);
    this.data = new Float32Array(n * 8);
    this.now = new Float32Array(n);
    this.texture = new DataTexture(this.data, n, 2, undefined, FloatType); // (read point by point: no filter)
    fields.forEach((_, i) => this.put(i, 1));
    this.texture.needsUpdate = true;
  }
  private put(i: number, k: number): void {
    this.now[i] = k;
    const of = this.fields[i][2] > 1 ? 'well' : 'ore';
    const row = this.now.length * 4;
    for (let c = 0; c < 3; c++) { this.data[i * 4 + c] = CAST[of][c] * k; this.data[row + i * 4 + c] = GLOW[of][c] * k; }
    this.data[i * 4 + 3] = k;
  }
  level(i: number): number { return this.now[i]; }
  /** Each frame: what each gives as the player last saw it, or -1 to leave it be. At once the first time, then in half a second. No allocation. */
  update(dt: number, gives: (i: number) => number): void {
    let changed = false;
    for (let i = 0; i < this.fields.length; i++) {
      const to = gives(i), k = this.now[i];
      if (to < 0 || Math.abs(to - k) < 1e-4) continue;
      this.put(i, this.first || Math.abs(to - k) <= dt * 2 + 1e-4 ? to : k + Math.sign(to - k) * dt * 2);
      changed = true;
    }
    this.first = false;
    if (changed) this.texture.needsUpdate = true;
  }
}
const lights = new WeakMap<GameMap, Lights>();
export function lightsOf(map: GameMap): Lights {
  map = landed(map);
  let l = lights.get(map);
  if (!l) lights.set(map, (l = new Lights(map.fields ?? [])));
  return l;
}
/** A shader's reading of them: what the resource `i` gives. */
export const LIGHTS_GLSL = 'uniform sampler2D resourceLight;\nvec4 lightOf(float i, int row) { return texelFetch(resourceLight, ivec2(int(i + 0.5), row), 0); }\n';
/** The ground as it is drawn about the wells, gone over a second time by their light: one additive mesh on the same triangles, so that
 * it follows every plate and lip. */
export class Spill implements Ground {
  private readonly pos = floats();
  /** The four resources that light a point the most, and how strongly each. */
  private readonly from = shorts();
  private readonly strong = shorts();
  private readonly uv = floats();
  private readonly wells: Lit[];
  private readonly byTile = new Map<number, Lit[]>();
  /** What lights a point of the ground, kept: its triangles share their corners. */
  private readonly known = new Map<number, [number, Broken][]>();
  private readonly lights: Lights;
  constructor(map: GameMap, private readonly by: number, private readonly ground: Ground, private readonly day = false) {
    this.wells = [...brokenWells(map), ...brokenOres(map)].map((w) => litBy(w, day ? 0.6 : 1.5)); // (a hair-thin crack's light: a pale wash by day, a halo by night)
    this.lights = lightsOf(map);
  }
  tri(p: Vector3[], c: Color[], facing: Vector3, wallUv: boolean, f?: number[]): void {
    this.ground.tri(p, c, facing, wallUv, f);
    this.light(p);
  }
  hidden(...t: Parameters<Ground['tri']>): void { this.ground.tri(...t); }
  private at(q: Vector3, from: Lit[]): [number, Broken][] {
    const [x, z] = [q.x - this.by, q.z - this.by];
    const id = Math.round(x * 2048) * 1048576 + Math.round(z * 2048);
    let l = this.known.get(id);
    if (l) return l;
    this.known.set(id, (l = []));
    for (const w of from) { const k = cast(w, x, z, this.day ? 0.16 : 0.5) - 0.03; if (k > 0) l.push([k, w]); }
    if (l.length > 1) { l.sort((a, b) => b[0] - a[0]); l.length = Math.min(4, l.length); }
    return l;
  }
  light(p: Vector3[], from = this.near(p)): void {
    if (!from.length) return;
    // Cut small enough for the light's own shape.
    const l0 = p[0].distanceToSquared(p[1]), l1 = p[1].distanceToSquared(p[2]), l2 = p[2].distanceToSquared(p[0]);
    const i = l0 >= l1 && l0 >= l2 ? 0 : l1 >= l2 ? 1 : 2;
    if (Math.max(l0, l1, l2) > 0.26) { // (the torn ground's bed, in quarters of a tile, goes uncut)
      const a = p[i], b = p[(i + 1) % 3], c = p[(i + 2) % 3];
      const m = a.clone().lerp(b, 0.5);
      this.light([a, m, c], from);
      this.light([m, b, c], from);
      return;
    }
    const lit = [this.at(p[0], from), this.at(p[1], from), this.at(p[2], from)];
    if (!lit.some((l) => { let s = 0; for (const [k, w] of l) s += k * (w.ore ? CAST.ore[0] : CAST.well[2]); return s >= 0.012; })) return; // too faint to be seen
    for (let n = 0; n < 3; n++) {
      const q = p[n], l = lit[n];
      this.pos.push(q.x, q.y, q.z);
      this.uv.push(q.x / 2.2, q.z / 2.2);
      for (let j = 0; j < 4; j++) { const on = l[j]; this.from.push(on ? on[1].field : 0); this.strong.push(on ? Math.min(65535, Math.round(on[0] * 32768)) : 0); }
    }
  }
  /** The resources whose light may reach a triangle. */
  private near(p: Vector3[]): Lit[] {
    const [x0, x1] = [Math.min(p[0].x, p[1].x, p[2].x) - this.by, Math.max(p[0].x, p[1].x, p[2].x) - this.by];
    const [z0, z1] = [Math.min(p[0].z, p[1].z, p[2].z) - this.by, Math.max(p[0].z, p[1].z, p[2].z) - this.by];
    const k = (Math.floor(z0) + 64) * 4096 + Math.floor(x0) + 64;
    let by = this.byTile.get(k); // (those about its first corner's tile: no triangle is two tiles long)
    if (!by) this.byTile.set(k, (by = this.wells.filter(({ box }) => Math.floor(x0) + 3 > box[0] && Math.floor(z0) + 3 > box[1] && Math.floor(x0) < box[2] && Math.floor(z0) < box[3])));
    // (about a fault or the pit itself: most of the ground between them lies in the dark)
    return by.length ? by.filter(({ at, pit, parts }) => (x1 > at[0] - pit && z1 > at[1] - pit && x0 < at[0] + pit && z0 < at[1] + pit) || parts.some((p) => x1 >= p[1] && z1 >= p[2] && x0 <= p[3] && z0 <= p[4])) : by;
  }
  mesh(picture: Texture): Mesh | null {
    const { day } = this; // on pale ground, which a light only added would burn out: a wash of colour that keeps its grain
    if (!this.pos.length) return null;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos.taken(), 3));
    g.setAttribute('spillBy', new BufferAttribute(this.from.taken(), 4));
    g.setAttribute('spillK', new BufferAttribute(this.strong.taken(), 4, true));
    g.setAttribute('uv', new BufferAttribute(this.uv.taken(), 2));
    const m = new MeshBasicMaterial({ map: picture, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -0.1, polygonOffsetUnits: -1 });
    if (day) Object.assign(m, { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
    // On the matter of the ground, never a film over it: half of it comes through its grain.
    m.customProgramCacheKey = () => `spill${day}`;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.resourceLight = { value: this.lights.texture };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec4 spillBy, spillK;\nvarying vec3 vSpill;\n${LIGHTS_GLSL}`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpill = 65535.0 / 32768.0 * (spillK.x * lightOf(spillBy.x, 0).rgb + spillK.y * lightOf(spillBy.y, 0).rgb + spillK.z * lightOf(spillBy.z, 0).rgb + spillK.w * lightOf(spillBy.w, 0).rgb);');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSpill;')
        .replace('#include <map_fragment>', day ? 'diffuseColor.rgb *= 0.35 + 1.1 * dot(texture2D(map, vMapUv).rgb, vec3(0.333));\ndiffuseColor.a = clamp(1.5 * max(vSpill.r, vSpill.b), 0.0, 0.85);' : 'diffuseColor.rgb *= 0.4 + 2.4 * dot(texture2D(map, vMapUv).rgb, vec3(0.333));')
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= vSpill;');
    };
    return new Mesh(g, m);
  }
}

export class Faults {
  private readonly wells: Broken[];
  private readonly ores: Broken[];

  /** `by`: how far the drawing's tiles stand from the map's own, each way (a map drawn with its border). */
  constructor(private readonly map: GameMap, private readonly by: number) {
    this.wells = brokenWells(map);
    this.ores = brokenOres(map);
  }

  /** The pits and the lit gaps in this part of the drawing, with an unseen lid over the torn ground at its own height, so that a click
   * there falls where it did; and the light cast about them. `at`: a tile's four corners as drawn. `spill`: takes that light on the
   * tiles drawn as ever too, but for those `torn`. */
  draw([x0, z0, x1, z1]: number[], at: (x: number, z: number) => Vert[], picture: Texture, time: { value: number }, spill: Spill, torn: (x: number, z: number) => boolean, { crust, day = false, dim = 1 }: Partial<Look> = {}): Mesh[] {
    const by = this.by;
    const inside = (x: number, z: number) => x + by >= x0 && x + by < x1 && z + by >= z0 && z + by < z1;
    const corners = new Map<number, Vert[]>();
    /** A point of the ground (in the map's tiles), on the triangle the plain ground has there. */
    const point = ([x, z]: P, tx = Math.floor(x), tz = Math.floor(z)): Vert => {
      const id = tz * 4096 + tx;
      let v = corners.get(id);
      if (!v) corners.set(id, (v = at(tx + by, tz + by)));
      const [u, w] = [x - tx, z - tz];
      const k = u >= w ? [1 - u, u - w, w, 0] : [1 - w, 0, u, w - u];
      const c = new Color(0, 0, 0);
      let [y, s] = [0, 0];
      v.forEach(([q, qc, qs], i) => { y += q.y * k[i]; s += qs * k[i]; c.r += qc.r * k[i]; c.g += qc.g * k[i]; c.b += qc.b * k[i]; });
      return [new Vector3(x + by, y, z + by), c, s];
    };
    const lid: number[] = [];
    const gone = new Set<number>();
    for (const { at: [cx, cz], ore } of [...this.wells, ...this.ores]) {
      const r = ore ? 2 : 4;
      const level = tileAt(this.map, Math.floor(cx), Math.floor(cz))!.level;
      for (let z = Math.floor(cz) - r; z <= cz + r; z++) for (let x = Math.floor(cx) - r; x <= cx + r; x++) {
        if (gone.has(z * 4096 + x)) continue;
        const t = tileAt(this.map, x, z);
        if (!t || t.ramp || t.level !== level || this.map.chasm?.[z * this.map.width + x] || !inside(x, z)) continue;
        gone.add(z * 4096 + x);
        const v = at(x + by, z + by).map((q) => q[0]);
        if (torn(x, z)) { for (const i of [0, 2, 1, 0, 3, 2]) lid.push(v[i].x, v[i].y, v[i].z); continue; }
        spill.light([v[0], v[1], v[2]]);
        spill.light([v[0], v[2], v[3]]);
      }
    }
    const rock = new Rock(crust ? 0.5 : 1, day, lightsOf(this.map), dim); // (the other planets' pictures are far paler than the volcano's)
    for (const w of this.wells) if (inside(Math.floor(w.at[0]), Math.floor(w.at[1]))) this.well((rock.field = w.field, w), rock, point);
    for (const w of this.ores) if (inside(Math.floor(w.at[0]), Math.floor(w.at[1]))) this.thread((rock.field = w.field, w), rock, point);
    const glow = spill.mesh(picture);
    if (!rock.pos.length && !lid.length) return glow ? [glow] : [];
    const top = new BufferGeometry();
    top.setAttribute('position', new Float32BufferAttribute(lid, 3));
    const unseen = new Mesh(top, new MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    unseen.visible = false; // (a ray meets it all the same)
    return [...(rock.pos.length ? [rock.mesh(picture, time)] : []), unseen, ...(glow ? [glow] : [])];
  }

  /** A broken thread of light deep in each gap, under the plates on either side; by the pit, where plates are missing, deeper and dimmer. */
  private thread({ at, faults, ore }: Broken, rock: Rock, point: (p: P) => Vert, crust = rock.tone < 1): void {
    for (const f of faults) {
      const [l, r] = sides({ ...f, half: f.half.map((h) => h * 1.5) });
      const out = f.pts.map(([x, z]) => smooth(Math.hypot(x - at[0], z - at[1]), ore ? 0.3 : PIT, ore ? 1 : 1.9));
      const y = f.pts.map((p, i) => point(p)[0].y - ((ore ? 0.05 : rock.day ? 0.13 : 0.09) + 0.08 * smooth(f.half[i], 0, WIDE)));
      const g = f.half.map((h, i) => (0.5 + 0.6 * smooth(h, 0.01, 0.1)) * (ore ? 0.45 + 0.55 * out[i] : rock.day ? 1 : 1.7 * rock.dim) * (ore ? (rock.day ? 0.8 : 0.9) : crust && f.seed >= CRAZE ? 0.3 : 1)); // (but for the volcano's, a hair-thin one is dark to its bottom)
      for (let k = 0, run = 0; k + 1 < f.pts.length; k++) {
        const q = ([[l, k], [l, k + 1], [r, k + 1], [r, k]] as [P[], number][]).map(([s, i]) => new Vector3(s[i][0] + this.by, y[i], s[i][1] + this.by));
        const on = run + Math.hypot(f.pts[k + 1][0] - f.pts[k][0], f.pts[k + 1][1] - f.pts[k][1]) / 3;
        rock.quad(q, [0.5, 0.5, 0.5, 0.5], [g[k], g[k + 1], g[k + 1], g[k]], ore ? 2 : 1, [run, on, on, run], [-1, -1, 1, 1]);
        run = on;
      }
    }
  }

  /** The pit: rough ledges down to its light, from below the plates, which hang over its edge. */
  private well(w: Broken, rock: Rock, point: (p: P) => Vert): void {
    const { at, rim } = w;
    const mid = point(at)[0];
    const LEDGES: [number, number][] = [[0.34, 1.72], [0.1, 1.45], [0.06, 1.2], [0.1, 1.06], [PIT_DEPTH + 0.02, 1]];
    const seed = Math.floor(at[0]) * 64 + Math.floor(at[1]);
    const ring = (i: number, d: number, r: number, j: number): Vector3 => {
      const p = rim[i];
      const k = j || r > 1 ? r * (1 + (hash(seed + i, j, 21) - 0.5) * 0.14) : 1;
      const top = w.tight ? mid : point(p)[0]; // (never up the cliff that stands in it)
      return new Vector3(mid.x + (p[0] - at[0]) * k, top.y - d * (j || d ? 0.9 + 0.2 * hash(seed + (i >> 1), j, 22) : 1), mid.z + (p[1] - at[1]) * k);
    };
    rim.forEach((p, i) => {
      const n = (i + 1) % rim.length;
      LEDGES.slice(1).forEach(([d1, r1], j) => {
        const [d0, r0] = LEDGES[j];
        const q = [ring(i, d0, r0, j), ring(n, d0, r0, j), ring(n, d1, r1, j + 1), ring(i, d1, r1, j + 1)];
        // A ledge's top takes the day, its face the light from below.
        const shade = (d: number, a: number) => (rock.day ? 0.55 : 1) * (0.35 + 1.5 * Math.exp(-d * 5)) * (0.8 + 0.4 * hash(seed + a, j, 23));
        const lit = (d: number) => 0.9 * smooth(d, 0.1, PIT_DEPTH) ** 2;
        rock.quad(q, [shade(d0, i), shade(d0, n), shade(d1, n), shade(d1, i)], [lit(d0), lit(d0), lit(d1), lit(d1)], 0);
      });
      // Its light: no flat disc, heaped up a little in the middle.
      const edge = [p, rim[n]].map((e) => new Vector3(mid.x + (e[0] - at[0]) * 1.02, mid.y - PIT_DEPTH, mid.z + (e[1] - at[1]) * 1.02));
      const half = edge.map((e) => new Vector3((e.x + mid.x) / 2, mid.y - PIT_DEPTH + 0.02, (e.z + mid.z) / 2));
      const heart = new Vector3(mid.x, mid.y - PIT_DEPTH + 0.03, mid.z);
      rock.quad([edge[0], edge[1], half[1], half[0]], [0.2, 0.2, 0.2, 0.2], [0.5, 0.5, 0.68, 0.68], 1);
      rock.quad([half[0], half[1], heart, heart], [0.2, 0.2, 0.2, 0.2], [0.68, 0.68, 0.96, 0.96], 1);
    });

    this.thread(w, rock, point);
  }
}

/** The rock of the pits and the faults: one mesh for the whole drawing, its light painted point by point. */
class Rock {
  constructor(readonly tone: number, readonly day: boolean, private readonly lights: Lights, readonly dim = 1) {}
  /** The resource being drawn, whose light it is. */
  field = 0;
  private readonly by: number[] = [];
  readonly pos: number[] = [];
  private readonly uv: number[] = [];
  private readonly col: number[] = [];
  /** How bright, whether it is the light itself (1, 2 a mineral field's) or rock it falls on (0), how far along, how far off the middle (-1 to 1). */
  private readonly glow: number[] = [];

  quad(p: Vector3[], shade: number[], glow: number[], light: number, along: number[] = [0, 0, 0, 0], across: number[] = [0, 0, 0, 0]): void {
    const flat = Math.abs(p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).normalize().y) > 0.6;
    const run = p[0].distanceTo(p[1]);
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const q = p[i];
      this.pos.push(q.x, q.y, q.z);
      // Laid from above on what lies flat; up the face, along it, on what stands.
      if (flat) this.uv.push(q.x / 2.2, q.z / 2.2);
      else this.uv.push((p[0].x + p[0].z + (i === 1 || i === 2 ? run : 0)) / 2.2, q.y / 1.6);
      const s = shade[i] * this.tone;
      this.col.push(s, s * 0.95, s * 0.92);
      this.glow.push(glow[i], light, along[i], across[i]);
      this.by.push(this.field);
    }
  }

  mesh(picture: Texture, time: { value: number }): Mesh {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.setAttribute('faultGlow', new Float32BufferAttribute(this.glow, 4));
    g.setAttribute('faultBy', new BufferAttribute(new Uint16Array(this.by), 1));
    g.computeVertexNormals();
    const m = new MeshStandardMaterial({ map: picture, vertexColors: true, roughness: 1, side: DoubleSide });
    const calm = this.day; // (by day the pit's pale veins drew a pattern)
    m.customProgramCacheKey = () => `faults${calm}`;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.faultTime = time;
      shader.uniforms.resourceLight = { value: this.lights.texture };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec4 faultGlow;\nattribute float faultBy;\nvarying vec4 vFault;\nvarying vec3 vFaultAt;\n${LIGHTS_GLSL}`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFault = faultGlow;\nvFault.x *= lightOf(faultBy, 0).a;\nvFaultAt = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
uniform float faultTime;
varying vec4 vFault;
varying vec3 vFaultAt;
float fHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fHash(i), fHash(i + vec2(1.0, 0.0)), f.x), mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  // The light runs slowly out along a fault, never even.
  float run = 0.78 + 0.22 * sin(faultTime * 0.9 - vFault.z * 9.0) + 0.1 * sin(faultTime * 2.3 - vFault.z * 21.0);
  vec2 at = vFaultAt.xz * 3.4;
  vec2 bent = vec2(fNoise(at + faultTime * 0.11), fNoise(at + 7.3 - faultTime * 0.13));
  float stir = fNoise(at * 1.3 + bent * 2.6 + vec2(0.0, faultTime * 0.06));
  float vein = smoothstep(0.34, 0.0, abs(stir - 0.5) * 2.0);
  vec3 deepViolet = vec3(0.16, 0.03, 0.42), violet = vec3(0.52, 0.16, 1.0), pale = vec3(0.86, 0.66, 1.0);
  vec3 body = mix(mix(deepViolet, violet, smoothstep(0.2, 0.75, stir)), pale, ${calm ? 'smoothstep(0.45, 0.8, stir) * 0.35' : 'vein * 0.75'});
  // The pool: paler to its heart, its veins faint, so that it reads as one round light.
  if (vFault.y > 0.5 && vFault.y < 1.5 && vFault.w == 0.0) body = mix(mix(violet, body, 0.55), pale, smoothstep(0.62, 0.98, vFault.x) * 0.5);
  if (vFault.y > 1.5) body = mix(mix(vec3(0.3, 0.05, 0.0), vec3(1.0, 0.3, 0.03), smoothstep(0.2, 0.75, stir)), vec3(1.0, 0.66, 0.24), vein * 0.5);
  // A gap's light: eaten into from both sides by the rock, unevenly, its heart alone pale.
  float side = abs(vFault.w);
  float ragged = fNoise(vFaultAt.xz * 7.0 + 3.1) * 0.6 + fNoise(vFaultAt.xz * 17.0) * 0.4;
  float heart = side > 0.0 ? 1.0 - smoothstep(0.1, 0.75, side + (ragged - 0.45) * 1.3) : 1.0;
  if (side > 0.0) body = mix(body, (vFault.y > 1.5 ? vec3(1.0, 0.3, 0.03) : violet) * (0.5 + 0.5 * stir), 0.65) * (0.12 + 0.88 * heart) * 0.9;
  float matter = dot(diffuseColor.rgb, vec3(0.333));
  vec3 rock = violet * (0.35 + 3.0 * matter);
  totalEmissiveRadiance += mix(rock, body * 1.5, step(0.5, vFault.y)) * vFault.x * run;
}`);
    };
    const mesh = new Mesh(g, m);
    mesh.receiveShadow = true;
    return mesh;
  }
}
