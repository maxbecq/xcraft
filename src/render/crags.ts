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
  /** Half its width, how far it stands out, how deep its top's front edge lies under the lip (tiles). */
  wide: number;
  reach: number;
  depth: number;
  /** How far aside it goes per tile down, to the left of the view. */
  lean: number;
  /** How deep it is gone into the void's dark. */
  end: number;
  shape: keyof typeof SHAPES;
  seed: number;
}

export interface Crags {
  /** The rocks each land tile bears, by its index. */
  rocks: Map<number, Rock[]>;
  /** How far a point of the rim's wall draws back behind the rocks, 0 to 1 (none by a bridge). */
  hollow: (x: number, z: number) => number;
  /** How much of the hollows' dark it takes, 0 to 1: from the very foot of a bridge on, or its last plain face stood out pale. */
  dark: (x: number, z: number) => number;
}

/**
 * Each kind's outline down from its front edge: depth, then its share of the reach and of the width there, then how far
 * aside it stands (shares of the width, to the left of the view).
 */
const SHAPES = {
  // A broad slab hanging over a stem that runs in under it, narrowing as it goes down, then out again on its foot.
  slab: [[0, 1, 1, 0], [0.26, 0.97, 0.97, 0], [0.42, 0.78, 0.86, -0.04], [1.2, 0.66, 0.74, -0.1], [2.3, 0.6, 0.56, -0.16], [2.8, 0.74, 0.62, -0.08], [6.5, 1.15, 0.9, 0.1]],
  // A buttress, one shoulder down it.
  buttress: [[0, 1, 1, 0], [0.8, 1.04, 0.98, 0], [1, 0.96, 0.92, 0], [2.3, 1.08, 1, 0.1], [2.5, 1.26, 1.14, 0.14], [6.5, 1.7, 1.4, 0.3]],
  // A narrow rib of the wall.
  column: [[0, 1, 1, 0], [1.4, 1.2, 1.1, 0.05], [1.55, 1.42, 1.25, 0.1], [6.5, 2.4, 1.8, 0.3]],
  // A low shoulder, bearing scree.
  shoulder: [[0, 1, 1, 0], [0.35, 0.99, 0.98, 0], [0.55, 0.9, 0.9, 0], [6.5, 1.4, 1.25, 0.15]],
} as const;

type Item = [off: number, shape: keyof typeof SHAPES, wide: number, reach: number, depth: number, lean: number];
/** The mock-up's rocks, by how far from the bridge they stand across the view (tiles): to its left, then to its right. */
const LEFT: Item[] = [
  [0.8, 'column', 0.6, 0.8, 0.35, 0.12], [1.5, 'shoulder', 1, 1.7, 1.9, 0.2], [2.8, 'buttress', 0.9, 0.9, 0.35, 0.05],
  [3.8, 'column', 0.5, 1.4, 1.6, 0.3], [4.4, 'shoulder', 1.4, 2.3, 2.8, 0.15], [5.9, 'slab', 2.5, 2.4, 0.45, 0.1],
  [6.7, 'buttress', 1.4, 1.5, 2, 0.2], [9, 'buttress', 0.9, 0.8, 0.4, 0.1], [9.4, 'shoulder', 1.2, 1.7, 1.5, 0.1],
];
const RIGHT: Item[] = [
  [1, 'column', 0.5, 0.5, 0.9, 0], [2.7, 'slab', 2.2, 2.3, 0.45, 0.05], [3.3, 'shoulder', 0.9, 2.1, 2.7, 0.3], [4.9, 'column', 0.8, 1, 0.35, 0.4],
  [4.5, 'buttress', 0.9, 1.4, 1.9, 0.35], [6.5, 'column', 0.6, 0.7, 0.4, 0.12], [8.5, 'buttress', 1.3, 1.1, 0.3, 0.05], [8.1, 'slab', 1.9, 2.1, 1.3, 0.1],
  [8.3, 'shoulder', 1.9, 2.7, 2.8, 0.15],
];
/** How far one set of them reaches; past it, the other's. */
const SET = 10.6;

const hash = (x: number, y: number, k: number): number => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(k, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Smooth noise along a line, 0 to 1. */
const wave = (seed: number, x: number, k: number): number => {
  const [i, f] = [Math.floor(x), x - Math.floor(x)];
  return hash(seed + i, k, 41) + (hash(seed + i + 1, k, 41) - hash(seed + i, k, 41)) * f * f * (3 - 2 * f);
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
  const plain = (x: number, z: number): number => facing(slope(x, z)) * step(0, 1.5, Math.min(x, z, W - x, H - z)); // (none at the map's edge, where its skirt meets it)
  const hollow = (x: number, z: number): number => plain(x, z) * step(0.3, 1.6, bridge(x, z));
  const dark = (x: number, z: number): number => plain(x, z) * step(0, 0.9, bridge(x, z));

  // Land close below on the screen: in so narrow a gap a rock read as a way across.
  const narrow = (x: number, z: number): boolean => {
    for (let d = 1; d <= 5; d += 0.5) {
      const [tx, tz] = [Math.floor(x + d * Math.SQRT1_2), Math.floor(z + d * Math.SQRT1_2)];
      if (tx < W && tz < H && !map.chasm?.[tz * W + tx] && !map.arch?.[tz * W + tx]) return true;
    }
    return false;
  };

  // The rim's places, each with where it stands across the view.
  interface Place { tile: number; x: number; z: number; dir: [number, number]; at: number }
  const rim: Place[] = [];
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
        if ((dir[0] + dir[1]) * Math.SQRT1_2 > 0.62 && !narrow(at[0], at[1])) rim.push({ tile, x: at[0], z: at[1], dir, at: (at[0] - at[1]) * Math.SQRT1_2 });
      }
    }
  // Its stretches in one piece, each from left to right.
  const stretches: Place[][] = [];
  const left = new Set(rim);
  for (const first of rim) {
    if (!left.delete(first)) continue;
    const s = [first];
    for (const p of s) for (const q of left) if (Math.hypot(p.x - q.x, p.z - q.z) < 1.6) left.delete(q), s.push(q);
    stretches.push(s.sort((p, q) => p.at - q.at || p.tile - q.tile));
  }
  const rocks = new Map<number, Rock[]>();
  const put = (p: Place, [, shape, wide, reach, depth, lean]: Item, seed: number) => {
    const r = (k: number) => hash(seed, k, 7);
    let w = wide * (0.9 + 0.2 * r(1));
    // Short of the bridges' own flanks, whose plain wall its end would cut off sharply.
    const near = Math.min(...[-1, 1].map((k) => bridge(p.x - p.dir[1] * w * k, p.z + p.dir[0] * w * k)));
    if (near < 0.7) w -= 0.7 - near;
    // A wide one turns no corner of the rim: its end stood out beside it there, as more ground.
    const turns = () => w > 0.7 && [-0.8, 0.8].some((k) => {
      const [ex, ez] = [p.x - p.dir[1] * w * k, p.z + p.dir[0] * w * k];
      const [dx, dz] = slope(ex, ez);
      return (dx + dz) * Math.SQRT1_2 < 0.42 || narrow(ex, ez);
    });
    while (turns() && w > wide * 0.55) w -= 0.2;
    if (w < wide * 0.55 || turns()) return;
    // Never into another wall nor a bridge, wherever it leans.
    let out = reach * (0.92 + 0.16 * r(2));
    for (let d = 0.8; d < out + 0.6; d += 0.3) if (clear(p.x + p.dir[0] * d, p.z + p.dir[1] * d) < Math.min(0.5, d * 0.35)) out = Math.min(out, d - 0.6);
    if (out < 0.5 || bridge(p.x + p.dir[0] * out * 0.5, p.z + p.dir[1] * out * 0.5) < Math.min(1, w * 0.7) + 0.2) return;
    const rock: Rock = { x: p.x, z: p.z, dir: p.dir, wide: w, reach: out, depth, lean: lean + 0.08 * (r(3) - 0.5), end: 0, shape, seed };
    rock.end = Math.min(7.3, depth + (shape === 'column' ? 3.8 + 2.8 * r(4) : 4.4 + 2.4 * r(4)));
    const mine = rocks.get(p.tile);
    if (mine) mine.push(rock);
    else rocks.set(p.tile, [rock]);
  };
  for (const s of stretches) {
    const [a, b] = [s[0], s[s.length - 1]];
    const by = (p: Place) => bridge(p.x, p.z) < 1.6;
    // From a bridge on, as on the mock-up; between two, each its half.
    const from = by(b) && !by(a) ? [-1] : by(a) && !by(b) ? [1] : by(a) ? [1, -1] : [1];
    const far = (b.at - a.at) / from.length;
    for (const way of from)
      for (let n = 0; n * SET < far; n++)
        for (const [k, item] of ((way > 0) === !(n % 2) ? RIGHT : LEFT).entries()) {
          const off = n * SET + item[0];
          if (off > far) continue;
          const at = way > 0 ? a.at + off : b.at - off;
          const p = s.reduce((m, q) => (Math.abs(q.at - at) < Math.abs(m.at - at) ? q : m));
          put(p, item, (hash(a.tile, b.tile, 3) * 1e6 + n * 64 + k + (way > 0 ? 32 : 0)) | 0);
        }
  }
  return { rocks, hollow, dark };
}

/** Added to every rock's `sink`, so the shaders tell them from the walls (0). */
export const SUNK = 100;

type Point = [x: number, y: number, z: number];
/** One triangle: its points, their light (1: the rock's own), a way it faces, and their `sink` (drawRock), from SUNK up. */
export type Face = (p: [Point, Point, Point], light: [number, number, number], facing: Point, sink: [number, number, number]) => void;

/**
 * Draws a rock under a lip at height `top`: its worn top, sloping out from the lip in uneven beds, then its sides, down
 * till they are gone into the dark. `sink`: how much deeper than it lies a point is drawn into it. `coarse`: fewer rows.
 */
export function drawRock(rock: Rock, top: number, coarse: boolean, face: Face): void {
  const { x, z, dir: [ox, oz], wide, reach, depth, lean, end, shape, seed } = rock;
  const r = (k: number) => hash(seed, k, 11);
  const keys = SHAPES[shape];
  const [lx, lz] = [-oz, ox]; // to the left of the view
  const skew = shape === 'column' ? 0 : (r(4) < 0.5 ? -1 : 1) * (0.15 + 0.3 * r(4)); // one side stands out further than the other
  // Its outline: the half that stands out of the wall, blunt corners between worn faces.
  const faces = shape === 'column' ? 4 : 6;
  const hard = Array.from({ length: faces + 1 }, (_, i) => {
    const a = -1.9 + (3.8 * (i + (i && i < faces ? (r(20 + i) - 0.5) * 0.9 : 0))) / faces;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const k = (0.84 + 0.32 * r(40 + i)) / Math.pow(Math.abs(c) ** 3 + Math.abs(s) ** 3, 1 / 3);
    // A slab comes to a point, aside of its middle.
    const prow = shape === 'slab' ? 1.18 - 0.75 * Math.abs(s - skew) : 1 + skew * s;
    return { out: c * k * prow, side: s * k, dark: (1 - 0.6 * step(0.8, 1.6, Math.abs(a))) * (1 - 0.62 * step(0, 0.8, -s)) }; // its right side in the shade
  });
  const n = coarse ? faces * 2 : Math.max(faces * 2, Math.min(22, Math.round(8 + wide * 7)));
  const corners = Array.from({ length: n + 1 }, (_, i) => {
    const at = (f: number) => {
      const g = Math.min(faces, Math.max(0, f));
      const j = Math.min(faces - 1, Math.floor(g));
      const [m, q, k] = [hard[j], hard[j + 1], g - j];
      return [m.out + (q.out - m.out) * k, m.side + (q.side - m.side) * k, m.dark + (q.dark - m.dark) * k];
    };
    const f = (i / n) * faces;
    const [p, q, s] = [at(f - 0.18), at(f), at(f + 0.18)]; // the corners knocked off
    const [out, side, dark] = q.map((v, k) => (p[k] + 2 * v + s[k]) / 4);
    // Where the water ran: gullies down its sides, none on its brink.
    return { out, side, dark, gully: Math.max(0, wave(seed, i * 0.62, 5) - 0.45) / 0.55 };
  });
  const place = (out: number, side: number, y: number): Point => [x + ox * out + lx * side, top + y, z + oz * out + lz * side];
  // How deep its top lies, by how far out and aside (shares of its reach and width): at the lip along the wall, down to
  // its front edge.
  const back = depth > 1 ? depth - 0.35 : 0.04;
  const tilt = (r(2) - 0.5) * 0.3;
  const topAt = (out: number, side: number): number =>
    -(back + (depth - back) * 0.7 * Math.pow(Math.max(0, Math.min(1, out)), 1.1 + 0.9 * r(6)) + ((shape === 'column' ? 0.08 : 0.25) + tilt * Math.sign(side)) * Math.min(1, Math.abs(side)) ** 3 * Math.min(0.6, depth));
  // Worn back bed by bed: each a thin plate, its edge scalloped, lying on the next.
  const beds = coarse ? [0.6] : shape === 'column' ? [0.55, 0.82] : [0.5, 0.72, 0.89];
  const rings: { at: (i: number) => number; fallen: number; light: number }[] = beds.flatMap((k, b) => {
    const at = (i: number) => k + (wave(seed + b * 97, i * 0.5, 29) - 0.5) * 0.3 * (1.1 - k * 0.6);
    return [{ at, fallen: b, light: 1.06 }, { at: (i) => at(i) + 0.035, fallen: b + 1, light: 0.66 }];
  });
  rings.push({ at: () => 1, fallen: beds.length, light: 1 });
  const fall = Math.min(0.12, ((depth - back) * 0.55) / beds.length);
  const grid = rings.map((ring) =>
    corners.map((c, i): Point => {
      const s = Math.min(1, ring.at(i));
      return place(c.out * s * reach, c.side * s * wide, topAt(c.out * s, c.side * s) - fall * ring.fallen);
    }),
  );
  const mid = place(0, 0, -back);
  const up: Point = [0, 1, 0];
  const darkOn = (c: { dark: number }) => (0.3 + 0.38 * c.dark) * (depth > 1 ? 1.25 : 1); // the low ones catch the light
  for (let i = 0; i < n; i++) {
    const [m, q] = [corners[i], corners[i + 1]];
    face([mid, grid[0][i], grid[0][i + 1]], [0.45, darkOn(m), darkOn(q)], up, [SUNK, SUNK, SUNK]);
    for (let j = 1; j < rings.length; j++) {
      const [a, b, c, d] = [grid[j - 1][i], grid[j - 1][i + 1], grid[j][i + 1], grid[j][i]];
      const [k0, k1] = [rings[j - 1].light, rings[j].light];
      face([a, b, c], [darkOn(m) * k0, darkOn(q) * k0, darkOn(q) * k1], up, [SUNK, SUNK, SUNK]);
      face([a, c, d], [darkOn(m) * k0, darkOn(q) * k1, darkOn(m) * k1], up, [SUNK, SUNK, SUNK]);
    }
  }
  // Its sides, bed by bed: the hard ones stand out as thin ledges, the tender ones are worn back, their shade between.
  const edge = grid[rings.length - 1];
  const gone = end - depth;
  // Drawn into the dark as if it lay deeper, so each is gone at its own depth.
  const sink = (u: number) => SUNK + Math.max(0, u) * ((6.25 - end) / gone);
  const outline = (u: number) => {
    let k = 1;
    while (k < keys.length - 1 && keys[k][0] < u) k++;
    const [a, b] = [keys[k - 1], keys[k]];
    const f = Math.min(1, (u - a[0]) / (b[0] - a[0]));
    return [1, 2, 3].map((j) => a[j] + (b[j] - a[j]) * f);
  };
  const row = (u: number, bed: number, jut: number, light: number) => {
    const [o, w, aside] = outline(u);
    const worn = step(0.3, 1.4, u);
    // Dark where it draws in under itself.
    const under = shape === 'slab' ? 0.55 * step(0.36, 0.55, u) * (1 - 0.55 * step(0.8, 2.6, u)) : shape === 'shoulder' ? 0.3 * step(0.35, 0.7, u) : 0;
    return {
      u,
      p: corners.map((c, i): Point => {
        const own = 1 + (wave(seed + bed * 13, i * 0.7, 17) - 0.5) * 0.13 - 0.3 * c.gully * worn;
        const [po, ps] = [c.out * o * reach * own, c.side * w * wide * own];
        const l = Math.hypot(po, ps) || 1;
        const y = -depth - u + (edge[i][1] - top + depth) * Math.max(0, 1 - u / 1.6) + (wave(seed + 7, i * 0.5, 19) - 0.5) * 0.12 * worn;
        return place(po + (po / l) * jut, ps + (ps / l) * jut + aside * wide + lean * u, y);
      }),
      light: corners.map((c) => c.dark * (0.8 - under) * light * (1 - 0.55 * c.gully * worn)),
    };
  };
  let last = { u: 0, p: edge, light: corners.map((c) => c.dark * 0.95) };
  const join = (next: typeof last) => {
    for (let i = 0; i < n; i++) {
      const [s, f] = [(corners[i].side + corners[i + 1].side) / 2, (corners[i].out + corners[i + 1].out) / 2];
      const facing: Point = [ox * f + lx * s, 0, oz * f + lz * s];
      const [s0, s1] = [sink(last.u), sink(next.u)];
      face([last.p[i], last.p[i + 1], next.p[i + 1]], [last.light[i], last.light[i + 1], next.light[i + 1]], facing, [s0, s0, s1]);
      face([last.p[i], next.p[i + 1], next.p[i]], [last.light[i], next.light[i + 1], next.light[i]], facing, [s0, s1, s1]);
    }
    last = next;
  };
  for (let u = 0, bed = 0; u < gone + 0.2; bed++) {
    const thick = (0.1 + 0.17 * hash(seed, bed, 13)) * (1 + u * 0.35) * (coarse ? 2.2 : 1);
    const jut = bed ? (hash(seed, bed, 15) - 0.6) * (shape === 'column' ? 0.08 : 0.14) : 0;
    if (bed) join(row(u + 0.015, bed, jut, 1.08));
    u += thick;
    join(row(u, bed, jut - 0.015, 0.7));
  }
  if (shape !== 'shoulder') return;
  // Scree on its top.
  for (let k = 0; k < 9; k++) {
    const size = 0.07 + 0.22 * r(60 + k) ** 2;
    const [o, s] = [0.4 + 0.4 * r(70 + k), (r(80 + k) - 0.5) * 1.1];
    const [cx, cy, cz] = place(o * reach, s * wide, topAt(o, s) - fall * beds.length * 0.7 + size * 0.4);
    const turn = 6.28 * r(90 + k);
    // A squat block, its corners knocked about.
    const p = [0, 1].flatMap((h) => [0, 1, 2, 3].map((q): Point => {
      const e = size * (0.8 + 0.4 * hash(seed + k, h * 4 + q, 19)) * (h ? 0.75 : 1);
      return [cx + Math.cos(turn + q * 1.571) * e, cy + (h ? 0.55 : -0.6) * size * (0.8 + 0.4 * hash(seed + k, q, 21)), cz + Math.sin(turn + q * 1.571) * e];
    }));
    const quad = (a: number, b: number, c: number, d: number, f: Point, l: number) => {
      face([p[a], p[b], p[c]], [l, l, l], f, [SUNK, SUNK, SUNK]);
      face([p[a], p[c], p[d]], [l, l, l], f, [SUNK, SUNK, SUNK]);
    };
    quad(4, 5, 6, 7, up, 0.95);
    for (let q = 0; q < 4; q++) quad(q, (q + 1) % 4, 4 + ((q + 1) % 4), 4 + q, [Math.cos(turn + (q + 0.5) * 1.571), 0, Math.sin(turn + (q + 0.5) * 1.571)], 0.75);
  }
}
