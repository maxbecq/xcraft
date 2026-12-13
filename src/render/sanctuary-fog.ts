import { type GameMap, STEP } from '../map';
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

/** Discover a terrace's scenery from its lower paths, using their exploration memory and keeping actual sight. */
export function sanctuaryFog(map: GameMap, walked: Uint8Array, patches: readonly [number, number][][]): (vision: Uint8Array) => Uint8Array {
  const { width, height, level } = map;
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
