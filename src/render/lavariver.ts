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

/** How far out a river's middle runs, how wide its bed's flat floor is on each side, and where the ground is whole again (tiles). */
const OUT = 2.9;
const FLOOR = 1.45;
const RIM = 2.45;
/** The land goes further out by a river, so its far bank shows before the dark. */
export const RIVER_LAND = 9;
export const RIVER_FADE = [5.2, 7.6] as const;

const linesOf = new WeakMap<GameMap, Point[][]>();
/** The rivers' ways, a point every half tile, each followed by the same turned half a turn. */
export function lavaRivers(map: GameMap): Point[][] {
  const known = linesOf.get(map);
  if (known) return known;
  const W = map.width, lines: Point[][] = [];
  if (hasLavaRiver(map)) {
    // Both rise by the start base's corner and run a level under the ground beside them, over a fall where that goes down: one along
    // the north edge, round the map's corner and down the east one, one down the west edge past the natural base.
    const north: [number, number][] = [], west: [number, number][] = [];
    for (let x = 9; x < W; x += 0.5) north.push([x, -OUT]);
    for (let a = 0; a < Math.PI / 2; a += 0.5 / OUT) north.push([W + Math.sin(a) * OUT, -Math.cos(a) * OUT]);
    for (let z = 0; z <= W - 58; z += 0.5) north.push([W + OUT, z]);
    for (let z = 9; z <= 54; z += 0.5) west.push([-OUT, z]);
    for (const way of [north, west]) {
      const line = way.map(([x, z], i): Point => {
        const sway = 1 + (0.12 + 0.32 * Math.sin(i * 0.17) + 0.2 * Math.sin(i * 0.071 + 2)) / OUT; // never so near that its bed bites the map's edge
        const [cx, cz] = [Math.min(W, Math.max(0, x)), Math.min(W, Math.max(0, z))];
        const end = Math.sqrt(1 - (1 - Math.min(1, Math.min(i, way.length - 1 - i) / 12)) ** 2); // rounded, never a point
        return [cx + (x - cx) * sway, cz + (z - cz) * sway, (0.84 + 0.2 * Math.sin(i * 0.115 + 1) + 0.1 * Math.sin(i * 0.31)) * end];
      });
      lines.push(line, line.map(([x, z, h]): Point => [W - x, map.height - z, h]));
    }
  }
  linesOf.set(map, lines);
  return lines;
}

/** How deep the land beyond the edges is cut at a point by a river, 0 to 1 (a level), and how near its lava is, 0 to 1. */
export function lavaBed(map: GameMap, x: number, z: number): [deep: number, near: number] {
  let [d, half] = [Infinity, 0];
  for (const l of lavaRivers(map)) for (const [px, pz, h] of l) { const e = Math.hypot(px - x, pz - z); if (e < d) [d, half] = [e, h]; }
  if (d > RIM + 2) return [0, 0];
  const whole = Math.min(1, half / 0.6); // shallower and narrower where it rises
  // Its banks jut out and draw back as broken rock does, only ever inwards: the map's edge stays whole.
  const jut = noise(x, z, 1.7, 91) * 0.75 + noise(x, z, 0.8, 92) * 0.35;
  const t = Math.min(1, Math.max(0, (RIM - (d + jut * (d / RIM) ** 2) / (0.35 + 0.65 * whole)) / (RIM - FLOOR)));
  return [t * t * (3 - 2 * t) * whole, Math.exp(-((Math.max(0, d - half) / 1.1) ** 1.4)) * whole * (0.7 + 0.6 * noise(x, z, 1.3, 93))];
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
    float heat = clamp(smoothstep(0.35, 0.9, a.g * 0.55 + a.r * 0.5) * 0.55 + smoothstep(0.22, 0.04, skin) * 0.45, 0.0, 1.0);
    vec3 deep = mix(vec3(0.66, 0.055, 0.001), vec3(1.0, 0.31, 0.020), heat) + vec3(0.0, 0.18, 0.05) * smoothstep(0.8, 1.0, heat);
    matter = mix(matter, deep, open_);`, `
    // Its walls: basalt, lit from the sun's side above, by the lava from below.
    vec4 bare = bareRock(vAt + look * (1.0 - down));
    float lean = tall - texture2D(bedMap, hit + sun * 0.06).b;
    vec3 stone = vec3(0.105, 0.095, 0.088) * max(0.12, 3.6 * bare.z - 0.1);
    vec3 rock = stone * (0.10 + 0.55 * down * down) * clamp(1.0 + lean * 1.6, 0.35, 2.0);
    rock += stone * vec3(6.5, 1.25, 0.10) * (0.7 + bed.g * 0.6) * exp(-down / 0.32);`));
}
