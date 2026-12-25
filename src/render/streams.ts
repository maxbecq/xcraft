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

let pictures: [bed: Texture, matter: Texture] | undefined;

/** The streams over the tiles of `area`, laid on the ground whose height is `ground` (its middle, without the level). */
export function streamMesh(map: GameMap, [x0, z0, x1, z1]: number[], ground: (x: number, z: number) => number): Mesh | null {
  const [pos, uv, index]: number[][] = [[], [], []];
  const ACROSS = [-1, -0.5, 0, 0.5, 1];
  for (const line of streams(map)) {
    let along = 0;
    let before = -1;
    line.forEach(([x, z, half], i) => {
      const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [nx, nz] = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
      if (i) along += Math.hypot(x - line[i - 1][0], z - line[i - 1][1]);
      const k = (half / BED[2]) * (BED[1] / 2);
      const here = pos.length / 3;
      for (const v of ACROSS) {
        const [px, pz] = [x + nx * v * k, z + nz * v * k];
        pos.push(px, -LEVEL_HEIGHT + ground(px, pz) + 0.02, pz);
        uv.push(along / BED[0], v / 2 + 0.5);
      }
      if (before >= 0 && x >= x0 && x < x1 && z >= z0 && z < z1) for (let c = 0; c < ACROSS.length - 1; c++) index.push(before + c, before + c + 1, here + c, before + c + 1, here + c + 1, here + c);
      before = here;
    });
  }
  if (!index.length) return null;
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  pictures ??= [picture('etrange-ruisseau-lit', false, 1, 'webp'), picture('etrange-ruisseau', true, 1, 'webp')];
  const [bed, matter] = pictures;
  const mat = new MeshBasicMaterial({ map: bed, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 });
  mat.customProgramCacheKey = () => 'strange-stream';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.matterMap = { value: matter };
    shader.uniforms.lavaTime = lavaTime;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D matterMap;\nuniform float lavaTime;')
      .replace('#include <map_fragment>', `vec3 lie = texture2D(map, vMapUv).rgb;
        // The matter creeps along, one sheet of it over another.
        vec2 m = vMapUv * vec2(4.0, 2.0);
        vec3 matter = max(texture2D(matterMap, m - vec2(lavaTime * 0.035, 0.0)).rgb, texture2D(matterMap, m * vec2(0.7, 1.0) + vec2(0.37 - lavaTime * 0.018, 0.4)).rgb * 0.7);
        vec3 light = vec3(0.02, 0.42, 0.52);
        float bank = lie.g * 0.92, glow = lie.b * 0.5;
        // Its light painted on the dark bank: what covers, then what shines on it.
        diffuseColor.a = max(lie.r, 1.0 - (1.0 - bank) * (1.0 - glow));
        diffuseColor.rgb = mix((vec3(0.006, 0.005, 0.014) * bank * (1.0 - glow) + light * glow) / max(diffuseColor.a, 0.001), matter, lie.r);`);
  };
  const m = new Mesh(g, mat);
  m.userData.noPick = true;
  m.raycast = () => {};
  return m;
}
