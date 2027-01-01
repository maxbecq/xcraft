import { BufferAttribute, BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { PITCH, YAW } from '../camera';
import { type GameMap, heightAt, tileAt } from '../map';
import { drawnTriangles } from '../terrain';

/** The old trees' pictures (public/textures/sanctuaire-arbre-N.png): width over height. */
export const TREE_ASPECT = [448 / 512, 487 / 512, 483 / 512];
/** Where each picture's roots end: across from its middle and up from its foot, in parts of its width and height. */
const ROOT_TIPS = [
  [[-0.17, 0], [0.21, 0.03], [0.42, 0.05], [-0.44, 0.08], [0.5, 0.175], [-0.5, 0.25]],
  [[-0.1, 0], [-0.39, 0.03], [0.42, 0.03], [-0.5, 0.125], [0.48, 0.125], [-0.35, 0.28]],
  [[-0.29, 0], [0.32, 0], [0.43, 0.03], [-0.48, 0.05], [0.5, 0.13], [-0.5, 0.15]],
];
/** How far back on the ground a unit up a tree's card stands, as the camera sees it: the card's own lean and the view's. */
const LEAN = 0.3;
const TREE_BACK = Math.sin(LEAN) + Math.cos(LEAN) / Math.tan(PITCH);
/** Where on the ground a tree's painted roots end, from its foot: the picture `kind`, `flip` -1 turned over, `tall` high. */
export function rootSpots(kind: number, flip: number, tall: number): [number, number][] {
  return ROOT_TIPS[kind].map(([across, up]) => {
    const [u, back] = [across * flip * tall * TREE_ASPECT[kind], (up - 0.12 / 4.6) * tall * TREE_BACK];
    return [u * Math.cos(YAW) - back * Math.sin(YAW), -u * Math.sin(YAW) - back * Math.cos(YAW)];
  });
}

/** What public/textures/sanctuaire-pieds.webp covers of a tree's picture (tools/fx/pieds_arbres.py): across, from its middle, and up, in parts of its width and height. */
const FOOT = { across: 0.65, low: -0.12, high: 0.45 };
/**
 * A tree's foot in the grass, for the tree of rootSpots() standing at (0, 0) on flat ground: the earth and the shadow under its
 * roots, laid on the ground, then the earth and the tufts over them, just before it. Both are its picture's own frame moved
 * along the camera's view, which shows them where they were painted; lit as the ground is.
 */
export function treeFoot(kind: number, flip: number, tall: number): BufferGeometry {
  const [pos, uv, index]: number[][] = [[], [], []];
  const sight = [Math.sin(YAW) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(YAW) * Math.cos(PITCH)];
  const lift = 0.02 * tall;
  // where the upper one, just before the picture, meets the ground: from there down it lies on it, so what stands before the tree hides it
  const bend = ((0.04 - lift * sight[1]) / Math.cos(LEAN) / tall + 0.12 / 4.6 - FOOT.low) / (FOOT.high - FOOT.low);
  for (const over of [0, 1]) {
    const from = pos.length / 3;
    const rows = over ? [0, bend, 1] : [0, 1];
    for (const v of rows) for (const u of [0, 1]) {
      const across = (2 * u - 1) * FOOT.across * tall * TREE_ASPECT[kind];
      const up = (FOOT.low + v * (FOOT.high - FOOT.low) - 0.12 / 4.6) * tall;
      const p = [across * Math.cos(YAW) - up * Math.sin(LEAN) * Math.sin(YAW), up * Math.cos(LEAN), -across * Math.sin(YAW) - up * Math.sin(LEAN) * Math.cos(YAW)];
      const on = over ? Math.max(lift, (0.04 - p[1]) / sight[1]) : (0.02 - p[1]) / sight[1];
      pos.push(...p.map((c, i) => c + sight[i] * on));
      uv.push((kind + (flip < 0 ? 1 - u : u)) / 3, (over + v) / 2);
    }
    for (let k = 0; k < rows.length - 1; k++) index.push(...[0, 1, 2, 2, 1, 3].map((i) => i + from + 2 * k));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** How far under a piece's foot the drawn ground may lie and still carry it: a worn lip and the paving's bumps. */
const GIVE = 0.35;
/** How far a piece's foot may stand out past a drawn edge, in tiles. */
const PAST = 0.05;

/**
 * Where scenery may stand on the ground as drawn. A cliff's rim is drawn rounded, up to half a tile back from its tiles'
 * square edge (terrain.ts rimShift), while heightAt answers by the tiles: a piece set by it alone may hang in the void
 * (backlog 725). Ask it once the terrain is built.
 */
export class Footing {
  private readonly tiles = new Map<number, Vector3[][]>();

  constructor(private readonly map: GameMap, private readonly walked: Uint8Array) {}

  private triangles(x: number, y: number): Vector3[][] {
    const k = (y + 64) * 4096 + x + 64;
    let t = this.tiles.get(k);
    if (!t) this.tiles.set(k, (t = drawnTriangles(this.map, x, y)));
    return t;
  }

  /** The drawn ground's height at a point, the highest there; -Infinity over a cliff's face or a chasm. Past the map's edge, its border's, or the edge's. */
  drawn(x: number, z: number): number {
    const { width, height, border } = this.map;
    const out = border?.width ?? 0;
    x = Math.min(width + out - 0.01, Math.max(0.01 - out, x));
    z = Math.min(height + out - 0.01, Math.max(0.01 - out, z));
    let top = -Infinity;
    for (let ty = Math.floor(z) - 1; ty <= z + 1; ty++) {
      for (let tx = Math.floor(x) - 1; tx <= x + 1; tx++) {
        for (const [a, b, c] of this.triangles(tx, ty)) {
          const d = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
          const u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / d;
          const v = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / d;
          if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) top = Math.max(top, u * a.y + v * b.y + (1 - u - v) * c.y);
        }
      }
    }
    return top;
  }

  /** Whether the drawn ground carries a point of a piece whose foot is at height `y`. */
  carries(x: number, z: number, y: number): boolean {
    return this.drawn(x, z) >= y - GIVE;
  }

  /** The same for a whole foot, `hw` by `hd` tiles either side of its middle. */
  holds(x: number, z: number, hw: number, y = heightAt(this.map, x, z), hd = hw): boolean {
    const [w, d] = [Math.max(0, hw - PAST), Math.max(0, hd - PAST)];
    return [0, -1, 1].every((i) => [0, -1, 1].every((j) => this.carries(x + i * w, z + j * d, y)));
  }

  /**
   * The nearest place to (x, z), itself first, where `fits`; none within `reach`. On the same height, and nowhere the game
   * would notice: off the ways if it was off them, else on its own tile.
   */
  near(x: number, z: number, reach: number, fits: (x: number, z: number, y: number) => boolean): [number, number] | null {
    const y = heightAt(this.map, x, z);
    if (fits(x, z, y)) return [x, z];
    const { width } = this.map;
    const tile = (a: number, c: number) => Math.floor(c) * width + Math.floor(a);
    const own = tile(x, z);
    for (let r = 0.1; r <= reach + 1e-6; r += 0.1) {
      for (let k = 0; k < 16; k++) {
        const [a, c] = [x + Math.cos((k * Math.PI) / 8) * r, z + Math.sin((k * Math.PI) / 8) * r];
        const to = tileAt(this.map, Math.floor(a), Math.floor(c));
        if (!to || to.ramp || (this.walked[own] ? tile(a, c) !== own : this.walked[tile(a, c)])) continue;
        if (Math.abs(heightAt(this.map, a, c) - y) < GIVE && this.drawn(a, c) <= y + GIVE && fits(a, c, y)) return [a, c];
      }
    }
    return null;
  }

  /** Whether a tree's card `tall` high, leaning back from its foot, clears the cliff behind it: its trunk would go into the rock. */
  leans(x: number, z: number, y: number, tall: number): boolean {
    for (let t = 0.05; t < 1; t += 0.05) {
      const wide = t < 0.2 || t > 0.45 ? 0.42 : 0.2; // its roots and its crown, or its trunk
      const [up, back] = [t * tall * Math.cos(LEAN), t * tall * Math.sin(LEAN)];
      for (const i of [-1, 0, 1]) {
        const u = i * wide * tall;
        if (heightAt(this.map, x + u * Math.cos(YAW) - back * Math.sin(YAW), z - u * Math.sin(YAW) - back * Math.cos(YAW)) > y + up + 0.1) return false;
      }
    }
    return true;
  }

  /** Where a piece `r` tiles either side of its middle, meant for (x, z), stands whole: there if it can. */
  settle(x: number, z: number, r: number, reach = 1.2): [number, number] | null {
    return this.near(x, z, reach, (a, c, y) => this.holds(a, c, r, y));
  }

  /**
   * How far the drawn rim of ground at height `y` is set back from a point on its tiles' edge facing (ex, ez): 0 or below.
   * A rim within a tenth of the edge counts as on it.
   */
  setBack(x: number, z: number, ex: number, ez: number, y: number): number {
    for (let t = 0; t >= -1; t -= 0.02) if (this.carries(x + ex * t, z + ez * t, y)) return t < -0.1 ? t : 0;
    return -1;
  }

  /**
   * A flat square of `size` lying at height `y`, turned by `ry`, as `new PlaneGeometry(size, size)` laid there; cut along
   * the drawn rim where it would run out over the void. In world place, but for its height (0).
   */
  sheet(size: number, x: number, z: number, y: number, ry: number): BufferGeometry | null {
    const half = size / 2;
    const reach = half * Math.SQRT2;
    const [cos, sin] = [Math.cos(ry), Math.sin(ry)];
    const at: number[] = [];
    const uv: number[] = [];
    let cut = false;
    for (let ty = Math.floor(z - reach); ty <= z + reach; ty++) {
      for (let tx = Math.floor(x - reach); tx <= x + reach; tx++) {
        const [nw, ne, se, sw] = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => new Vector3(tx + i, y, ty + j)); // past the map's edge the land runs on
        const tris = this.map.border || tileAt(this.map, tx, ty) ? this.triangles(tx, ty) : [[nw, ne, se], [nw, se, sw]];
        // a tile lower than the sheet, a cliff's face or water: nothing there to lie on
        const lie = tris.filter((t) => t.every((p) => p.y >= y - GIVE));
        if (lie.reduce((sum, [a, b, c]) => sum + Math.abs((b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)) / 2, 0) < 0.99) cut = true;
        for (const t of lie) {
          let poly = t.map((p) => [(p.x - x) * cos - (p.z - z) * sin, (p.x - x) * sin + (p.z - z) * cos]);
          for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
            poly = poly.flatMap((p, i) => {
              const q = poly[(i + 1) % poly.length];
              const [a, c] = [half - sign * p[axis], half - sign * q[axis]];
              const mid = a >= 0 !== c >= 0 ? [[p[0] + ((q[0] - p[0]) * a) / (a - c), p[1] + ((q[1] - p[1]) * a) / (a - c)]] : [];
              return a >= 0 ? [p, ...mid] : mid;
            });
          }
          for (let i = 1; i < poly.length - 1; i++) {
            for (const [u, v] of [poly[0], poly[i + 1], poly[i]]) {
              at.push(x + u * cos + v * sin, 0, z - u * sin + v * cos);
              uv.push(u / size + 0.5, 0.5 - v / size);
            }
          }
        }
      }
    }
    if (!cut) return null;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(at.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex([...Array(at.length / 3).keys()]);
    return g;
  }
}
