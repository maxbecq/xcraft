import { BufferGeometry, type Color, Float32BufferAttribute, MeshBasicMaterial } from 'three';
import { MarchingCubes } from 'three/examples/jsm/objects/MarchingCubes.js';
import { type GameMap, LEVEL_HEIGHT } from '../map';

/**
 * The rock under a giant natural bridge (Les Ponts; the user's pick 21/12, piste C, after the arches of Arches
 * National Park): a ring of rock round a wide oval window, wrapping under the bridge's top, on two feet that bulge out
 * under the rims and narrow down into the dark. Built in the bridge's own frame along its middle line (rim to rim, so a
 * diagonal or curved bridge gets no staircase) as a distance field, eroded in strata. For the eye only.
 */
export interface Wing {
  geometry: BufferGeometry;
  /** Where the bridge's middle is (tiles): the editor draws a wing with the piece of map holding it. */
  at: [number, number];
}

/** How far under the bridge's top the wing starts (hidden by the bridge's short flanks down to there). */
const WING_TOP = 0.8;
/** How far past each rim the grid reaches, for the feet (tiles). */
const FEET = 6;

/** Where the window's top is, under the bridge's top. */
const WINDOW_TOP = 3.2;

/** Smooth union and intersection of two distances (k: how wide the blend). */
const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
/** An ellipse's distance, near enough (exact on its axes, good close to it). */
const ellipse = (x: number, y: number, a: number, b: number) => {
  const k0 = Math.hypot(x / a, y / b);
  const k1 = Math.hypot(x / (a * a), y / (b * b));
  return k1 > 0 ? (k0 * (k0 - 1)) / k1 : -Math.min(a, b);
};
const roundBox = (x: number, y: number, a: number, b: number, r: number) => {
  const [qx, qy] = [Math.abs(x) - a + r, Math.abs(y) - b + r];
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
};

/** Every natural bridge's wing on `map` (its `arch` tiles over the chasm), `depth` deep under its top. */
export function bridgeWings(map: GameMap, depth: number, rock: Color, dark: Color): Wing[] {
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
  const wings: Wing[] = [];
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
    if (groups.length < 2) continue;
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
    if (hit < 0) continue;
    let pts: [number, number][] = [];
    for (let j = hit; j >= 0; j = from.get(j)!) pts.unshift([(j % W) + 0.5, Math.floor(j / W) + 0.5]);
    // From the rims' edges, not the end tiles' middles.
    const [ea, eb] = [mid(groups[ga]), mid(groups[gb])];
    pts[0] = [(pts[0][0] + ea[0]) / 2, (pts[0][1] + ea[1]) / 2];
    pts[pts.length - 1] = [(pts[pts.length - 1][0] + eb[0]) / 2, (pts[pts.length - 1][1] + eb[1]) / 2];
    for (let r = 0; r < 4; r++) pts = pts.map((p, k) => (k === 0 || k === pts.length - 1 ? p : [(pts[k - 1][0] + 2 * p[0] + pts[k + 1][0]) / 4, (pts[k - 1][1] + 2 * p[1] + pts[k + 1][1]) / 4]));
    if (pts.length < 2) continue;
    const len = [0];
    for (let k = 1; k < pts.length; k++) len.push(len[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    const span = len[len.length - 1];
    if (span < 3) continue;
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
    const sdf = (s0: number, y: number, t: number, hw = half(Math.min(span, Math.max(0, s0)))) => {
      const across = (d2: number, w: number, r: number) => {
        // A 2D shape (s, y) given a rounded thickness across: a box's distance with its corners r round.
        const [ax, ay] = [d2 + r, Math.abs(t) - w + r];
        return Math.min(Math.max(ax, ay), 0) + Math.hypot(Math.max(ax, 0), Math.max(ay, 0)) - r;
      };
      // The crown: the slab fills from the top down to the window's top, to the top's edges.
      const slab = across(roundBox(s0 - c, y + WINDOW_TOP / 2 + 0.3, c + 0.6, WINDOW_TOP / 2 + 0.7, 0.9), hw * 1.08, Math.min(hw, 1.2));
      // The ring round the window, closed: the rock under it goes out by the colour, darker down.
      const ring = across(ellipse(s0 - c, y - wy, R + RING, RY + RING), hw * 1.05, Math.min(hw, RING) * 0.9);
      let d = smin(ring, slab, 1.5);
      for (const [g, hwr] of [[-1, feetHalf[0]], [1, feetHalf[1]]]) {
        // A foot, each side: short and compact, flaring out from the window's middle down to its bottom, its own bottom round.
        const a = (s0 - c) * g;
        const outer = Math.min(span / 2 + FEET - 1, c + RING * 0.6 + 0.8 * Math.max(0, wy - y));
        const foot = smax(Math.max(a - outer, R * 0.35 - a, y + WINDOW_TOP), bottom - y, 1.5);
        d = smin(d, across(foot, hwr * 1.15, Math.min(hwr, 1.6)), 3.4);
      }
      // Nothing much under the window: the rock stops 2.5 below it, its bottom round. Then the window, a closed oval.
      d = smax(d, bottom - y, 1.2);
      d = smax(d, -ellipse(s0 - c, y - wy, R, RY), 0.9);
      // Erosion: broad bumps, and soft horizontal strata of uneven height, the tender ones set back.
      const n = Math.sin(1.3 * s0 + 0.7 * t + 1.1 * y) * Math.sin(0.9 * y - 0.6 * s0 + 0.4 * t) * 0.28;
      const k = strata(y);
      const tender = 0.5 + 0.5 * Math.sin(Math.floor(k) * 12.9898);
      d += n + (0.12 + tender * 0.22) * Math.pow(Math.sin(Math.PI * (k - Math.floor(k))), 2);
      return Math.max(d, y + WING_TOP); // never over the bridge's top
    };
    // The grid: the bridge's box, its feet and some, about 0.52 a cell along it (finer across: the grid is a cube).
    let hmax = 0.9;
    for (let k = 0; k <= span; k += 0.5) hmax = Math.max(hmax, half(k));
    const box = { s: [-FEET, span + FEET], y: [-depth - 0.6, 0.4], t: [-(hmax * 1.25 + 1), hmax * 1.25 + 1] };
    const N = Math.min(80, Math.max(40, Math.ceil(Math.max(box.s[1] - box.s[0], box.y[1] - box.y[0]) / 0.52)));
    const mc = new MarchingCubes(N, new MeshBasicMaterial(), false, false, 120000);
    mc.isolation = 0;
    const at = (i: number, r: number[]) => r[0] + ((r[1] - r[0]) * i) / (N - 1);
    const hws = Array.from({ length: N }, (_, x) => half(Math.min(span, Math.max(0, at(x, box.s)))));
    for (let z = 0; z < N; z++)
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++)
          mc.field[z * N * N + y * N + x] = x < 1 || y < 1 || z < 1 || x > N - 3 || y > N - 3 || z > N - 3 ? -1 : -sdf(at(x, box.s), at(y, box.y), at(z, box.t), hws[x]);
    mc.update();
    // From the grid's -1..1 to the frame; normals from the field's gradient, scaled by the cells, then laid as the line turns.
    const unit = (f: number, r: number[]) => r[0] + ((f + 1) * (N / 2) * (r[1] - r[0])) / (N - 1);
    const cell = [(box.s[1] - box.s[0]) / (N - 1), (box.y[1] - box.y[0]) / (N - 1), (box.t[1] - box.t[0]) / (N - 1)];
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const uv: number[] = [];
    for (let v = 0; v < mc.count; v++) {
      const [s0, y, t] = [unit(mc.positionArray[v * 3], box.s), unit(mc.positionArray[v * 3 + 1], box.y), unit(mc.positionArray[v * 3 + 2], box.t)];
      let [ns, ny, nt] = [mc.normalArray[v * 3] / cell[0], mc.normalArray[v * 3 + 1] / cell[1], mc.normalArray[v * 3 + 2] / cell[2]];
      const l = Math.hypot(ns, ny, nt) || 1;
      [ns, ny, nt] = [ns / l, ny / l, nt / l];
      const [x, zz] = along(s0);
      const [ax, az] = along(s0 - 0.4);
      const [bx, bz] = along(s0 + 0.4);
      const [tx, tz] = norm(bx - ax, bz - az);
      // Across = up × along turned (-tz, tx), as the frame's t.
      pos.push(x - tz * t, top + y, zz + tx * t);
      nor.push(tx * ns - tz * nt, ny, tz * ns + tx * nt);
      // Ambient occlusion: how much rock there is just off the surface; strata shaded band by band.
      const ao = Math.min(1, Math.max(0, sdf(s0 + ns * 0.9, y + ny * 0.9, t + nt * 0.9) / 0.9));
      const k = strata(y);
      const band = 0.9 + 0.2 * Math.sin(Math.floor(k) * 12.9898) * 0.5;
      const shade = (0.45 + 0.55 * ao) * band * (0.62 + 0.38 * Math.sin(Math.PI * (k - Math.floor(k))));
      const cc = rock.clone().lerp(dark, Math.min(1, Math.max(0, -y - 4) / 8)).multiplyScalar(shade * Math.max(0.06, 1 - Math.max(0, -y - 4) / 6));
      col.push(cc.r, cc.g, cc.b);
      uv.push((s0 + t) / 3, y / 3);
    }
    mc.geometry.dispose();
    (mc.material as MeshBasicMaterial).dispose();
    const out = new BufferGeometry();
    out.setAttribute('position', new Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new Float32BufferAttribute(nor, 3));
    out.setAttribute('color', new Float32BufferAttribute(col, 3));
    out.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    const m = along(span / 2);
    wings.push({ geometry: out, at: [m[0], m[1]] });
  }
  return wings;
}

function norm(x: number, z: number): [number, number] {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
}
