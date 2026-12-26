import type { Mesh } from 'three';
import { type GameMap, LEVEL_HEIGHT } from '../map';
import { BED, carved, looked, MATTER_FLOW, type Point, ribbon } from './streams';
import { fbm } from './textures';

const noise = (x: number, z: number, scale: number, seed: number) => fbm((x / scale) / 1024, (z / scale) / 1024, 3, 1024, seed);

/**
 * Le Col remastered's rivers of lava (the user, 26/12: « la création de rivières de lave avec tourbillons lents, pour le niveau
 * N-1 »), a level down, just beyond the map's edges: no tile is dug, no one walks there. The strange world's streams' heavy matter
 * (streams.ts), in the volcano's colours. For the eye only.
 */
export const hasLavaRiver = (map: GameMap): boolean => map.id === 'le-col-remastered';

/** From a river's side: how far its bed's flat floor goes on, and where the ground is whole again (tiles). */
const FLOOR = 0.3;
const RIM = 1.2;
/** The land goes further out by a river, so its far bank shows before the dark. */
export const RIVER_LAND = 10;
export const RIVER_FADE = [6.8, 9.2] as const;

/**
 * A river's way: how far along the map's edges, how far out of them, half its width (tiles). It winds from the map's edge to the dark
 * and back, narrow where it runs, wide in the pools where the great whirls turn (its near bank, a level high, hides some 1.3 of it). Never nearer the edge than its bed and banks.
 */
type Stage = [along: number, out: number, half: number];
/** Along the north edge from the start base (a pool by it), round the map's corner (`along` from the width on, four for the bend) and down the east one. */
const NORTH: Stage[] = [
  [7, 3.4, 1.05], [14, 4.4, 2.1], [20, 5.6, 1.15], [27, 2.8, 1.05], [34, 4.9, 1.4], [40, 5.4, 1.05], [46, 2.9, 1.05], [53, 4.6, 2.15], [60, 5.7, 1.05],
  [67, 2.8, 1.05], [74, 5.2, 1.4], [81, 4.6, 1.05], [88, 3, 1.1], [98, 4.4, 2.1], [107, 5.4, 1.05], [113, 2.8, 1.05], [120, 4.5, 2], [127, 5.6, 1.05], [133, 3, 1.05], [139, 4.4, 1.05],
];
/** Down the west edge past the natural base, a pool by each base. */
const WEST: Stage[] = [[7, 3.4, 1.05], [14, 4.4, 2.1], [21, 5.6, 1.1], [28, 2.8, 1.05], [35, 5.4, 1.2], [43, 4.5, 2.1], [50, 5.5, 1.05], [57, 3.2, 1.05]];
const BEND = 4;

const linesOf = new WeakMap<GameMap, Point[][]>();
/** The rivers' ways, a point every half tile, each followed by the same turned half a turn. */
export function lavaRivers(map: GameMap): Point[][] {
  const known = linesOf.get(map);
  if (known) return known;
  const W = map.width, lines: Point[][] = [];
  if (hasLavaRiver(map))
    for (const stages of [NORTH, WEST]) {
      const line: Point[] = [], [from, to] = [stages[0][0], stages[stages.length - 1][0]];
      for (let p = from, k = 0; p <= to; p += 0.5) {
        while (k < stages.length - 2 && p > stages[k + 1][0]) k++;
        const [a, b] = [stages[k], stages[k + 1]], t = (p - a[0]) / (b[0] - a[0]), e = t * t * (3 - 2 * t);
        const out = a[1] + (b[1] - a[1]) * e, half = a[2] + (b[2] - a[2]) * e;
        const end = Math.sqrt(1 - (1 - Math.min(1, (Math.min(p - from, to - p) * 2) / 12)) ** 2); // rounded, never a point
        const turn = (Math.min(1, Math.max(0, (p - W) / BEND)) * Math.PI) / 2;
        const [x, z] = stages === WEST ? [-out, p] : [Math.min(p, W) + Math.sin(turn) * out, Math.max(0, p - W - BEND) - Math.cos(turn) * out];
        line.push([x, z, half * end]);
      }
      lines.push(line, line.map(([x, z, h]): Point => [W - x, map.height - z, h]));
    }
  linesOf.set(map, lines);
  return lines;
}

/** How deep the land beyond the edges is cut at a point by a river, 0 to 1 (a level), and how near its lava is, 0 to 1. */
export function lavaBed(map: GameMap, x: number, z: number): [deep: number, near: number] {
  let [d, half] = [Infinity, 0];
  for (const l of lavaRivers(map)) for (const [px, pz, h] of l) { const e = Math.hypot(px - x, pz - z) - h; if (e < d) [d, half] = [e, h]; }
  if (d > RIM) return [0, 0];
  const whole = Math.min(1, half / 0.8); // shallower and narrower where it rises
  // Its banks jut out and draw back as broken rock does, only ever inwards: the map's edge stays whole.
  const jut = noise(x, z, 1.7, 91) * 0.75 + noise(x, z, 0.9, 92) * 0.12;
  const t = Math.min(1, Math.max(0, (RIM - (d + jut * Math.max(0, d / RIM) ** 2) / (0.35 + 0.65 * whole)) / (RIM - FLOOR)));
  return [t * t * (3 - 2 * t) * whole, Math.exp(-((Math.max(0, d) / 0.45) ** 2)) * whole * (0.6 + 0.8 * noise(x, z, 1.3, 93))];
}

/** The lava itself, laid on the land whose height is `ground`. */
export function lavaMesh(map: GameMap, ground: (x: number, z: number) => number): Mesh | null {
  const across = Array.from({ length: 9 }, (_, i) => i / 4 - 1);
  const g = ribbon(lavaRivers(map), [-99, -99, 999, 999], (x, z) => ground(x, z) + LEVEL_HEIGHT, 0.05, across, (half) => (half / BED[2]) * (BED[1] / 2), true);
  return g && carved(g, 'lava-river', 3, looked(`
    ${MATTER_FLOW.replaceAll('lavaTime', '(lavaTime * 0.62)')}
    // Its heart shows seldom, and wide: the crust holds over long stretches, then gives way over a whole one.
    float gives = texture2D(matterMap, hit * vec2(0.55, 0.2) + vec2(0.31 - lavaTime * 0.004, 0.17)).g;
    open_ = smoothstep(0.30, 0.20, skin + mix(0.20, -0.14, smoothstep(0.46, 0.68, gives)) * (1.0 - 0.8 * hold));
    // The crust, near black and rough, reddening as it thins; under it the heart, orange to yellow, whitest where it wells up.
    vec3 matter = vec3(0.030, 0.021, 0.019) * (0.45 + a.r * 0.9) * clamp(1.0 + lean2 * 3.6, 0.25, 3.0);
    matter += vec3(0.30, 0.028, 0.0) * smoothstep(0.52, 0.26, skin);
    float heat = clamp(smoothstep(0.35, 0.9, a.g * 0.55 + a.r * 0.5) * 0.55 + smoothstep(0.22, 0.04, skin) * 0.32, 0.0, 1.0);
    vec3 deep = mix(vec3(0.66, 0.055, 0.001), vec3(1.0, 0.31, 0.020), heat) + vec3(0.0, 0.18, 0.05) * smoothstep(0.72, 0.95, heat);
    matter = mix(matter, deep, open_);`, `
    // Its walls: basalt, lit from the sun's side above, by the lava from below.
    vec4 bare = bareRock(vAt + look * (1.0 - down));
    float lean = tall - texture2D(bedMap, hit + sun * 0.06).b;
    vec3 stone = vec3(0.105, 0.095, 0.088) * max(0.12, 3.6 * bare.z - 0.1);
    vec3 rock = stone * (0.10 + 0.55 * down * down) * clamp(1.0 + lean * 1.6, 0.35, 2.0);
    rock += stone * vec3(5.0, 0.9, 0.06) * (0.5 + bed.g * 0.5) * smoothstep(0.3, 0.7, texture2D(matterMap, hit * vec2(1.3, 0.1) + 0.4).g) * exp(-down / 0.2);`));
}
