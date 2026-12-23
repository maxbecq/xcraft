type P = [number, number];

const STEP = 0.5;
const WAYS: P[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const gap = (p: P, a: P, b: P): number => {
  const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / (ex * ex + ey * ey || 1)));
  return Math.hypot(p[0] - a[0] - ex * t, p[1] - a[1] - ey * t);
};

/** A line's points every `step`, its corners cut across. */
export function evenly(raw: P[], step: number): P[] {
  const p: P[] = [raw[0]];
  for (const q of raw) for (let l = Math.hypot(q[0] - p[p.length - 1][0], q[1] - p[p.length - 1][1]); l >= step; l -= step) {
    const o = p[p.length - 1];
    p.push([o[0] + ((q[0] - o[0]) / l) * step, o[1] + ((q[1] - o[1]) / l) * step]);
  }
  return p;
}

/**
 * The line (points half a tile apart) redrawn on the half-tile grid in as few straight runs as keep within `tol` of it,
 * each along one of the eight ways, `least` tiles long at least, no turn over a right angle: the user, 22/12, « une grille avec
 * des orientations discrètes en modulus 45° (8 directions possibles) ». `pin`: where it starts and where it ends (a loop: twice the same). `open`: where a run may pass. Null: none fits.
 */
function runs(p: P[], tol: number, turnCost: number, pin?: [P, P], least = 1, open?: (q: P) => boolean): P[] | null {
  const near = p.map((q, i): P[] => {
    if (pin && (i === 0 || i === p.length - 1)) return [pin[i && 1]];
    const [cx, cy] = [Math.round(q[0] / STEP), Math.round(q[1] / STEP)];
    const out: P[] = [];
    const r = Math.max(2, Math.ceil(tol / STEP));
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if (Math.hypot(x * STEP - q[0], y * STEP - q[1]) <= tol) out.push([x * STEP, y * STEP]);
    return out;
  });
  const free = new Map<string, boolean>(); // open(), asked once a grid point
  const clear = (q: P, w: P, n: number): boolean => {
    if (open) for (let m = 0; m <= n; m += STEP) {
      const r: P = [q[0] + w[0] * m, q[1] + w[1] * m];
      const k = `${r}`;
      let is = free.get(k);
      if (is === undefined) free.set(k, (is = open(r)));
      if (!is) return false;
    }
    return true;
  };
  const at = new Map<string, number[]>(); // the line's points by each grid point
  const far = (q: P, j: number) => (p[j] ? Math.hypot(p[j][0] - q[0], p[j][1] - q[1]) : Infinity);
  // With `open`, loose: by the nearest of the points in a row only, else a long line takes seconds.
  near.forEach((l, j) => l.forEach((q) => { if (!open || j === 0 || j === p.length - 1 || (far(q, j) < far(q, j - 1) && far(q, j) <= far(q, j + 1))) at.set(`${q}`, [...(at.get(`${q}`) ?? []), j]); }));
  type Node = { cost: number; q: P; from: Node | null };
  // Per point of the line: the cheapest way to each grid point by it, by the way it came in (8: the start).
  const best = p.map(() => new Map<string, Node>());
  for (const q of near[0]) best[0].set(`${q},8`, { cost: 0, q, from: null });
  for (let i = 0; i < p.length - 1; i++) for (const [k, node] of best[i]) {
    const came = +k.slice(k.lastIndexOf(',') + 1);
    for (let w = 0; w < 8; w++) {
      const turn = Math.min((w - came + 8) % 8, (came - w + 8) % 8);
      if (came < 8 && (turn === 0 || turn > 2)) continue;
      // Along the way, grid point by grid point, each by some of the line's points further on.
      for (let n = STEP, miss = 0; miss < 5; n += STEP) {
        const q: P = [node.q[0] + WAYS[w][0] * n, node.q[1] + WAYS[w][1] * n];
        const by = (at.get(`${q}`) ?? []).filter((j) => j > i);
        miss = by.length ? 0 : miss + 1;
        if (n < least) continue;
        for (const j of by) {
          const key = `${q},${w}`;
          const most = best[j].get(key)?.cost ?? Infinity;
          let cost = node.cost + turnCost;
          for (let m = i; m <= j && cost < most; m++) { const d = gap(p[m], node.q, q); cost += d > tol ? Infinity : d * d * 0.5; }
          if (cost < most && clear(node.q, WAYS[w], n)) best[j].set(key, { cost, q, from: node });
        }
      }
    }
  }
  let end: Node | null = null;
  for (const n of best[p.length - 1].values()) if (!end || n.cost < end.cost) end = n;
  if (!end) return null;
  const out: P[] = [];
  for (let n: Node | null = end; n; n = n.from) out.unshift(n.q);
  return out;
}

/** A traced line redrawn along the eight ways (runs()), as loosely as it must (`tols`, in turn; the dearer a turn, the fewer), its runs `least` tiles long at least and only where `open` takes them; a loop comes back closed, its first point last too. */
export function eightWay(raw: P[], loop: boolean, tols = [0.4, 0.55, 0.75, 1], turnCost = 1, least = 1, open?: (q: P) => boolean): P[] | null {
  const p = evenly(loop ? [...raw, raw[0]] : raw, STEP);
  if (p.length < 4) return null;
  for (const tol of tols) {
    const first = runs(p, tol, turnCost, undefined, least, open);
    if (!first || !loop) { if (first) return first; continue; }
    // A loop: from one of its own corners on, all the way round to it.
    const pin = first[first.length >> 1];
    let k = 0;
    for (let i = 0; i < p.length; i++) if (Math.hypot(p[i][0] - pin[0], p[i][1] - pin[1]) < Math.hypot(p[k][0] - pin[0], p[k][1] - pin[1])) k = i;
    const round = runs([...p.slice(k), ...p.slice(1, k + 1)], tol, turnCost, [pin, pin], least, open);
    if (round) return round;
  }
  return null;
}

/**
 * An open line's jogs undone: a run, a short step aside (under `most`), the same way again, then a turn. The first run goes on
 * straight to the turn, where `ok` takes the new corner; read from both ends.
 */
export function unjog(line: P[], most: number, ok: (q: P) => boolean): P[] {
  const pass = (l: P[]): P[] => {
    const out = [...l];
    for (let i = 0; i + 4 < out.length; i++) {
      const [a, b, c, d, e] = out.slice(i, i + 5);
      const [u, v, w] = [[b[0] - a[0], b[1] - a[1]], [d[0] - c[0], d[1] - c[1]], [e[0] - d[0], e[1] - d[1]]];
      const cross = (m: number[], n: number[]) => m[0] * n[1] - m[1] * n[0];
      if (Math.hypot(c[0] - b[0], c[1] - b[1]) > most || Math.abs(cross(u, v)) > 1e-6 || u[0] * v[0] + u[1] * v[1] <= 0 || Math.abs(cross(u, w)) < 1e-6) continue;
      const k = cross([d[0] - a[0], d[1] - a[1]], w) / cross(u, w);
      const q: P = [a[0] + u[0] * k, a[1] + u[1] * k];
      if (k > 1 && (e[0] - q[0]) * w[0] + (e[1] - q[1]) * w[1] > 0 && ok(q)) out.splice(i + 1, 3, q);
    }
    return out;
  };
  return pass(pass(line).reverse()).reverse();
}

/** The line moved `d` to its left all along, its corners mitred: as far from it everywhere, its runs' ways kept. */
export function beside(line: P[], d: number, loop: boolean): P[] {
  const n = line.length - (loop ? 1 : 0);
  const way = (i: number): P => {
    const [a, b] = [line[i], line[i + 1]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const out = line.slice(0, n).map((q, i): P => {
    const [a, b] = [loop || i > 0 ? way((i + n - 1) % n) : way(0), loop || i < n - 1 ? way(i) : way(n - 2)];
    const k = d / (1 + a[0] * b[0] + a[1] * b[1]);
    return [q[0] - (a[1] + b[1]) * k, q[1] + (a[0] + b[0]) * k];
  });
  return loop ? [...out, out[0]] : out;
}

/**
 * A run cutting across the tile corner `q` over half a tile from it (between two of the points runs() looked at): moved
 * out to half a tile, its way kept, its ends along the runs beside it. The units walk the tiles, not the drawing.
 */
function closer(run: P[], q: P): void {
  const far = run.slice(1).map((b, i) => gap(q, run[i], b));
  const i = far.indexOf(Math.min(...far));
  const d = far[i] - 0.5;
  if (d < 1e-3) return;
  const [a, b] = [run[i], run[i + 1]];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const side = Math.sign((q[0] - a[0]) * (a[1] - b[1]) + (q[1] - a[1]) * (b[0] - a[0]));
  const n: P = [((a[1] - b[1]) / l) * side, ((b[0] - a[0]) / l) * side];
  // `e` along the line from it to `o` (or from `o` through it), as far as it takes; null: it takes more than there is.
  const slide = (e: P, o: P): P | null => {
    const k = d / ((o[0] - e[0]) * n[0] + (o[1] - e[1]) * n[1]);
    return Number.isFinite(k) && k < 0.9 && k > -9 ? [e[0] + (o[0] - e[0]) * k, e[1] + (o[1] - e[1]) * k] : null;
  };
  // At the line's own end, which stays: a short run toward the corner first.
  const [first, last] = [i === 0, i === run.length - 2];
  const [a2, b2] = [slide(a, first ? q : run[i - 1]), slide(b, last ? q : run[i + 2])];
  if (a2 && b2) run.splice(first ? 1 : i, first && last ? 0 : first || last ? 1 : 2, a2, b2);
}

/**
 * A map's cliffs and banks (`edges`, between tile corners) drawn straighter (the user, 22/12: « il faut éviter les
 * ondulations du terrain »): where each tile corner goes, by `key`, along the few straight eight-way runs that follow
 * its line within `reach` of a tile. Kept where they are: the corners `still` says, and where more than two edges meet.
 */
export function straighten(edges: [P, P][], still: (p: P) => boolean, key: (p: P) => number, reach = 0.75): Map<number, P> {
  const next = new Map<number, P[]>();
  const at = new Map<number, P>();
  for (const [p, q] of edges) for (const [a, b] of [[p, q], [q, p]]) {
    at.set(key(a), a);
    next.set(key(a), [...(next.get(key(a)) ?? []), b]);
  }
  const held = new Set([...at].filter(([k, p]) => next.get(k)!.length !== 2 || still(p)).map(([k]) => k));
  const out = new Map<number, P>();
  const seen = new Set<string>();
  const fit = (line: P[]) => {
    const p = evenly(line, STEP);
    if (p.length < 5) return;
    if (Math.hypot(p[p.length - 1][0] - line[line.length - 1][0], p[p.length - 1][1] - line[line.length - 1][1]) > 1e-6) p.push(line[line.length - 1]);
    let run: P[] | null = null;
    for (const tol of [0.55, 0.65, reach]) if ((run = runs(p, tol, 12, [line[0], line[line.length - 1]], STEP))) break;
    if (!run) return;
    for (const q of line) closer(run, q);
    // Each of the run's corners takes the nearest tile corner, in order; the others go straight between.
    let from = 0;
    for (let c = 1; c < run.length; c++) {
      const [a, b] = [run[c - 1], run[c]];
      let k = line.length - 1;
      if (c < run.length - 1) {
        k = from + 1;
        for (let i = from + 1; i < line.length - 1; i++) if (Math.hypot(line[i][0] - b[0], line[i][1] - b[1]) < Math.hypot(line[k][0] - b[0], line[k][1] - b[1])) k = i;
        if (k >= line.length - 1) return;
        out.set(key(line[k]), b);
      }
      const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
      let last = 0;
      const m = 0.8 / (k - from); // no edge left too short for its corner's arc
      for (let i = from + 1; i < k; i++) {
        const t = ((line[i][0] - a[0]) * ex + (line[i][1] - a[1]) * ey) / (ex * ex + ey * ey);
        const u = Math.max((last += m), Math.min(1 - (k - i) * m, t));
        last = u;
        out.set(key(line[i]), [a[0] + ex * u, a[1] + ey * u]);
      }
      from = k;
    }
  };
  const walk = (k0: number) => {
    for (const first of next.get(k0)!) {
      if (seen.has(`${k0},${key(first)}`)) continue;
      const line = [at.get(k0)!];
      let [prev, k] = [k0, key(first)];
      for (;;) {
        seen.add(`${prev},${k}`).add(`${k},${prev}`);
        line.push(at.get(k)!);
        if (k === k0 || held.has(k)) break;
        const n = next.get(k)!.map(key);
        [prev, k] = [k, n[0] === prev ? n[1] : n[0]];
      }
      fit(line);
    }
  };
  for (const k of held) walk(k);
  for (const k of at.keys()) if (!next.get(k)!.some((n) => seen.has(`${k},${key(n)}`))) walk(k); // a ring with nothing held
  return out;
}

/**
 * The corners along each straight run of `edges` as drawn (`moved`, changed here) set at even steps, where one stands
 * under `least` from the next and all have room; only where `on` takes every edge of the run, its ends where they are.
 */
export function evenRuns(edges: [P, P][], moved: Map<number, P>, still: (p: P) => boolean, key: (p: P) => number, on: (p: P, q: P) => boolean, least = 0.75): void {
  const next = new Map<number, P[]>();
  for (const [a, b] of edges) for (const [p, q] of [[a, b], [b, a]]) next.set(key(p), [...(next.get(key(p)) ?? []), q]);
  const at = (p: P) => moved.get(key(p)) ?? p;
  const past = (o: P, p: P): P | undefined => { // straight on from o through p
    const n = next.get(key(p))!;
    if (n.length !== 2 || still(p)) return undefined;
    const q = key(n[0]) === key(o) ? n[1] : n[0];
    const [u, v] = [[at(p)[0] - at(o)[0], at(p)[1] - at(o)[1]], [at(q)[0] - at(p)[0], at(q)[1] - at(p)[1]]];
    return Math.abs(u[0] * v[1] - u[1] * v[0]) < 1e-6 && u[0] * v[0] + u[1] * v[1] > 0 ? q : undefined;
  };
  const seen = new Set<string>();
  for (const [a, b] of edges) for (const [p, q] of [[a, b], [b, a]]) {
    if (seen.has(`${key(p)},${key(q)}`) || past(q, p)) continue; // not a run's end
    const run = [p, q];
    for (let n = past(p, q); n; n = past(run[run.length - 2], n)) run.push(n);
    const e = run.length - 1;
    seen.add(`${key(run[e])},${key(run[e - 1])}`);
    const [s, f] = [at(p), at(run[e])];
    const steps = run.slice(1).map((r, i) => Math.hypot(at(r)[0] - at(run[i])[0], at(r)[1] - at(run[i])[1]));
    if (Math.min(...steps) >= least || Math.hypot(f[0] - s[0], f[1] - s[1]) / e < least || !run.slice(1).every((r, i) => on(run[i], r))) continue;
    for (let i = 1; i < e; i++) moved.set(key(run[i]), [s[0] + ((f[0] - s[0]) * i) / e, s[1] + ((f[1] - s[1]) * i) / e]);
  }
}

/** Takes out, in place, each spur of a line of corners: out and straight back as far, less than 1.5 apart. */
export function noSpur(c: P[]): void {
  for (let i = c.length - 3; i > 0; i--) {
    const [[ax, ay], [bx, by], [ex, ey], [fx, fy]] = [c[i - 1], c[i], c[i + 1], c[i + 2]];
    if (Math.hypot(ex - bx, ey - by) < 1.5 && Math.abs(bx - ax - (ex - fx)) + Math.abs(by - ay - (ey - fy)) < 1e-6) c.splice(i, 2);
  }
}

/**
 * Cuts back, in place, the ends of lines of points running past each other side by side: within its last `n` points, each
 * stops where it first comes within `near` of another end (its own line's other end too).
 */
export function endsApart(lines: P[][], n: number, near: number): void {
  const ends = lines.flatMap((l) => (l.length < 2 * n ? [] : [{ l, pts: l.slice(0, n).reverse(), head: true }, { l, pts: l.slice(-n), head: false }]));
  for (const { l, pts, head } of ends.map((e) => {
    const at = e.pts.findIndex((q) => ends.some((o) => o !== e && o.pts.some((r) => Math.hypot(q[0] - r[0], q[1] - r[1]) < near)));
    return { ...e, pts: at < 0 ? 0 : e.pts.length - at };
  })) if (pts) l.splice(head ? 0 : l.length - pts, pts);
}

/**
 * Flagged paths along `lines` (straight, meeting at their ends): the stones, convex, of a walk `half` wide either side,
 * its border `side` wide, a joint about every `step`. Where lines meet, each keeps the ground nearest to it, so the
 * joints fall on the bends' and the forks' own bisectors. `at`: a point's place along its line and across it.
 */
export function paving(lines: [P, P][], half: number, side: number, step: number): { p: P[]; border: boolean; at: (q: P) => P }[] {
  const key = (q: P) => `${q[0].toFixed(3)},${q[1].toFixed(3)}`;
  // What is left of a convex polygon where a*x + b*y <= c.
  const cut = (p: P[], a: number, b: number, c: number): P[] => p.flatMap((q, i): P[] => {
    const r = p[(i + 1) % p.length];
    const [d, e] = [a * q[0] + b * q[1] - c, a * r[0] + b * r[1] - c];
    const on: P[] = d <= 1e-9 ? [q] : [];
    if ((d < -1e-9 && e > 1e-9) || (d > 1e-9 && e < -1e-9)) on.push([q[0] + ((r[0] - q[0]) * d) / (d - e), q[1] + ((r[1] - q[1]) * d) / (d - e)]);
    return on;
  });
  const from = new Map<string, P[]>(); // the ways out of each end
  const way = ([a, b]: [P, P]): P => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  for (const [a, b] of lines) {
    const u = way([a, b]);
    from.set(key(a), [...(from.get(key(a)) ?? []), u]);
    from.set(key(b), [...(from.get(key(b)) ?? []), [-u[0], -u[1]]]);
  }
  return lines.flatMap(([a, b]): { p: P[]; border: boolean; at: (q: P) => P }[] => {
    const u = way([a, b]);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const at = (q: P): P => [(q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1], (q[1] - a[1]) * u[0] - (q[0] - a[0]) * u[1]];
    const spot = (l: number, d: number): P => [a[0] + u[0] * l - u[1] * d, a[1] + u[1] * l + u[0] * d];
    const n = Math.max(1, Math.round(len / step));
    const ends = [[a, u], [b, [-u[0], -u[1]]]] as [P, P][];
    const [first, last] = ends.map(([q]) => (from.get(key(q))!.length > 1 ? 4 * half : 0)); // run on into the others, then cut
    // A path's own end: its border turns across it.
    const free = ends.map(([q]) => from.get(key(q))!.length < 2);
    const caps = [[0, side], [len - side, len]].filter((_, k) => free[k]).map(([l0, l1]) => ({ p: [spot(l0, side - half), spot(l1, side - half), spot(l1, half - side), spot(l0, half - side)], border: true, at }));
    return caps.concat(Array.from({ length: n }, (_, i) => i).flatMap((i) => [[-half, side - half], [side - half, half - side], [half - side, half]].flatMap(([d0, d1], k) => {
      const inner = k === 1 ? side : 0;
      const [l0, l1] = [i ? (len * i) / n : free[0] ? inner : -first, i < n - 1 ? (len * (i + 1)) / n : free[1] ? len - inner : len + last];
      let p = [spot(l0, d0), spot(l1, d0), spot(l1, d1), spot(l0, d1)];
      for (const [q, w] of ends) for (const o of from.get(key(q))!) {
        const [x, y] = [o[0] - w[0], o[1] - w[1]]; // nearer to the other line: its own
        if (Math.hypot(x, y) > 1e-6) p = cut(p, x, y, x * q[0] + y * q[1]);
      }
      return p.length > 2 ? [{ p, border: k !== 1, at }] : [];
    })));
  });
}

/** Cuts back, in place, an end of a line of even points that turns off within its last `n`: back to before the turn. */
export function noHook(l: P[], n: number): void {
  const bent = (i: number) => Math.abs((l[i][0] - l[i - 1][0]) * (l[i + 1][1] - l[i][1]) - (l[i][1] - l[i - 1][1]) * (l[i + 1][0] - l[i][0])) > 1e-6;
  for (let i = Math.min(n, l.length - 2); i > 0; i--) if (bent(i)) { while (i < l.length - 2 && bent(i)) i++; l.splice(0, i); break; }
  for (let i = Math.max(1, l.length - 1 - n); i < l.length - 1; i++) if (bent(i)) { while (i > 1 && bent(i)) i--; l.length = i + 1; break; }
}
