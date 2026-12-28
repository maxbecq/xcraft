import { BufferAttribute, BufferGeometry, DodecahedronGeometry, DoubleSide, Group, InstancedMesh, type Material, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { GameMap } from '../map';
import { picture } from './textures';

/** Backlog 591, trial `xcraft.essai.crateres`: on the Astéroïdes map, the pocket of void closed in by each starting island,
 * its neighbours and their bridges holds a sunken floor of rock with a crater, the islands' own walls coming down to it.
 * Near the bridges the floor breaks off: a breach onto space and the rock's underside. Scenery only: no tile of the map
 * is read for walking or changed. */

/** How far under the islands' ground the floor lies. */
export const BASIN_DEPTH = 3.8;
/** The floor stops this far (tiles) from a bridge: the breach. Wider before a bridge that stands between the floor and the
 * camera (the game looks from +x +z): the floor's broken edge has to clear what the bridge hides to be seen. */
const BREACH = 4, BREACH_NEAR = 7;
/** How far toward the camera, in tiles, a point of the floor shows on the ground plane (35° pitch, 45° yaw). */
const SHIFT = BASIN_DEPTH * 1.43 * Math.SQRT1_2;
/** Vertices per tile side. */
const SUB = 2;

const hash = (x: number, z: number, s = 0) => {
  const v = Math.sin(x * 127.1 + z * 311.7 + s * 74.7) * 43758.5453;
  return v - Math.floor(v);
};
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Value noise, 0..1, one cell per `size` tiles. */
const noise = (x: number, z: number, size: number, s = 0) => {
  const u = x / size, v = z / size, i = Math.floor(u), j = Math.floor(v), f = smooth(0, 1, u - i), g = smooth(0, 1, v - j);
  return (hash(i, j, s) * (1 - f) + hash(i + 1, j, s) * f) * (1 - g) + (hash(i, j + 1, s) * (1 - f) + hash(i + 1, j + 1, s) * f) * g;
};

export interface BasinShape {
  /** The tiles of each pocket chosen (map index). */
  pockets: number[][];
  /** Whether a tile carries floor (map index): pocket tiles and the islands' rim over them, the breaches left out. */
  floor: Uint8Array;
  positions: Float32Array;
  uvs: Float32Array;
  /** The light painted on the floor, per vertex: the bowls dark, their rims and the scree pale. */
  colors: Float32Array;
  index: number[];
  boulders: { x: number; y: number; z: number; r: number }[];
}

/** The pockets of void no walker and no flood from the map's edge reaches: closed in by land and bridges. */
function pocketsOf(map: GameMap): number[][] {
  const W = map.width, H = map.height, c = map.chasm;
  if (!c) return [];
  const seen = new Uint8Array(W * H), out: number[][] = [];
  for (let i = 0; i < W * H; i++) {
    if (!c[i] || seen[i]) continue;
    const tiles: number[] = [], q = [i];
    let open = false;
    seen[i] = 1;
    while (q.length) {
      const k = q.pop()!, x = k % W, y = (k - x) / W;
      tiles.push(k);
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) open = true;
      for (const j of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, y > 0 ? k - W : -1, y < H - 1 ? k + W : -1]) if (j >= 0 && c[j] && !seen[j]) { seen[j] = 1; q.push(j); }
    }
    if (!open) out.push(tiles);
  }
  return out;
}

/** The floor's shape: for each starting base, the closed pocket nearest to it. */
export function basinShape(map: GameMap): BasinShape {
  const W = map.width, H = map.height, c = map.chasm!;
  const all = pocketsOf(map), pockets: number[][] = [];
  for (const s of (map.sites ?? []).filter((s) => s.start)) {
    let best: number[] | null = null, bd = Infinity;
    for (const p of all) {
      let sx = 0, sy = 0;
      for (const k of p) { sx += k % W; sy += Math.floor(k / W); }
      const d = Math.hypot(sx / p.length - s.hq[0], sy / p.length - s.hq[1]);
      if (d < bd) { bd = d; best = p; }
    }
    if (best && !pockets.includes(best)) pockets.push(best);
  }
  const floor = new Uint8Array(W * H), positions: number[] = [], uvs: number[] = [], colors: number[] = [], index: number[] = [], boulders: BasinShape['boulders'] = [];
  for (const p of pockets) {
    const inP = new Uint8Array(W * H);
    let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (const k of p) { inP[k] = 1; const x = k % W, y = Math.floor(k / W); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    x0 = Math.max(0, x0 - 4); y0 = Math.max(0, y0 - 4); x1 = Math.min(W - 1, x1 + 4); y1 = Math.min(H - 1, y1 + 4);
    // the bridges' tiles and the land's tiles round the pocket, as points
    const arches: [number, number][] = [], land: [number, number][] = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x;
      if (c[i]) continue;
      (map.arch?.[i] ? arches : land).push([x + 0.5, y + 0.5]);
    }
    // how far inside a bridge's breach a point is (negative: clear of every breach)
    const breached = (x: number, z: number) => {
      let d = -Infinity;
      for (const [ax, az] of arches) d = Math.max(d, (ax + az > x + z ? BREACH_NEAR : BREACH) - Math.hypot(ax - x, az - z));
      return d;
    };
    const near = (pts: [number, number][], x: number, z: number) => {
      let d = Infinity;
      for (const [px, pz] of pts) d = Math.min(d, Math.hypot(px - x, pz - z));
      return d;
    };
    // the floor's tiles: the pocket, and the land's rim four tiles in (the islands' walls lean in under their edge,
    // and the near island hides nothing but floor)
    const kept = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return false;
      const i = y * W + x;
      if (map.arch?.[i]) return false;
      if (breached(x + 0.5, y + 0.5) > (noise(x, y, 2.3, 5) - 0.5) * 1.6) return false;
      if (inP[i]) return true;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && inP[ny * W + nx]) return true;
      }
      return false;
    };
    // the crater: where the pocket is widest
    let cx = 0, cz = 0, wide = 0;
    for (const k of p) {
      const x = k % W + 0.5, z = Math.floor(k / W) + 0.5, d = Math.min(near(land, x, z), -breached(x, z));
      if (d > wide) { wide = d; cx = x; cz = z; }
    }
    const R = Math.min(4.5, Math.max(2, wide * 0.5));
    const small = [0, 1, 2].map((n) => { const k = p[Math.floor(hash(n, p.length, 3) * p.length)]; return [k % W + 0.5, Math.floor(k / W) + 0.5, 0.9 + hash(n, 7, 3) * 0.7]; });
    const bowl = (x: number, z: number, bx: number, bz: number, r: number, deep: number) => {
      const d = Math.hypot(x - bx, z - bz);
      return (d < r ? -deep * (1 - (d / r) ** 2) : 0) + deep * 0.3 * Math.exp(-(((d - r) / (r * 0.18)) ** 2));
    };
    const heightAt = (x: number, z: number) => {
      let y = -BASIN_DEPTH + (noise(x, z, 3.1, 1) - 0.5) * 0.5 + (noise(x, z, 0.9, 2) - 0.5) * 0.16;
      y += 0.9 * (1 - smooth(0.6, 2.6, near(land, x, z))); // scree piled at the walls' foot
      y += bowl(x, z, cx, cz, R, 1.4);
      for (const [bx, bz, r] of small) if (Math.hypot(bx - cx, bz - cz) > R + r) y += bowl(x, z, bx, bz, r, 0.35);
      return y;
    };
    // the light is painted, as on the board: bowls in shade, rims catching it, pale scree, mottled dust
    const shadeAt = (x: number, z: number) => {
      const d = Math.hypot(x - cx, z - cz);
      let v = 0.4 + (noise(x, z, 2.7, 31) - 0.5) * 0.2 + (noise(x, z, 0.7, 32) - 0.5) * 0.12;
      // the foot of the near wall, unseen behind its island: the shade it keeps, painted where the floor goes under the lip
      v -= 0.22 * (1 - smooth(0.3, 3, near(land, x + SHIFT, z + SHIFT)));
      v += 0.14 * (1 - smooth(0.6, 2.4, near(land, x, z)));
      v -= 0.3 * (1 - smooth(R * 0.35, R * 0.95, d)) - 0.5 * Math.exp(-(((d - R) / (R * 0.14)) ** 2));
      // the bowl's wall away from the sun (north-west) is the darker one
      if (d < R) v -= 0.18 * smooth(0, R, -(x - cx) - (z - cz) + R * 0.3) * smooth(R * 0.3, R, d);
      for (const [bx, bz, r] of small) if (Math.hypot(bx - cx, bz - cz) > R + r) { const e = Math.hypot(x - bx, z - bz); v -= 0.25 * (1 - smooth(r * 0.3, r, e)) - 0.15 * Math.exp(-(((e - r) / (r * 0.2)) ** 2)); }
      return Math.max(0.1, v);
    };
    const ids = new Map<number, number>();
    const vertex = (i: number, j: number) => {
      const key = j * (W * SUB + 1) + i;
      let id = ids.get(key);
      if (id === undefined) {
        const x = i / SUB, z = j / SUB;
        id = positions.length / 3;
        positions.push(x, heightAt(x, z), z);
        uvs.push(x / 11, z / 11);
        const v = shadeAt(x, z);
        colors.push(v * 0.94, v * 0.95, v);
        ids.set(key, id);
      }
      return id;
    };
    const tileKept = new Map<number, boolean>();
    const keptAt = (x: number, y: number) => {
      const k = y * W + x;
      let v = tileKept.get(k);
      if (v === undefined) tileKept.set(k, (v = kept(x, y)));
      return v;
    };
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!keptAt(x, y)) continue;
      floor[y * W + x] = 1;
      for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) {
        const a = vertex(x * SUB + i, y * SUB + j), b = vertex(x * SUB + i + 1, y * SUB + j), d = vertex(x * SUB + i, y * SUB + j + 1), e = vertex(x * SUB + i + 1, y * SUB + j + 1);
        index.push(a, d, e, a, e, b);
      }
      // a breach: where the floor ends over the void, the rock's broken thickness hanging under its edge
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || keptAt(nx, ny) || !c[ny * W + nx]) continue;
        const ax = dx > 0 ? x + 1 : x, az = dy > 0 ? y + 1 : y, bx = dx ? ax : x + 1, bz = dy ? az : y + 1;
        const at = positions.length / 3;
        for (const [px, pz] of [[ax, az], [bx, bz]]) {
          const top = heightAt(px, pz), thick = 2.6 + noise(px, pz, 1.7, 9) * 1.8;
          positions.push(px, top, pz, px - dx * 0.7, top - thick, pz - dy * 0.7);
          uvs.push((px + pz) / 5, 0, (px + pz) / 5, thick / 5);
          { const k = 0.62 + noise(px, pz, 0.8, 41) * 0.3; colors.push(k, k * 0.96, k * 0.9, 0.14, 0.13, 0.13); } // the broken thickness, darker down to nothing
        }
        index.push(at, at + 1, at + 3, at, at + 3, at + 2);
      }
      // the cliff: under each island's lip round the pocket, a wall of standing ribs from the rim's shade down to the floor
      // (the islands' own walls stop short and lean in: without it the floor ran on under them as a flat dark band)
      if (inP[y * W + x]) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || c[ny * W + nx] || map.arch?.[ny * W + nx]) continue;
        const RIBS = 3;
        for (let r = 0; r < RIBS; r++) {
          const at = positions.length / 3;
          for (const t of [r / RIBS, (r + 1) / RIBS]) {
            const ex = dx ? (dx > 0 ? x + 1 : x) : x + t, ez = dy ? (dy > 0 ? y + 1 : y) : y + t;
            const back = 0.35 + hash(Math.round(ex * RIBS), Math.round(ez * RIBS), 51) * 0.3, wx = ex + dx * back, wz = ez + dy * back;
            const k = 0.3 + hash(Math.round(ex * RIBS) + r, Math.round(ez * RIBS), 52) * 0.4;
            positions.push(wx, -0.9, wz, wx - dx * 0.25, heightAt(ex, ez) - 0.3, wz - dy * 0.25);
            uvs.push((ex + ez) / 3, 0, (ex + ez) / 3, 1);
            colors.push(k, k * 0.97, k * 0.94, k * 0.55, k * 0.54, k * 0.55);
          }
          index.push(at, at + 1, at + 3, at, at + 3, at + 2);
        }
      }
      const h = hash(x, y, 11);
      if (inP[y * W + x] && h < 0.13) {
        const bx = x + 0.2 + hash(x, y, 12) * 0.6, bz = y + 0.2 + hash(x, y, 13) * 0.6, r = 0.18 + hash(x, y, 14) ** 2 * 0.5;
        boulders.push({ x: bx, y: heightAt(bx, bz) + r * 0.35, z: bz, r });
      }
    }
  }
  return { pockets, floor, positions: new Float32Array(positions), uvs: new Float32Array(uvs), colors: new Float32Array(colors), index, boulders };
}

/** The sunken floors of the Astéroïdes' closed pockets, their boulders on them; `dress` gives each material the map's fog. */
export function basins(map: GameMap, dress: (m: Material) => void): Group | null {
  const s = basinShape(map);
  if (!s.index.length) return null;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(s.positions, 3));
  g.setAttribute('uv', new BufferAttribute(s.uvs, 2));
  g.setAttribute('color', new BufferAttribute(s.colors, 3));
  g.setIndex(s.index);
  g.computeVertexNormals();
  // the islands' own ground picture, darker: a floor in the walls' shade
  const rock = new MeshStandardMaterial({ map: picture('asteroides-poussiere', true, 1, 'webp'), color: 0xa39e98, vertexColors: true, roughness: 1, metalness: 0, side: DoubleSide });
  const stone = new MeshStandardMaterial({ map: rock.map, color: 0x8c867f, roughness: 1, metalness: 0 });
  dress(stone);
  dress(rock);
  const floor = new Mesh(g, rock);
  floor.receiveShadow = true;
  const root = new Group();
  root.name = 'basins';
  root.userData.noPick = true;
  root.add(floor);
  if (s.boulders.length) {
    const stones = new InstancedMesh(new DodecahedronGeometry(1, 0), stone, s.boulders.length);
    const m = new Matrix4(), q = new Quaternion(), axis = new Vector3();
    s.boulders.forEach((b, i) => {
      q.setFromAxisAngle(axis.set(hash(i, 1, 21) - 0.5, hash(i, 2, 21) - 0.5, hash(i, 3, 21) - 0.5).normalize(), hash(i, 4, 21) * 6.28);
      stones.setMatrixAt(i, m.compose(new Vector3(b.x, b.y, b.z), q, new Vector3(b.r, b.r * (0.6 + hash(i, 5, 21) * 0.4), b.r * (0.8 + hash(i, 6, 21) * 0.4))));
    });
    stones.castShadow = stones.receiveShadow = true;
    root.add(stones);
  }
  return root;
}
