import { footprint, gatewaysOf } from '../gateways';
import type { GameMap } from '../map';
import { FP, dist } from './fixed';

/** A rectangle flyers keep out of (fixed point): x0, y0, x1, y1. */
export type Block = readonly [number, number, number, number];

/** How far past a block's edge a flyer's body keeps (fixed point), so it never grazes the stone. */
const MARGIN = FP / 8;

/**
 * The great gateways' footprints, which flyers go round (the user, 12/12): about 11 high, above their cruising height
 * (map.ts flyTop). Fixed point, rounded outward.
 */
export function airBlocks(map: GameMap): Block[] {
  return gatewaysOf(map).map((g) => {
    const [x0, y0, x1, y1] = footprint(g);
    return [Math.floor(x0 * FP), Math.floor(y0 * FP), Math.ceil(x1 * FP), Math.ceil(y1 * FP)] as const;
  });
}

/** A block widened by a body's radius and the margin. */
const grown = ([x0, y0, x1, y1]: Block, r: number): Block => [x0 - r - MARGIN, y0 - r - MARGIN, x1 + r + MARGIN, y1 + r + MARGIN];

/** Whether a point is strictly inside a block. */
export const inside = ([x0, y0, x1, y1]: Block, x: number, y: number): boolean => x > x0 && x < x1 && y > y0 && y < y1;

/** Whether the segment from (ax, ay) to (bx, by) crosses a block's inside (its edges and corners do not count). */
export function crosses([x0, y0, x1, y1]: Block, ax: number, ay: number, bx: number, by: number): boolean {
  let [lo, hi] = [0, 1];
  for (const [a, d, min, max] of [[ax, bx - ax, x0, x1], [ay, by - ay, y0, y1]]) {
    if (d === 0) {
      if (a <= min || a >= max) return false;
      continue;
    }
    let [t0, t1] = [(min - a) / d, (max - a) / d];
    if (t0 > t1) [t0, t1] = [t1, t0];
    lo = Math.max(lo, t0);
    hi = Math.min(hi, t1);
    if (lo >= hi) return false;
  }
  return true;
}

/** The points just outside a block's four sides, level with (px, py), in a fixed order (left, right, top, bottom). */
const exits = ([x0, y0, x1, y1]: Block, px: number, py: number): [number, number][] => [[x0 - 1, py], [x1 + 1, py], [px, y0 - 1], [px, y1 + 1]];

/** Of some points, the first that costs least. */
function least(pts: [number, number][], cost: (p: [number, number]) => number): [number, number] {
  let best = pts[0];
  for (const p of pts) if (cost(p) < cost(best)) best = p;
  return best;
}

/**
 * Where a flyer standing in a gateway's stone (set down or turned into a flyer there) leaves it: just past the widened
 * block's nearest side. Null when in none.
 */
export function airExit(blocks: readonly Block[], r: number, x: number, y: number): [number, number] | null {
  const b = blocks.find((b) => inside(b, x, y));
  return b ? least(exits(grown(b, r), x, y), ([px, py]) => dist(x, y, px, py)) : null;
}

/**
 * A flyer's way from (x, y) to (gx, gy) round the blocks, as a path (x, y pairs, fixed point): straight when nothing is
 * in the way, else by the blocks' corners, the shortest (blocks are few: a sanctuary has two). A block whose stone it is
 * in is left out (it flies straight out); one it only grazes (within its body and margin of the stone) it first leaves
 * by the nearest side, then goes round: left out too, it went straight at the stone and stuck there (Fable, 12/12). A
 * goal inside one is moved out: by the side nearest the goal when it is only within a body of the stone, by the side
 * that costs the flyer least when it is in the stone (Fable, 12/12: a goal grazing the far side came back to the near).
 */
export function airPath(blocks: readonly Block[], r: number, x: number, y: number, gx: number, gy: number, width: number, height: number): number[] {
  const kept = blocks.filter((b) => !inside(b, x, y));
  const all = kept.map((b) => grown(b, r));
  if (!all.length) return [gx, gy];
  const head: number[] = [];
  for (const b of all) {
    if (!inside(b, x, y)) continue;
    const [sx, sy] = [x, y];
    [x, y] = least(exits(b, sx, sy), ([px, py]) => dist(sx, sy, px, py));
    head.push(x, y);
  }
  for (const [i, b] of all.entries()) {
    if (!inside(b, gx, gy)) continue;
    const [tx, ty] = [gx, gy];
    const stone = inside(kept[i], tx, ty);
    [gx, gy] = least(exits(b, tx, ty), ([px, py]) => (stone ? dist(x, y, px, py) : 0) + dist(px, py, tx, ty));
  }
  gx = Math.max(0, Math.min(width - 1, gx));
  gy = Math.max(0, Math.min(height - 1, gy));
  const clear = (ax: number, ay: number, bx: number, by: number) => all.every((b) => !crosses(b, ax, ay, bx, by));
  if (clear(x, y, gx, gy)) return [...head, gx, gy];
  // The corners, just outside each block, on the map and in no other block.
  const nodes: [number, number][] = [[x, y], [gx, gy]];
  for (const [x0, y0, x1, y1] of all)
    for (const [cx, cy] of [[x0 - 1, y0 - 1], [x1 + 1, y0 - 1], [x1 + 1, y1 + 1], [x0 - 1, y1 + 1]])
      if (cx >= 0 && cy >= 0 && cx < width && cy < height && all.every((b) => !inside(b, cx, cy))) nodes.push([cx, cy]);
  // Dijkstra from the start (node 0) to the goal (node 1): a handful of nodes.
  const n = nodes.length;
  const cost = new Array<number>(n).fill(Infinity);
  const from = new Array<number>(n).fill(-1);
  const done = new Array<boolean>(n).fill(false);
  cost[0] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && cost[i] < Infinity && (u < 0 || cost[i] < cost[u])) u = i;
    if (u < 0 || u === 1) break;
    done[u] = true;
    for (let v = 0; v < n; v++) {
      if (done[v] || !clear(nodes[u][0], nodes[u][1], nodes[v][0], nodes[v][1])) continue;
      const c = cost[u] + dist(nodes[u][0], nodes[u][1], nodes[v][0], nodes[v][1]);
      if (c < cost[v]) (cost[v] = c), (from[v] = u);
    }
  }
  // No way round (boxed in by the map's edge): straight on, as before; tryMove keeps it out.
  if (from[1] < 0) return [...head, gx, gy];
  const way: number[] = head;
  const tail: number[] = [];
  for (let v = 1; v > 0; v = from[v]) tail.unshift(nodes[v][0], nodes[v][1]);
  return way.concat(tail);
}
