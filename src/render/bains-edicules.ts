// The Thermes' small buildings let into the terrain's own borders (render/bains.ts places them): arcades and round holes.
import { BoxGeometry, ExtrudeGeometry, type Material, Path, PlaneGeometry, Shape, Vector2 } from 'three';
import type { Kit } from './bains-decor';

type Point = [number, number];

/** A piece as the map places it (GameMap decor). */
export interface Placed {
  at: Point;
  size: number;
  dir?: string;
}

/** How thick an arcade's wall is, how far out of its cliff's edge it stands (as the cliffs' skin), and its sill's reach and top. */
const [WALL, OUT, SILL, SILL_H] = [0.36, 0.3, 0.32, 0.08];

/**
 * Is a cliff's edge (its middle `m`, `n` out of its face) under this arcade? It covers `size` tiles either way of its
 * middle along the cliff, its two ends' cut corners with it if they fall in it, and faces `dir`.
 */
export function dug(d: Placed, m: Point, n: Point): boolean {
  const [dx, dz] = d.dir === 'E' ? [1, 0] : d.dir === 'W' ? [-1, 0] : d.dir === 'N' ? [0, -1] : [0, 1];
  const [x, z] = [m[0] - d.at[0], m[1] - d.at[1]];
  return n[0] * dx + n[1] * dz > 0.5 && Math.abs(x * dz - z * dx) < d.size && Math.abs(x * dx + z * dz) < 0.6;
}

/** What of an arcade follows its cliff's parapet round a corner: its wall and its sill, as profiles (t off the edge, y up). */
export function dugProfiles(lo: number, under: number): { sill: Point[]; wall: Point[] } {
  return {
    sill: [[0, lo - 0.1], [SILL, lo - 0.1], [SILL, lo + SILL_H], [0, lo + SILL_H]],
    wall: [[OUT - WALL, lo], [OUT, lo], [OUT, under], [OUT - WALL, under]],
  };
}

export const box = (k: Kit, m: Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
  k.put(new BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
const pool = (k: Kit, x0: number, x1: number, y: number, z0: number, z1: number) => {
  box(k, k.bed, x0, x1, y - 0.12, y - 0.015, z0, z1);
  k.put(new PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), k.water, (x0 + x1) / 2, y, (z0 + z1) / 2);
};
export const arch = (c: number, w: number, y0: number, spring: number): Path => {
  const p = new Path([new Vector2(c - w / 2, y0), new Vector2(c - w / 2, spring)]);
  p.absarc(c, spring, w / 2, Math.PI, 0, true);
  p.lineTo(c + w / 2, y0);
  return p.closePath();
};
export const eye = (c: number, y: number, r: number): Path => new Path().absarc(c, y, r, 0, Math.PI * 2, false);
export const wall = (k: Kit, x0: number, x1: number, y0: number, y1: number, holes: Path[], z0: number, z1: number, m = k.cliff) => {
  const s = new Shape([new Vector2(x0, y0), new Vector2(x1, y0), new Vector2(x1, y1), new Vector2(x0, y1)]);
  s.holes.push(...holes);
  k.put(new ExtrudeGeometry(s, { depth: z1 - z0, bevelEnabled: false, curveSegments: 24 }), m, 0, 0, z0);
};

/**
 * An arcade dug under a plateau's edge, `half` its half length: five plain arches between two round holes, a long pool
 * behind them, the plateau's floor its roof. Its cliff's edge is z = 0, its front toward +z, the lower ground y = 0 and
 * the plateau's y = `h`; its parapet is the cliff's own. `shade`: its back wall.
 */
export function arcade(k: Kit, half: number, h: number, shade: Material): void {
  const [back, front, step] = [-1.45, OUT - WALL, (2 * half) / 7];
  box(k, shade, -half, half, -0.1, h - 0.06, back - 0.1, back);
  box(k, k.trim, -half, half, h - 0.1, h - 0.05, back, front);
  for (const q of [-1, 1]) box(k, k.cliff, q < 0 ? -half : half - 0.15, q < 0 ? -half + 0.15 : half, -0.1, h - 0.05, back, front);
  box(k, k.trim, -half, half, -0.1, SILL_H, front - 0.12, SILL);
  pool(k, -half + 0.15, half - 0.15, 0.07, back, front - 0.12);
  wall(k, -half, half, 0, h - 0.04, [...[-2, -1, 0, 1, 2].map((i) => arch(i * step, 0.79 * step, SILL_H, h - 0.7)), ...[-3, 3].map((i) => eye(i * step, h - 0.58, 0.3 * step))], front, OUT);
}

/** The loggia's half length and its two faces, z. */
const [LONG, BACK, FRONT] = [2.25, -0.46, 0.04];
const TURN = Math.SQRT1_2;

/** Where a loggia stands on its bank in biais: `x` along it, `z` toward the bank (`dir` S; W, a mirrored map's copy). */
const local = (d: Placed, p: Point): Point => {
  const s = d.dir === 'W' ? -1 : 1;
  const [x, z] = [p[0] - d.at[0], p[1] - d.at[1]];
  return [(x - z) * TURN * s, (x + z) * TURN * s];
};

/** What is left of a bank's parapet (p to q) beside the loggias standing in its place. */
export function bankLeft(list: Placed[], p: Point, q: Point): [Point, Point][] {
  for (const d of list) {
    const [a, b] = [local(d, p), local(d, q)];
    if (Math.max(Math.abs(a[1]), Math.abs(b[1])) > 3.2 || Math.min(a[0], b[0]) > LONG || Math.max(a[0], b[0]) < -LONG) continue;
    const on = (x: number): Point => { const f = (x - a[0]) / (b[0] - a[0]); return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]; };
    const s = Math.sign(b[0] - a[0]);
    const parts: [Point, Point][] = [];
    if (a[0] * s < -LONG) parts.push([p, on(-LONG * s)]);
    if (b[0] * s > LONG) parts.push([on(LONG * s), q]);
    return parts;
  }
  return [[p, q]];
}

/**
 * A low loggia in a bank's parapet's own place, seen right through to the water: a large round hole between two arches
 * in two thin walls, a thin slab over them. The bank's ground is y = 0, on its +z side; `side`: which end of it the
 * bank's parapet comes to further inland (1, or -1 on a mirrored map's copy). `floor`: the bank's own.
 */
export function loggia(k: Kit, side: number, floor: Material): void {
  const [T, W] = [1.68, 0.12]; // its walls' top and thickness
  const holes = () => [eye(0, 0.92, 0.64), ...[-1.4, 1.4].map((x) => arch(x, 0.95, 0.29, 0.82))];
  for (const z of [BACK, FRONT - W]) wall(k, -LONG, LONG, -1.5, T, holes(), z, z + W);
  for (const q of [-1, 1]) box(k, k.cliff, q < 0 ? -LONG : LONG - W, q < 0 ? -LONG + W : LONG, -1.5, T, BACK + W, FRONT - W);
  pool(k, -LONG + W, LONG - W, 0.2, BACK + W, FRONT - W);
  box(k, k.trim, -LONG - 0.04, LONG + 0.04, T, T + 0.07, BACK - 0.04, FRONT + 0.04);
  box(k, k.trim, -LONG, LONG, -0.3, 0.29, FRONT - 0.02, FRONT + 0.1);
  // The bank's floor run on to its foot, and the parapet's end further inland brought back to it.
  k.put(new PlaneGeometry(2 * LONG, 1.9 - FRONT).rotateX(-Math.PI / 2), floor, 0, 0.008, (1.9 + FRONT) / 2);
  box(k, k.trim, side * (LONG + 0.02) - 0.19, side * (LONG + 0.02) + 0.19, -1.5, 0.3, FRONT - 0.3, 1.1);
  box(k, k.cyan, -LONG, LONG, -0.29, -0.255, BACK - 0.05, BACK - 0.01); // the bank's light at the water, on past it
}
