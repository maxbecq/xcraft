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

/** Each kind's outline down from its front edge: depth, then its share of the reach and of the width there. */
const SHAPES = {
  // A broad slab hanging over a stem that narrows as it goes down.
  slab: [[0, 1, 1], [0.3, 0.98, 0.98], [0.42, 0.74, 0.9], [1.3, 0.55, 0.7], [2.4, 0.42, 0.46], [2.6, 0.62, 0.54], [6.5, 0.8, 0.5]],
  // A buttress, one shoulder down it.
  buttress: [[0, 1, 1], [1, 1.02, 0.98], [1.25, 0.88, 0.88], [2.6, 0.95, 0.94], [2.8, 1.15, 1.12], [6.5, 1.35, 1.25]],
  // A narrow rib of the wall.
  column: [[0, 1, 1], [1.6, 1.1, 1.02], [1.8, 1.3, 1.15], [6.5, 1.8, 1.4]],
  // A low shoulder, bearing scree.
  shoulder: [[0, 1, 1], [0.4, 0.98, 0.98], [0.7, 0.86, 0.88], [6.5, 1.15, 1.05]],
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
      let w = wide[0] + (wide[1] - wide[0]) * r(1);
      // Short of the bridges' own flanks, whose plain wall its end would cut off sharply.
      const near = Math.min(...[-1, 1].map((k) => bridge(p.x - p.dir[1] * w * k, p.z + p.dir[0] * w * k)));
      if (near < 1) w -= 1 - near;
      if (w < wide[0] * 0.8) continue;
      if (placed.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < (o.wide + w) * apart(o))) continue;
      // Never into another wall nor a bridge, wherever it leans.
      let out = reach[0] + (reach[1] - reach[0]) * r(2);
      for (let d = 0.8; d < out + 0.6; d += 0.3) if (clear(p.x + p.dir[0] * d, p.z + p.dir[1] * d) < Math.min(0.5, d * 0.35)) out = Math.min(out, d - 0.6);
      if (out < 0.7 || bridge(p.x + p.dir[0] * out * 0.5, p.z + p.dir[1] * out * 0.5) < w * 0.8 + 0.5) continue;
      // A wide one turns no corner of the rim: its end stood out beside it there, as more ground.
      if (w > 0.7 && [-0.8, 0.8].some((k) => {
        const [ex, ez] = [p.x - p.dir[1] * w * k, p.z + p.dir[0] * w * k];
        const [dx, dz] = slope(ex, ez);
        return (dx + dz) * Math.SQRT1_2 < 0.55 || narrow(ex, ez);
      })) continue;
      const rock: Rock = { x: p.x, z: p.z, dir: p.dir, wide: w, reach: out, depth: depth[0] + (depth[1] - depth[0]) * r(3), end: 0, shape, seed };
      rock.end = Math.min(7.3, rock.depth + (shape === 'column' ? 2 + 4.5 * r(4) : 3.8 + 3 * r(4)));
      placed.push(rock);
      const mine = rocks.get(p.tile);
      if (mine) mine.push(rock);
      else rocks.set(p.tile, [rock]);
    }
  };
  pass('slab', [1.3, 3], [1.7, 2.5], [0.4, 0.65], 0.8, () => 1.35);
  pass('buttress', [0.8, 1.5], [1.1, 1.8], [0.5, 1.6], 0.5, () => 0.85);
  pass('shoulder', [0.9, 1.4], [1.7, 2.5], [2, 3.2], 0.7, (o) => (o.shape === 'shoulder' ? 1.7 : 0.6));
  pass('column', [0.3, 0.65], [0.6, 1.2], [0.4, 2.2], 0.9, (o) => (o.shape === 'shoulder' ? 0.2 : o.shape === 'column' ? 0.75 : 0.6));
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
  const { x, z, dir: [ox, oz], wide, reach, depth, end, shape, seed } = rock;
  const r = (k: number) => hash(seed, k, 11);
  const keys = SHAPES[shape];
  // To the left of the view, the way they all lean, each its own (the mock-up's slanted buttresses).
  const [lx, lz] = [-oz, ox];
  const lean = (shape === 'slab' ? 0.2 : 0.08) + 0.32 * r(1);
  const skew = shape === 'column' ? 0 : (r(4) < 0.5 ? -1 : 1) * (0.2 + 0.35 * r(4)); // one side stands out further than the other
  // Its outline: the half that stands out of the wall, a few flat faces between blunt corners (a rounder one read as a
  // drum, a notched one folded the beds into chevrons).
  const faces = shape === 'column' ? 4 : 5;
  const hard = Array.from({ length: faces + 1 }, (_, i) => {
    const a = (-1.85 + (3.7 * (i + (i && i < faces ? (r(20 + i) - 0.5) * 0.8 : 0))) / faces);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const k = (0.88 + 0.24 * r(40 + i)) / Math.pow(Math.abs(c) ** 3 + Math.abs(s) ** 3, 1 / 3);
    return { out: c * k * (1 + skew * s), side: s * k, dark: (1 - 0.65 * step(0.8, 1.6, Math.abs(a))) * (1 - 0.4 * step(0, 0.9, -s)) }; // its right side in the shade
  });
  const cut = shape === 'column' || coarse ? [0, 0.5] : [0, 0.35, 0.72];
  const corners = hard.slice(1).flatMap((q, i) => cut.map((f) => {
    const m = hard[i];
    const chip = f ? 1 + (r(50 + i * 3 + f) - 0.5) * 0.08 : 1;
    return { out: (m.out + (q.out - m.out) * f) * chip, side: (m.side + (q.side - m.side) * f) * chip, dark: m.dark + (q.dark - m.dark) * f };
  }));
  corners.push(hard[faces]);
  const n = corners.length - 1;
  const place = (out: number, side: number, y: number): Point => [x + ox * out + lx * side, top + y, z + oz * out + lz * side];
  // How deep its top lies, by how far out and aside (shares of its reach and width): at the lip along the wall, down to
  // its front edge.
  const back = shape === 'shoulder' ? depth - 0.4 : 0.04;
  const tilt = (r(2) - 0.5) * 0.3;
  const topAt = (out: number, side: number): number =>
    -(back + (depth - back) * 0.7 * Math.pow(Math.max(0, Math.min(1, out)), 1.1 + 0.9 * r(6)) + (0.25 + tilt * Math.sign(side)) * Math.min(1, Math.abs(side)) ** 3 * Math.min(1, depth));
  // Worn in a few beds, each edge at its own place, higher here and dying out there: two rings, its brink and its foot.
  const beds = shape === 'column' ? [] : coarse ? [0.4 + 0.4 * r(5)] : [0.3 + 0.25 * r(5), 0.62 + 0.2 * r(7)].slice(r(8) < 0.3 ? 1 : 0);
  const rings: { at: (i: number) => number; fallen: number; riser: boolean }[] = beds.flatMap((k, b) => {
    const at = (i: number) => k * (0.86 + 0.28 * hash(seed + i, b, 29));
    return [{ at, fallen: b, riser: false }, { at: (i) => at(i) + 0.04, fallen: b + 1, riser: true }];
  });
  rings.push({ at: () => 1, fallen: beds.length, riser: false });
  const step1 = ((depth - back) * 0.3) / Math.max(1, beds.length);
  // Each bed's step thins out here and there along its edge.
  const thin = (i: number, b: number) => 0.25 + 0.75 * hash(seed + (i >> 1), b, 31);
  const grid = rings.map((ring) =>
    corners.map((c, i): Point => {
      const s = ring.at(i);
      return place(c.out * s * reach, c.side * s * wide, topAt(c.out * s, c.side * s) - step1 * (ring.riser ? ring.fallen - 1 + thin(i, ring.fallen) : ring.fallen));
    }),
  );
  const mid = place(0, 0, -back);
  const up: Point = [0, 1, 0];
  const darkOn = (c: { dark: number }) => (0.3 + 0.38 * c.dark);
  for (let i = 0; i < n; i++) {
    const [m, q] = [corners[i], corners[i + 1]];
    face([mid, grid[0][i], grid[0][i + 1]], [0.5, 0.56, 0.56], up, [SUNK, SUNK, SUNK]);
    for (let j = 1; j < rings.length; j++) {
      const [a, b, c, d] = [grid[j - 1][i], grid[j - 1][i + 1], grid[j][i + 1], grid[j][i]];
      const riser = rings[j].riser ? 0.8 : 1;
      face([a, b, c], [darkOn(m) * riser, darkOn(q) * riser, darkOn(q) * riser], up, [SUNK, SUNK, SUNK]);
      face([a, c, d], [darkOn(m) * riser, darkOn(q) * riser, darkOn(m) * riser], up, [SUNK, SUNK, SUNK]);
    }
  }
  // Its sides: from that edge down, the rows level again a little lower.
  const edge = grid[rings.length - 1];
  let last = { u: 0, p: edge, dark: 1 };
  const gone = end - depth;
  // Drawn into the dark as if it lay deeper, so each is gone at its own depth.
  const sink = (u: number) => SUNK + Math.max(0, u) * ((6.25 - end) / gone);
  for (let k = 1; k < keys.length; k++) {
    const [a, b] = [keys[k - 1], keys[k]];
    const parts = Math.max(1, Math.round((b[0] - a[0]) / (coarse ? 0.8 : 0.4)));
    for (let h = 1; h <= parts; h++) {
      const t = h / parts;
      const u = a[0] + (b[0] - a[0]) * t;
      const j = k * 32 + h;
      const jut = (hash(seed, j, 13) - 0.5) * 0.11; // each bed in or out a little
      const [o, w] = [a[1] + (b[1] - a[1]) * t + jut, a[2] + (b[2] - a[2]) * t + jut];
      const p = corners.map((c, i): Point => {
        const own = 1 + (hash(seed + i, j, 17) - 0.5) * 0.08;
        const y = -depth - u + (edge[i][1] - top + depth) * Math.max(0, 1 - u / 1.6);
        return place(c.out * o * reach * own, c.side * w * wide * own + lean * u, y);
      });
      // Dark where it draws in under itself.
      const under = shape === 'slab' ? 0.6 * step(0.3, 0.45, u) * (1 - 0.6 * step(0.8, 2.6, u)) : shape === 'shoulder' ? 0.3 * step(0.4, 0.8, u) : 0;
      const row = { u, p, dark: 0.85 - under };
      for (let i = 0; i < n; i++) {
        const [m, q] = [corners[i], corners[i + 1]];
        const light = (e: { dark: number }, c: { dark: number }) => e.dark * c.dark;
        const [s, f] = [(m.side + q.side) / 2, (m.out + q.out) / 2];
        const facing: Point = [ox * f + lx * s, 0, oz * f + lz * s];
        const [s0, s1] = [sink(last.u), sink(u)];
        face([last.p[i], last.p[i + 1], p[i + 1]], [light(last, m), light(last, q), light(row, q)], facing, [s0, s0, s1]);
        face([last.p[i], p[i + 1], p[i]], [light(last, m), light(row, q), light(row, m)], facing, [s0, s1, s1]);
      }
      last = row;
      if (u > gone + 0.2) break;
    }
    if (last.u > gone + 0.2) break;
  }
  if (shape !== 'shoulder') return;
  // Scree on its top.
  for (let k = 0; k < 7; k++) {
    const size = 0.08 + 0.24 * r(60 + k) ** 2;
    const [o, s] = [0.4 + 0.4 * r(70 + k), (r(80 + k) - 0.5) * 1.1];
    const [cx, cy, cz] = place(o * reach, s * wide, topAt(o, s) - step1 * beds.length + size * 0.4);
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
