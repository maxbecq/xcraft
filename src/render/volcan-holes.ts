import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshStandardMaterial, Texture, Vector3 } from 'three';
import { YAW } from '../camera';
import { type GameMap, tileAt } from '../map';
import { landed } from '../terrain';
import { floats, shorts } from './numbers';
import { type Broken, brokenAt, brokenOres, brokenWells, CRAZE, type Crust, type Fault, gap, level, type Lights, lightsOf, LIGHTS_GLSL } from './faults';

/**
 * The volcano's ground torn open round its mineral fields and energy wells (the user, 26/12: « reprendre l'effet de sol
 * éventré de Thermes »), as the baths' floor is (bains-holes.ts): gone over them, in tilted plates of basalt round them,
 * whole further out. Here the outline is ragged and the plates' edges bent, no two alike. Rendering only.
 */
type P = [number, number];
/** A point of the ground as drawn: where, its tint, how much of the cliffs' stones it wears. */
export type Vert = [Vector3, Color, number];
/** `light`: takes the resources' light on a triangle drawn elsewhere (faults.ts). `hidden`: a triangle under others, in no light. */
interface Ground { tri(p: Vector3[], c: Color[], facing: Vector3, wallUv: boolean, f?: number[]): void; light?(p: Vector3[]): void; hidden?: Ground['tri'] }

const smooth = (t: number, a = 0, b = 1) => { const c = Math.min(1, Math.max(0, (t - a) / (b - a))); return c * c * (3 - 2 * c); };
/** 0 to 1, by whole numbers. */
function hash(x: number, z: number, s: number): number {
  let h = Math.imul(x + 1013, 374761393) ^ Math.imul(z + 2027, 668265263) ^ Math.imul(s + 7, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function wave(x: number, z: number, s: number): number {
  const i = Math.floor(x), k = Math.floor(z), u = smooth(x - i), v = smooth(z - k);
  return (hash(i, k, s) * (1 - u) + hash(i + 1, k, s) * u) * (1 - v) + (hash(i, k + 1, s) * (1 - u) + hash(i + 1, k + 1, s) * u) * v;
}

/** How far from its middle the ground is gone, then broken, in tiles, before the outline's raggedness. */
const WELL: P = [1.95, 3.5];
const MINERAL: P = [0.95, 2.1];
/** A well with a pit of its own (faults.ts), the plates coming up to it. */
const PITTED: P = [1.25, 3.1];
type Field = [x: number, z: number, size: number, pitted?: boolean, place?: number];

/** How far out of the resources a point is: under 0 in the hole, 0 to 1 the plates, over 1 whole; whether the nearest is a well, and its place in the map's `fields`. */
export function tornAt(fields: Field[], x: number, z: number): [number, boolean, number] {
  let best: [number, boolean, number] = [9, false, 0];
  let ragged = 9;
  for (const field of fields) {
    const size = field[2], pitted = field[3], well = size > 1;
    const reach = pitted ? PITTED : well ? WELL : MINERAL, a = reach[0], c = reach[1];
    const dx = field[0] + size / 2 - x, dz = field[1] + size / 2 - z;
    const d = Math.sqrt(dx * dx + dz * dz); // (Math.hypot, ten times slower, showed at the loading)
    if (d > c + 1.2) continue;
    // In lobes and bays, then in teeth: never a ring round the resource.
    if (ragged === 9) ragged = (wave(x * 0.75, z * 0.75, 3) - 0.5) * 1.5 + (wave(x * 2.1, z * 2.1, 5) - 0.5) * 0.6;
    const t = (d - a + ragged * (pitted ? 0.2 + 0.6 * smooth(d, 1.4, 2.6) : (well ? 0.75 : 0.5) * smooth(d, 0.2, a))) / (c - a);
    if (t < best[0]) best = [t, well, field[4] ?? 0];
  }
  return best;
}

/** What is left of a convex shape on the near side of a line (x nx + z nz = d). */
function clip(poly: P[], nx: number, nz: number, d: number): P[] {
  const n = poly.length;
  let cut = false;
  for (let i = 0; i < n && !cut; i++) cut = poly[i][0] * nx + poly[i][1] * nz - d > 0;
  if (!cut) return poly; // (as most are)
  const out: P[] = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const da = a[0] * nx + a[1] * nz - d, db = b[0] * nx + b[1] * nz - d;
    if (da <= 0) out.push(a);
    if (da * db < 0) out.push([a[0] + ((b[0] - a[0]) * da) / (da - db), a[1] + ((b[1] - a[1]) * da) / (da - db)]);
  }
  return out;
}

/** Bends the plates' straight edges, the same for the two that share one. */
const bend = ([x, z]: P): P => [x + (wave(x * 2.6, z * 2.6, 11) - 0.5) * 0.34, z + (wave(x * 2.6, z * 2.6, 13) - 0.5) * 0.34];

const NONE: never[] = [];
/** A plates' corner, as a number. */
const cornerId = ([x, z]: P) => Math.round((x + 16) * 100) * 1048576 + Math.round((z + 16) * 100);
/** The longest stretch of a line without a turn of 25 degrees, over its whole length; and the middle of that stretch, from its start. */
export function smoothest(pts: P[]): [number, number] {
  let [all, from, best, mid] = [0, 0, 0, 0];
  for (let i = 1; i < pts.length; i++) {
    const [[ax, az], [bx, bz]] = [pts[i - 1], pts[i]];
    all += Math.hypot(bx - ax, bz - az);
    if (all - from > best) [best, mid] = [all - from, (all + from) / 2];
    if (i + 1 === pts.length) break;
    const [cx, cz] = pts[i + 1];
    if (Math.abs(Math.atan2((bx - ax) * (cz - bz) - (bz - az) * (cx - bx), (bx - ax) * (cx - bx) + (bz - az) * (cz - bz))) >= (25 * Math.PI) / 180) from = all;
  }
  return [best / all, mid];
}
/** A plates' side torn by shear (the user, 02/01: « moins courbe, plus cisaillement ou avec à-coups comme les autres »): straight runs and sharp offsets. Its points between its two ends. */
function sheared(a: P, b: P, rnd: (s: number) => number): P[] {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [ux, uz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  const on = (r: number, d: number): P => [a[0] + ux * r - uz * d, a[1] + uz * r + ux * d];
  const steps = Math.max(1, Math.round(l / 0.45));
  const way = rnd(0) < 0.5 ? -1 : 1;
  return Array.from({ length: steps }, (_, i) => {
    const r = ((i + 0.4 + 0.2 * rnd(2 * i + 1)) / steps) * l;
    const d = way * Math.min(0.075, l * 0.17) * (0.85 + 0.3 * rnd(2 * i + 2));
    const e = Math.min(0.05, l * 0.11);
    return [on(r - e, d), on(r + e, -d)];
  }).flat();
}
const UP = new Vector3(0, 1, 0);
/** A well's fault keeps this far, as a cosine, from the way to the camera. */
const ASIDE = Math.cos((25 * Math.PI) / 180);

interface Way { to: number; pts: P[] }
type Under = (p: Vector3, c: Color, f: number, n: number, u?: number, v?: number) => void;
interface Cell { n: number; c: P; corners: P[]; sides: P[][] }

export class Torn {
  private readonly open = new Set<number>();
  /** The torn ground's tiles, those drawn as ever for want of a fault among them. */
  private readonly torn: Set<number>;
  private byShut(x: number, z: number): boolean {
    return this.shut.some(([a, b]) => Math.max(Math.abs(a + 1 - x), Math.abs(b + 1 - z)) < 5.5);
  }
  /** The lit faults' points, by tile. */
  private readonly cracks = new Map<number, [x: number, z: number, half: number, ax: number, az: number, turn?: [back: number, on: number]][]>();
  /** Whether a lit fault passes within that square reach (a tile at most) of a point. */
  private cracked(x: number, z: number, r: number): boolean {
    const i0 = Math.max(Math.floor(x) - 1, Math.floor(x - r)), i1 = Math.min(Math.floor(x) + 1, Math.floor(x + r));
    const k0 = Math.max(Math.floor(z) - 1, Math.floor(z - r)), k1 = Math.min(Math.floor(z) + 1, Math.floor(z + r));
    for (let b = k0; b <= k1; b++) for (let a = i0; a <= i1; a++) {
      const list = this.cracks.get(b * this.map.width + a);
      if (list) for (let n = 0; n < list.length; n++) if (Math.abs(list[n][0] - x) < r && Math.abs(list[n][1] - z) < r) return true;
    }
    return false;
  }
  /** The wells left closed. */
  private shut: Field[] = [];
  private readonly fields: Field[];
  private readonly close = new Map<number, Field[]>();
  /** The wells with a pit and lit gaps, and the mineral fields with lit gaps alone. */
  private readonly pits: Broken[] = [];
  private readonly ores: Broken[] = [];
  /** Their light as it stands. */
  private readonly lights: Lights;

  constructor(private readonly map: GameMap) {
    const own = ([x, z, s]: Field) => s > 1 && !!brokenAt(map, x + s / 2, z + s / 2);
    this.lights = lightsOf(map);
    this.fields = (map.fields ?? []).map(([x, z, s], i): Field => [x, z, s, own([x, z, s]), i]);
    for (const [fx, fz, size] of this.fields) {
      const r = size > 1 ? 5 : 3;
      const mine = own([fx, fz, size]);
      for (let z = Math.floor(fz + size / 2) - r; z <= fz + size / 2 + r; z++) for (let x = Math.floor(fx + size / 2) - r; x <= fx + size / 2 + r; x++) {
        // Flat ground alone, off the cliffs, the ramps and the chasms (up to them under a well with a pit).
        const lv = tileAt(map, x, z)?.level;
        if (lv !== undefined && (mine && x >= fx && z >= fz && x < fx + 3 && z < fz + 3 ? level(map, [fx + 1.5, fz + 1.5], x, z) : Array.from({ length: 9 }, (_, i) => [x - 1 + (i % 3), z - 1 + ((i / 3) | 0)]).every(([i, k]) => { const t = tileAt(map, i, k); return t && !t.ramp && t.level === lv && !map.chasm?.[k * map.width + i]; }))
          && [0, 0.5, 1].some((u) => [0, 0.5, 1].some((v) => this.at(x + u, z + v)[0] < 1.1))) this.open.add(z * map.width + x);
      }
    }
    this.torn = new Set(this.open);
    const used = new Set<number>();
    for (const w of brokenWells(map)) { if (!w.tight) w.faults = this.gaps(w.at, used); this.pits.push(w); }
    // (the plates on both sides of a fault follow it)
    if (this.shear.size) for (const list of this.cut.values()) for (const cell of list) cell.corners.forEach((a, i) => {
      const pts = this.shear.get(cornerId(a))?.get(cornerId(cell.corners[(i + 1) % cell.corners.length]));
      if (pts) cell.sides[i] = [bend(a), ...pts];
    });
    for (const w of brokenOres(map)) { w.faults = this.gaps(w.at, used, true); this.ores.push(w); }
    // The ground is whole but for the lit faults: only the tiles about them, the pits and the closed wells' plates are drawn here.
    this.shut = this.fields.filter(([, , s, pitted]) => s > 1 && !pitted);
    for (const w of [...this.pits, ...this.ores]) for (const { pts, half, seed } of w.faults) pts.forEach(([x, z], i) => {
      const [a, b] = [pts[Math.max(0, i - 1)], pts[Math.min(pts.length - 1, i + 1)]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const k = Math.floor(z) * map.width + Math.floor(x);
      if (!this.cracks.has(k)) this.cracks.set(k, []);
      const turn: [number, number] | undefined = seed >= CRAZE && i && i + 1 < pts.length ? [Math.atan2(a[1] - z, a[0] - x), Math.atan2(b[1] - z, b[0] - x)] : undefined;
      this.cracks.get(k)!.push([x, z, half[i], (a[1] - b[1]) / l, (b[0] - a[0]) / l, turn]);
    });
    const kept = new Set<number>();
    const inPit = (x: number, z: number) => { const pit = this.pit(x, z); return !!pit && (pit.at[0] - x) ** 2 + (pit.at[1] - z) ** 2 < 6.25 && this.at(x, z)[0] < 0; };
    const key = ([x, z]: P) => Math.floor(z) * map.width + Math.floor(x);
    for (const k of this.open) {
      const [x, z] = [k % map.width, Math.floor(k / map.width)];
      if (this.byShut(x + 0.5, z + 0.5)) kept.add(k);
      for (const { c, sides } of this.cells(x, z, false)) {
        const edge = sides.flat();
        if (edge.some(([a, b]) => this.split(a, b) || this.heaved(a, b) > 0) || this.heaved(...bend(c)) > 0 || inPit(...bend(c))) for (const p of [...edge, bend(c)]) if (this.open.has(key(p))) kept.add(key(p));
      }
    }
    for (const k of this.open) if (!kept.has(k)) this.open.delete(k);
  }

  /** The plates' corners, each with the bent sides that lead from it to the next; and those of the plates of a tile, charted once. */
  private readonly nodes = new Map<number, { at: P; ways: Way[] }>();
  private readonly charted = new Map<number, number[]>();
  private chart(px: number, pz: number): number[] {
    const tile = (pz + 8) * 4096 + px + 8;
    let list = this.charted.get(tile);
    if (list) return list;
    this.charted.set(tile, (list = []));
    for (const { corners, sides } of this.cells(px, pz, false)) {
      const ids = corners.map(cornerId);
      corners.forEach((a, k) => {
        const n = (k + 1) % corners.length;
        if (ids[k] === ids[n]) return;
        let node = this.nodes.get(ids[k]);
        if (!node) this.nodes.set(ids[k], (node = { at: bend(a), ways: [] }));
        node.ways.push({ to: ids[n], pts: [...sides[k].slice(1), bend(corners[n])] });
        list.push(ids[k]);
      });
    }
    return list;
  }

  /** The sides torn by shear: from a corner to the next, the points between. */
  private readonly shear = new Map<number, Map<number, P[]>>();
  /** A fault kept as it runs but for its curves: a side torn by shear wherever it goes over a third of its length without a break. */
  private jolt(f: Fault, stops: number[], ends: number[]): Fault {
    const way = ends.slice(1).map((e, k) => ({ pts: f.pts.slice(ends[k] + 1, e + 1), half: f.half.slice(ends[k] + 1, e + 1), torn: false }));
    const pts = () => [f.pts[0], ...way.flatMap((w) => w.pts)];
    for (let n = way.length; n; n--) {
      const [over, mid] = smoothest(pts());
      if (over <= 1 / 3) break;
      // The side nearest to the middle of the longest stretch.
      let [run, last, best, pick] = [0, f.pts[0], Infinity, -1];
      way.forEach((w, k) => {
        const from = run;
        for (const p of w.pts) { run += Math.hypot(p[0] - last[0], p[1] - last[1]); last = p; }
        const off = Math.max(from - mid, mid - run, 0);
        if (!w.torn && run - from > 0.12 && off < best) [best, pick] = [off, k];
      });
      if (pick < 0) break;
      const [w, a] = [way[pick], pick ? way[pick - 1].pts.at(-1)! : f.pts[0]];
      const [h0, h1, b] = [pick ? way[pick - 1].half.at(-1)! : f.half[0], w.half.at(-1)!, w.pts.at(-1)!];
      const between = sheared(a, b, (s) => hash(stops[pick] % 1048573, stops[pick + 1] % 1048573, s + 200));
      way[pick] = { pts: [...between, b], half: [...between.map((_, k) => h0 + ((h1 - h0) * (k + 1)) / (between.length + 1)), h1], torn: true };
      for (const [k, n, p] of [[stops[pick], stops[pick + 1], between], [stops[pick + 1], stops[pick], [...between].reverse()]] as const) (this.shear.get(k) ?? this.shear.set(k, new Map()).get(k)!).set(n, p);
    }
    return { ...f, pts: pts(), half: [f.half[0], ...way.flatMap((w) => w.half)] };
  }

  /** The faults of a well, or of a mineral field: lines that leave its pit by the gaps between the plates, from corner to corner, splitting, thinning out. */
  private gaps(at: P, used: Set<number>, ore = false): Fault[] {
    const rnd = (i: number, s: number) => hash(Math.floor(at[0]) * 64 + i, Math.floor(at[1]), s + 100);
    const { nodes } = this;
    const corners = new Set<number>();
    const [cx, cz] = at.map(Math.floor);
    const reach = ore ? 2 : 3;
    for (let z = cz - reach; z <= cz + reach; z++) for (let x = cx - reach; x <= cx + reach; x++) for (const k of this.chart(x, z)) corners.add(k);
    const about = [...corners].map((k): [number, P] => [k, nodes.get(k)!.at]);
    const sound = ([x, z]: P) => this.has(Math.floor(x), Math.floor(z)) && this.at(x, z)[0] < 0.97;
    let aside = true;
    const walk = (from: number, a: number, length: number, half: number, seed: number): [Fault, number[]] | null => {
      const pts: P[] = [nodes.get(from)!.at];
      const [run, stops, ends] = [[0], [from], [0]];
      used.add(from);
      for (let here = from; run.at(-1)! < length; ) {
        const [x, z] = nodes.get(here)!.at;
        const next = nodes.get(here)!.ways.filter((w) => !used.has(w.to) && nodes.has(w.to) && w.pts.every(sound))
          .map((w): [number, Way] => { const [u, v] = nodes.get(w.to)!.at; return [Math.cos(Math.atan2(v - z, u - x) - a), w]; }).sort((p, q) => q[0] - p[0])[0];
        if (!next || next[0] < 0.1) break;
        for (const p of next[1].pts) { run.push(run.at(-1)! + Math.hypot(p[0] - pts.at(-1)![0], p[1] - pts.at(-1)![1])); pts.push(p); }
        used.add((here = next[1].to));
        stops.push(here);
        ends.push(pts.length - 1);
      }
      const all = run.at(-1)!;
      if (all < (seed < 10 ? 0.8 : 0.4)) return null; // (so short, a star and no crack)
      const large = !ore && seed < CRAZE;
      // Run straight at the camera, a fault shows neither its lips nor its bottom, its veil alone (the user, 02/01: « On ne comprend pas trop de quoi il s'agit ici »).
      if (large && aside && Math.cos(Math.atan2(pts.at(-1)![1] - pts[0][1], pts.at(-1)![0] - pts[0][0]) - (Math.PI / 2 - YAW)) > ASIDE) { for (const k of stops) if (k !== from || seed < 10) used.delete(k); return null; }
      const f: Fault = { pts, seed, half: run.map((r, k) => half * Math.max(0, 1 - r / all) ** 0.8 * (0.85 + 0.3 * rnd(seed * 97 + k, 1)) * (ore ? smooth(r, -0.1, 0.35) : 1)) };
      return [large ? this.jolt(f, stops, ends) : f, stops];
    };
    const faults: Fault[] = [];
    const lines: number[][] = [];
    /** From the free corner at this distance nearest to that course. */
    const leave = (a: number, r: number, off: number): number | undefined => {
      let [best, found]: [number, number | undefined] = [Infinity, undefined];
      for (const [k, p] of about) {
        const d = Math.hypot(p[0] - at[0] - Math.cos(a) * r, p[1] - at[1] - Math.sin(a) * r);
        if (d < best && !used.has(k) && Math.hypot(p[0] - at[0], p[1] - at[1]) > off && sound(p)) [best, found] = [d, k];
      }
      return found;
    };
    if (ore) {
      // One or two thin ones, to where the other fields are not, never split.
      const ways = Array.from({ length: 8 }, (_, i): [number, number] => { const a = ((i + rnd(i, 3) * 0.8) / 8) * Math.PI * 2; return [this.at(at[0] + Math.cos(a) * 1.4, at[1] + Math.sin(a) * 1.4)[0] + 0.5 * rnd(i, 4), a]; }).sort((p, q) => q[0] - p[0]);
      for (const [n, [, a]] of ways.slice(0, rnd(0, 6) < 0.5 ? 2 : 1).entries()) {
        const from = leave(a, 0.65, 0.4);
        const main = from && walk(from, a, 1.1 + 0.5 * rnd(n, 7), 0.1 + 0.03 * rnd(n, 8), n);
        if (!main) continue;
        faults.push(main[0]);
      }
      return faults;
    }
    const turned = Math.floor(rnd(0, 2) * 7);
    const slots = [[0, 1.45], [2, 1.15], [4, 1.3], [5, 1.15], [6, 1.15], [1, 1.15], [3, 1.15]];
    for (const [i, [slot, length]] of [...slots, ...slots].entries()) {
      const n = i % slots.length;
      if (i === slots.length) aside = false;
      if (!aside && faults.filter((f) => f.seed < 10).length > 1) break; // (one alone: any way will do)
      if (faults.filter((f) => f.seed < 10).length === 3) break; // (the others where one finds no way)
      const a = gap(slot + turned) + (rnd(n, 3) - 0.5) * 0.3;
      const from = leave(a, 1.35, 1.1);
      const main = from && walk(from, a, length, 0.17 + 0.05 * rnd(n, 4), n);
      if (!main) continue;
      faults.push(main[0]);
      lines.push(main[1]);
      const [stops, side] = [main[1], rnd(n, 5) < 0.5 ? -1 : 1];
      for (const [m, k] of (n ? [] : [3]).entries()) { // (the longest alone forks)
        if (k >= stops.length - 1) break;
        const fork = walk(stops[k], a + side * (m % 2 ? -1 : 1) * 1.05, length * 0.5, 0.09, 10 + n * 3 + m);
        if (fork) { faults.push(fork[0]); lines.push(fork[1]); }
      }
    }
    // The ground crazed a little between them (the user, 02/01: « rajouter un chouilla de craquèlement autour »): short, hair-thin.
    const fine: [Fault, number[]][] = [];
    for (let n = 0; n < 7; n++) {
      const a = ((n + 0.7 * rnd(n, 11)) / 7) * Math.PI * 2;
      const from = leave(a, 1.75 + 0.35 * rnd(n, 12), 1.55);
      const crack = from && walk(from, a + (rnd(n, 13) - 0.5) * 1.4, 0.55 + 0.5 * rnd(n, 14), 0.045 + 0.02 * rnd(n, 15), CRAZE + n);
      if (crack) fine.push(crack);
    }
    return [...faults, ...this.root(at, fine, lines)];
  }

  /** Every hair-thin crack led back to the pit, or to a fault that comes from it, by the shortest way between the plates (the user, 02/01: « devrait aller jusqu'au creux du puits »). */
  private root(at: P, fine: [Fault, number[]][], lines: number[][]): Fault[] {
    const { nodes } = this;
    const out = (k: number) => { const p = nodes.get(k)!.at; return Math.hypot(p[0] - at[0], p[1] - at[1]); };
    const rooted = new Set(lines.flat());
    return fine.flatMap(([f, stops]) => {
      const far = new Map<number, number>([[stops[0], 0]]);
      const back = new Map<number, [number, Way]>();
      const done = new Set<number>();
      let end: number | undefined;
      for (;;) {
        let here: number | undefined;
        for (const [k, d] of far) if (!done.has(k) && (here === undefined || d < far.get(here)!)) here = k;
        if (here === undefined) break;
        done.add(here);
        if (out(here) < 1.1 || rooted.has(here)) { end = here; break; }
        for (const w of nodes.get(here)!.ways) {
          if (!nodes.has(w.to) || stops.includes(w.to) || out(w.to) > 2.6 || !w.pts.every(([x, z]) => this.has(Math.floor(x), Math.floor(z)))) continue;
          let d = far.get(here)! + (rooted.has(w.to) ? 0.35 : 0); // (rather to the pit itself)
          let [x, z] = nodes.get(here)!.at;
          for (const p of w.pts) { d += Math.hypot(p[0] - x, p[1] - z); [x, z] = p; }
          if (d < (far.get(w.to) ?? Infinity)) { far.set(w.to, d); back.set(w.to, [here, w]); }
        }
      }
      if (end === undefined) return []; // (none stands alone)
      const lead: P[] = [];
      for (let k = end; k !== stops[0]; k = back.get(k)![0]) { lead.push(...[...back.get(k)![1].pts].reverse()); rooted.add(k); }
      for (const k of stops) rooted.add(k);
      // (a touch wider where it leaves the pit)
      return [{ ...f, pts: [...lead, ...f.pts], half: [...lead.map((_, i) => f.half[0] * (1 + 0.5 * (1 - i / lead.length))), ...f.half] }];
    });
  }

  private readonly strewn = new Map<number, P[]>();
  /** The plates whose point was strewn in this tile: that point, its straight corners, and each side's bent points from its first corner on. */
  private cells(px: number, pz: number, lite: boolean): Cell[] {
    const id = ((pz + 8) * 4096 + px + 8) * 2 + +lite;
    let list = this.cut.get(id);
    if (!list) this.cut.set(id, (list = this.cutOut(px, pz, lite)));
    return list;
  }
  private strewnAt(x: number, z: number): P[] {
    const k = (z + 8) * 4096 + x + 8;
    let v = this.strewn.get(k);
    if (!v) this.strewn.set(k, (v = Array.from({ length: hash(x, z, 17) < 0.35 ? 2 : 4 }, (_, i): P => [x + hash(x, z, 20 + i), z + hash(x, z, 40 + i)])));
    return v;
  }
  private readonly cut = new Map<number, Cell[]>();
  private cutOut(px: number, pz: number, lite: boolean): Cell[] {
    const points = (x: number, z: number) => this.strewnAt(x, z);
    const rings: P[][] = [];
    /** The points strewn up to `r` tiles off. */
    const around = (r: number) => (rings[r] ??= Array.from({ length: (2 * r + 1) ** 2 }, (_, n) => points(px - r + (n % (2 * r + 1)), pz - r + Math.floor(n / (2 * r + 1)))).flat());
    return points(px, pz).flatMap((c, n) => {
      let q: P[] = [[c[0] - 1.6, c[1] - 1.6], [c[0] - 1.6, c[1] + 1.6], [c[0] + 1.6, c[1] + 1.6], [c[0] + 1.6, c[1] - 1.6]];
      // The nearest first: past twice the cell's own reach none can cut it.
      const reach = () => { let m = 0; for (const p of q) m = Math.max(m, (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2); return 2 * Math.sqrt(m); };
      let left = reach();
      let was = q;
      for (let r = 1; r <= 3 && left > r - 1; r++) {
        // (a point less than `r` tiles off is in the first `r` rings)
        const by: [number, P][] = [];
        for (const o of around(r)) { const u = o[0] - c[0], v = o[1] - c[1], d = Math.sqrt(u * u + v * v); if (d > r - 1 && d <= left && (d <= r || r === 3)) by.push([d, o]); }
        by.sort((a, b) => a[0] - b[0]);
        for (const [d, o] of by) {
          if (d > left) break;
          q = clip(q, o[0] - c[0], o[1] - c[1], (o[0] ** 2 + o[1] ** 2 - c[0] ** 2 - c[1] ** 2) / 2);
          if (q !== was) { left = reach(); was = q; }
        }
      }
      if (q.length < 3) return [];
      const step = lite ? 0.5 : 0.22;
      const sides = q.map((a, k): P[] => {
        const b = q[(k + 1) % q.length];
        const torn = this.shear.size ? this.shear.get(cornerId(a))?.get(cornerId(b)) : undefined;
        if (torn) return [bend(a), ...torn];
        // Cut alike from both sides of an edge shared by two plates.
        const m = this.at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)[0] > 1.15 ? 1 : Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
        return Array.from({ length: m }, (_, s) => bend([a[0] + ((b[0] - a[0]) * s) / m, a[1] + ((b[1] - a[1]) * s) / m]));
      });
      return [{ n, c, corners: q, sides }];
    });
  }
  private readonly pitsBy = new Map<number, Broken[]>();
  /** The pit near a point, if its well has one. */
  private pit(x: number, z: number): Broken | undefined {
    const k = (Math.floor(z) + 16) * 4096 + Math.floor(x) + 16;
    let near = this.pitsBy.get(k);
    if (!near) this.pitsBy.set(k, (near = this.pits.filter(({ at }) => Math.hypot(at[0] - Math.floor(x) - 0.5, at[1] - Math.floor(z) - 0.5) < 5.8)));
    return near.length ? near.find(({ at }) => (at[0] - x) ** 2 + (at[1] - z) ** 2 < 25) : undefined;
  }
  /** Half the width of the lit gap at a corner or side of the plate about that middle, or 0; and the way off it. */
  private opened(x: number, z: number, [mx, mz]: P): [number, number, number] {
    let best: [number, number, number] = [0, 0, 0];
    for (const [a, b, half, ax, az, turn] of this.cracks.get(Math.floor(z) * this.map.width + Math.floor(x)) ?? []) if (half > best[0] && Math.abs(a - x) < 0.02 && Math.abs(b - z) < 0.02) {
      // The side a piece lies on: round the corner the fault turns there, where the way across it alone was wrong at a sharp one.
      const round = (v: number) => (v + 4 * Math.PI) % (2 * Math.PI);
      const way = !turn ? Math.sign((mx - x) * ax + (mz - z) * az) : round(Math.atan2(mz - z, mx - x) - turn[1]) < round(turn[0] - turn[1]) ? 1 : -1;
      best = [half, ax * way, az * way];
    }
    return best;
  }
  /** Whether a lit fault goes through this very point of a piece's edge. */
  private split(x: number, z: number): boolean {
    for (const p of this.cracks.get(Math.floor(z) * this.map.width + Math.floor(x)) ?? NONE) if (Math.abs(p[0] - x) < 0.02 && Math.abs(p[1] - z) < 0.02) return true;
    return false;
  }
  /** The ground heaved about a pit's rocks, so that they come out of it: 0 to 1, a narrow uneven roll. */
  private heaved(x: number, z: number): number {
    const pit = this.pits.length ? this.pit(x, z) : undefined;
    if (!pit) return 0;
    const from = Math.sqrt((x - pit.at[0]) ** 2 + (z - pit.at[1]) ** 2);
    if (from < 1.2 || from > 2.1) return 0;
    const d = from + (wave(x * 2.3, z * 2.3, 83) - 0.5) * 0.16;
    return smooth(d, 1.3, 1.6) * (1 - smooth(d, 1.66, 2)) * (0.55 + 0.75 * wave(x * 3.1, z * 3.1, 81));
  }

  /** `tornAt`, from the resources about that tile alone. */
  private at(x: number, z: number): [number, boolean, number] {
    const [i, k] = [Math.floor(x), Math.floor(z)];
    const id = (k + 16) * 4096 + i + 16;
    let near = this.close.get(id);
    if (!near) this.close.set(id, (near = this.fields.filter(([fx, fz, size]) => Math.max(Math.abs(fx + size / 2 - i - 0.5), Math.abs(fz + size / 2 - k - 0.5)) < (size > 1 ? 5.3 : 3.9))));
    return near.length ? tornAt(near, x, z) : [9, false, 0];
  }

  /** Whether this tile's ground is drawn here instead. */
  has(x: number, z: number): boolean {
    return x >= 0 && x < this.map.width && this.open.has(z * this.map.width + x);
  }
  /** Whether the resource at this point has its ground torn open (no stain drawn under it, deposits.ts). */
  holed(x: number, z: number): boolean {
    return this.torn.has(Math.floor(z) * this.map.width + Math.floor(x));
  }

  /** The ground of the open tiles in this part of the map, into `ground`; and what shows under it. `at`: a tile's four corners as drawn.
   * `sand`: the plates' sides are of that rock, at the top and the bottom, and the ground's own matter has run down between them (the desert's sand).
   * `by`: how far the drawing's tiles stand from the map's own, each way (a map drawn with its border): `area`, `ground`, `at` and the mesh are in the drawing's. */
  draw(area: number[], ground: Ground, at: (x: number, z: number) => Vert[], picture: Texture, lite: boolean, by = 0, sand?: Crust): Mesh | null {
    if (by) {
      // (moved there and back: the points are shared, and copies of them all showed at the loading)
      const moved = (p: Vector3[], then: () => void) => {
        const [a, b, c] = p, ax = a.x, az = a.z, bx = b.x, bz = b.z, cx = c.x, cz = c.z;
        a.x = ax + by; a.z = az + by; b.x = bx + by; b.z = bz + by; c.x = cx + by; c.z = cz + by;
        then();
        a.x = ax; a.z = az; b.x = bx; b.z = bz; c.x = cx; c.z = cz;
      };
      const mesh = this.draw(area.map((v) => v - by), { tri: (p, c, facing, wallUv, f) => moved(p, () => ground.tri(p, c, facing, wallUv, f)), light: (p) => moved(p, () => ground.light?.(p)), hidden: (p, c, facing, wallUv, f) => moved(p, () => (ground.hidden ? ground.hidden(p, c, facing, wallUv, f) : ground.tri(p, c, facing, wallUv, f))) },
        (x, z) => at(x + by, z + by).map(([p, c, s]): Vert => [new Vector3(p.x - by, p.y, p.z - by), c, s]), picture, lite, 0, sand);
      mesh?.geometry.translate(by, 0, by);
      return mesh;
    }
    const [x0, z0, x1, z1] = area;
    const tiles = [...this.open].map((k): P => [k % this.map.width, Math.floor(k / this.map.width)]);
    const inside = (x: number, z: number) => x >= x0 && x < x1 && z >= z0 && z < z1;
    if (!tiles.some(([x, z]) => inside(x, z))) return null;
    const known = new Map<number, Vert[]>();
    const corners = (x: number, z: number) => { const k = z * this.map.width + x; let v = known.get(k); if (!v) known.set(k, (v = at(x, z))); return v; };
    /** A point of the ground, on the triangle the plain ground would have there. */
    const point = (x: number, z: number, tx = Math.floor(x), tz = Math.floor(z)): Vert => {
      const v = corners(tx, tz);
      const u = x - tx, w = z - tz;
      const c = new Color(0, 0, 0);
      let y = 0, s = 0;
      for (let i = 0; i < 4; i++) {
        const k = u >= w ? (i === 0 ? 1 - u : i === 1 ? u - w : i === 2 ? w : 0) : i === 0 ? 1 - w : i === 1 ? 0 : i === 2 ? u : w - u;
        const q = v[i], qc = q[1];
        y += q[0].y * k; s += q[2] * k; c.r += qc.r * k; c.g += qc.g * k; c.b += qc.b * k;
      }
      return [new Vector3(x, y, z), c, s];
    };
    const [pos, uv, col, fire, whose] = [floats(), floats(), floats(), floats(), shorts()];
    /** `f`: how strongly the light of the resource `n` falls on it. */
    const under: Under = (p, c, f, n, u = p.x, v = p.z) => {
      const i = fire.length;
      const P = pos.room(3), C = col.room(3), U = uv.room(2);
      P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z;
      C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b;
      U[i * 2] = u / 3.2; U[i * 2 + 1] = v / 3.2;
      fire.room(1)[i] = f; whose.room(1)[i] = n;
    };
    const done = new Set<number>();
    for (const [tx, tz] of tiles) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const [px, pz] = [tx + i, tz + j];
      // (a piece reaches 1.07 tiles from its point at most, over 47,000 of them)
      const id = (pz + 8) * 4096 + px + 8;
      if (done.has(id) || !this.strewnAt(px, pz).some(([x, z]) => Math.max(tx - x, 0, x - tx - 1) ** 2 + Math.max(tz - z, 0, z - tz - 1) ** 2 < 1.44)) continue;
      done.add(id);
      for (const { n, c, sides } of this.cells(px, pz, lite)) {
        // (between two pieces of whole ground a side is not seen: straight, in one stretch)
        const edge = sides.flatMap((s, i) => (s.length > 1 && ![...s, sides[(i + 1) % sides.length][0]].some(([x, z]) => this.split(x, z) || this.byShut(x, z) || this.heaved(x, z) > 0) ? [s[0]] : s));
        const mid = bend(c);
        const [t, well, source] = this.at(...mid);
        const free = edge.every(([x, z]) => this.has(Math.floor(x), Math.floor(z))) && this.has(Math.floor(mid[0]), Math.floor(mid[1]));
        if (t < 0 && well && (free || this.pit(...mid))) continue; // (the ground is whole under a mineral field)
        if (t >= 1 || !free) this.whole(edge, mid, inside, ground, point);
        else if (inside(Math.floor(mid[0]), Math.floor(mid[1]))) this.plate(edge, mid, Math.max(0, t), well, source, [px, pz, n], ground, point, under, sand);
      }
    }
    // The rock under it, sinking to each resource, lit from its bottom: the light is painted, as its shade.
    const N = lite ? 2 : 4;
    const bed = (x: number, z: number, tx: number, tz: number): [Vector3, Color, number, number, number] => {
      const [t, well, source] = this.at(x, z);
      const [p, own] = point(x, z, tx, tz);
      const bump = sand ? wave(x * 1.5, z * 1.5, 31) - 0.5 : wave(x * 3.1, z * 3.1, 31) - 0.5; // (sand lies in heaps)
      const deep = smooth(1 - t, 0, 1.15);
      const pit = well ? this.pit(x, z) : undefined;
      const lit = !well && this.ores.length > 0; // the geodes stand on embers: no flat pool of light hides what is under them (units.ts)
      p.y -= (sand ? 0.2 : 0.14) + deep * (pit ? 0.24 : well ? 0.62 : lit ? 0.1 : 0.3) + bump * (0.12 + 0.12 * deep);
      const ember = lit ? smooth(0.75 - t, 0, 0.9) * (0.25 + 0.5 * wave(x * 1.7, z * 1.7, 43)) : 0;
      const shade = (1.5 - 1.0 * smooth(t, 0.1, 1)) * (0.75 + bump);
      const hot = well ? smooth(0.7 - t, 0, 1.1) * (0.12 + 1.5 * wave(x * 2.4, z * 2.4, 37) ** 1.5) : smooth(0.85 - t, 0, 1.2) * smooth(wave(x * 2.7, z * 2.7, 41), 0.42, 0.78) + ember;
      if (pit && Math.hypot(x - pit.at[0], z - pit.at[1]) < 1.08) return [p, new Color(0, 0, 0), 9, 0, source]; // its own pit there
      if (sand) return [p, own.multiplyScalar(0.92 - 0.42 * deep + 0.3 * bump).multiply(sand[2]), t, 0, source];
      return [p, new Color(shade, shade * 0.93, shade * 0.88), t, hot, source];
    };
    for (const [tx, tz] of tiles) {
      if (!inside(tx, tz)) continue;
      const pit = this.pit(tx + 0.5, tz + 0.5);
      // (a well left closed has its plates all round it; a pit's own rim is seen from its middle out)
      const whole = (pit ? Math.hypot(pit.at[0] - tx - 0.5, pit.at[1] - tz - 0.5) > 2.6 : !this.byShut(tx + 0.5, tz + 0.5));
      // Under plates left whole, the same ground a hair lower: what shows through the joints too thin to be seen (they came out in dots).
      const lining = (tri: [number, number][]) => { const v = tri.map(([x, z]) => point(x, z, tx, tz)); for (const [q] of v) q.y -= 0.03; (ground.hidden ?? ground.tri).call(ground, v.map((p) => p[0]), v.map((p) => p[1]), UP, false, v.map((p) => p[2])); };
      if (whole && !this.cracked(tx + 0.5, tz + 0.5, 1.1)) { for (const tri of [[[0, 0], [1, 1], [1, 0]], [[0, 0], [0, 1], [1, 1]]]) lining(tri.map(([i, k]) => [tx + i, tz + k])); continue; }
      // (its points worked out as they are wanted: under most of a tile the ground is whole)
      const kept: ReturnType<typeof bed>[] = [], out: number[] = [];
      const X = (n: number) => tx + (n % (N + 1)) / N, Z = (n: number) => tz + ((n / (N + 1)) | 0) / N;
      const near = (n: number) => (out[n] ??= this.at(X(n), Z(n))[0]) < 1.12;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const k = j * (N + 1) + i;
        for (const tri of [[k, k + N + 1, k + 1], [k + 1, k + N + 1, k + N + 2]]) {
          // Seen through a lit fault alone, where the ground over it is whole.
          const x = X(tri[0]), z = Z(tri[0]);
          if ((whole || (pit && Math.hypot(pit.at[0] - x, pit.at[1] - z) > 2)) && !this.cracked(x, z, 0.6)) { if (tri.some(near)) lining(tri.map((n) => [X(n), Z(n)])); continue; }
          const g = tri.map((n) => (kept[n] ??= bed(X(n), Z(n), tx, tz)));
          if (!g.some((q) => q[2] < 1.12) || !g.every((q) => q[2] < 9 || q[1].r)) continue;
          if (sand) { ground.tri(g.map((q) => q[0]), g.map((q) => q[1]), UP, false, [0, 0, 0]); continue; }
          for (const q of g) under(q[0], q[1], q[3], q[4]);
          ground.light?.(g.map((q) => q[0]));
        }
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos.taken(), 3));
    geo.setAttribute('uv', new BufferAttribute(uv.taken(), 2));
    geo.setAttribute('color', new BufferAttribute(col.taken(), 3));
    geo.computeVertexNormals();
    const m = new MeshStandardMaterial({ map: picture, vertexColors: true, roughness: 1, side: DoubleSide });
    const { lights } = this;
    geo.setAttribute('fire', new BufferAttribute(fire.taken(), 1));
    geo.setAttribute('fireBy', new BufferAttribute(whose.taken(), 1));
    m.customProgramCacheKey = () => 'wound';
    m.onBeforeCompile = (shader) => {
      shader.uniforms.resourceLight = { value: lights.texture };
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nattribute float fire, fireBy;\n${LIGHTS_GLSL}`)
        .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb += lightOf(fireBy, 1).rgb * fire;');
    };
    const mesh = new Mesh(geo, m);
    mesh.receiveShadow = true;
    return mesh;
  }

  /** A piece of ground left whole: laid tile by tile on the plain ground's own triangles, up to those left alone. */
  private whole(edge: P[], mid: P, inside: (x: number, z: number) => boolean, ground: Ground, point: (x: number, z: number, tx?: number, tz?: number) => Vert): void {
    if (inside(Math.floor(mid[0]), Math.floor(mid[1]))) edge.forEach((a, i) => {
      const b = edge[(i + 1) % edge.length];
      if (this.has(Math.floor(a[0]), Math.floor(a[1])) && this.has(Math.floor(b[0]), Math.floor(b[1])) && this.cracked((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1.1) && !this.split(...a) && !this.split(...b)) this.flap(point(...a), point(...b), ground);
    });
    const [xs, zs] = [edge.map((p) => p[0]), edge.map((p) => p[1])];
    for (let z = Math.floor(Math.min(...zs)); z <= Math.max(...zs); z++) for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
      if (!this.has(x, z) || !inside(x, z)) continue;
      edge.forEach((a, i) => {
        const b = edge[(i + 1) % edge.length];
        if ((a[0] - mid[0]) * (b[1] - mid[1]) === (a[1] - mid[1]) * (b[0] - mid[0])) return;
        const box = clip(clip(clip(clip([mid, a, b], -1, 0, -x), 1, 0, x + 1), 0, -1, -z), 0, 1, z + 1);
        if (box.length > 2) for (let s = 1; s > -2; s -= 2) {
          const r = clip(box, s, -s, s * (x - z));
          for (let k = 1; k + 1 < r.length; k++) {
            const v = [r[0], r[k], r[k + 1]].map(([u, w]) => point(u, w, x, z));
            ground.tri(v.map((p) => p[0]), v.map((p) => p[1]), UP, false, v.map((p) => p[2]));
          }
        }
      });
    }
  }

  /** Under a closed side near a lit fault of a piece laid tile by tile, where its neighbour's points are not its own, a strip of its ground, away from the
   * camera, where one looks through their joint: too thin to be seen, it came out in dots. */
  private flap(a: Vert, b: Vert, ground: Ground): void {
    const off = new Vector3(a[0].z - b[0].z, 0, b[0].x - a[0].x).normalize().multiplyScalar(0.05);
    if (off.x * Math.sin(YAW) + off.z * Math.cos(YAW) > 0) off.negate();
    const [p, q] = [a[0], b[0]].map((v) => v.clone().setY(v.y - 0.012));
    const [s, t] = [p, q].map((v) => v.clone().add(off).setY(v.y - 0.012));
    for (const [tri, k] of [[[p, s, t], [a, a, b]], [[p, t, q], [a, b, b]]] as [Vector3[], Vert[]][]) (ground.hidden ?? ground.tri).call(ground, tri, k.map((v) => v[1]), UP, false, k.map((v) => v[2]));
  }

  /** A broken plate: shrunk a little, thick, tipped into the hole or heaved up out of it, less and less so outwards. */
  private plate(edge: P[], mid: P, t: number, well: boolean, source: number, [px, pz, n]: number[], ground: Ground, point: (x: number, z: number) => Vert, under: Under, sand?: Crust): void {
    const rnd = (s: number) => hash(px * 5 + n, pz, 60 + s);
    // A crack too thin to be drawn whole came out in dots; the outermost plates lie in the ground, the next open a hair's width.
    const pit = well ? this.pit(...mid) : undefined;
    const sober = !!pit || !well; // whole ground, open along its lit faults alone
    const u = sober || t > 0.78 ? 0 : 1 - smooth(t);
    const [m] = point(...mid);
    // Outwards, where the ground sinks to the resource.
    const e = 0.15;
    const out = new Vector3(this.at(mid[0] + e, mid[1])[0] - this.at(mid[0] - e, mid[1])[0], 0, this.at(mid[0], mid[1] + e)[0] - this.at(mid[0], mid[1] - e)[0]);
    if (out.lengthSq() < 1e-6) out.set(1, 0, 0);
    out.normalize().applyAxisAngle(UP, (rnd(0) - 0.5) * 1.3);
    // By a pit the rocks stand on the plates: those nearly level.
    const calm = pit ? 0.25 + 0.75 * smooth(Math.hypot(mid[0] - pit.at[0], mid[1] - pit.at[1]), 1.4, 2.1) : 1;
    const heaved = smooth(wave(mid[0] * 0.8, mid[1] * 0.8, 51), 0.25, 0.45);
    const lean = calm * u * (heaved * (well ? -0.6 : -0.45) + (1 - heaved) * (well ? 0.4 : 0.32)) * (0.6 + 0.8 * rnd(1));
    // Tipped away from the sun (main.ts SUN_OFFSET) they went black: those less so, and painted the lighter for it.
    const away = Math.max(0, -(out.x * -22 + out.z * -12) / 25.1 * Math.sign(-lean));
    const slope = lean * (1 - 0.45 * away);
    const paint = (1 - 0.3 * u) * (1 + 2.2 * away * Math.abs(slope));
    const lift = calm * u * (heaved * (well ? 0.2 : 0.12) - (1 - heaved) * (well ? 0.14 : 0.08) + (rnd(2) - 0.5) * 0.06);
    const shrink = 1 - Math.max(u ? 0.055 : 0, (0.06 + 0.16 * rnd(3)) * smooth(u, 0, 0.6));
    const thick = (sand ? 0.24 : 0.16) + 0.16 * rnd(4) * (well ? 1.2 : 0.8);
    // Some have lost their crust: bare sandstone, redder.
    const bare = sand && rnd(5) < 0.4 ? sand[2].clone().lerp(WHITE, 1 - smooth(u, 0.1, 0.5)) : WHITE;
    const hot: number[] = [];
    const roll = (x: number, z: number, tint: Color) => { const h = pit ? this.heaved(x, z) : 0; tint.multiplyScalar(1 - 0.4 * h); return 0.13 * h; };
    let over = 0; // by how much it would come up through an extractor set on the well
    const top = edge.map(([x, z]): Vert => {
      const v = point(x, z);
      const [wide, ax, az] = this.opened(x, z, mid);
      hot.push(wide);
      // Straight off the fault: its two neighbours on one side keep together.
      v[0].set(mid[0] + (x - mid[0]) * shrink + ax * wide, 0, mid[1] + (z - mid[1]) * shrink + az * wide);
      const along = (v[0].x - mid[0]) * out.x + (v[0].z - mid[1]) * out.z;
      v[0].y = (m.y + (point(x, z)[0].y - m.y)) + lift + along * slope + (pit ? 0.05 * smooth(wide, 0, 0.09) * smooth(Math.hypot(x - pit.at[0], z - pit.at[1]), 1.6, 1.9) : 0) + roll(x, z, v[1]);
      if (pit && Math.max(Math.abs(v[0].x - pit.at[0]), Math.abs(v[0].z - pit.at[1])) < 1.65) over = Math.max(over, lift + along * slope - 0.04);
      v[1].multiplyScalar(paint).multiply(bare);
      return v;
    });
    const c = point(...mid);
    c[0].y += lift - over + roll(...mid, c[1]);
    for (const v of top) v[0].y -= over;
    c[1].multiplyScalar(paint).multiply(bare);
    let run = 0;
    top.forEach((a, i) => {
      const b = top[(i + 1) % top.length];
      ground.tri([c[0], a[0], b[0]], [c[1], a[1], b[1]], UP, false, [c[2], a[2], b[2]]);
      if (sober && !hot[i] && !hot[(i + 1) % top.length]) return; // nothing open there
      const foot = [a, b].map((v) => new Vector3(v[0].x + (mid[0] - v[0].x) * 0.12, v[0].y - thick, v[0].z + (mid[1] - v[0].z) * 0.12));
      const [l0, l1] = [run, (run += a[0].distanceTo(b[0]))];
      // Its broken side: pale along the fresh break, then dark, lit from below near the hole.
      const fire = u * u * 0.35 + (well ? 22 : 11) * Math.min(0.12, (hot[i] + hot[(i + 1) % top.length]) / 2);
      if (sand) {
        // Its beds, each its own tone, the sun on their edge.
        const tone = 0.85 + 0.3 * rnd(6);
        const [hi, lo] = sand.slice(0, 2).map((q) => q.clone().multiplyScalar(tone));
        for (const [v, q, l, h] of [[a[0], hi, l0, 0], [foot[0], lo, l0, 0.9], [foot[1], lo, l1, 0.9], [a[0], hi, l0, 0], [foot[1], lo, l1, 0.9], [b[0], hi, l1, 0]] as const) under(v, q, q === lo ? 0.2 * tone * fire : 0, source, l, h + rnd(7) * 3);
        return;
      }
      const dark = new Color(0.5, 0.45, 0.42);
      const brow = sober ? fire * 0.3 : 0; // (so narrow a fault is lit up to its lip)
      const k = 2.4 * (0.3 + 0.7 * smooth(u, 0.1, 0.6)) * (0.75 + 0.5 * wave(a[0].x * 3, a[0].z * 3, 71));
      const pale = new Color(k, k * 0.93, k * 0.88);
      under(a[0], pale, brow, source, l0, 0); under(foot[0], dark, fire, source, l0, 0.35); under(foot[1], dark, fire, source, l1, 0.35);
      under(a[0], pale, brow, source, l0, 0); under(foot[1], dark, fire, source, l1, 0.35); under(b[0], pale, brow, source, l1, 0);
    });
  }
}

const WHITE = new Color(1, 1, 1);

let last: { map: GameMap; torn: Torn } | null = null;
/** Whether the resource standing at this point has a ground of its own here: no stain under it (deposits.ts). */
export const groundOpen = (map: GameMap) => (x: number, z: number): boolean => !!brokenAt(map, x, z) || tornGround(map).holed(x, z);
/** A map's torn ground, worked out once for all its pieces. */
export function tornGround(map: GameMap): Torn {
  map = landed(map);
  return (last?.map === map ? last : (last = { map, torn: new Torn(map) })).torn;
}
