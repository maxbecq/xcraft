import type { GameMap } from '../map';

/**
 * The rocks of the bottomless chasm's walls round the natural bridges (Les Ponts; the user's pick 22/12, piste B): massive
 * buttresses of very different widths standing out of the plain wall, some hanging over, dark hollows between them, a
 * little scree on the low ones. For the eye only: they all stand under the ground's edge, over the chasm's own tiles,
 * where nobody walks, and none by a bridge, so the plain wall's joints there are untouched.
 */
export interface Rock {
  /** Where on the rim it stands, and which way it stands out. */
  x: number;
  z: number;
  dir: [number, number];
  /** Half its width, how far it stands out, how deep its top lies (tiles). */
  wide: number;
  reach: number;
  depth: number;
  shape: keyof typeof SHAPES;
  seed: number;
}

export interface Crags {
  /** The rocks each land tile bears, by its index. */
  rocks: Map<number, Rock[]>;
  /** How much of the hollows' dark a point of the rim's wall takes, 0 to 1 (none by a bridge). */
  hollow: (x: number, z: number) => number;
}

/** Each kind's outline down from its top: depth, then its share of the reach and of the width there. */
const SHAPES = {
  // A slab hanging over a narrower stem.
  slab: [[0, 0.92, 0.92], [0.1, 1, 1], [0.45, 0.93, 0.96], [0.6, 0.8, 0.86], [1.5, 0.52, 0.66], [2.8, 0.4, 0.42], [3, 0.62, 0.56], [6, 0.9, 0.7]],
  // A buttress in two steps, spreading downwards.
  buttress: [[0, 0.8, 0.82], [0.1, 0.95, 0.95], [1.1, 1, 0.97], [1.35, 0.78, 0.82], [2.4, 0.85, 0.86], [2.55, 1.12, 1.08], [6, 1.45, 1.3]],
  // A narrow column.
  column: [[0, 0.75, 0.78], [0.08, 0.95, 0.95], [1.5, 1.05, 1], [1.62, 1.3, 1.15], [6, 1.9, 1.5]],
  // A low shoulder, bearing scree.
  shoulder: [[0, 0.9, 0.9], [0.1, 1, 1], [0.45, 0.96, 0.96], [0.8, 0.8, 0.84], [6, 1.15, 1.05]],
} as const;

const hash = (x: number, y: number, k: number): number => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(k, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const step = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The rocks of a map's chasm walls. */
export function crags(map: GameMap): Crags {
  const { width: W, height: H } = map;
  // From a point to the nearest tile of a kind, up to 4 tiles: worked out at the grid's corners, read between them.
  const distance = (stops: (i: number) => boolean, outside: number) => {
    const kept = new Float32Array((W + 1) * (H + 1)).fill(-1);
    const corner = (cx: number, cz: number): number => {
      if (cx < 0 || cz < 0 || cx > W || cz > H) return outside;
      const i = cz * (W + 1) + cx;
      if (kept[i] >= 0) return kept[i];
      let d = 4;
      for (let z = cz - 4; z < cz + 4; z++)
        for (let x = cx - 4; x < cx + 4; x++) {
          if (x < 0 || z < 0 || x >= W || z >= H ? outside : !stops(z * W + x)) continue;
          d = Math.min(d, Math.hypot(Math.max(0, x - cx, cx - x - 1), Math.max(0, z - cz, cz - z - 1)));
        }
      return (kept[i] = d);
    };
    return (x: number, z: number): number => {
      const [ix, iz] = [Math.floor(x), Math.floor(z)];
      const [u, w] = [x - ix, z - iz];
      return (corner(ix, iz) * (1 - u) + corner(ix + 1, iz) * u) * (1 - w) + (corner(ix, iz + 1) * (1 - u) + corner(ix + 1, iz + 1) * u) * w;
    };
  };
  const clear = distance((i) => !map.chasm?.[i], 0); // to the land, a bridge or the map's edge
  const bridge = distance((i) => !!map.arch?.[i], 4);
  // How much of the chasm there is round a grid corner, the nearer the more: the void lies up its slope.
  const kept = new Float32Array((W + 1) * (H + 1)).fill(-1);
  const voidAt = (px: number, pz: number): number => {
    const [cx, cz] = [Math.min(W, Math.max(0, px)), Math.min(H, Math.max(0, pz))];
    const i = cz * (W + 1) + cx;
    if (kept[i] >= 0) return kept[i];
    let [sum, all] = [0, 0];
    for (let z = Math.max(0, cz - 4); z < Math.min(H, cz + 4); z++)
      for (let x = Math.max(0, cx - 4); x < Math.min(W, cx + 4); x++) {
        const k = Math.exp(-((x + 0.5 - cx) ** 2 + (z + 0.5 - cz) ** 2) / 5);
        all += k;
        if (map.chasm?.[z * W + x] || map.arch?.[z * W + x]) sum += k;
      }
    return (kept[i] = sum / all);
  };
  const slope = (x: number, z: number): [number, number] => {
    const [ix, iz] = [Math.floor(x), Math.floor(z)];
    const [u, w] = [x - ix, z - iz];
    const at = (cx: number, cz: number) => [voidAt(cx + 1, cz) - voidAt(cx - 1, cz), voidAt(cx, cz + 1) - voidAt(cx, cz - 1)];
    const [a, b, c, d] = [at(ix, iz), at(ix + 1, iz), at(ix, iz + 1), at(ix + 1, iz + 1)];
    const [gx, gz] = [0, 1].map((k) => (a[k] * (1 - u) + b[k] * u) * (1 - w) + (c[k] * (1 - u) + d[k] * u) * w);
    const l = Math.hypot(gx, gz) || 1;
    return [gx / l, gz / l];
  };
  const facing = (dir: [number, number]) => step(0.15, 0.6, (dir[0] + dir[1]) * Math.SQRT1_2);
  // The walls turned away from the view (the camera's yaw is fixed) stay plain: a rock there would show over the ground.
  const hollow = (x: number, z: number): number => facing(slope(x, z)) * step(0.3, 1.6, bridge(x, z));

  // Land close below on the screen: in so narrow a gap a rock read as a way across.
  const narrow = (x: number, z: number): boolean => {
    for (let d = 1; d <= 5; d += 0.5) {
      const [tx, tz] = [Math.floor(x + d * Math.SQRT1_2), Math.floor(z + d * Math.SQRT1_2)];
      if (tx < W && tz < H && !map.chasm?.[tz * W + tx] && !map.arch?.[tz * W + tx]) return true;
    }
    return false;
  };

  // The rim's places, in an order of their own: the big rocks take theirs first, the narrow ones fill in between.
  const rim: { tile: number; x: number; z: number; dir: [number, number]; luck: number }[] = [];
  for (let z = 0; z < H; z++)
    for (let x = 0; x < W; x++) {
      const tile = z * W + x;
      if (map.chasm?.[tile] || map.arch?.[tile]) continue;
      for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const [nx, nz] = [x + dx, z + dz];
        if (nx < 0 || nz < 0 || nx >= W || nz >= H || !map.chasm?.[nz * W + nx]) continue;
        const at = [x + 0.5 + dx / 2, z + 0.5 + dz / 2];
        const dir = slope(at[0], at[1]);
        // Square to the view only: beside an edge seen end on, a pale top read as more ground to walk on.
        if ((dir[0] + dir[1]) * Math.SQRT1_2 > 0.62 && !narrow(at[0], at[1])) rim.push({ tile, x: at[0], z: at[1], dir, luck: hash(x * 2 + dx, z * 2 + dz, 1) });
      }
    }
  rim.sort((a, b) => a.luck - b.luck || a.tile - b.tile);
  const rocks = new Map<number, Rock[]>();
  const placed: Rock[] = [];
  const pass = (shape: Rock['shape'], wide: [number, number], reach: [number, number], depth: [number, number], share: number, apart: (o: Rock) => number) => {
    for (const p of rim) {
      const seed = hash(p.x * 2, p.z * 2, shape.length) * 1e6 | 0;
      const r = (k: number) => hash(seed, k, 7);
      if (r(0) > share) continue;
      const w = wide[0] + (wide[1] - wide[0]) * r(1);
      if (placed.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < (o.wide + w) * apart(o))) continue;
      // Never into another wall nor a bridge, wherever it leans.
      let out = reach[0] + (reach[1] - reach[0]) * r(2);
      for (let d = 0.8; d < out + 0.6; d += 0.3) if (clear(p.x + p.dir[0] * d, p.z + p.dir[1] * d) < Math.min(0.5, d * 0.35)) out = Math.min(out, d - 0.6);
      if (out < 0.7 || bridge(p.x + p.dir[0] * out * 0.5, p.z + p.dir[1] * out * 0.5) < w * 0.8 + 0.5) continue;
      const rock: Rock = { x: p.x, z: p.z, dir: p.dir, wide: w, reach: out, depth: depth[0] + (depth[1] - depth[0]) * r(3), shape, seed };
      placed.push(rock);
      const mine = rocks.get(p.tile);
      if (mine) mine.push(rock);
      else rocks.set(p.tile, [rock]);
    }
  };
  pass('slab', [1.5, 2.4], [1.7, 2.6], [0.65, 1], 0.5, () => 1.6);
  pass('buttress', [0.8, 1.3], [1.1, 1.9], [0.65, 1.9], 0.7, () => 0.8);
  pass('shoulder', [0.7, 1.2], [1.3, 2.1], [2, 3], 0.6, (o) => (o.shape === 'shoulder' ? 1.5 : 0.62));
  pass('column', [0.35, 0.65], [0.8, 1.4], [0.65, 1.9], 1, (o) => (o.shape === 'shoulder' ? 0.3 : 0.72));
  return { rocks, hollow };
}

type Point = [x: number, y: number, z: number];
/** One triangle: its points, their light (1: the rock's own), and a way it faces. */
export type Face = (p: [Point, Point, Point], light: [number, number, number], facing: Point) => void;

/** Draws a rock under a rim at height `top`: its worn top, then its sides down into the dark; `coarse`: half the rows. */
export function drawRock(rock: Rock, top: number, coarse: boolean, face: Face): void {
  const { x, z, dir: [ox, oz], wide, reach, depth, shape, seed } = rock;
  const r = (k: number) => hash(seed, k, 11);
  const keys = SHAPES[shape];
  // To the left of the view, the way they all lean, each its own (the mock-up's slanted buttresses).
  const [lx, lz] = [-oz, ox];
  const lean = (shape === 'slab' ? 0.12 : 0.2) + 0.25 * r(1);
  const n = shape === 'column' ? 8 : 13;
  // Its outline: the half that stands out of the wall, its corners knocked about, the same all the way down.
  const corners = Array.from({ length: n + 1 }, (_, i) => {
    const a = (-1.9 + (3.8 * (i + (i && i < n ? (r(20 + i) - 0.5) * 0.8 : 0))) / n);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const k = (0.8 + 0.3 * r(40 + i)) / Math.pow(Math.abs(c) ** 3 + Math.abs(s) ** 3, 1 / 3);
    return { out: c * k, side: s * k, dark: 1 - 0.6 * step(0.9, 1.6, Math.abs(a)) };
  });
  const tilt = [(r(2) - 0.5) * 0.5, 0.15 + 0.45 * r(3)];
  const rows: { u: number; o: number; w: number; dark: number }[] = [];
  const end = 6 - depth;
  for (let i = 1; i < keys.length; i++) {
    const [a, b] = [keys[i - 1], keys[i]];
    const parts = Math.max(1, Math.round((b[0] - a[0]) / (coarse ? 0.8 : 0.36)));
    for (let k = i === 1 ? 0 : 1; k <= parts; k++) {
      const t = k / parts;
      const u = a[0] + (b[0] - a[0]) * t;
      if (u > end) break;
      const bed = rows.length > 1 ? (hash(seed, rows.length, 13) - 0.5) * 0.08 : 0; // each bed of rock in or out a little
      // Dark where it draws in under itself.
      const under = shape !== 'column' ? step(0.6, 1, u) * (1 - 0.7 * step(1.4, 3, u)) : 0;
      rows.push({ u, o: a[1] + (b[1] - a[1]) * t + bed, w: a[2] + (b[2] - a[2]) * t + bed, dark: 1 - (shape === 'slab' ? 0.55 : 0.3) * under });
    }
  }
  const at = (row: (typeof rows)[number], i: number, j: number): Point => {
    const c = corners[i];
    const jut = 1 + (hash(seed + i, j, 17) - 0.5) * 0.08;
    const [out, side] = [c.out * row.o * reach * jut, c.side * row.w * wide * jut + lean * row.u];
    const y = top - depth - row.u + Math.min(depth - 0.6, (tilt[0] * c.side * wide - tilt[1] * c.out * reach * 0.5) * Math.max(0, 1 - row.u / 1.2));
    return [x + ox * out + lx * side, y, z + oz * out + lz * side];
  };
  const grid = rows.map((row, j) => corners.map((_, i) => at(row, i, j)));
  // Its top in two worn beds, the upper one set back.
  const mid: Point = [x - ox * 0.4, top - depth, z - oz * 0.4];
  const inner = (k: number, up: number) => grid[0].map((p, i): Point => {
    const s = k + (r(100 + i) - 0.5) * 0.16;
    return [mid[0] + (p[0] - mid[0]) * s, mid[1] + (p[1] - mid[1]) * s + up, mid[2] + (p[2] - mid[2]) * s];
  });
  const [foot, bed] = [inner(0.72, 0), inner(0.68, 0.1)];
  for (let i = 0; i < n; i++) {
    const [a, b] = [i, i + 1];
    const out: Point = [grid[0][i][0] - mid[0], 0, grid[0][i][2] - mid[2]];
    face([foot[a], grid[0][a], grid[0][b]], [0.62, 0.84, 0.84], [0, 1, 0]);
    face([foot[a], grid[0][b], foot[b]], [0.62, 0.84, 0.62], [0, 1, 0]);
    face([bed[a], foot[a], foot[b]], [0.8, 0.6, 0.6], out);
    face([bed[a], foot[b], bed[b]], [0.8, 0.6, 0.8], out);
    face([mid, bed[a], bed[b]], [0.5, 0.79, 0.79], [0, 1, 0]);
    for (let j = 1; j < rows.length; j++) {
      const [p, e, c, d] = [grid[j - 1][i], grid[j - 1][i + 1], grid[j][i + 1], grid[j][i]];
      const [m, q] = [corners[i], corners[i + 1]];
      const light = (k: number, e: { dark: number }) => rows[k].dark * e.dark;
      const s = (m.side + q.side) / 2;
      const o = (m.out + q.out) / 2;
      const facing: Point = [ox * o + lx * s, 0, oz * o + lz * s];
      face([p, e, c], [light(j - 1, m), light(j - 1, q), light(j, q)], facing);
      face([p, c, d], [light(j - 1, m), light(j, q), light(j, m)], facing);
    }
  }
  if (shape !== 'shoulder') return;
  // Scree on its top.
  for (let k = 0; k < 5; k++) {
    const size = 0.16 + 0.24 * r(60 + k);
    const [out, side] = [reach * (0.35 + 0.4 * r(70 + k)), wide * (r(80 + k) - 0.5) * 1.1];
    const y = top - depth + size * 0.35 + tilt[0] * side - tilt[1] * out * 0.5;
    const p = [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, 0.75, 0], [0, -0.6, 0]].map(([a, b, c], i): Point => {
      const s = size * (0.75 + 0.5 * hash(seed + k, i, 19));
      const [u, v] = [a * Math.cos(k * 2.4) - c * Math.sin(k * 2.4), a * Math.sin(k * 2.4) + c * Math.cos(k * 2.4)];
      return [x + ox * out + lx * side + u * s, y + (b + (i % 2) * 0.25) * s, z + oz * out + lz * side + v * s];
    });
    for (let i = 0; i < 4; i++)
      for (const tip of [4, 5]) {
        const [a, b, c] = [p[i], p[(i + 1) % 4], p[tip]];
        const v = [0, 1, 2].map((e) => (a[e] + b[e] + c[e]) / 3 - [x + ox * out + lx * side, y, z + oz * out + lz * side][e]) as Point;
        face([a, b, c], [1, 1, 1], v);
      }
  }
}
