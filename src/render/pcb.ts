/**
 * The layout of the Z creep's printed circuit board (the user 23/12, on the coloured creep: « peux tu améliorer le réalisme
 * des circuits électroniques et les rendre plus nets? »): buses of parallel tracks turning together at 45°, out of rows of
 * drilled pads, ending on drilled vias; resistors and capacitors on their solder pads. No chip: too human (Adrien 26/12,
 * « Enlever les puces informatiques du creep »; the user 27/12). Painted by creepmat.ts.
 */

/** The pattern's side, in track pitches and in tiles; it wraps. */
export const MAT = 128;
export const MAT_TILES = 16;

export type P = [number, number];
export interface Track { pts: P[]; w: number; glow: number; vias: [boolean, boolean] }
export interface Part { x: number; y: number; along: boolean; kind: 'resistor' | 'capacitor' }
export interface Board { tracks: Track[]; parts: Part[]; holes: P[]; stitches: P[] }

/** Half a part's length and width, and the pitch of the drilled pads. */
const HALF: P = [1.35, 0.55], PAD = 1.5;

/** A right-angled route with its corners cut at 45° over `c`. */
export function chamfer(pts: P[], c: number): P[] {
  const out: P[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, p, b] = [pts[i - 1], pts[i], pts[i + 1]];
    const la = Math.hypot(p[0] - a[0], p[1] - a[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    out.push([p[0] + ((a[0] - p[0]) / la) * c, p[1] + ((a[1] - p[1]) / la) * c], [p[0] + ((b[0] - p[0]) / lb) * c, p[1] + ((b[1] - p[1]) / lb) * c]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** The same route shifted sideways by `o`, mitred at each corner, so parallel tracks keep their pitch. */
export function offset(pts: P[], o: number): P[] {
  const nrm = (a: P, b: P): P => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  return pts.map(([x, y], i) => {
    const n1 = i ? nrm(pts[i - 1], pts[i]) : nrm(pts[0], pts[1]);
    const n2 = i < pts.length - 1 ? nrm(pts[i], pts[i + 1]) : n1;
    const k = o / (1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [x + (n1[0] + n2[0]) * k, y + (n1[1] + n2[1]) * k];
  });
}

/** A wide ribbon already on the board: its middle, half its width. */
export interface Artery { mid: P[]; half: number }

/** Lays the board out round the `arteries`, small buses branching off them: the same every time, nothing crosses nor
 * touches what it is not joined to. */
export function layBoard(arteries: Artery[]): Board {
  let seed = 23;
  const side = MAT, parts = 14;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const C = 4, NC = side * C; // occupancy cells to a pitch; the board wraps
  const taken = new Uint8Array(NC * NC);
  const disc = (x: number, y: number, r: number, set: boolean): boolean => {
    const rc = r * C, cx = x * C, cy = y * C;
    for (let j = Math.ceil(cy - rc); j <= cy + rc; j++)
      for (let i = Math.ceil(cx - rc); i <= cx + rc; i++) {
        if ((i - cx) ** 2 + (j - cy) ** 2 > rc * rc) continue;
        const c = (((j % NC) + NC) % NC) * NC + (((i % NC) + NC) % NC);
        if (set) taken[c] = 1;
        else if (taken[c]) return false;
      }
    return true;
  };
  const line = (pts: P[], r: number, set: boolean): boolean => {
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2) || 1;
      for (let k = 0; k <= n; k++) if (!disc(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, r, set)) return false;
    }
    return true;
  };
  const box = (x: number, y: number, w: number, h: number, set: boolean): boolean => {
    for (let j = 0; j <= h * 2; j++) if (!line([[x, y + j / 2], [x + w, y + j / 2]], 0.3, set)) return false;
    return true;
  };
  const board: Board = { tracks: [], parts: [], holes: [], stitches: [] };

  for (const { mid, half } of arteries) line(mid, half, true);

  // Rows of drilled pads, two by two, a pitch and a half apart.
  const rows: { x: number; y: number; n: number; along: boolean }[] = [];
  for (let i = 0; i < 400 && rows.length < 12; i++) {
    const n = int(4, 8), along = rnd() < 0.5, x = int(0, side - 1), y = int(0, side - 1);
    const [w, h] = along ? [n * PAD, 2 * PAD] : [2 * PAD, n * PAD];
    if (!box(x - 4, y - 4, w + 8 - PAD, h + 8 - PAD, false)) continue; // room for its buses to leave
    box(x - 0.6, y - 0.6, w - 0.3, h - 0.3, true);
    for (let k = 0; k < n; k++) for (const s of [0, PAD]) board.holes.push(along ? [x + k * PAD, y + s] : [x + s, y + k * PAD]);
    rows.push({ x, y, n, along });
  }

  /** `k` tracks side by side along a route, `pitch` apart, if there is room; `joined`: to a pad at its start. */
  const lay = (base: P[], k: number, w: number, joined: boolean, pitch = 1): boolean => {
    const glow = rnd();
    const lines = Array.from({ length: k }, (_, i) => {
      const l = offset(base, (i - (k - 1) / 2) * pitch);
      // their vias one step in, one step out, as they would not fit side by side
      for (const [e, n] of [[0, 1], [l.length - 1, l.length - 2]] as const)
        if (!(joined && !e) && i % 2) {
          const [a, b] = [l[e], l[n]], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
          l[e] = [a[0] + (b[0] - a[0]) / d, a[1] + (b[1] - a[1]) / d];
        }
      return l;
    });
    const each = (set: boolean) => lines.every((l) => line(l, w / 2 + 0.22, set) && (joined || disc(...l[0], 0.55, set)) && disc(...l[l.length - 1], 0.55, set));
    if (!each(false)) return false;
    each(true);
    for (const pts of lines) board.tracks.push({ pts, w, glow, vias: [!joined, true] });
    return true;
  };
  /** A route from `p` heading `d`: straight runs, turns, and short steps aside, every corner at 45°. */
  const route = (p: P, d: P, legs: number, k: number): P[] => {
    const c = Math.max(1, 0.7 * k), pts: P[] = [p];
    let [x, y] = p, turned = 0; // never a third turn the same way: it would cross itself
    const go = (len: number) => ((x += d[0] * len), (y += d[1] * len), pts.push([x, y]));
    for (let i = 0; i < legs; i++) {
      go(2 * c + int(1, 9));
      if (i >= legs - 1) break;
      const left = turned > 1 ? false : turned < -1 ? true : rnd() < 0.5;
      turned += left ? 1 : -1;
      d = left ? [-d[1], d[0]] : [d[1], -d[0]];
    }
    return chamfer(pts, c);
  };

  // Off the arteries, square to their straight runs.
  for (const { mid, half } of arteries)
    for (let i = 1; i < mid.length; i++) {
      const [a, b] = [mid[i - 1], mid[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), t: P = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      if (t[0] && t[1]) continue; // (a corner)
      for (const s of [-1, 1])
        for (let at = 3; at < len - 3; at += int(5, 9)) {
          const d: P = [-t[1] * s, t[0] * s], k = int(2, 4), from = half + 0.9;
          for (let go = 0; go < 8; go++) {
            if (!lay(route([a[0] + t[0] * at + d[0] * from, a[1] + t[1] * at + d[1] * from], d, int(1, 3), k), k, 0.42, true)) continue;
            for (const tr of board.tracks.slice(-k)) tr.pts[0] = [tr.pts[0][0] - d[0] * 1.2, tr.pts[0][1] - d[1] * 1.2]; // up to it
            break;
          }
        }
    }
  // Out of both sides of every row, by groups of pads.
  for (const { x, y, n, along } of rows)
    for (const s of [-1, 1])
      for (let i = 0; i < n; ) {
        let k = Math.min(int(2, 4), n - i);
        const d: P = along ? [0, s] : [s, 0], off = (s > 0 ? PAD : 0) + s * 1.35;
        for (let t = 0; k && t < 24; t++) {
          if (t % 6 === 5) k--;
          const at = (i + (k - 1) / 2) * PAD;
          if (!k || !lay(route(along ? [x + at, y + off] : [x + off, y + at], d, int(1, 4), k * PAD), k, 0.42, true, PAD)) continue;
          for (const tr of board.tracks.slice(-k)) tr.pts[0] = [tr.pts[0][0] - d[0] * 1.35, tr.pts[0][1] - d[1] * 1.35]; // up to its pad
          break;
        }
        i += Math.max(1, k);
      }
  // Resistors and capacitors by twos and threes, side by side, a track out of each end.
  for (let i = 0, done = 0; i < 1500 && done < parts; i++) {
    const n = int(1, 3), along = rnd() < 0.5, x = int(0, side - 1), y = int(0, side - 1), kind = rnd() < 0.6 ? 'resistor' : 'capacitor';
    const [hw, hh] = along ? HALF : [HALF[1], HALF[0]], step = 2;
    if (!box(x - hw - 0.7, y - hh - 0.7, 2 * hw + 1.4 + (along ? 0 : (n - 1) * step), 2 * hh + 1.4 + (along ? (n - 1) * step : 0), false)) continue;
    for (let j = 0; j < n; j++) {
      const [px, py] = along ? [x, y + j * step] : [x + j * step, y];
      box(px - hw, py - hh, 2 * hw, 2 * hh, true);
      board.parts.push({ x: px, y: py, along, kind });
      for (const s of [-1, 1])
        for (let t = 0; t < 5; t++) {
          const d: P = along ? [s, 0] : [0, s];
          if (lay(route([px + d[0] * (HALF[0] + 0.7), py + d[1] * (HALF[0] + 0.7)], d, int(1, 2), 1), 1, 0.42, true)) {
            const tr = board.tracks[board.tracks.length - 1]; // up to its pad
            tr.pts[0] = [px + d[0] * HALF[0], py + d[1] * HALF[0]];
            break;
          }
        }
    }
    done++;
  }
  // The rest of the board: buses and lone tracks from via to via, as they come up from another layer; a few wide ones.
  for (let i = 0; i < 15000; i++) {
    const k = i < 3000 ? int(3, 6) : i < 9000 ? int(2, 3) : 1, wide = k === 1 && rnd() < 0.08, half = k % 2 ? 0 : 0.5; // its tracks on the pitch
    lay(route([int(0, side - 1) + half, int(0, side - 1) + half], ([[1, 0], [-1, 0], [0, 1], [0, -1]] as P[])[int(0, 3)], int(i < 3000 ? 2 : 1, 4), k), k, wide ? 0.85 : 0.42, false);
  }
  // The pour's own vias, wherever there is room left.
  for (let i = 0; i < 1500 && board.stitches.length < 150; i++) {
    const p: P = [rnd() * side, rnd() * side];
    if (disc(...p, 0.9, false) && disc(...p, 0.9, true)) board.stitches.push(p);
  }
  return board;
}
