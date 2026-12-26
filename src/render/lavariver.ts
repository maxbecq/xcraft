import type { Mesh } from 'three';
import { type GameMap, LEVEL_HEIGHT } from '../map';
import { BED, carved, looked, MATTER_FLOW, type Point, ribbon } from './streams';

/**
 * Le Col remastered's two rivers of lava (the user, 26/12: « la création de rivières de lave avec tourbillons lents, pour le niveau
 * N-1 »), a level down, just beyond the map's edges: no tile is dug, no one walks there. The strange world's streams' heavy matter
 * (streams.ts), in the volcano's colours. For the eye only.
 */
export const hasLavaRiver = (map: GameMap): boolean => map.id === 'le-col-remastered';

/** How far out a river's middle runs, how wide its bed's flat floor is on each side, and where the ground is whole again (tiles). */
const OUT = 2.9;
const FLOOR = 1.45;
const RIM = 2.45;
/** The land goes further out by a river, so its far bank shows before the dark. */
export const RIVER_LAND = 9;
export const RIVER_FADE = [5.2, 7.6] as const;

const linesOf = new WeakMap<GameMap, Point[][]>();
/** The rivers' ways, a point every half tile: along the north edge then down the east one, and the same turned half a turn. */
export function lavaRivers(map: GameMap): Point[][] {
  const known = linesOf.get(map);
  if (known) return known;
  const W = map.width, line: Point[] = [];
  if (hasLavaRiver(map)) {
    // From the foot of the start plateau's cliff, round the corner in a bend, to where the other side's middle level begins.
    const [from, to, bend] = [38, W - 60, OUT]; // (where the edge's ground is all on the lowest level; the bend turns about the map's corner)
    const way: [number, number][] = [];
    for (let x = from; x < W + OUT - bend; x += 0.5) way.push([x, -OUT]);
    for (let a = 0; a < Math.PI / 2; a += 0.5 / bend) way.push([W + OUT - bend + Math.sin(a) * bend, -OUT + bend - Math.cos(a) * bend]);
    for (let z = -OUT + bend; z <= to; z += 0.5) way.push([W + OUT, z]);
    way.forEach(([x, z], i) => {
      const sway = 0.12 + 0.32 * Math.sin(i * 0.17) + 0.2 * Math.sin(i * 0.071 + 2); // never so near that its bed bites the map's edge
      const corner = x > W + OUT - bend && z < -OUT + bend ? Math.SQRT1_2 : 0;
      const [nx, nz] = corner ? [corner, -corner] : z < 0 ? [0, -1] : [1, 0];
      const end = Math.min(1, Math.min(i, way.length - 1 - i) / 9) ** 0.6;
      line.push([x + nx * sway, z + nz * sway, (0.84 + 0.2 * Math.sin(i * 0.115 + 1) + 0.1 * Math.sin(i * 0.31)) * end]);
    });
  }
  const lines = line.length ? [line, line.map(([x, z, h]): Point => [W - x, map.height - z, h])] : [];
  linesOf.set(map, lines);
  return lines;
}

/** How deep the land beyond the edges is cut at a point by a river, 0 to 1 (a level), and how near its lava is, 0 to 1. */
export function lavaBed(map: GameMap, x: number, z: number): [deep: number, near: number] {
  let [d, half] = [Infinity, 0];
  for (const l of lavaRivers(map)) for (const [px, pz, h] of l) { const e = Math.hypot(px - x, pz - z); if (e < d) [d, half] = [e, h]; }
  if (d > RIM + 2) return [0, 0];
  const t = Math.min(1, Math.max(0, (RIM - d) / (RIM - FLOOR)));
  const whole = Math.min(1, half / 0.6); // shallower where it rises
  return [t * t * (3 - 2 * t) * whole, Math.exp(-((Math.max(0, d - half) / 1.1) ** 1.4)) * whole];
}

/** The lava itself, laid on the land whose height is `ground`. */
export function lavaMesh(map: GameMap, ground: (x: number, z: number) => number): Mesh | null {
  const across = Array.from({ length: 9 }, (_, i) => i / 4 - 1);
  const g = ribbon(lavaRivers(map), [-99, -99, 999, 999], (x, z) => ground(x, z) + LEVEL_HEIGHT, 0.05, across, (half) => (half / BED[2]) * (BED[1] / 2), true);
  return g && carved(g, 'lava-river', 3, looked(`
    ${MATTER_FLOW.replaceAll('lavaTime', '(lavaTime * 0.62)')}
    // The crust, near black and rough, reddening as it thins; under it the heart, orange to yellow, whitest where it wells up.
    vec3 matter = vec3(0.030, 0.021, 0.019) * (0.45 + a.r * 0.9) * clamp(1.0 + lean2 * 3.6, 0.25, 3.0);
    matter += vec3(0.30, 0.028, 0.0) * smoothstep(0.52, 0.26, skin);
    float heat = clamp(smoothstep(0.2, 0.8, a.g * 0.55 + a.r * 0.5) * 0.75 + smoothstep(0.24, 0.06, skin) * 0.35, 0.0, 1.0);
    vec3 deep = mix(vec3(0.62, 0.060, 0.002), vec3(1.0, 0.36, 0.030), heat) + vec3(0.0, 0.26, 0.14) * smoothstep(0.75, 1.0, heat);
    matter = mix(matter, deep, open_);`, `
    // Its walls: basalt, lit from the sun's side above, by the lava from below.
    vec4 bare = bareRock(vAt + look * (1.0 - down));
    float lean = tall - texture2D(bedMap, hit + sun * 0.06).b;
    vec3 stone = vec3(0.105, 0.095, 0.088) * max(0.12, 3.6 * bare.z - 0.1);
    vec3 rock = stone * (0.10 + 0.55 * down * down) * clamp(1.0 + lean * 1.6, 0.35, 2.0);
    rock += stone * vec3(6.5, 1.25, 0.10) * (0.7 + bed.g * 0.6) * exp(-down / 0.32);`));
}
