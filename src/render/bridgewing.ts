import { BufferGeometry, Color, Float32BufferAttribute, MeshBasicMaterial } from 'three';
import { MarchingCubes } from 'three/examples/jsm/objects/MarchingCubes.js';
import { PITCH } from '../camera';
import { type GameMap, LEVEL_HEIGHT } from '../map';
import { type Steps, whole } from './slices';

/**
 * The rock under a giant natural bridge (Les Ponts; the user's pick 21/12, piste C, after the arches of Arches
 * National Park): a ring of rock round a wide oval window, wrapping under the bridge's top, on two feet that bulge out
 * under the rims and narrow down into the dark. Built in the bridge's own frame along its middle line (rim to rim, so a
 * diagonal or curved bridge gets no staircase) as a distance field, eroded in strata. For the eye only.
 */
export interface Wing {
  geometry: BufferGeometry;
  /** The back of the middle bridge's hollow, its strata in its colours (their alpha: how much shows out of the dark). */
  back?: BufferGeometry;
  /** Where the bridge's middle is (tiles): the editor draws a wing with the piece of map holding it. */
  at: [number, number];
  /** Its bridge's tiles (indices into the map): under them, and by their ends, the wing is the rock. */
  tiles: number[];
}

/** Wings already built, by what they are built from (a bridge's tiles and the ground round them): an edit far off
 * builds none again. Only the last call's kept. */
let built = new Map<string, Wing | null>();

/** Frees the wings kept: a map or a planet that has none (Codex 22/12: the last map's stayed held). */
export function forgetBridgeWings(): void {
  for (const w of built.values()) w?.geometry.dispose(), w?.back?.dispose();
  built = new Map();
}

/** How far under the bridge's top the wing starts (hidden by the bridge's short flanks down to there). */
const WING_TOP = 0.8;
/** How far a bridge's flanks go under its top over a wing (terrain.ts): the rock below is the wing. */
export const BRIDGE_FLANK_DEPTH = 0.5;
/** How much of Thor's quake a bridge's flank takes at its foot over a wing, and its wing at its top: the same, so the
 * two never part where they meet (Codex 22/12: 0.69 and 0.60, each from its own height). terrain.ts and below. */
export const BRIDGE_JOINT_FUSE = 1 - BRIDGE_FLANK_DEPTH / LEVEL_HEIGHT;
/** How far past each rim the grid reaches, for the feet (tiles). */
const FEET = 6;

/** How much further out than the bridge's top its rock reaches on each side at its two ends, at its foot (tiles): it
 * stands on wide feet, seen past its rims, and is no wider than its top in its middle (the user, 22/12). */
const FLARE = 2.4;
/** How far to each side of its middle line it goes at most (tiles). */
const ACROSS = 14;

/** How far from a place the land's edge is looked for (tiles). */
const REACH = 6;
/** How far round a bridge the land shapes its feet (tiles): as far across as they go, and the blend with it. */
const LAND_ROUND = 11;

/** Where the window's top is, under the bridge's top. */
const WINDOW_TOP = 3.2;

/** Over a chasm with a floor: how thick the bridge is, and how far under its top its rock starts (its flanks' foot). */
const SLAB = 1.15;
const OPEN_TOP = 0.42;

/** The arch under the middle bridge's back foot, as the user picked it on the screen (22/12, sketch 3: « Je préfère
 * cette version […] la forme générale de l'arche est la bonne »): its outline as seen, across the view and up it from
 * the bridge's middle (tiles), from one foot over its crown to the other. The rock is hollowed inside it. */
const HOLLOW: [number, number][] = [[-7.38, -8.2], [-7.33, -3.94], [-7.09, -2.63], [-6.87, -2.14], [-6.6, -1.73], [-6.24, -1.15], [-5.86, -0.78], [-5.42, -0.51], [-4.89, -0.38], [-4.3, -0.45], [-3.64, -0.71], [-3.07, -1.15], [-2.5, -1.89], [-2.14, -2.63], [-1.92, -3.94], [-1.87, -8.2]];
/** The half-width, as read from the tiles, of the bridge it was drawn on (it has been widened since: backlog 472). */
const DRAWN_HALF = 2.4;
/** How far down as seen its back shows before the void's dark. */
const BACK_FOOT = -3;
/** The cliffs' cold shade, for the back's strata. */
const BACK_TINT = new Color(0x7b7690);
/** How far into the foot it goes (tiles). */
const HOLLOW_DEEP = 3;
/** The folds down the rock over it, as seen, « moins régulières » than the sketch's: each a line, its places (across, up)
 * downward, how wide its column turns into it, how deep it cuts, and whether it dies out before the arch. */
const FOLDS: { line: [number, number][]; wide: number; deep: number; stops?: boolean }[] = [
  { line: [[-6.42, 1.44], [-6.35, 0.98], [-6.15, 0.24], [-5.92, -0.41], [-5.68, -1.07]], wide: 0.17, deep: 0.4 },
  { line: [[-5.86, 1.27], [-5.76, 0.82], [-5.58, 0.26], [-5.5, -0.14]], wide: 0.09, deep: 0.2, stops: true },
  { line: [[-5.61, 1.8], [-5.43, 1.06], [-5.19, 0.32], [-4.99, -0.2], [-4.84, -0.74]], wide: 0.21, deep: 0.5 },
  { line: [[-5.05, 0.9], [-5.02, 0.45], [-4.94, -0.09], [-4.76, -0.66]], wide: 0.08, deep: 0.26 },
  { line: [[-4.73, 1.34], [-4.56, 0.82], [-4.45, 0.19]], wide: 0.12, deep: 0.28, stops: true },
  { line: [[-4.37, 1.27], [-4.25, 0.78], [-4.05, 0.16], [-3.84, -0.41], [-3.64, -1.07]], wide: 0.16, deep: 0.42 },
  { line: [[-3.84, 0.24], [-3.58, -0.2], [-3.22, -0.82], [-2.96, -1.4]], wide: 0.09, deep: 0.24 },
];
/** Where the rock over the arch is drawn anew with its folds, as seen: across from, to; how high up. Eased into the rest
 * over `EASE` tiles. */
const FACE = [-7.1, -2.3, 1.9];
const EASE = 0.7;
const [SIN, COS] = [Math.sin(PITCH), Math.cos(PITCH)];

/** Smooth union and intersection of two distances (k: how wide the blend). */
const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
/** Math.hypot of two, without its cost: the field asks it some million times. */
const len2 = (a: number, b: number) => Math.sqrt(a * a + b * b);
/** An ellipse's distance, near enough (exact on its axes, good close to it). */
const ellipse = (x: number, y: number, a: number, b: number) => {
  const k0 = len2(x / a, y / b);
  const k1 = len2(x / (a * a), y / (b * b));
  return k1 > 0 ? (k0 * (k0 - 1)) / k1 : -Math.min(a, b);
};
const roundBox = (x: number, y: number, a: number, b: number, r: number) => {
  const [qx, qy] = [Math.abs(x) - a + r, Math.abs(y) - b + r];
  return Math.min(Math.max(qx, qy), 0) + len2(Math.max(qx, 0), Math.max(qy, 0)) - r;
};

interface Drawn { pos: number[]; nor: number[]; col: number[]; uv: number[]; fuse: number; hollow: number[] }

/** How far a place is from the arch's outline, below 0 inside. */
const outline = (x: number, y: number) => {
  let [d, inside] = [Infinity, false];
  for (let i = 0, j = HOLLOW.length - 1; i < HOLLOW.length; j = i++) {
    const [[ax, ay], [bx, by]] = [HOLLOW[j], HOLLOW[i]];
    const k = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    d = Math.min(d, len2(x - ax - (bx - ax) * k, y - ay - (by - ay) * k));
    if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) inside = !inside;
  }
  return inside ? -d : d;
};
/** How high the arch is at a place across the view, and past its sides, how high its feet are. */
const archTop = (x: number) => {
  const k = Math.max(1, HOLLOW.findIndex((p) => p[0] >= x));
  const [a, b] = [HOLLOW[k - 1], HOLLOW[k]];
  return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
};
/** How deep the folds cut the rock at a place as seen (tiles), and how lit it is there (1: as the rock round them). */
const folds = (x: number, y: number): [number, number] => {
  let [cut, lit] = [0, 1];
  for (const { line, wide, deep, stops } of FOLDS) {
    const [y0, y1] = [line[0][1], line[line.length - 1][1]];
    if (y > y0 || y < y1) continue;
    const k = Math.max(1, line.findIndex((p) => p[1] <= y));
    const [a, b] = [line[k - 1], line[k]];
    const down = (y0 - y) / (y0 - y1);
    const off = x - a[0] - ((b[0] - a[0]) * (a[1] - y)) / (a[1] - b[1]) - 0.05 * Math.sin(5.3 * y + 9 * wide) - 0.025 * Math.sin(13 * y + deep);
    // Its column turns slowly into it, and the next starts at once.
    const own = Math.min(1, down * 1.7) * (stops ? Math.min(1, (1 - down) * 2.5) : 1) * (0.85 + 0.15 * Math.sin(7 * y + 20 * wide));
    const w = off < 0 ? wide * (0.6 + 0.4 * own) : 0.045;
    const f = Math.exp(-((off / w) ** 2)) * own;
    cut = Math.max(cut, f * deep);
    // Dark in the fold, the next column's edge catching the light.
    lit *= (1 - Math.min(0.92, 0.75 + 0.6 * deep) * (0.4 * f + 0.6 * own * Math.exp(-((off / 0.06) ** 2)))) * (off > 0 ? 1 + 1.3 * deep * own * Math.exp(-(((off - 0.15) / 0.11) ** 2)) : 1);
  }
  return [cut, lit];
};

/** Every natural bridge's wing on `map` (its `arch` tiles over the chasm), `depth` deep under its top; `cellSize`: the
 * grid's step along it (coarser: fewer triangles, quicker). A bridge too short or with one end only gets none. */
export const bridgeWings = (map: GameMap, depth: number, rock: Color, dark: Color, cellSize = 0.52): Wing[] => whole(bridgeWingSteps(map, depth, rock, dark, cellSize));

/** The same, a little at a time (render/slices.ts). `open`: over a chasm with a floor (render/chasmfloor.ts), a thin slab from
 * one bank to the other and nothing under it, or a bridge as short as it is wide read as one more cliff. */
export function* bridgeWingSteps(map: GameMap, depth: number, rock: Color, dark: Color, cellSize = 0.52, open = false): Steps<Wing[]> {
  const { width: W, height: H } = map;
  const arch = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && !!map.arch?.[y * W + x];
  const plain = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && !map.arch?.[y * W + x] && !map.chasm?.[y * W + x];
  const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  // How far each arch tile is from the void on either side: the bridge's half-width there.
  const toVoid = new Float32Array(W * H).fill(Infinity);
  const q: number[] = [];
  for (let i = 0; i < W * H; i++) if (map.chasm?.[i] && !map.arch?.[i]) (toVoid[i] = 0), q.push(i);
  for (let k = 0; k < q.length; k++) {
    const i = q[k];
    for (const [dx, dy] of N8) {
      const [x, y] = [(i % W) + dx, Math.floor(i / W) + dy];
      if (!arch(x, y)) continue;
      const nd = toVoid[i] + (dx && dy ? 1.41 : 1);
      if (nd < toVoid[y * W + x]) (toVoid[y * W + x] = nd), q.push(y * W + x);
    }
  }
  // How far a place is from the land's edge, over the void or a bridge; under the land, below 0.
  const isLand = (x: number, y: number) => plain(Math.min(W - 1, Math.max(0, x)), Math.min(H - 1, Math.max(0, y)));
  // The same with the bridges' tops as land (`open`).
  const isTop = (x: number, y: number) => isLand(x, y) || arch(x, y);
  type Edge = { of: (x: number, y: number) => boolean; corners: Map<number, number> };
  const [landEdge, topEdge, archEdge]: Edge[] = [isLand, isTop, arch].map((of) => ({ of, corners: new Map() }));
  const cornerShore = ({ of, corners }: Edge, cx: number, cy: number): number => {
    const key = (cy + 64) * 8192 + cx + 64;
    let d = corners.get(key);
    if (d !== undefined) return d;
    const inland = [[0, 0], [-1, 0], [0, -1], [-1, -1]].filter(([dx, dy]) => of(cx + dx, cy + dy)).length;
    d = REACH;
    if (inland && inland < 4) d = 0;
    else
      for (let y = cy - REACH; y < cy + REACH; y++)
        for (let x = cx - REACH; x < cx + REACH; x++) if (of(x, y) !== !!inland) d = Math.min(d, Math.hypot(Math.max(0, x - cx, cx - x - 1), Math.max(0, y - cy, cy - y - 1)));
    if (inland) d = -d;
    corners.set(key, d);
    return d;
  };
  const shoreAt = (e: Edge, x: number, y: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [x - i, y - j];
    return (cornerShore(e, i, j) * (1 - u) + cornerShore(e, i + 1, j) * u) * (1 - v) + (cornerShore(e, i, j + 1) * (1 - u) + cornerShore(e, i + 1, j + 1) * u) * v;
  };
  const shore = (x: number, y: number, e = landEdge) => (2 * shoreAt(e, x, y) + shoreAt(e, x - 0.8, y) + shoreAt(e, x + 0.8, y) + shoreAt(e, x, y - 0.8) + shoreAt(e, x, y + 0.8)) / 6;
  const wings: Wing[] = [];
  const kept = new Map<string, Wing | null>();
  const seen = new Uint8Array(W * H);
  for (let i0 = 0; i0 < W * H; i0++) {
    if (!map.arch?.[i0] || seen[i0]) continue;
    // One bridge: its tiles, and its ends (tiles on the plain ground), grouped.
    const part = [i0];
    seen[i0] = 1;
    for (let k = 0; k < part.length; k++)
      for (const [dx, dy] of N8.slice(0, 4)) {
        const [x, y] = [(part[k] % W) + dx, Math.floor(part[k] / W) + dy];
        if (arch(x, y) && !seen[y * W + x]) (seen[y * W + x] = 1), part.push(y * W + x);
      }
    // What it is built from: its tiles, their level, and what lies round them (rims, void: its ends), and how far each
    // arch tile there is from the void (its half-width), which can come from far off through another bridge's tiles
    // touching it on a corner (Codex 22/12: a dig two tiles off reused a stale wing).
    const round = new Set<number>();
    for (const i of part)
      for (const [dx, dy] of [[0, 0], ...N8]) {
        const [x, y] = [(i % W) + dx, Math.floor(i / W) + dy];
        if (x >= 0 && y >= 0 && x < W && y < H) round.add(y * W + x);
      }
    // And the land its feet spread along: its edge, wherever it runs near enough.
    const [xs, ys] = [part.map((i) => i % W), part.map((i) => Math.floor(i / W))];
    const beside = new Set<number>();
    for (let k = 0; k < part.length; k++)
      for (let y = Math.max(0, ys[k] - LAND_ROUND); y <= Math.min(H - 1, ys[k] + LAND_ROUND); y++)
        for (let x = Math.max(0, xs[k] - LAND_ROUND); x <= Math.min(W - 1, xs[k] + LAND_ROUND); x++) if (plain(x, y)) beside.add(y * W + x);
    const key = [W, H, depth, cellSize, open, rock.getHex(), dark.getHex(), map.level[part[0]], ...[...round].sort((a, b) => a - b).map((i) => `${i * 4 + (map.arch?.[i] ? 2 : 0) + (map.chasm?.[i] ? 1 : 0)}${map.arch?.[i] ? `:${Math.round(toVoid[i] * 100)}` : ''}`), 'land', ...[...beside].sort((a, b) => a - b)].join(',');
    let wing = built.get(key);
    yield;
    if (wing === undefined) wing = yield* oneWing(part);
    kept.set(key, wing);
    if (wing) wings.push(wing);
  }
  for (const [k, w] of built) if (w && !kept.has(k)) w.geometry.dispose(), w.back?.dispose();
  built = kept;
  return wings;

  function* oneWing(part: number[]): Steps<Wing | null> {
    const ends = part.filter((i) => N8.slice(0, 4).some(([dx, dy]) => plain((i % W) + dx, Math.floor(i / W) + dy)));
    const group = new Map<number, number>();
    const groups: number[][] = [];
    for (const e of ends) {
      if (group.has(e)) continue;
      const g = [e];
      group.set(e, groups.length);
      for (let k = 0; k < g.length; k++)
        for (const f of ends) if (!group.has(f) && Math.max(Math.abs((f % W) - (g[k] % W)), Math.abs(Math.floor(f / W) - Math.floor(g[k] / W))) <= 1) (group.set(f, groups.length), g.push(f));
      groups.push(g);
    }
    if (groups.length < 2) return null;
    const mid = (g: number[]) => [g.reduce((s, i) => s + (i % W), 0) / g.length + 0.5, g.reduce((s, i) => s + Math.floor(i / W), 0) / g.length + 0.5];
    let [ga, gb, far] = [0, 1, -1];
    for (let a = 0; a < groups.length; a++)
      for (let b = a + 1; b < groups.length; b++) {
        const [p, r] = [mid(groups[a]), mid(groups[b])];
        const dd = Math.hypot(p[0] - r[0], p[1] - r[1]);
        if (dd > far) [ga, gb, far] = [a, b, dd];
      }
    // Its middle line: the shortest way across its tiles from one end to the other, smoothed.
    const inPart = new Set(part);
    const from = new Map<number, number>();
    const bfs = [...groups[ga]];
    for (const s of bfs) from.set(s, -1);
    const goal = new Set(groups[gb]);
    let hit = -1;
    for (let k = 0; k < bfs.length && hit < 0; k++)
      for (const [dx, dy] of N8) {
        const [x, y] = [(bfs[k] % W) + dx, Math.floor(bfs[k] / W) + dy];
        const j = y * W + x;
        if (!inPart.has(j) || from.has(j)) continue;
        from.set(j, bfs[k]);
        if (goal.has(j)) {
          hit = j;
          break;
        }
        bfs.push(j);
      }
    if (hit < 0) return null;
    let pts: [number, number][] = [];
    for (let j = hit; j >= 0; j = from.get(j)!) pts.unshift([(j % W) + 0.5, Math.floor(j / W) + 0.5]);
    // From the rims' edges, not the end tiles' middles.
    const [ea, eb] = [mid(groups[ga]), mid(groups[gb])];
    pts[0] = [(pts[0][0] + ea[0]) / 2, (pts[0][1] + ea[1]) / 2];
    pts[pts.length - 1] = [(pts[pts.length - 1][0] + eb[0]) / 2, (pts[pts.length - 1][1] + eb[1]) / 2];
    for (let r = 0; r < 4; r++) pts = pts.map((p, k) => (k === 0 || k === pts.length - 1 ? p : [(pts[k - 1][0] + 2 * p[0] + pts[k + 1][0]) / 4, (pts[k - 1][1] + 2 * p[1] + pts[k + 1][1]) / 4]));
    if (pts.length < 2) return null;
    // On a wide bridge that way hugs its bends' inner rims: each of its places back to the middle between both rims.
    const rim = (x: number, z: number, dx: number, dz: number) => {
      let d = 0;
      while (d < ACROSS && arch(Math.floor(x + dx * d), Math.floor(z + dz * d))) d += 0.25;
      return d;
    };
    const wide = Math.max(...part.map((i) => (Number.isFinite(toVoid[i]) ? toVoid[i] : 0))) > 2.5;
    for (let r = 0; wide && r < 6; r++)
      pts = pts.map((p, k) => {
        if (k === 0 || k === pts.length - 1) return p;
        const [a, b] = [pts[k - 1], pts[k + 1]];
        const [tx, tz] = norm(b[0] - a[0], b[1] - a[1]);
        const [x, z] = [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
        const off = (rim(x, z, -tz, tx) - rim(x, z, tz, -tx)) / 2;
        // Half a tile at a time: by its ends one side runs on along the land, and the smoothing holds it back.
        const m = Math.min(0.5, Math.max(-0.5, off));
        return [x - tz * m, z + tx * m];
      });
    const len = [0];
    for (let k = 1; k < pts.length; k++) len.push(len[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    const span = len[len.length - 1];
    if (span < 3) return null;
    // Its half-width along the line, read from the tiles under it, smoothed.
    const halfAt = (s: number) => {
      const [x, z] = along(s);
      const i = Math.floor(z) * W + Math.floor(x);
      return Number.isFinite(toVoid[i]) && arch(Math.floor(x), Math.floor(z)) ? Math.max(0.9, toVoid[i] - 0.5) : 0.9;
    };
    const dir0 = norm(pts[0][0] - pts[Math.min(3, pts.length - 1)][0], pts[0][1] - pts[Math.min(3, pts.length - 1)][1]);
    const dir1 = norm(pts[pts.length - 1][0] - pts[Math.max(0, pts.length - 4)][0], pts[pts.length - 1][1] - pts[Math.max(0, pts.length - 4)][1]);
    function along(s: number): [number, number] {
      if (s <= 0) return [pts[0][0] - dir0[0] * s, pts[0][1] - dir0[1] * s];
      if (s >= span) return [pts[pts.length - 1][0] + dir1[0] * (s - span), pts[pts.length - 1][1] + dir1[1] * (s - span)];
      let k = 1;
      while (len[k] < s) k++;
      const t = (s - len[k - 1]) / (len[k] - len[k - 1] || 1);
      return [pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t];
    }
    const halves = Array.from({ length: Math.ceil(span / 0.5) + 1 }, (_, k) => halfAt(Math.min(span, k * 0.5)));
    const half = (s: number) => {
      const k = Math.min(halves.length - 1, Math.max(0, s / 0.5));
      let sum = 0;
      let n = 0;
      for (let j = Math.floor(k) - 3; j <= Math.floor(k) + 3; j++) if (j >= 0 && j < halves.length) (sum += halves[j]), n++;
      return sum / n;
    };
    const top = map.level[part[0]] * LEVEL_HEIGHT;
    // How much further each side of its top lies from the middle line than that half-width (a bend's outer side), so the
    // feet stand out past both its rims: read across the line to the void, smoothed.
    const sides = [1, -1].map((g) => halves.map((h, k) => {
      const s = Math.min(span, k * 0.5);
      const [x, z] = along(s);
      const [ax, az] = along(s - 0.4);
      const [bx, bz] = along(s + 0.4);
      const [tx, tz] = norm(bx - ax, bz - az);
      let d = 0;
      while (d < h + 1.8) {
        const [i, j] = [Math.floor(x - tz * g * (d + 0.25)), Math.floor(z + tx * g * (d + 0.25))];
        if (i < 0 || j < 0 || i >= W || j >= H || (map.chasm?.[j * W + i] && !map.arch?.[j * W + i])) break;
        d += 0.25;
      }
      return Math.max(0, d - h);
    }));
    const eased = sides.map((own) => own.map((_, k) => {
      const near = own.slice(Math.max(0, k - 3), k + 4);
      return near.reduce((sum, v) => sum + v, 0) / near.length;
    }));
    const further = (s: number, g: number) => {
      const own = eased[g > 0 ? 0 : 1];
      const f = Math.min(own.length - 1, Math.max(0, s / 0.5));
      const k = Math.min(own.length - 2, Math.floor(f));
      return own[k] + (own[k + 1] - own[k]) * (f - k);
    };

    // The rock as a distance field in the bridge's own frame: s along its middle line (0 and span at the rims), y under
    // its top, t across (to its left). Three pieces blended smoothly (a rounded slab under the top, a ring round an
    // oval window, two short feet flaring out by its bottom), the window cut out, the rock stopped a little under it, eroded by bumps and strata. Meshed by marching cubes, then laid along the line.
    const c = span / 2;
    // Strata index at a height: layers about 0.9 high, a little uneven (a 1D noise in y only).
    const strata = (y: number) => -y / 0.9 + 0.2 * Math.sin(1.3 * y) + 0.1 * Math.sin(3.1 * y + 1);
    const R = Math.max(1.2, span * 0.3); // the window: 0.6 of the span across, compact
    const RY = Math.max(1.1, R * 0.8);
    const wy = -(WINDOW_TOP + RY); // its middle
    const bottom = wy - RY - 2.5; // the wing's own bottom, under the window
    const RING = Math.max(1.6, Math.min(3, span * 0.11)); // the ring's thickness round it
    const feetHalf = [half(Math.max(0, c - R)), half(Math.min(span, c + R))];
    const ease = (a: number, b: number, v: number) => {
      const k = Math.min(1, Math.max(0, (v - a) / (b - a)));
      return k * k * (3 - 2 * k);
    };
    // The line's direction at s.
    const dirAt = (s0: number) => {
      const [ax, az] = along(s0 - 0.4);
      const [bx, bz] = along(s0 + 0.4);
      return norm(bx - ax, bz - az);
    };
    // A point of the frame (s, t) on the map. In a tight turn, never as far across on its inner side as the turn's middle:
    // past it the rock would fold back over itself (faces turned inside out, Codex 21/12). A gentle bend is never near it.
    const place = (s0: number, t: number): [number, number] => {
      const [x, zz] = along(s0);
      const [tx, tz] = dirAt(s0);
      const [cx0, cz0] = along(s0 - 1.5);
      const [cx1, cz1] = along(s0 + 1.5);
      const [ua, ub] = [norm(x - cx0, zz - cz0), norm(cx1 - x, cz1 - zz)];
      const turn = Math.acos(Math.min(1, ua[0] * ub[0] + ua[1] * ub[1]));
      const inner = Math.sign((ub[0] - ua[0]) * -tz + (ub[1] - ua[1]) * tx);
      // The turn's radius there (over arcs of 1.5): across past half of it on the inner side, eased so it never gets there.
      const r = turn > 1e-4 ? 1.5 / turn : Infinity;
      const ti = t * inner;
      const ta = ti > r / 2 ? inner * (r / 2) * (2 - Math.exp(1 - (2 * ti) / r)) : t;
      // Across = up × along turned (-tz, tx), as the frame's t.
      return [x - tz * ta, zz + tx * ta];
    };
    // How far across it goes.
    let hmax = 0.9;
    for (let k = 0; k <= span; k += 0.5) hmax = Math.max(hmax, half(k));
    // A bridge wider than the one the arch was drawn on: the arch's foot spreads as much further, to hold it.
    const wider = 0.8 * Math.max(0, half(c) - DRAWN_HALF);
    const tmax = Math.min(ACROSS, hmax * 1.25 + 4 + FLARE + wider);
    // The land it springs from, in the frame: how far a place is from its edge (below 0: under it), the tiles' corners
    // rounded off. Read once on a grid, as the frame's turns cost.
    const LAND = 0.5;
    const land = Array.from({ length: Math.ceil((span + 2 * FEET) / LAND) + 1 }, (_, i) => Array.from({ length: Math.ceil((2 * ACROSS) / LAND) + 1 }, (_, j) => shore(...place(i * LAND - FEET, j * LAND - ACROSS))));
    // How far under the top's own edge, and no further than it along its banks, on the same grid (`open`).
    const tops = open ? land.map((row, i) => row.map((_, j) => {
      const [x, z] = place(i * LAND - FEET, j * LAND - ACROSS);
      return Math.max(shore(x, z, topEdge), shore(x, z, archEdge) - 0.5);
    })) : land;
    const landAt = (s0: number, t: number, grid = land) => {
      const [a, b] = [Math.min(land.length - 1.001, Math.max(0, (s0 + FEET) / LAND)), Math.min(land[0].length - 1.001, Math.max(0, (t + ACROSS) / LAND))];
      const [i, j] = [Math.floor(a), Math.floor(b)];
      return (grid[i][j] * (1 - a + i) + grid[i + 1][j] * (a - i)) * (1 - b + j) + (grid[i][j + 1] * (1 - a + i) + grid[i + 1][j + 1] * (a - i)) * (b - j);
    };
    // The middle bridge's hollow: where a place stands across the view and towards it, from the bridge's middle.
    const middle = along(c);
    // Drawn on a bridge DRAWN_HALF wide each side: on a wider one, as far out from its rim (across the view, to the left).
    const out0 = (half(c) - DRAWN_HALF) * Math.SQRT1_2;
    const eye = [middle[0] - out0, middle[1] + out0];
    // One that runs towards the view: across it, the outline would not lie on its foot.
    const run = norm(pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1]);
    const hollowed = !open && Math.hypot(middle[0] - W / 2, middle[1] - H / 2) < 2 && Math.abs(run[0] + run[1]) * Math.SQRT1_2 > 0.85;
    const seen = land.map((row, i) => row.map((_, j) => {
      const [x, z] = place(i * LAND - FEET, j * LAND - ACROSS);
      return [(x - eye[0] - z + eye[1]) * Math.SQRT1_2, (x - eye[0] + z - eye[1]) * Math.SQRT1_2];
    }));
    // Where a place stands as seen from the bridge's middle: across, up, and towards the view.
    const viewAt = (s0: number, y: number, t: number): [number, number, number] => {
      const [x, near] = seenAt(s0, t);
      return [x, y * COS - near * SIN, near];
    };
    function seenAt(s0: number, t: number): [number, number] {
      const [a, b] = [Math.min(land.length - 1.001, Math.max(0, (s0 + FEET) / LAND)), Math.min(land[0].length - 1.001, Math.max(0, (t + ACROSS) / LAND))];
      const [i, j] = [Math.floor(a), Math.floor(b)];
      const [p, q, u, v] = [seen[i][j], seen[i + 1][j], seen[i][j + 1], seen[i + 1][j + 1]];
      const at = (k: number) => (p[k] * (1 - a + i) + q[k] * (a - i)) * (1 - b + j) + (u[k] * (1 - a + i) + v[k] * (a - i)) * (b - j);
      return [at(0), at(1)];
    }
    type Rock = 'hollowed' | 'stood' | 'smooth';
    const sdf = (s0: number, y: number, t: number, as: Rock = 'hollowed') => column(s0, t, as)(y);
    // The field down one place of the frame: all that does not change with the height worked out once.
    function column(s0: number, t: number, as: Rock = 'hollowed'): (y: number) => number {
      if (open) {
        // Its slab, thicker against its banks, which are the chasm's own walls.
        const [side, end] = [landAt(s0, t, tops) + 4 * ease(tmax - 1, tmax - 0.3, Math.abs(t)), Math.abs(s0 - c)];
        const thick = SLAB + 0.25 * Math.sin(1.9 * s0 + 0.8 * t) * Math.sin(1.1 * t - 0.7 * s0) + 1.8 * ease(c - 1.5, c + 0.3, end);
        return (y) => {
          const k = strata(y);
          const bed = 0.16 * Math.sin(Math.PI * (k - Math.floor(k))) ** 2 + 0.2 * Math.sin(1.3 * s0 + 0.7 * t + 1.1 * y) * Math.sin(0.9 * y - 0.6 * s0 + 0.4 * t);
          return Math.max(smax(side, -y - thick, 0.4) + bed, y + OPEN_TOP);
        };
      }
      const own = half(Math.min(span, Math.max(0, s0)));
      const splay = (FLARE + (hollowed && wider ? wider * ease(0, -2, seenAt(s0, t)[0]) : 0) + further(s0, t)) * (1 - ease(0, span * 0.36, Math.min(s0, span - s0)));
      const at = Math.abs(t);
      // A 2D shape (s, y) given a rounded thickness across: a box's distance with its corners r round.
      const across = (d2: number, w: number, r: number) => {
        const [ax, ay] = [d2 + r, at - w + r];
        return Math.min(Math.max(ax, ay), 0) + len2(Math.max(ax, 0), Math.max(ay, 0)) - r;
      };
      const shoreD = landAt(s0, t) + 0.5 + 4 * ease(tmax - 3, tmax - 0.5, at);
      const [x, near] = hollowed && as === 'hollowed' ? seenAt(s0, t) : [0, 1];
      const cut = near < 1 && x > HOLLOW[0][0] && x < HOLLOW[HOLLOW.length - 1][0] ? HOLLOW_DEEP * ease(1, 0, near) : 0;
      const gully = 2.1 * s0 + 1.7 * Math.sin(0.8 * s0);
      return (y) => {
        const flare = splay * (ease(0.5, 2.2, -y) * 0.55 + ease(1.8, 7, -y) * 0.75);
        const hw = own + flare;
        // The crown: the slab fills from the top down to the window's top, to the top's edges.
        const slab = across(roundBox(s0 - c, y + WINDOW_TOP / 2 + 0.3, c + 0.6, WINDOW_TOP / 2 + 0.7, 0.9), hw * 1.08, Math.min(hw, 1.2));
        // The ring round the window, closed: the rock under it goes out by the colour, darker down.
        const ring = across(ellipse(s0 - c, y - wy, R + RING, RY + RING), hw * 1.05, Math.min(hw, RING) * 0.9);
        let d = smin(ring, slab, 1.5);
        // A foot, each side: short and compact, flaring out from the window's middle down to its bottom, its own bottom round.
        const outer = Math.min(span / 2 + FEET - 1, c + RING * 0.6 + 0.8 * Math.max(0, wy - y));
        for (let g = -1; g < 2; g += 2) {
          const hwr = feetHalf[g < 0 ? 0 : 1];
          const a = (s0 - c) * g;
          const foot = smax(Math.max(a - outer, R * 0.35 - a, y + WINDOW_TOP), bottom - y, 1.5);
          d = smin(d, across(foot, hwr * 1.15 + flare, Math.min(hwr, 1.6)), 3.4);
        }
        // Nothing much under the window: the rock stops 2.5 below it, its bottom round. Then the window, a closed oval.
        d = smax(d, bottom - y, 1.2);
        d = smax(d, -ellipse(s0 - c, y - wy, R, RY), 0.9);
        // One rock with the chasm's walls (the user, 22/12: a gap showed between them): each foot spreads out along them,
        // wider the lower, no edge between.
        d = smin(d, shoreD, 0.8 + 4.2 * ease(0.6, 4, -y));
        const up = y * COS - near * SIN;
        if (cut && up < 0) d += cut * ease(0, 0.4, -outline(x, up));
        // Erosion: broad bumps, and soft horizontal strata of uneven height, the tender ones set back.
        const n = Math.sin(1.3 * s0 + 0.7 * t + 1.1 * y) * Math.sin(0.9 * y - 0.6 * s0 + 0.4 * t) * 0.28;
        // The feet's gullies, running down them.
        if (flare > 0.05) d += Math.min(1, flare) * 0.25 * Math.max(0, Math.sin(gully + 0.5 * y)) ** 2;
        if (as === 'smooth') return Math.max(d + 0.6 * n, y + WING_TOP);
        const k = strata(y);
        const tender = 0.5 + 0.5 * Math.sin(Math.floor(k) * 12.9898);
        d += n + (0.12 + tender * 0.22) * Math.pow(Math.sin(Math.PI * (k - Math.floor(k))), 2);
        return Math.max(d, y + WING_TOP); // never over the bridge's top
      };
    }
    // The grid: the bridge's box, its feet and some, about cellSize a cell along it (finer across: the grid is a cube).
    const box = { s: open ? [-1, span + 1] : [-FEET, span + FEET], y: [-depth - 0.6, 0.4], t: [-tmax, tmax] };
    // At most 80 cells a side (fewer in low quality, as its cells are coarser: Codex 22/12, a long bridge got as many).
    const N = Math.min(Math.round((80 * 0.52) / cellSize), Math.max(40, Math.ceil(Math.max(box.s[1] - box.s[0], box.y[1] - box.y[0]) / cellSize)));
    const field = new Float32Array(N * N * N);
    const at = (i: number, r: number[]) => r[0] + ((r[1] - r[0]) * i) / (N - 1);
    for (let z = 0; z < N; z++) {
      yield;
      for (let x = 0; x < N; x++) {
        const edge = x < 1 || z < 1 || x > N - 3 || z > N - 3;
        const down = edge ? null : column(at(x, box.s), at(z, box.t));
        for (let y = 0; y < N; y++) field[z * N * N + y * N + x] = !down || y < 1 || y > N - 3 ? -1 : -down(at(y, box.y));
      }
    }
    yield;
    // Its buffers as large as the surface needs: past them it counts on and leaves the rest unwritten (Codex 22/12: a
    // long narrow bridge, 8 868 points not a number). Tried at the usual size, then again at the size it counted.
    let cap = 120000;
    let mc: MarchingCubes;
    for (;;) {
      mc = new MarchingCubes(N, new MeshBasicMaterial(), false, false, cap);
      mc.isolation = 0;
      mc.field.set(field);
      mc.update();
      if (mc.count <= cap * 3) break;
      cap = Math.ceil(mc.count / 3) + 1;
      mc.geometry.dispose();
      (mc.material as MeshBasicMaterial).dispose();
    }
    // From the grid's -1..1 to the frame; normals from the field's gradient, scaled by the cells, then laid as the line turns.
    const unit = (f: number, r: number[]) => r[0] + ((f + 1) * (N / 2) * (r[1] - r[0])) / (N - 1);
    const step = 0.38 * cellSize;
    const cell = [(box.s[1] - box.s[0]) / (N - 1), (box.y[1] - box.y[0]) / (N - 1), (box.t[1] - box.t[0]) / (N - 1)];
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const uv: number[] = [];
    const fuse: number[] = [];
    const hollow: number[] = []; // how little it wears the cliffs' picture, and how lit the folds leave it
    // Where a place on the map stands in the frame.
    const line = hollowed ? Array.from({ length: Math.ceil((span + 2 * FEET) / 0.5) + 1 }, (_, k) => along(k * 0.5 - FEET)) : [];
    function inFrame(x: number, z: number): [number, number] {
      let [best, d] = [0, Infinity];
      for (let k = 0; k < line.length; k++) {
        const e = (line[k][0] - x) ** 2 + (line[k][1] - z) ** 2;
        if (e < d) (best = k), (d = e);
      }
      const s0 = best * 0.5 - FEET;
      const [tx, tz] = dirAt(s0);
      const [dx, dz] = [x - line[best][0], z - line[best][1]];
      return [s0 + dx * tx + dz * tz, dz * tx - dx * tz];
    }
    // A place seen at (x, up), that near to the view.
    function spot(x: number, up: number, near: number): [number, number, number] {
      return [eye[0] + (near + x) * Math.SQRT1_2, (up + near * SIN) / COS, eye[1] + (near - x) * Math.SQRT1_2];
    }
    // How near to the view the rock is first met there, or null; looked for from `from` on, if that is not in it.
    function meet(x: number, up: number, as: 'stood' | 'smooth', from = 0.75): number | null {
      const at = (near: number) => {
        const [px, y, pz] = spot(x, up, near);
        const [s0, t] = inFrame(px, pz);
        return y < 0 && Math.abs(t) < tmax ? sdf(s0, y, t, as) : 1;
      };
      let near = from < 0.75 && at(from) > 0 ? from : 0.75;
      while (near > -14 && at(near) > 0) near -= 0.25;
      if (near <= -14) return null;
      for (let step = 0.125, r = 0; r < 5; r++, step /= 2) near += at(near) > 0 ? -step : step;
      return near;
    }
    // How much of the face over the arch is drawn anew at a place as seen: none by its edges.
    function faceAt(x: number, up: number): number {
      return ease(0, EASE, Math.min(x - FACE[0], FACE[1] - x, FACE[2] - up));
    }
    // The face over the arch, down to its lip: the rock with few strata, its folds running down it, drawn along the view
    // so each lies where the user's sketch has it.
    function* hollowFace(): Steps<void> {
      const [nx, ny] = [Math.ceil((FACE[1] - FACE[0]) / (cellSize / 11)), Math.ceil(40 * (0.52 / cellSize))];
      const rows: ({ at: number[]; x: number; up: number; lit: number; w: number } | null)[][] = [];
      for (let i = 0; i <= nx; i++) {
        if (i % 8 === 0) yield;
        const x = FACE[0] + ((FACE[1] - FACE[0]) * i) / nx;
        const foot = archTop(x) - 0.02 + 0.03 * Math.sin(9 * x) + 0.02 * Math.sin(23 * x);
        let last = 0.75;
        rows.push(Array.from({ length: ny + 1 }, (_, j) => {
          const up = foot + ((FACE[2] - foot) * j) / ny;
          const [stood, smooth] = [meet(x, up, 'stood', last), meet(x, up, 'smooth', last)];
          last = stood === null ? 0.75 : stood + 1;
          if (stood === null || smooth === null) return null;
          const w = faceAt(x, up);
          const [deep, lit] = folds(x, up);
          const near = stood + (smooth - stood) * w - deep * w;
          const [px, y, pz] = spot(x, up, near);
          return { at: [px, Math.min(y, -WING_TOP), pz], x, up, lit: 1 + (lit - 1) * w, w };
        }));
      }
      yield;
      const drawn = rows.map((row, i) => row.map((p, j): Drawn | null => {
        const [a, b, c2, e] = [rows[Math.max(0, i - 1)][j], rows[Math.min(nx, i + 1)][j], row[Math.max(0, j - 1)], row[Math.min(ny, j + 1)]];
        if (!p || !a || !b || !c2 || !e) return null;
        const [u, v] = [[0, 1, 2].map((k) => b.at[k] - a.at[k]), [0, 1, 2].map((k) => e.at[k] - c2.at[k])];
        const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const l = Math.hypot(m[0], m[1], m[2]) || 1;
        const y = p.at[1];
        const cc = rock.clone().lerp(dark, Math.min(1, Math.max(0, -y - 4) / 8)).multiplyScalar(0.95 * p.lit * Math.max(0.06, 1 - Math.max(0, -y - 4) / 6));
        const col = [cc.r, cc.g, cc.b];
        if (p.w < 1) {
          // By its edges, shaded as the rock it goes on from.
          const [s0, t] = inFrame(p.at[0], p.at[2]);
          const [tx, tz] = dirAt(s0);
          const own = point(s0, y, t, (tx * m[0] + tz * m[2]) / l, m[1] / l, (tx * m[2] - tz * m[0]) / l).col;
          for (let k = 0; k < 3; k++) col[k] = own[k] + (col[k] - own[k]) * p.w;
        }
        return { pos: [p.at[0], top + y, p.at[2]], nor: m.map((k) => k / l), col, uv: [p.up / 5, (p.x + 0.35 * p.up) / 10], fuse: shakenAt(y), hollow: [0, p.lit] };
      }));
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < ny; j++) {
          const [a, b, c2, e] = [drawn[i][j], drawn[i + 1][j], drawn[i][j + 1], drawn[i + 1][j + 1]];
          if (a && b && c2) put(a), put(b), put(c2);
          if (b && c2 && e) put(b), put(e), put(c2);
        }
    }
    // The hollow's back: the rock as it stood, seen through the arch, set in a little; flat strata, dark under the lip and
    // gone into the void lower down.
    function* hollowBack(): Steps<BufferGeometry> {
      yield;
      const [xs, ups] = [HOLLOW.map((p) => p[0]), HOLLOW.map((p) => p[1])];
      const [x0, x1, up1, up0] = [Math.min(...xs) - 0.2, Math.max(...xs) + 0.2, Math.max(...ups) + 0.2, BACK_FOOT];
      const [nx, ny] = [Math.ceil((x1 - x0) / (cellSize / 4)), Math.ceil((up1 - up0) / (cellSize / 8))];
      const rows = Array.from({ length: ny + 1 }, (_, j) => Array.from({ length: nx + 1 }, (_, i): number[] | null => {
        const [x, up] = [x0 + ((x1 - x0) * i) / nx, up1 - ((up1 - up0) * j) / ny];
        const inside = -outline(x, up);
        if (inside < -0.25) return null;
        const near = meet(x, up, 'stood');
        if (near === null) return null;
        const [px, y, pz] = spot(x, up, near - 0.5);
        const wave = up + 0.05 * Math.sin(1.1 * x) + 0.025 * Math.sin(3.7 * x + 5 * up);
        const flat = (0.5 + 0.5 * Math.sin(15 * wave + 1.6 * Math.sin(4.1 * wave))) * (0.75 + 0.25 * Math.sin(2.3 * x + 3 * up));
        const cc = rock.clone().lerp(BACK_TINT, 0.8).multiplyScalar((0.14 + 0.34 * flat) * ease(0.05, 0.6, inside));
        return [px, top + y, pz, cc.r, cc.g, cc.b, ease(-0.1, 0.05, inside) * ease(up0, up0 + 1.9, up), x / 3, up / 3];
      }));
      const faces: number[][] = [];
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const [a, b, c2, e] = [rows[j][i], rows[j][i + 1], rows[j + 1][i], rows[j + 1][i + 1]];
          if (a && b && c2) faces.push(a, c2, b);
          if (b && c2 && e) faces.push(b, c2, e);
        }
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(faces.flatMap((p) => p.slice(0, 3)), 3));
      geo.setAttribute('color', new Float32BufferAttribute(faces.flatMap((p) => p.slice(3, 7)), 4));
      geo.setAttribute('uv', new Float32BufferAttribute(faces.flatMap((p) => p.slice(7)), 2));
      return geo;
    }
    const put = (p: Drawn) => (pos.push(...p.pos), nor.push(...p.nor), col.push(...p.col), uv.push(...p.uv), fuse.push(p.fuse), hollow.push(...p.hollow));
    const shakenAt = (y: number) => Math.min(BRIDGE_JOINT_FUSE, Math.max(0, BRIDGE_JOINT_FUSE - (-WING_TOP - 0.4 - y) / LEVEL_HEIGHT));
    // One point of the surface as drawn, from its place and its grid's normal.
    const point = (s0: number, y: number, t: number, ns: number, ny: number, nt: number): Drawn => {
      // The light's normal from the field itself at the point (a tetrahedron of samples, a step apart), not from the
      // grid's differences, which turn more faces against their light (Codex 21/12). The step goes with the cell: finer,
      // the field's small bumps the mesh has not got would turn as many. The colour's shading keeps the grid's normal.
      const [ga, gb, gc, gd] = [
        sdf(s0 + step, y - step, t - step),
        sdf(s0 - step, y - step, t + step),
        sdf(s0 - step, y + step, t - step),
        sdf(s0 + step, y + step, t + step),
      ];
      let [ls, ly, lt] = [ga - gb - gc + gd, -ga - gb + gc + gd, -ga + gb - gc + gd];
      const ll = Math.hypot(ls, ly, lt);
      [ls, ly, lt] = ll > 1e-9 ? [ls / ll, ly / ll, lt / ll] : [ns, ny, nt];
      const [x, zz] = place(s0, t);
      const [tx, tz] = dirAt(s0);
      // Thor's blows lift it as they do its top's flanks (all at their top, none a level down): at its own top as much
      // as their foot (BRIDGE_JOINT_FUSE), which it meets there, the same 0.4 further down wherever that foot lies, then
      // less down it at their rate.
      const shaken = shakenAt(y);
      // Ambient occlusion: how much rock there is just off the surface; strata shaded band by band.
      const ao = Math.min(1, Math.max(0, sdf(s0 + ns * 0.9, y + ny * 0.9, t + nt * 0.9) / 0.9));
      const k = strata(y);
      const band = 0.9 + 0.2 * Math.sin(Math.floor(k) * 12.9898) * 0.5;
      const shade = (0.45 + 0.55 * ao) * band * (0.62 + 0.38 * Math.sin(Math.PI * (k - Math.floor(k))));
      const cc = rock.clone().lerp(dark, Math.min(1, Math.max(0, -y - 4) / 8)).multiplyScalar(shade * Math.max(0.06, 1 - Math.max(0, -y - 4) / 6));
      // In the hollow the rock goes into the dark, and wears none of the cliffs' lit picture.
      let dim = 0;
      if (hollowed) {
        const [x, up, near] = viewAt(s0, y, t);
        if (near < 0.8) {
          // Dark behind the arch's lip.
          dim = ease(0, 0.06, -outline(x, up));
          cc.multiplyScalar(1 - 0.95 * dim);
        }
      }
      // Its underside goes into the dark, as what lies under it (render/chasmfloor.ts, bridgeShade).
      if (open) cc.multiplyScalar(1 - 0.93 * ease(0.1, 1.6, -landAt(s0, t, tops)) * ease(SLAB * 0.6, SLAB * 1.1, -y));
      // Along its sides as they splay out to its feet, one way at each end, so the picture is stretched on neither.
      return { pos: [x, top + y, zz], nor: [tx * ls - tz * lt, ly, tz * ls + tx * lt], col: [cc.r, cc.g, cc.b], uv: [(s0 + Math.min(1, Math.max(-1, (s0 - c) / (span * 0.2))) * Math.abs(t)) / 3, y / 3], fuse: shaken, hollow: [dim, 1] };
    };
    yield;
    for (let v = 0; v < mc.count; v++) {
      if (v % 512 === 0) yield;
      // The faces under the land: never seen.
      if (v % 3 === 0 && [0, 1, 2].every((k) => landAt(unit(mc.positionArray[(v + k) * 3], box.s), unit(mc.positionArray[(v + k) * 3 + 2], box.t)) < -0.35)) {
        v += 2;
        continue;
      }
      const corners = [0, 1, 2].map((k) => {
        const i = (v + k) * 3;
        const [ns, ny, nt] = [mc.normalArray[i] / cell[0], mc.normalArray[i + 1] / cell[1], mc.normalArray[i + 2] / cell[2]];
        const l = Math.hypot(ns, ny, nt) || 1;
        return [unit(mc.positionArray[i], box.s), unit(mc.positionArray[i + 1], box.y), unit(mc.positionArray[i + 2], box.t), ns / l, ny / l, nt / l] as [number, number, number, number, number, number];
      });
      v += 2;
      // In the hollow, behind its back, or under the face drawn anew over it.
      if (hollowed && corners.map((p) => viewAt(p[0], p[1], p[2])).every(([x, up, near]) => near < 1 && (outline(x, up) < -0.4 || faceAt(x, up) > 0.03))) continue;
      for (const p of corners) put(point(...p));
    }
    if (hollowed) yield* hollowFace();
    mc.geometry.dispose();
    (mc.material as MeshBasicMaterial).dispose();
    const out = new BufferGeometry();
    out.setAttribute('position', new Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new Float32BufferAttribute(nor, 3));
    out.setAttribute('color', new Float32BufferAttribute(col, 3));
    out.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    out.setAttribute('fuse', new Float32BufferAttribute(fuse, 1));
    out.setAttribute('hollow', new Float32BufferAttribute(hollow, 2));
    const m = along(span / 2);
    return { geometry: out, back: hollowed ? yield* hollowBack() : undefined, at: [m[0], m[1]], tiles: part };
  }
}

function norm(x: number, z: number): [number, number] {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
}
