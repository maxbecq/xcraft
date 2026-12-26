import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';

type P = [number, number];

/** A tile whose floor is redrawn: its level, and its corners as drawn (nw, sw, se, ne), which straightened cliffs move. */
export interface Tile { lv: number; at: P[] }

/** A resource let into the floor: its middle, a well or a mineral, how the slabs round it lie, its floor's level and height. */
export interface Hole { x: number; z: number; well: boolean; raised: boolean; lv: number; y: number }

/** Triangles: whole floor and broken slabs' tops by level, the slabs' sides by level, the rock under them with its colours. */
export interface Broken { floor: number[][]; sides: number[][]; rock: number[]; tint: number[] }

/** How far out of its middle the floor is gone, then broken, in tiles: a well's and a mineral's, torn open and raised. */
const reach = (h: Hole): P => (h.well ? (h.raised ? [1.3, 2.45] : [1.5, 2.15]) : h.raised ? [0.6, 1.25] : [0.78, 1.2]);

/** How far from a well's middle a Mine's paving lies on the broken slabs instead of flat over them (the user, 26/12: broken as they are). */
export const BROKEN_PAVED = 2.7;

/** The tiles a hole's broken floor may lie on. */
export function around(h: Hole): P[] {
  const r = Math.ceil(reach(h)[1] + 0.6);
  return Array.from({ length: (2 * r + 1) ** 2 }, (_, i): P => [Math.floor(h.x) + (i % (2 * r + 1)) - r, Math.floor(h.z) + Math.floor(i / (2 * r + 1)) - r]);
}

/** What is left of a convex shape on the near side of a line (x nx + z nz = d). */
function clip(poly: P[], nx: number, nz: number, d: number): P[] {
  const out: P[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const [da, db] = [a[0] * nx + a[1] * nz - d, b[0] * nx + b[1] * nz - d];
    if (da <= 0) out.push(a);
    if (da * db < 0) out.push([a[0] + ((b[0] - a[0]) * da) / (da - db), a[1] + ((b[1] - a[1]) * da) / (da - db)]);
  });
  return out;
}

/**
 * The floor of the tiles `cut` (z W + x) broken round the resources (the user, 22/12, boards ressources-v1:
 * « J'aime bien la 1, la 2 dans certains endroits pour varier », « Option 1 pour le carrelage N3 »): gone over each,
 * in shards round it, whole further out, so it meets the tiles left alone. Each level apart: by a cliff, a resource's
 * reach over the other level drew that floor at its own height. Rendering only.
 */
export function broken(holes: Hole[], cut: Map<number, Tile>, W: number): Broken {
  const out: Broken = { floor: [[], [], [], []], sides: [[], [], [], []], rock: [], tint: [] };
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // How far out of its level's resources a point is: under 0 in the hole, 0 to 1 the shards, over 1 whole.
  const far = (x: number, z: number, lv: number): [number, Hole] => {
    const own = holes.filter((h) => h.lv === lv);
    let best: [number, Hole] = [9, own[0]];
    for (const h of own) {
      const [a, c] = reach(h);
      const t = (Math.hypot(h.x - x, h.z - z) - a) / (c - a);
      if (t < best[0]) best = [t, h];
    }
    return best;
  };
  const lines = new Map([...cut].map(([k, { at }]) => [k, at.map(([x, z], i): [number, number, number] => {
    const [ex, ez] = [at[(i + 1) % 4][0] - x, at[(i + 1) % 4][1] - z];
    return [-ez, ex, -x * ez + z * ex]; // its floor on the near side of each edge
  })]));
  const linesAt = (k: number, lv: number) => (cut.get(k)?.lv === lv ? lines.get(k) : undefined);
  const covered = ([x, z]: P, lv: number) => {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (linesAt((Math.floor(z) + j) * W + Math.floor(x) + i, lv)?.every(([nx, nz, d]) => x * nx + z * nz <= d + 1e-6)) return true;
    return false;
  };
  // The shards: the cells round points scattered six a tile.
  const points = new Map([...cut.keys()].map((k): [number, P[]] => [k, Array.from({ length: 6 }, (): P => [(k % W) + rnd(), Math.floor(k / W) + rnd()])]));
  for (const [k, own] of points) for (const c of own) {
    const { lv } = cut.get(k)!;
    const near = Array.from({ length: 25 }, (_, i) => k + (i % 5) - 2 + (Math.floor(i / 5) - 2) * W).flatMap((n) => (cut.get(n)?.lv === lv ? points.get(n)! : []));
    let q: P[] = [[c[0] - 1.2, c[1] - 1.2], [c[0] - 1.2, c[1] + 1.2], [c[0] + 1.2, c[1] + 1.2], [c[0] + 1.2, c[1] - 1.2]];
    for (const o of near) if (o !== c) q = clip(q, o[0] - c[0], o[1] - c[1], (o[0] ** 2 + o[1] ** 2 - c[0] ** 2 - c[1] ** 2) / 2);
    if (q.length < 3) continue;
    const [t, h] = far(...c, lv);
    if (t < 0) continue;
    const fan = (r: [number, number, number][]) => { for (let i = 1; i + 1 < r.length; i++) out.floor[lv].push(...r[0], ...r[i], ...r[i + 1]); };
    if (t >= 1 || !q.every((p) => covered(p, lv))) {
      // Whole: tile by tile, up to those left alone (a hair over its neighbours, no line of rock between).
      const s = q.map(([x, z]): P => [c[0] + (x - c[0]) * 1.02, c[1] + (z - c[1]) * 1.02]);
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        const r = (linesAt(k + j * W + i, lv) ?? [[0, 0, -1]]).reduce((p, e) => clip(p, e[0], e[1], e[2]), s);
        if (r.length > 2) fan(r.map(([x, z]) => [x, h.y, z]));
      }
      continue;
    }
    // A shard: shrunk a little, thick, tilted about its middle; pushed up from below, more so and higher.
    const u = 1 - t;
    const shrink = 0.97 - 0.1 * u * rnd();
    const [dx, dz] = [c[0] - h.x, c[1] - h.z];
    const l = Math.hypot(dx, dz) || 1;
    const tilt = h.raised ? (0.25 + 0.5 * rnd()) * u * (h.well ? 1 : 0.55) : (rnd() - 0.35) * 0.35 * u;
    const lift = h.raised ? (0.1 + 0.32 * u) * u * (h.well ? 1 : 0.3) : (rnd() * 0.07 - 0.03) * u;
    const m = new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromAxisAngle(new Vector3(-dz / l, 0, dx / l), -tilt)
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (rnd() - 0.5) * 0.3 * u * (h.raised ? 1 : 0.35)))).setPosition(c[0], h.y + lift, c[1]);
    const ring = (y: number) => q.map(([x, z]) => new Vector3((x - c[0]) * shrink, y, (z - c[1]) * shrink).applyMatrix4(m).toArray());
    const [top, foot] = [ring(0), ring(h.well ? -0.13 : -0.09)];
    fan(top);
    top.forEach((a, i) => { const n = (i + 1) % top.length; out.sides[lv].push(...a, ...foot[i], ...foot[n], ...a, ...foot[n], ...top[n]); });
  }
  // The ground under it: grey rock sinking to the middle, a well's lit violet from its bottom.
  const [RINGS, TURNS] = [9, 44];
  for (const h of holes) {
    const R = reach(h)[1] + 0.35;
    const deep = h.well ? (h.raised ? 0.35 : 0.95) : h.raised ? 0.16 : 0.32;
    const at = (i: number, j: number): [number, number, number] => {
      const [t, w] = [i / RINGS, (j % TURNS)];
      const bump = Math.sin(w * 2.3 + i * 1.7 + h.x) * 0.5 + Math.sin(w * 5.1 - i * 2.9 + h.z) * 0.5;
      const a = (w / TURNS) * Math.PI * 2;
      return [h.x + Math.cos(a) * t * R, h.y - 0.16 - deep * (1 - MathUtils.smoothstep(t, 0.25, 0.8)) + bump * 0.05 * (0.4 + t), h.z + Math.sin(a) * t * R];
    };
    const tint = (i: number, j: number) => {
      const t = i / RINGS;
      const v = (h.well ? 0.1 + 0.8 * t : 0.6 + 0.4 * t) + 0.12 * Math.sin((j % TURNS) * 3.7 + i * 2.1);
      const g = h.well ? Math.max(0, 0.7 - t * 1.6) : 0;
      return (h.well ? [0.069, 0.089, 0.061] : [0.397, 0.456, 0.503]).map((c, n) => MathUtils.lerp(c * v, [0.371, 0.074, 1][n], g));
    };
    for (let i = 0; i < RINGS; i++) for (let j = 0; j < TURNS; j++) for (const tri of [[[i, j], [i, j + 1], [i + 1, j]], [[i + 1, j], [i, j + 1], [i + 1, j + 1]]]) {
      const v = tri.map(([a, b]) => at(a, b));
      // Under the broken floor only: past it, it would stand out of a cliff's face.
      if (!covered([(v[0][0] + v[1][0] + v[2][0]) / 3, (v[0][2] + v[1][2] + v[2][2]) / 3], h.lv)) continue;
      out.rock.push(...v.flat());
      out.tint.push(...tri.flatMap(([a, b]) => tint(a, b)));
    }
  }
  return out;
}
