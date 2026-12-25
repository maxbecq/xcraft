import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, type Texture } from 'three';
import { type GameMap, LEVEL_HEIGHT } from '../map';
import { lavaTime, noFloor } from '../terrain';
import { picture } from './textures';

/**
 * The streams of a strange matter at the bottom of the strange world's chasms (terrain.ts landed; the user, 25/12: « voire des
 * ruisseaux de matière spéciale »): one along the middle of each, others running into it. For the eye only, no one walks there.
 */

/** A point of a stream: where it is and half its width, in tiles, 0 where it rises. */
type Point = [x: number, z: number, half: number];

const streamsOf = new WeakMap<GameMap, Point[][]>();

/** Half the width of the stream along a chasm, and of those running into it. */
const MAIN = 0.8;
const SIDE = 0.5;
/** A corner of the chasm this far from any stream (tiles walked) has one of its own. */
const FAR = 15;

/** The streams of a map as drawn (landed): worked out once per map. */
export function streams(map: GameMap): Point[][] {
  let known = streamsOf.get(map);
  if (!known) streamsOf.set(map, (known = trace(map)));
  return known;
}

/** How far (x, z) lies out of the nearest stream, in tiles: below 0 in it. */
export function outOfStream(map: GameMap, x: number, z: number): number {
  let d = Infinity;
  for (const s of streams(map)) for (const [px, pz, half] of s) d = Math.min(d, Math.hypot(px - x, pz - z) - half);
  return d;
}

function trace(map: GameMap): Point[][] {
  const { width: W, height: H } = map;
  // The low land, on under the bridges.
  const low = Array.from(map.level, (l, i) => l < 0 || (!!map.arch?.[i] && !noFloor(map, i)));
  // How far each tile lies from the walls: the streams keep to the middle, wandering.
  const wall = low.map((l, i) => {
    if (!l) return 0;
    let d = 5;
    const [x, y] = [i % W, Math.floor(i / W)];
    for (let j = -5; j <= 5; j++) for (let k = -5; k <= 5; k++) if (x + k >= 0 && y + j >= 0 && x + k < W && y + j < H && !low[(y + j) * W + x + k]) d = Math.min(d, Math.hypot(j, k) - 0.5);
    return d;
  });
  const cost = wall.map((d, i) => 1 + 9 / Math.max(0.5, d) ** 2 + 2.5 * (1 + Math.sin(i % W * 0.55 + Math.sin(Math.floor(i / W) * 0.31) * 2) * Math.sin(Math.floor(i / W) * 0.47 + 1.3)));
  /** The cheapest ways from `from` to every tile: how long each is, and the tile before. */
  const ways = (from: number[]) => {
    const [spent, long, back] = [new Float64Array(W * H).fill(Infinity), new Float64Array(W * H), new Int32Array(W * H).fill(-1)];
    const queue = [...from];
    for (const i of from) spent[i] = 0;
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q];
      const x = i % W;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const j = i + dy * W + dx;
        if (x + dx < 0 || x + dx >= W || j < 0 || j >= W * H || !low[j] || (dx && dy && !(low[i + dx] && low[i + dy * W]))) continue;
        const step = dx && dy ? Math.SQRT2 : 1;
        const c = spent[i] + step * cost[j];
        if (c >= spent[j] - 1e-9) continue;
        [spent[j], long[j], back[j]] = [c, long[i] + step, i];
        queue.push(j);
      }
    }
    let end = from[0];
    for (let j = 0; j < W * H; j++) if (spent[j] < Infinity && wall[j] >= 1.4 && long[j] > long[end]) end = j;
    return { long, back, end, spent };
  };
  const out: Point[][] = [];
  const done = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (done[i] || !low[i]) continue;
    const one = ways([i]);
    one.spent.forEach((s, j) => s < Infinity && (done[j] = 1));
    if (wall[one.end] < 1.4) continue;
    let bed = [one.end]; // from the far end of it, then to the farthest from there
    for (let n = 0; n < 6; n++) {
      const w = ways(bed);
      if (w.long[w.end] < (n ? FAR : 8)) break;
      const path: number[] = [];
      for (let j = w.end; j >= 0; j = w.back[j]) path.push(j);
      out.push(smoothed(path, wall, W, H, n ? SIDE : MAIN, !n));
      bed = n ? [...bed, ...path] : path;
    }
  }
  return out;
}

/** A path of tiles as a winding line, a point every half tile; `rises`: at both its ends, else at its first alone (its last lies in another stream). */
function smoothed(path: number[], wall: number[], W: number, H: number, half: number, rises: boolean): Point[] {
  let p: Point[] = path.map((i) => [(i % W) + 0.5, Math.floor(i / W) + 0.5, Math.min(half, wall[i] * 0.42)]);
  for (let n = 0; n < 6; n++) p = p.map((q, i) => (i && i < p.length - 1 ? [0, 1, 2].map((k) => (p[i - 1][k] + 2 * q[k] + p[i + 1][k]) / 4) as Point : q));
  const at: Point[] = [];
  for (let i = 0; i + 1 < p.length; i++) for (const t of [0, 0.5]) at.push([0, 1, 2].map((k) => p[i][k] + (p[i + 1][k] - p[i][k]) * t) as Point);
  at.push(p[p.length - 1]);
  // Out over the map's edge where it comes to it, thinner and thinner where it rises.
  const edge = ([x, z]: Point) => Math.min(x, z, W - x, H - z) < 1.6;
  const ends = [edge(at[0]), edge(at[at.length - 1])];
  return at.map(([x, z, h], i) => {
    const near = Math.min(ends[0] ? 99 : i, rises && !ends[1] ? at.length - 1 - i : 99) / 2;
    // (pools here, narrows there)
    return [x, z, h * (1 + 0.3 * Math.sin(i * 0.31 + x * 0.2) * Math.sin(i * 0.13 + 1)) * Math.min(1, near / 4) ** 0.6];
  });
}

/** How many tiles the pictures cover: the bed's along and across, for a stream of its own half width (tools/biomes/ruisseau.py). */
const BED = [16, 4, 0.78];
/** Towards the sun, along the ground (camera.ts SUN_OFFSET). */
const SUN = [-0.88, -0.48];

let pictures: [bed: Texture, matter: Texture] | undefined;
const streamPictures = () => (pictures ??= [picture('etrange-ruisseau-lit', false, 1, 'webp'), picture('etrange-ruisseau', true, 1, 'webp')]);

/** A ribbon laid along `line` on the ground, as wide on each side as `reach` says; `more`: its own numbers at each point. */
function ribbon(lines: Point[][], [x0, z0, x1, z1]: number[], ground: (x: number, z: number) => number, lift: number, across: number[], reach: (half: number) => number, more: (along: number, v: number, way: [number, number], half: number, reach: number) => number[]): BufferGeometry | null {
  const [pos, extra, index]: number[][] = [[], [], []];
  for (const line of lines) {
    let along = 0;
    let before = -1;
    line.forEach(([x, z, half], i) => {
      const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const way: [number, number] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      if (i) along += Math.hypot(x - line[i - 1][0], z - line[i - 1][1]);
      const k = reach(half);
      const here = pos.length / 3;
      for (const v of across) {
        const [px, pz] = [x - way[1] * v * k, z + way[0] * v * k];
        pos.push(px, -LEVEL_HEIGHT + ground(px, pz) + lift, pz);
        extra.push(...more(along, v, way, half, k));
      }
      if (before >= 0 && x >= x0 && x < x1 && z >= z0 && z < z1) for (let c = 0; c < across.length - 1; c++) index.push(before + c, before + c + 1, here + c, before + c + 1, here + c + 1, here + c);
      before = here;
    });
  }
  if (!index.length) return null;
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('lie', new Float32BufferAttribute(extra, 4));
  g.setIndex(index);
  return g;
}

/** What is painted over the low land: seen, never clicked. */
function painted(g: BufferGeometry, key: string, over: number, head: string, body: string): Mesh {
  const mat = new MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -over, polygonOffsetUnits: -4 * over });
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (shader) => {
    const [bed, matter] = streamPictures();
    Object.assign(shader.uniforms, { bedMap: { value: bed }, matterMap: { value: matter }, lavaTime });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 lie;\nvarying vec4 vLie;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLie = lie;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vLie;\nuniform sampler2D bedMap;\nuniform sampler2D matterMap;\nuniform float lavaTime;\n${head}`).replace('#include <map_fragment>', body);
  };
  const m = new Mesh(g, mat);
  m.renderOrder = over; // the streams over the faults running into them
  m.userData.noPick = true;
  m.raycast = () => {};
  return m;
}

/** The streams over the tiles of `area`, laid on the ground whose height is `ground` (its middle, without the level). */
export function streamMesh(map: GameMap, area: number[], ground: (x: number, z: number) => number): Mesh | null {
  // Where it lies in the bed's picture, and a small step towards the sun there.
  const g = ribbon(streams(map), area, ground, 0.02, [-1, -0.5, 0, 0.5, 1], (half) => (half / BED[2]) * (BED[1] / 2), (along, v, [tx, tz], _, k) => [along / BED[0], v / 2 + 0.5, (SUN[0] * tx + SUN[1] * tz) / BED[0], (SUN[1] * tx - SUN[0] * tz) / Math.max(0.2, 2 * k)]);
  return g && painted(g, 'strange-stream', 3, '', `
    vec3 bed = texture2D(bedMap, vLie.xy).rgb;
    // The matter creeps along, one sheet of it over another.
    vec2 m = vLie.xy * vec2(4.0, 2.0);
    vec3 matter = max(texture2D(matterMap, m - vec2(lavaTime * 0.035, 0.0)).rgb, texture2D(matterMap, m * vec2(0.7, 1.0) + vec2(0.37 - lavaTime * 0.018, 0.4)).rgb * 0.7);
    float d = (bed.r - 0.5) * 1.2;
    float run = smoothstep(-0.015, 0.02, d);
    // The rock its bed is cut in: pale on the sides turned to the sun, dark on the others and down by the matter, whose light licks it.
    float sun = bed.b - texture2D(bedMap, vLie.xy + vLie.zw * 0.07).b;
    vec3 rock = vec3(0.043, 0.045, 0.092) * (0.16 + 1.0 * bed.b) * clamp(1.0 + sun * 5.5, 0.12, 3.2);
    rock += vec3(0.02, 0.42, 0.52) * (exp(min(0.0, d) / 0.045) * 0.5 + exp(min(0.0, d) / 0.13) * 0.05);
    matter *= 0.55 + 0.45 * smoothstep(0.0, 0.12, d); // deep between its banks
    diffuseColor = vec4(mix(rock, matter, run), max(run, bed.g));`);
}

const faultsOf = new WeakMap<GameMap, Point[][]>();
/** Half the width of a fault at its widest. */
const FAULT = 0.15;

/** The glowing faults in the low land: each one line from end to end, kinked as rock breaks, wide in places, thinning out to a point. */
export function faults(map: GameMap): Point[][] {
  let known = faultsOf.get(map);
  if (known) return known;
  faultsOf.set(map, (known = []));
  const { width: W, height: H } = map;
  // (With room to each side: clear of the cliffs' feet, and none hanging over a chasm with no floor.)
  const low = (x: number, z: number) => [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]].every(([a, b]) => { const [i, j] = [Math.floor(x + a), Math.floor(z + b)]; return i >= 0 && j >= 0 && i < W && j < H && map.level[j * W + i] < 0; });
  let seed = 1;
  const rand = () => { seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x297a2d39) >>> 0; return seed / 2 ** 32; };
  const taken = new Map<number, number>(); // by half tile, whose fault
  const cell = (x: number, z: number) => Math.floor(z * 2) * W * 2 + Math.floor(x * 2);
  const grow = (x: number, z: number, turn: number, length: number, half: number, depth: number) => {
    const me = known!.length;
    const line: [number, number][] = [[x, z]];
    known!.push([]);
    const branches: [number, number, number][] = [];
    let [dir, side] = [turn, rand() < 0.5 ? 1 : -1];
    let l = 0;
    while (l < length) {
      const step = 0.25 + rand() * 0.6;
      // It zigzags about its own way, now and then turning off for good.
      const way = dir + side * rand() * 0.6;
      side = -side;
      if (rand() < 0.12) dir += (rand() - 0.5) * 1.4;
      [x, z] = [x + Math.cos(way) * step, z + Math.sin(way) * step];
      const met = taken.get(cell(x, z));
      if (!low(x, z) || outOfStream(map, x, z) < 0.1 || (met !== undefined && met !== me)) break;
      taken.set(cell(x, z), me);
      line.push([x, z]);
      l += step;
      if (depth && rand() < 0.2) branches.push([x, z, dir + side * (0.7 + rand() * 0.6)]);
    }
    if (l < 2.2) return; // (a stub)
    half *= Math.min(1, 0.35 + l / 7);
    // Its kinks worn, with points enough between them for its width to change little by little: widest a third of the way, a point at the end (at both, on the open rock).
    let many = line;
    for (let k = 0; k < 2; k++) many = [many[0], ...many.slice(1).flatMap(([c, d], i) => [0.28, 0.72].map((t): [number, number] => [many[i][0] + (c - many[i][0]) * t, many[i][1] + (d - many[i][1]) * t])), many[many.length - 1]];
    known![me] = many.map(([a, b], i) => {
      const t = i / (many.length - 1);
      const open = depth === 1 ? Math.min(1, t / 0.3) : 1;
      return [a, b, half * open ** 0.8 * (1 - t) ** 0.7 * (0.85 + 0.4 * Math.sin(i * 0.33 + me) * Math.sin(i * 0.14 + me * 2))];
    });
    for (const [a, b, d] of branches) grow(a, b, d, length * (0.3 + rand() * 0.3), half * 0.65, depth - 1);
  };
  for (let z = 1; z < H; z += 2.5)
    for (let x = 1; x < W; x += 2.5) {
      const [a, b] = [x + rand() * 2.5, z + rand() * 2.5];
      if (rand() < 0.75 && low(a, b) && outOfStream(map, a, b) > 0.5 && !taken.has(cell(a, b))) grow(a, b, rand() * Math.PI * 2, 5 + rand() * 9, FAULT * (0.55 + rand() * 0.45), 1);
    }
  return (known = known.filter((l) => l.length)), faultsOf.set(map, known), known;
}

/** The faults over the tiles of `area`, laid as the streams are. */
export function faultMesh(map: GameMap, area: number[], ground: (x: number, z: number) => number): Mesh | null {
  const HALO = 0.5;
  const g = ribbon(faults(map), area, ground, 0.012, [-1, -0.4, 0, 0.4, 1], (half) => half + HALO, (along, v, _, half, k) => [along, v * k, half, 0]);
  return g && painted(g, 'strange-fault', 1, '', `
    // Its sides crumbled: read from the matter's picture.
    float crumb = texture2D(matterMap, vLie.xy * vec2(0.9, 1.7)).g - 0.3 + 0.6 * (texture2D(matterMap, vLie.xy * vec2(2.3, 3.1) + 0.37).g - 0.3);
    float d = abs(vLie.y + (texture2D(matterMap, vec2(vLie.x * 0.31, 0.6)).g - 0.3) * 0.12) + crumb * 0.13 * smoothstep(0.0, 0.12, vLie.z);
    float w = vLie.z;
    float there = smoothstep(0.0, 0.02, w);
    // A dark cut with a broken lip, the matter low in it: deep blue against its sides, pale along its middle.
    float cut = smoothstep(w + 0.1, w + 0.03, d) * there;
    float heart = smoothstep(w, w * 0.4, d) * there;
    float mid = smoothstep(w * 0.75, 0.0, d);
    vec3 light = mix(vec3(0.0, 0.13, 0.22), vec3(0.012, 0.4, 0.46), mid * smoothstep(0.01, 0.07, w)) + vec3(0.08, 0.2, 0.18) * mid * mid * smoothstep(0.07, 0.15, w);
    float halo = exp(-max(0.0, d - w) / 0.13) * smoothstep(${HALO.toFixed(2)}, 0.2, abs(vLie.y) - w) * smoothstep(0.0, 0.1, w) * 0.42 * (1.0 - cut);
    diffuseColor.a = max(cut * 0.92, halo);
    diffuseColor.rgb = mix(mix(vec3(0.004, 0.2, 0.27), vec3(0.008, 0.008, 0.03), cut), light, heart);`);
}
