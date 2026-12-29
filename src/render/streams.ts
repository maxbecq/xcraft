import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, type Texture } from 'three';
import { type GameMap, LEVEL_HEIGHT } from '../map';
import { PITCH, YAW } from '../camera';
import { bareRock, lavaTime, noFloor, STRANGE_ROCK } from '../terrain';
import { picture } from './textures';

/**
 * The streams of a strange matter at the bottom of the strange world's chasms (terrain.ts landed; the user, 25/12: « voire des
 * ruisseaux de matière spéciale »): one along the middle of each, others running into it. For the eye only, no one walks there.
 */

/** A point of a stream: where it is and half its width, in tiles, 0 where it rises. */
export type Point = [x: number, z: number, half: number];

const streamsOf = new WeakMap<GameMap, Point[][]>();

/** Half the width of the stream along a chasm, and of those running into it. */
const MAIN = 0.8;
const SIDE = 0.5;
/** A corner of the chasm this far from any stream (tiles walked) has one of its own. */
const FAR = 15;

/** A map drawn with its border round it (terrain.ts withBorder, `inner`) keeps the map's own streams and faults, in the border's numbers, and has none of its own: traced over the two, they ran elsewhere in the map. */
const inner = (map: GameMap, of: (m: GameMap) => Point[][]): Point[][] | null => {
  const o = (map as { inner?: { of: GameMap; by: number } }).inner;
  return o ? of(o.of).map((s) => s.map(([x, z, half]): Point => [x + o.by, z + o.by, half])) : null;
};

/** The streams of a map as drawn (landed): worked out once per map. */
export function streams(map: GameMap): Point[][] {
  let known = streamsOf.get(map);
  if (!known) streamsOf.set(map, (known = inner(map, streams) ?? trace(map)));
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
    return [x, z, h * (1.05 + 0.42 * Math.sin(i * 0.31 + x * 0.2) * Math.sin(i * 0.13 + 1)) * Math.min(1, near / 4) ** 0.6];
  });
}

/** How many tiles the pictures cover: the bed's along and across, for a stream of its own half width (tools/biomes/ruisseau.py). */
export const BED = [16, 4, 0.78];
/** How deep the matter lies under the ground, in tiles, drawn as looked into from the game's one angle (camera.ts). */
const DEEP = 0.3;
/** Towards the sun along the ground (main.ts SUN_OFFSET), and what a look goes on over the ground for each tile down. */
const SUN = [-0.88, -0.48];
const LOOK = [-Math.sin(YAW) / Math.tan(PITCH), -Math.cos(YAW) / Math.tan(PITCH)];

let pictures: [bed: Texture, matter: Texture] | undefined;
const streamPictures = () => (pictures ??= [picture('etrange-ruisseau-lit', false, 1, 'webp'), picture('etrange-ruisseau', false)]);

/** Ribbons laid along `lines` on the ground, as wide on each side as `reach` says. At each point: how far along and across it lies (tiles), which way the line goes, half its width and the ribbon's. */
export function ribbon(lines: Point[][], [x0, z0, x1, z1]: number[], ground: (x: number, z: number) => number, lift: number, across: number[], reach: (half: number) => number, whirling: boolean | number = false): BufferGeometry | null {
  const [pos, lie, wide, whirl, index]: number[][] = [[], [], [], [], []];
  for (const line of lines) {
    const turning = whirling ? whirls(line, whirling === true ? undefined : whirling) : [];
    let along = 0;
    let before = -1;
    line.forEach(([x, z, half], i) => {
      const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [tx, tz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      if (i) along += Math.hypot(x - line[i - 1][0], z - line[i - 1][1]);
      const k = reach(half);
      const here = pos.length / 3;
      const near = turning.reduce((p, w) => (Math.abs(w[0] - along) < Math.abs(p[0] - along) ? w : p), turning[0] ?? [0, 0, 0, 1]);
      for (const v of across) {
        const [px, pz] = [x - tz * v * k, z + tx * v * k];
        pos.push(px, -LEVEL_HEIGHT + ground(px, pz) + lift, pz);
        lie.push(along, v * k, tx, tz);
        wide.push(half, k);
        whirl.push(near[0], near[1], Math.abs(near[0] - along) < near[2] + 1 ? near[2] : 0, near[3]);
      }
      if (before >= 0 && x >= x0 && x < x1 && z >= z0 && z < z1) for (let c = 0; c < across.length - 1; c++) index.push(before + c, before + c + 1, here + c, before + c + 1, here + c + 1, here + c);
      before = here;
    });
  }
  if (!index.length) return null;
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('lie', new Float32BufferAttribute(lie, 4));
  g.setAttribute('wide', new Float32BufferAttribute(wide, 2));
  if (whirling) g.setAttribute('whirl', new Float32BufferAttribute(whirl, 4));
  g.setIndex(index);
  return g;
}

/** What is cut in the low land: seen, never clicked. */
export function carved(g: BufferGeometry, key: string, over: number, body: string): Mesh {
  const mat = new MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -over, polygonOffsetUnits: -4 * over });
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (shader) => {
    const [bed, matter] = streamPictures();
    Object.assign(shader.uniforms, { bedMap: { value: bed }, matterMap: { value: matter }, bareMap: { value: bareRock() }, lavaTime });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 lie;\nattribute vec2 wide;\nattribute vec4 whirl;\nattribute float bare;\nattribute float spill;\nvarying float vBare;\nvarying float vSpill;\nvarying vec4 vWhirl;\nvarying vec4 vLie;\nvarying vec2 vWide;\nvarying vec2 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLie = lie; vWide = wide; vWhirl = whirl; vBare = bare; vSpill = spill; vAt = position.xz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vLie;
      varying vec2 vWide;
      varying vec4 vWhirl;
      varying float vBare;
      varying float vSpill;
      varying vec2 vAt;
      uniform sampler2D bedMap;
      uniform sampler2D matterMap;
      uniform float lavaTime;
      ${STRANGE_ROCK}
      const vec2 LOOK = vec2(${LOOK.map((v) => v.toFixed(4)).join(', ')}), SUN = vec2(${SUN.join(', ')});
      // A way over the ground as one along the line and across it.
      vec2 turned(vec2 w) { vec2 t = normalize(vLie.zw); return vec2(dot(w, t), dot(w, vec2(-t.y, t.x))); }`).replace('#include <map_fragment>', body);
  };
  const m = new Mesh(g, mat);
  m.renderOrder = over; // the streams over the faults running into them
  m.userData.noPick = true;
  m.raycast = () => {};
  return m;
}

/** The slow whirls of a stream, few, where it widens and in the crook of its bends: how far along it and to its side each turns, how far it reaches (tiles), and which way round. None where half its width is under `least`. */
type Whirl = [along: number, side: number, reach: number, spin: number];
export function whirls(line: Point[], least = 0.5): Whirl[] {
  let along = 0;
  const seats = line.map(([x, z, half], i): [score: number, whirl: Whirl] => {
    if (i) along += Math.hypot(x - line[i - 1][0], z - line[i - 1][1]);
    const [a, b] = [line[Math.max(0, i - 4)], line[Math.min(line.length - 1, i + 4)]];
    const bend = Math.atan2((x - a[0]) * (b[1] - z) - (z - a[1]) * (b[0] - x), (x - a[0]) * (b[0] - x) + (z - a[1]) * (b[1] - z));
    const side = bend < 0 ? -1 : 1;
    return [half < least ? 0 : half + Math.abs(bend) * 0.5, [along, side * half * 0.22, half * 1.3, side]];
  });
  const kept: Whirl[] = [];
  for (const [score, w] of seats.sort((a, b) => b[0] - a[0])) if (score && kept.length < Math.ceil(along / 7) && kept.every((k) => Math.abs(k[0] - w[0]) > 4 + Math.abs(Math.sin(w[0] * 3)) * 2)) kept.push(w);
  return kept;
}

/** What runs in the streams, `d` tiles in from its edge (the user, 25/12: the heavy one, « avec quelques tourbillons lents »): a matter that skins over, dark rafts drifting on it, torn apart where it runs, its light in the rents. */
export const MATTER_FLOW = `vec2 e = normalize(turned(SUN)) * vec2(0.125, 0.25) * 0.05;
    // A whirl: it holds the skin back and winds it up, quicker towards its eye, all of it slack at its rim.
    vec2 q = vec2(hit.x * ${BED[0].toFixed(1)} - vWhirl.x, (hit.y - 0.5) * 2.0 * vWide.y - vWhirl.y);
    float far = length(q) / max(vWhirl.z, 0.01), hold = 1.0 - smoothstep(0.15, 1.0, far);
    // 0.3 tile a second, more in the middle and less along the banks: the rafts are drawn out so over 6 seconds, each time
    // while the same ones, 3 seconds off, take over unseen.
    float drag = 0.09 - 0.26 * smoothstep(0.15, 1.05, abs(hit.y - 0.5) * ${(2 * BED[1] / 2 / BED[2]).toFixed(2)});
    vec2 turn = fract(lavaTime / 6.0 + vec2(0.0, 0.5)), since = (turn - 0.5) * 6.0;
    vec2 wind = -vWhirl.w * 0.75 * hold * hold * since, c = cos(wind), n = sin(wind);
    vec2 back = drag * (1.0 - hold) * since - 0.3 * hold * since;
    vec2 pa = vec2(c.x * q.x - n.x * q.y, n.x * q.x + c.x * q.y) - q, pb = vec2(c.y * q.x - n.y * q.y, n.y * q.x + c.y * q.y) - q;
    vec2 m = hit * vec2(2.0, 1.0) - vec2(lavaTime * 0.0375, 0.0);
    m += (texture2D(matterMap, hit * vec2(1.0, 0.5) - vec2(lavaTime * 0.008, 0.0)).rg - 0.5) * vec2(0.02, 0.05);
    vec2 ma = m + vec2(pa.x - back.x, pa.y * 2.0) * 0.125, mb = m + vec2(pb.x - back.y, pb.y * 2.0) * 0.125;
    float over_ = abs(turn.x - 0.5) * 2.0;
    vec3 a = mix(texture2D(matterMap, ma).rgb, texture2D(matterMap, mb).rgb, over_);
    float lean2 = a.b - mix(texture2D(matterMap, ma + e).b, texture2D(matterMap, mb + e).b, over_);
    // Where it is pulled the skin tears, and sets again further on; in a whirl, along an arm or two wound in to its eye.
    float pull = texture2D(matterMap, hit * vec2(1.7, 0.6) + vec2(lavaTime * 0.022, lavaTime * 0.011)).g;
    float skin = a.b * mix(1.3, 0.80, smoothstep(0.35, 0.85, pull));
    float arms = 1.0 + step(0.5, fract(vWhirl.x * 0.37));
    float arm = cos(arms * atan(q.y, q.x) * vWhirl.w + 5.5 * log(far + 0.12) - lavaTime * 0.42 * arms + (a.g + a.r - 1.0) * 1.9);
    float wound = hold * smoothstep(0.02, 0.16, far) * (0.75 + 0.25 * sin(lavaTime * 0.13 + vWhirl.x));
    skin = mix(skin, a.b * mix(1.25, 0.25, smoothstep(0.1, 0.8, arm)), min(1.0, wound * 1.6));
    skin *= smoothstep(-0.02, 0.10, d) * mix(1.0, 0.3, (1.0 - smoothstep(0.04, 0.16, far)) * step(0.01, vWhirl.z));
    float open_ = smoothstep(0.29, 0.20, skin);`;
/** Its colours, on the strange world. */
const MATTER = `${MATTER_FLOW}
    vec3 matter = vec3(0.016, 0.034, 0.085) * (0.5 + a.r * 0.9) * clamp(1.0 + lean2 * 3.6, 0.25, 3.5);
    matter += vec3(0.0, 0.10, 0.16) * smoothstep(0.62, 0.3, skin);
    vec3 deep = mix(vec3(0.0, 0.10, 0.30), vec3(0.02, 0.50, 0.62), smoothstep(0.25, 0.75, a.g * 0.6 + a.r * 0.45));
    matter = mix(matter, deep * (0.45 + 1.1 * smoothstep(0.45, 0.85, a.r)) + vec3(0.2, 0.4, 0.38) * smoothstep(0.75, 0.97, a.r), open_);`;

/** A bed cut in the ground, looked down into: `matter` colours what runs in it (vec3 matter), `walls` its sides (vec3 rock). `bare`: where a ribbon's own `bare` is 1 the matter alone, all over it, no bed looked into nor side drawn (the land has a bed and cliffs of its own there, which hide the rest of it). */
export const looked = (matter: string, walls: string, bare = false): string => `
    vec2 size = vec2(1.0 / ${BED[0].toFixed(1)}, 0.5 / max(vWide.y, 0.2));
    vec2 at = vLie.xy * size + vec2(0.0, 0.5);
    // Down into the bed along the look, until it meets the rock or the matter.
    vec2 look = LOOK * ${DEEP.toFixed(2)}${bare ? ' * (1.0 - vBare)' : ''}, go = turned(look) * size;
    float down = 1.0, was = 1.0, tall = 1.0, last = 1.0;
    for (int i = 0; i < 8; i++) {
      tall = texture2D(bedMap, at + go * (1.0 - down)).b;
      if (tall >= down - 0.01) break;
      was = down; last = tall;
      down -= 0.125;
    }
    down = max(down, 0.0);
    if (tall > down) down = mix(was, down, clamp((was - last) / max(0.001, was - last + tall - down), 0.0, 1.0));
    vec2 hit = at + go * (1.0 - down), sun = turned(SUN) * size;
    vec3 bed = texture2D(bedMap, hit).rgb;
    float d = (bed.r - 0.5) * 1.2;
    float run = smoothstep(-0.02, 0.02, d) * smoothstep(0.2, 0.05, down);
${bare ? '    d = mix(d, 0.5, vBare); run = mix(run, 1.0, vBare); down *= 1.0 - vBare;\n' : ''}    float shade = max(smoothstep(0.3, 0.6, texture2D(bedMap, hit + sun * 0.08).b), smoothstep(0.75, 1.0, texture2D(bedMap, hit + sun * 0.17).b));
    ${matter}
    matter *= mix(1.0, ${matter === MATTER ? '0.5' : '0.8'}, shade${bare ? ' * (1.0 - vBare)' : ''});
    ${walls}
    diffuseColor = vec4(mix(rock, matter, run), smoothstep(0.99, 0.9, down));`;

/** The streams over the tiles of `area`, laid on the ground whose height is `ground` (its middle, without the level). */
export function streamMesh(map: GameMap, area: number[], ground: (x: number, z: number) => number): Mesh | null {
  const g = ribbon(streams(map), area, ground, 0.02, [-1, -0.5, 0, 0.5, 1], (half) => (half / BED[2]) * (BED[1] / 2), true);
  return g && carved(g, 'strange-stream', 3, looked(MATTER, `
    // Its walls: the ground's own rock, lit from the sun's side above, by the matter from below.
    vec4 bare = bareRock(vAt + look * (1.0 - down));
    float lean = tall - texture2D(bedMap, hit + sun * 0.06).b;
    vec3 stone = bareColour(bare.z) * vec3(0.62, 0.82, 1.12);
    vec3 rock = stone * (0.08 + 0.27 * down * down) * clamp(1.0 + lean * 1.6, 0.35, 2.0);
    rock += stone * vec3(0.05, 1.9, 2.4) * (0.75 + bed.g * 0.5) * exp(-down / 0.3);`));
}

const faultsOf = new WeakMap<GameMap, Point[][]>();
/** Half the width of a fault at its widest. */
const FAULT = 0.15;

/** The glowing faults in the low land: each one line from end to end, kinked as rock breaks, wide in places, thinning out to a point. */
export function faults(map: GameMap): Point[][] {
  let known = faultsOf.get(map);
  if (known) return known;
  const mine = inner(map, faults);
  if (mine) return faultsOf.set(map, mine), mine;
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
  const g = ribbon(faults(map), area, ground, 0.012, [-1, -0.4, 0, 0.4, 1], (half) => half + 0.22);
  return g && carved(g, 'strange-fault', 1, `
    // It breaks along the rock's own ledges and hollows, never two smooth sides.
    vec4 bare = bareRock(vAt);
    float grain = texture2D(bedMap, vAt * vec2(0.09, 0.36)).g - 0.5;
    float w = vWide.x * 1.3 + ((0.36 - bare.z) * 0.6 + grain * 0.16) * smoothstep(0.0, 0.05, vWide.x);
    float d = vLie.y, open = smoothstep(0.012, -0.012, abs(d) - w) * smoothstep(0.0, 0.015, vWide.x);
    // Looked down into: its far side shows, then the matter at its bottom.
    float deep = 0.01 + w * 0.35, slide = turned(LOOK).y * deep;
    float under = abs(d + slide), floor_ = exp(-pow(under / (w * (0.42 + grain * 0.5) + 0.004), 2.0));
    // The matter wells up here, lies far down there.
    float live = smoothstep(0.2, 0.65, texture2D(matterMap, vec2(vLie.x * 0.09 - lavaTime * 0.004, vAt.x * 0.02)).g) * 0.45;
    vec3 light = mix(vec3(0.0, 0.14, 0.24), vec3(0.12, 1.0, 1.05), live * floor_);
    vec3 side = bareColour(bare.z) * (0.04 + vec3(0.02, 1.7, 2.3) * (0.15 + 0.85 * live) * smoothstep(w * 1.7, 0.0, under));
    vec3 cut = mix(side, light * (0.5 + 0.5 * live), floor_);
    // Its lip, chipped: pale where it faces the sun, dark where it turns from it.
    float lip = smoothstep(w + 0.075, w + 0.01, abs(d)) * smoothstep(0.0, 0.04, vWide.x) * (1.0 - open);
    float turn = sign(d) * -turned(SUN).y;
    vec3 edge = bareColour(bare.z) * (0.42 + 0.4 * turn) + bareColour(bare.z) * vec3(0.02, 0.9, 1.2) * live;
    diffuseColor = vec4(mix(edge, cut, open), max(open, lip * 0.75));`);
}

const lightOf = new WeakMap<GameMap, Float32Array>();
/** How much of the streams' and the faults' light falls at a point of the low land and on what stands there, 0 to 1. */
export function lowLight(map: GameMap, x: number, z: number): number {
  const [W, H] = [map.width + 1, map.height + 1];
  let on = lightOf.get(map);
  if (!on) {
    lightOf.set(map, (on = new Float32Array(W * H)));
    const shine = (lines: Point[][], full: number, far: number, much: (half: number) => number) => {
      for (const line of lines) for (const [a, b, half] of line)
        for (let j = Math.max(0, Math.ceil(b - far * 3)); j <= Math.min(H - 1, b + far * 3); j++)
          for (let i = Math.max(0, Math.ceil(a - far * 3)); i <= Math.min(W - 1, a + far * 3); i++) on![j * W + i] = Math.max(on![j * W + i], full * much(half) * Math.exp(-((Math.max(0, Math.hypot(i - a, j - b) - half) / far) ** 1.5)));
    };
    shine(streams(map), 1, 1.3, (half) => Math.min(1, half / 0.5));
    shine(faults(map), 0.8, 0.7, (half) => Math.min(1, half / 0.1));
  }
  const [i, j] = [Math.min(W - 2, Math.max(0, Math.floor(x))), Math.min(H - 2, Math.max(0, Math.floor(z)))];
  const [u, v] = [Math.min(1, Math.max(0, x - i)), Math.min(1, Math.max(0, z - j))];
  return (on[j * W + i] * (1 - u) + on[j * W + i + 1] * u) * (1 - v) + (on[(j + 1) * W + i] * (1 - u) + on[(j + 1) * W + i + 1] * u) * v;
}
