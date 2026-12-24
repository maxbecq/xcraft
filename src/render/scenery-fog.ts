import { type GameMap, STEP } from '../map';
import { Grid } from '../sim/grid';
import { EXPLORED } from '../sim/vision';

const neighbours = [STEP.E, STEP.W, STEP.S, STEP.N];

/** Unwalkable patches of flat ground, where the Sanctuary puts its ruins. */
export function* sanctuaryPatches(map: GameMap, walked: Uint8Array): Generator<[number, number][]> {
  const { width, height } = map;
  const seen = new Uint8Array(width * height);
  for (let ty = 0; ty < height; ty++) {
    for (let tx = 0; tx < width; tx++) {
      const start = ty * width + tx;
      if (seen[start] || walked[start] || map.chasm?.[start] || map.ramp[start]) continue;
      const tiles: [number, number][] = [];
      const stack: [number, number][] = [[tx, ty]];
      seen[start] = 1;
      while (stack.length) {
        const [x, y] = stack.pop()!;
        tiles.push([x, y]);
        for (const [dx, dy] of neighbours) {
          const [nx, ny] = [x + dx, y + dy];
          if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
          const i = ny * width + nx;
          if (seen[i] || walked[i] || map.chasm?.[i] || map.ramp[i] || map.level[i] !== map.level[start]) continue;
          seen[i] = 1;
          stack.push([nx, ny]);
        }
      }
      yield tiles;
    }
  }
}

/** Within how many tiles a walker on a tile's own level sees it: the shortest sight there is. */
const NEAR = 5;

/**
 * The tiles nobody on foot ever sees (a crater's inside, a walled hill's top, deep space), each with the nearest one
 * someone walks: from below, no sight reaches them, and they stayed black for good on most maps (597).
 */
function* unseen(map: GameMap, walked: Uint8Array): Generator<[tile: number, nearest: number]> {
  const { width, height } = map;
  const { lowest } = new Grid(map);
  const nearest = new Int32Array(width * height).fill(-1);
  const queue: number[] = [];
  walked.forEach((on, i) => on && ((nearest[i] = i), queue.push(i)));
  for (const i of queue) {
    const [x, y] = [i % width, Math.floor(i / width)];
    for (const [dx, dy] of neighbours) {
      const j = (y + dy) * width + x + dx;
      if (x + dx < 0 || x + dx >= width || y + dy < 0 || y + dy >= height || nearest[j] >= 0) continue;
      nearest[j] = nearest[i];
      queue.push(j);
    }
  }
  const seen = (x: number, y: number) => {
    for (let ty = Math.max(0, y - NEAR); ty <= Math.min(height - 1, y + NEAR); ty++)
      for (let tx = Math.max(0, x - NEAR); tx <= Math.min(width - 1, x + NEAR); tx++) {
        const i = ty * width + tx;
        if (walked[i] && lowest[i] >= lowest[y * width + x] && (tx - x) ** 2 + (ty - y) ** 2 <= NEAR * NEAR) return true;
      }
    return false;
  };
  for (let i = 0; i < nearest.length; i++) if (!walked[i] && nearest[i] >= 0 && !seen(i % width, Math.floor(i / width))) yield [i, nearest[i]];
}

/** The groups of under twelve of these tiles, off the water, each with the ground walked at its foot. */
function smallOnes({ width, height, chasm }: GameMap, walked: Uint8Array, tiles: number[]): { tiles: number[]; foot: number[] }[] {
  const left = new Set(tiles.filter((i) => !chasm?.[i]));
  const out: { tiles: number[]; foot: number[] }[] = [];
  for (const first of left) {
    left.delete(first);
    const group = [first];
    const foot = new Set<number>();
    for (const i of group) for (const [dx, dy] of neighbours) {
      const [x, y] = [(i % width) + dx, Math.floor(i / width) + dy];
      if (x < 0 || x >= width || y < 0 || y >= height) continue;
      const j = y * width + x;
      if (walked[j]) foot.add(j);
      else if (left.delete(j)) group.push(j);
    }
    if (group.length < 12) out.push({ tiles: group, foot: [...foot] });
  }
  return out;
}

/**
 * The fog as the scenery is drawn under it: the player's sight, and what no walker can see explored along with the
 * nearest ground walked. The Sanctuary's `patches` (its ruins) whole, from their lower paths. `pavilions` (the Thermes):
 * a few such tiles together are a small building, in sight whole along with the ground at its foot. Drawing only.
 */
export function sceneryFog(map: GameMap, walked: Uint8Array, patches: readonly [number, number][][] = [], pavilions = false): (vision: Uint8Array) => Uint8Array {
  const { width, height, level } = map;
  const beyond = [...unseen(map, walked)];
  const small = pavilions ? smallOnes(map, walked, beyond.map(([tile]) => tile)) : [];
  const terraces: { tiles: number[]; paths: Set<number> }[] = [];
  for (const patch of patches) {
    const tiles = patch.map(([x, y]) => y * width + x);
    const paths = new Set<number>();
    for (const [x, y] of patch) for (const [dx, dy] of neighbours) {
      const [px, py] = [x + dx, y + dy];
      if (px < 0 || px >= width || py < 0 || py >= height) continue;
      const i = py * width + px;
      if (walked[i] && !map.ramp[i] && level[i] < level[y * width + x]) paths.add(i);
    }
    if (paths.size) terraces.push({ tiles, paths });
  }
  const scenery = new Uint8Array(width * height);
  return (vision) => {
    scenery.set(vision);
    for (const [tile, near] of beyond) if (vision[near] >= EXPLORED) scenery[tile] = Math.max(scenery[tile], EXPLORED);
    for (const { tiles, foot } of small) {
      const best = foot.reduce((a, i) => Math.max(a, vision[i]), 0);
      for (const tile of tiles) scenery[tile] = Math.max(scenery[tile], best);
    }
    for (const { tiles, paths } of terraces) {
      for (const i of paths) {
        if (vision[i] < EXPLORED) continue;
        for (const tile of tiles) scenery[tile] = Math.max(scenery[tile], EXPLORED);
        break;
      }
    }
    return scenery;
  };
}
