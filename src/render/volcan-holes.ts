import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial, Texture, Vector3 } from 'three';
import { type GameMap, tileAt } from '../map';

/**
 * The volcano's ground torn open round its mineral fields and energy wells (the user, 26/12: « reprendre l'effet de sol
 * éventré de Thermes »), as the baths' floor is (bains-holes.ts): gone over them, in tilted plates of basalt round them,
 * whole further out. Here the outline is ragged and the plates' edges bent, no two alike. Rendering only.
 */
type P = [number, number];
/** A point of the ground as drawn: where, its tint, how much of the cliffs' stones it wears. */
export type Vert = [Vector3, Color, number];
interface Ground { tri(p: Vector3[], c: Color[], facing: Vector3, wallUv: boolean, f?: number[]): void }

const smooth = (t: number, a = 0, b = 1) => { const c = Math.min(1, Math.max(0, (t - a) / (b - a))); return c * c * (3 - 2 * c); };
/** 0 to 1, by whole numbers. */
function hash(x: number, z: number, s: number): number {
  let h = Math.imul(x + 1013, 374761393) ^ Math.imul(z + 2027, 668265263) ^ Math.imul(s + 7, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function wave(x: number, z: number, s: number): number {
  const [i, k] = [Math.floor(x), Math.floor(z)];
  const [u, v] = [smooth(x - i), smooth(z - k)];
  return (hash(i, k, s) * (1 - u) + hash(i + 1, k, s) * u) * (1 - v) + (hash(i, k + 1, s) * (1 - u) + hash(i + 1, k + 1, s) * u) * v;
}

/** How far from its middle the ground is gone, then broken, in tiles, before the outline's raggedness. */
const WELL: P = [1.95, 3.5];
const MINERAL: P = [0.95, 2.1];

/** How far out of the resources a point is: under 0 in the hole, 0 to 1 the plates, over 1 whole; and how near the nearest is to being a well. */
export function tornAt(fields: [number, number, number][], x: number, z: number): [number, boolean] {
  let best: [number, boolean] = [9, false];
  let ragged = 9;
  for (const [fx, fz, size] of fields) {
    const well = size > 1;
    const [a, c] = well ? WELL : MINERAL;
    const d = Math.hypot(fx + size / 2 - x, fz + size / 2 - z);
    if (d > c + 1.2) continue;
    // In lobes and bays, then in teeth: never a ring round the resource.
    if (ragged === 9) ragged = (wave(x * 0.75, z * 0.75, 3) - 0.5) * 1.5 + (wave(x * 2.1, z * 2.1, 5) - 0.5) * 0.6;
    const t = (d - a + ragged * (well ? 0.75 : 0.5) * smooth(d, 0.2, a)) / (c - a);
    if (t < best[0]) best = [t, well];
  }
  return best;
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

/** Bends the plates' straight edges, the same for the two that share one. */
const bend = ([x, z]: P): P => [x + (wave(x * 2.6, z * 2.6, 11) - 0.5) * 0.34, z + (wave(x * 2.6, z * 2.6, 13) - 0.5) * 0.34];

const UP = new Vector3(0, 1, 0);

export class Torn {
  private readonly open = new Set<number>();
  private readonly fields: [number, number, number][];
  private readonly close = new Map<number, [number, number, number][]>();

  constructor(private readonly map: GameMap) {
    this.fields = map.fields ?? [];
    for (const [fx, fz, size] of this.fields) {
      const r = size > 1 ? 5 : 3;
      for (let z = Math.floor(fz + size / 2) - r; z <= fz + size / 2 + r; z++) for (let x = Math.floor(fx + size / 2) - r; x <= fx + size / 2 + r; x++) {
        // Flat ground alone, off the cliffs, the ramps and the chasms.
        const lv = tileAt(map, x, z)?.level;
        if (lv !== undefined && Array.from({ length: 9 }, (_, i) => [x - 1 + (i % 3), z - 1 + ((i / 3) | 0)]).every(([i, k]) => { const t = tileAt(map, i, k); return t && !t.ramp && t.level === lv && !map.chasm?.[k * map.width + i]; })
          && [0, 0.5, 1].some((u) => [0, 0.5, 1].some((v) => this.at(x + u, z + v)[0] < 1.1))) this.open.add(z * map.width + x);
      }
    }
  }

  /** `tornAt`, from the resources about that tile alone. */
  private at(x: number, z: number): [number, boolean] {
    const [i, k] = [Math.floor(x), Math.floor(z)];
    const id = (k + 16) * 4096 + i + 16;
    let near = this.close.get(id);
    if (!near) this.close.set(id, (near = this.fields.filter(([fx, fz, size]) => Math.max(Math.abs(fx + size / 2 - i - 0.5), Math.abs(fz + size / 2 - k - 0.5)) < 5.3)));
    return near.length ? tornAt(near, x, z) : [9, false];
  }

  /** Whether this tile's ground is drawn here instead. */
  has(x: number, z: number): boolean {
    return x >= 0 && x < this.map.width && this.open.has(z * this.map.width + x);
  }
  /** Whether the resource at this point has its ground torn open (no stain drawn under it, deposits.ts). */
  holed(x: number, z: number): boolean {
    return this.has(Math.floor(x), Math.floor(z));
  }

  /** The ground of the open tiles in this part of the map, into `ground`; and what shows under it. `at`: a tile's four corners as drawn.
   * `by`: how far the drawing's tiles stand from the map's own, each way (a map drawn with its border): `area`, `ground`, `at` and the mesh are in the drawing's. */
  draw(area: number[], ground: Ground, at: (x: number, z: number) => Vert[], picture: Texture, lite: boolean, by = 0): Mesh | null {
    if (by) {
      const mesh = this.draw(area.map((v) => v - by), { tri: (p, ...rest) => ground.tri(p.map((q) => new Vector3(q.x + by, q.y, q.z + by)), ...rest) },
        (x, z) => at(x + by, z + by).map(([p, c, s]): Vert => [new Vector3(p.x - by, p.y, p.z - by), c, s]), picture, lite);
      mesh?.geometry.translate(by, 0, by);
      return mesh;
    }
    const [x0, z0, x1, z1] = area;
    const tiles = [...this.open].map((k): P => [k % this.map.width, Math.floor(k / this.map.width)]);
    const inside = (x: number, z: number) => x >= x0 && x < x1 && z >= z0 && z < z1;
    if (!tiles.some(([x, z]) => inside(x, z))) return null;
    const known = new Map<number, Vert[]>();
    const corners = (x: number, z: number) => { const k = z * this.map.width + x; let v = known.get(k); if (!v) known.set(k, (v = at(x, z))); return v; };
    /** A point of the ground, on the triangle the plain ground would have there. */
    const point = (x: number, z: number, tx = Math.floor(x), tz = Math.floor(z)): Vert => {
      const v = corners(tx, tz);
      const [u, w] = [x - tx, z - tz];
      const k = u >= w ? [1 - u, u - w, w, 0] : [1 - w, 0, u, w - u];
      const c = new Color(0, 0, 0);
      let [y, s] = [0, 0];
      v.forEach(([q, qc, qs], i) => { y += q.y * k[i]; s += qs * k[i]; c.r += qc.r * k[i]; c.g += qc.g * k[i]; c.b += qc.b * k[i]; });
      return [new Vector3(x, y, z), c, s];
    };
    const [pos, uv, col]: number[][] = [[], [], []];
    const under = (p: Vector3, c: Color, u = p.x, v = p.z) => { pos.push(p.x, p.y, p.z); uv.push(u / 3.2, v / 3.2); col.push(c.r, c.g, c.b); };
    const strewn = new Map<number, P[]>();
    const points = (x: number, z: number): P[] => { const k = (z + 8) * 4096 + x + 8; let v = strewn.get(k); if (!v) strewn.set(k, (v = Array.from({ length: hash(x, z, 17) < 0.35 ? 2 : 4 }, (_, i): P => [x + hash(x, z, 20 + i), z + hash(x, z, 40 + i)]))); return v; };
    const done = new Set<number>();
    for (const [tx, tz] of tiles) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const [px, pz] = [tx + i, tz + j];
      const id = (pz + 8) * 4096 + px + 8;
      if (done.has(id)) continue;
      done.add(id);
      const near = Array.from({ length: 49 }, (_, n) => points(px - 3 + (n % 7), pz - 3 + ((n / 7) | 0))).flat();
      points(px, pz).forEach((c, n) => {
        let q: P[] = [[c[0] - 1.6, c[1] - 1.6], [c[0] - 1.6, c[1] + 1.6], [c[0] + 1.6, c[1] + 1.6], [c[0] + 1.6, c[1] - 1.6]];
        // The nearest first: past twice the cell's own reach none can cut it.
        const by = near.map((o): [number, P] => [Math.hypot(o[0] - c[0], o[1] - c[1]), o]).filter(([d]) => d > 0).sort((a, b) => a[0] - b[0]);
        for (const [d, o] of by) {
          if (d > 2 * Math.max(...q.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])))) break;
          q = clip(q, o[0] - c[0], o[1] - c[1], (o[0] ** 2 + o[1] ** 2 - c[0] ** 2 - c[1] ** 2) / 2);
        }
        if (q.length < 3) return;
        const step = lite ? 0.5 : 0.22;
        const edge = q.flatMap((a, k): P[] => {
          const b = q[(k + 1) % q.length];
          // Cut alike from both sides of an edge shared by two plates.
          const m = this.at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)[0] > 1.15 ? 1 : Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
          return Array.from({ length: m }, (_, s) => bend([a[0] + ((b[0] - a[0]) * s) / m, a[1] + ((b[1] - a[1]) * s) / m]));
        });
        const mid = bend(c);
        const [t, well] = this.at(...mid);
        const free = edge.every(([x, z]) => this.has(Math.floor(x), Math.floor(z))) && this.has(Math.floor(mid[0]), Math.floor(mid[1]));
        if (t < 0 && free) return;
        if (t >= 1 || !free) this.whole(edge, mid, inside, ground, point);
        else if (inside(Math.floor(mid[0]), Math.floor(mid[1]))) this.plate(edge, mid, Math.max(0, t), well, [px, pz, n], ground, point, under);
      });
    }
    // The rock under it, sinking to each resource, lit from its bottom: the light is painted, as its shade.
    const N = lite ? 2 : 4;
    const bed = (x: number, z: number, tx: number, tz: number): [Vector3, Color, number] => {
      const [t, well] = this.at(x, z);
      const p = point(x, z, tx, tz)[0];
      const bump = wave(x * 3.1, z * 3.1, 31) - 0.5;
      const deep = smooth(1 - t, 0, 1.15);
      p.y -= 0.14 + deep * (well ? 0.62 : 0.3) + bump * (0.12 + 0.12 * deep);
      const shade = (1.5 - 1.0 * smooth(t, 0.1, 1)) * (0.75 + bump);
      const hot = well ? smooth(0.7 - t, 0, 1.1) * (0.12 + 1.5 * wave(x * 2.4, z * 2.4, 37) ** 1.5) : smooth(0.85 - t, 0, 1.2) * smooth(wave(x * 2.7, z * 2.7, 41), 0.42, 0.78);
      const c = new Color(shade, shade * 0.93, shade * 0.88);
      const g = well ? GLOW.well : GLOW.mineral;
      return [p, c.setRGB(c.r + g.r * hot, c.g + g.g * hot, c.b + g.b * hot), t];
    };
    for (const [tx, tz] of tiles) {
      if (!inside(tx, tz)) continue;
      const g = Array.from({ length: (N + 1) ** 2 }, (_, i) => bed(tx + (i % (N + 1)) / N, tz + ((i / (N + 1)) | 0) / N, tx, tz));
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const k = j * (N + 1) + i;
        for (const tri of [[k, k + N + 1, k + 1], [k + 1, k + N + 1, k + N + 2]]) if (tri.some((n) => g[n][2] < 1.12)) for (const n of tri) under(g[n][0], g[n][1]);
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const mesh = new Mesh(geo, new MeshStandardMaterial({ map: picture, vertexColors: true, roughness: 1, side: DoubleSide }));
    mesh.receiveShadow = true;
    return mesh;
  }

  /** A piece of ground left whole: laid tile by tile on the plain ground's own triangles, up to those left alone. */
  private whole(edge: P[], mid: P, inside: (x: number, z: number) => boolean, ground: Ground, point: (x: number, z: number, tx: number, tz: number) => Vert): void {
    const [xs, zs] = [edge.map((p) => p[0]), edge.map((p) => p[1])];
    for (let z = Math.floor(Math.min(...zs)); z <= Math.max(...zs); z++) for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
      if (!this.has(x, z) || !inside(x, z)) continue;
      edge.forEach((a, i) => {
        const b = edge[(i + 1) % edge.length];
        if ((a[0] - mid[0]) * (b[1] - mid[1]) === (a[1] - mid[1]) * (b[0] - mid[0])) return;
        const box = [[-1, 0, -x], [1, 0, x + 1], [0, -1, -z], [0, 1, z + 1]].reduce((p, [nx, nz, d]) => clip(p, nx, nz, d), [mid, a, b]);
        for (const s of [1, -1]) {
          const r = clip(box, s, -s, s * (x - z));
          for (let k = 1; k + 1 < r.length; k++) {
            const v = [r[0], r[k], r[k + 1]].map(([u, w]) => point(u, w, x, z));
            ground.tri(v.map((p) => p[0]), v.map((p) => p[1]), UP, false, v.map((p) => p[2]));
          }
        }
      });
    }
  }

  /** A broken plate: shrunk a little, thick, tipped into the hole or heaved up out of it, less and less so outwards. */
  private plate(edge: P[], mid: P, t: number, well: boolean, [px, pz, n]: number[], ground: Ground, point: (x: number, z: number) => Vert, under: (p: Vector3, c: Color, u?: number, v?: number) => void): void {
    const rnd = (s: number) => hash(px * 5 + n, pz, 60 + s);
    const u = 1 - smooth(t);
    const [m] = point(...mid);
    // Outwards, where the ground sinks to the resource.
    const e = 0.15;
    const out = new Vector3(this.at(mid[0] + e, mid[1])[0] - this.at(mid[0] - e, mid[1])[0], 0, this.at(mid[0], mid[1] + e)[0] - this.at(mid[0], mid[1] - e)[0]);
    if (out.lengthSq() < 1e-6) out.set(1, 0, 0);
    out.normalize().applyAxisAngle(UP, (rnd(0) - 0.5) * 1.3);
    const heaved = smooth(wave(mid[0] * 0.8, mid[1] * 0.8, 51), 0.25, 0.45);
    const lean = u * (heaved * (well ? -0.6 : -0.45) + (1 - heaved) * (well ? 0.4 : 0.32)) * (0.6 + 0.8 * rnd(1));
    // Tipped away from the sun (main.ts SUN_OFFSET) they went black: those less so, and painted the lighter for it.
    const away = Math.max(0, -(out.x * -22 + out.z * -12) / 25.1 * Math.sign(-lean));
    const slope = lean * (1 - 0.45 * away);
    const paint = (1 - 0.3 * u) * (1 + 2.2 * away * Math.abs(slope));
    const lift = u * (heaved * (well ? 0.2 : 0.12) - (1 - heaved) * (well ? 0.14 : 0.08) + (rnd(2) - 0.5) * 0.06);
    const shrink = 1 - (0.06 + 0.16 * rnd(3)) * smooth(u, 0, 0.6);
    const thick = 0.16 + 0.16 * rnd(4) * (well ? 1.2 : 0.8);
    const top = edge.map(([x, z]): Vert => {
      const v = point(x, z);
      v[0].set(mid[0] + (x - mid[0]) * shrink, 0, mid[1] + (z - mid[1]) * shrink);
      const along = (v[0].x - mid[0]) * out.x + (v[0].z - mid[1]) * out.z;
      v[0].y = (m.y + (point(x, z)[0].y - m.y)) + lift + along * slope;
      v[1].multiplyScalar(paint);
      return v;
    });
    const c = point(...mid);
    c[0].y += lift;
    c[1].multiplyScalar(paint);
    const glow = well ? GLOW.well : GLOW.mineral;
    let run = 0;
    top.forEach((a, i) => {
      const b = top[(i + 1) % top.length];
      ground.tri([c[0], a[0], b[0]], [c[1], a[1], b[1]], UP, false, [c[2], a[2], b[2]]);
      const foot = [a, b].map((v) => new Vector3(v[0].x + (mid[0] - v[0].x) * 0.12, v[0].y - thick, v[0].z + (mid[1] - v[0].z) * 0.12));
      const [l0, l1] = [run, (run += a[0].distanceTo(b[0]))];
      // Its broken side: pale along the fresh break, then dark, lit from below near the hole.
      const lit = u * u * 0.35;
      const dark = new Color(0.5 + glow.r * lit, 0.45 + glow.g * lit, 0.42 + glow.b * lit);
      const k = 2.4 * (0.3 + 0.7 * smooth(u, 0.1, 0.6)) * (0.75 + 0.5 * wave(a[0].x * 3, a[0].z * 3, 71));
      const pale = new Color(k, k * 0.93, k * 0.88);
      under(a[0], pale, l0, 0); under(foot[0], dark, l0, 0.35); under(foot[1], dark, l1, 0.35);
      under(a[0], pale, l0, 0); under(foot[1], dark, l1, 0.35); under(b[0], pale, l1, 0);
    });
  }
}

/** The light from a hole's bottom, on so dark a picture. */
const GLOW = { well: new Color(1.9, 0.5, 4.2), mineral: new Color(4.6, 1.25, 0.18) };

let last: { map: GameMap; torn: Torn } | null = null;
/** A map's torn ground, worked out once for all its pieces. */
export const tornGround = (map: GameMap): Torn => (last?.map === map ? last : (last = { map, torn: new Torn(map) })).torn;
