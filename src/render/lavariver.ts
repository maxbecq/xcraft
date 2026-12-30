import { Float32BufferAttribute, type BufferGeometry, type Mesh, type MeshBasicMaterial } from 'three';
import { type GameMap, LEVEL_HEIGHT } from '../map';
import { BED, carved, looked, MATTER_FLOW, type Point, ribbon } from './streams';
import { fbm } from './textures';

const noise = (x: number, z: number, scale: number, seed: number) => fbm((x / scale) / 1024, (z / scale) / 1024, 3, 1024, seed);

/**
 * Le Col remastered's rivers of lava (the user, 26/12: « la création de rivières de lave avec tourbillons lents, pour le niveau
 * N-1 »), a level down, just beyond the map's edges: no tile is dug, no one walks there. The strange world's streams' heavy matter
 * (streams.ts), in the volcano's colours. For the eye only.
 */
export const hasLavaRiver = (map: GameMap): boolean => map.id === 'le-col-remastered';

/** From a river's side: how far its bed's flat floor goes on, and where the ground is whole again (tiles). */
const FLOOR = 0.3;
const RIM = 1.2;
/** The land goes further out by a river, so its far bank shows before the dark. */
export const RIVER_LAND = 10;
export const RIVER_FADE = [6.8, 9.2] as const;

/**
 * A river's way: how far along the map's edges, how far out of them, half its width (tiles). It winds from the map's edge to the dark
 * and back, narrow where it runs, wide in the pools where the great whirls turn (its near bank, a level high, hides some 1.3 of it). Never nearer the edge than its bed and banks.
 */
type Stage = [along: number, out: number, half: number];
/** Along the north edge from the start base (a pool by it), then out into the dark: it does not run all round the map (the user, 29/12:
 *  « Ne pas lui faire faire le tour complet de la carte. Sur deux côtés, la rivière peut disparaître vers le noir et réapparaître plus loin »). */
const NORTH: Stage[] = [
  [7, 3.4, 1.05], [14, 4.4, 2.1], [20, 5.6, 1.15], [27, 2.8, 1.05], [34, 4.9, 1.4], [40, 5.4, 1.05], [46, 2.9, 1.05], [53, 4.6, 2.15], [60, 5.7, 1.05],
  [65, 9.5, 1.1], [69, 15, 1.15], [73, 21, 1.15], [78, 28, 1.15], // (its end thins out there, in the dark)
];
/** Back from the dark further on, round the map's corner (`along` from the width on, four for the bend) and down the east edge. */
const EAST: Stage[] = [
  [75, 28, 1.15], [80, 21, 1.15], [83, 15.5, 1.15], [87, 9, 1.1], [91, 4.8, 1.05],
  [98, 4.4, 2.1], [107, 5.4, 1.05], [113, 2.8, 1.05], [120, 4.5, 2], [127, 5.6, 1.05], [133, 3, 1.05], [139, 4.4, 1.05],
];
/** Down the west edge past the natural base, a pool by each base. */
const WEST: Stage[] = [[7, 3.4, 1.05], [14, 4.4, 2.1], [21, 5.6, 1.1], [28, 2.8, 1.05], [35, 5.4, 1.2], [43, 4.5, 2.1], [50, 5.5, 1.05], [57, 3.2, 1.05]];
const BEND = 4;
/** Half a pool's width at least: a whirl turns there alone. */
export const POOL = 1.35;

const linesOf = new WeakMap<GameMap, Point[][]>();
/** The rivers' ways, a point every half tile, each followed by the same turned half a turn. */
export function lavaRivers(map: GameMap): Point[][] {
  const known = linesOf.get(map);
  if (known) return known;
  const W = map.width, lines: Point[][] = [];
  if (hasLavaRiver(map))
    for (const stages of [NORTH, EAST, WEST]) {
      const line: Point[] = [], [from, to] = [stages[0][0], stages[stages.length - 1][0]];
      for (let p = from, k = 0; p <= to; p += 0.5) {
        while (k < stages.length - 2 && p > stages[k + 1][0]) k++;
        const [a, b] = [stages[k], stages[k + 1]], t = (p - a[0]) / (b[0] - a[0]), e = t * t * (3 - 2 * t);
        const out = a[1] + (b[1] - a[1]) * e, half = a[2] + (b[2] - a[2]) * e;
        const end = Math.sqrt(1 - (1 - Math.min(1, (Math.min(p - from, to - p) * 2) / 12)) ** 2); // rounded, never a point
        const turn = (Math.min(1, Math.max(0, (p - W) / BEND)) * Math.PI) / 2;
        const [x, z] = stages === WEST ? [-out, p] : [Math.min(p, W) + Math.sin(turn) * out, Math.max(0, p - W - BEND) - Math.cos(turn) * out];
        line.push([x, z, half * end]);
      }
      lines.push(line, line.map(([x, z, h]): Point => [W - x, map.height - z, h]));
    }
  linesOf.set(map, lines);
  return lines;
}

/** The river's point whose side lies nearest, and how far off that is (below 0: in the lava). */
function nearest(map: GameMap, x: number, z: number): [d: number, at: Point] {
  let d = Infinity, at: Point = [0, 0, 0];
  for (const l of lavaRivers(map)) for (const p of l) {
    const u = p[0] - x, v = p[1] - z, most = d + p[2];
    if (u * u + v * v > most * most * 1.000001) continue; // surely further: Math.hypot is slow, and this was a third of Le Col's land
    const e = Math.hypot(u, v) - p[2];
    if (e < d) { d = e; at = p; }
  }
  return [d, at];
}

/** Whether a tile beyond the map's edges is the river's own land (its bed, its banks): drawn with the river, apart from a border's tiles (terrain.ts). */
export const lavaTile = (map: GameMap, x: number, y: number): boolean =>
  [0, 0.5, 1].some((b) => [0, 0.5, 1].some((a) => nearest(map, x + a, y + b)[0] < RIM + 0.75));

/** How far the ground's picture slides at a point of a river's bank, in tiles: laid from above alone, it would be drawn out down the slope. */
export function lavaSlide(map: GameMap, x: number, z: number): [number, number] {
  const deep = lavaBed(map, x, z)[0];
  if (!deep) return [0, 0];
  const [, [px, pz]] = nearest(map, x, z), k = (-deep * LEVEL_HEIGHT * 0.65) / (Math.hypot(x - px, z - pz) || 1);
  return [(x - px) * k, (z - pz) * k];
}

/** How deep the land beyond the edges is cut at a point by a river, 0 to 1 (a level), and how near its lava is, 0 to 1. */
export function lavaBed(map: GameMap, x: number, z: number): [deep: number, near: number] {
  const [d, [, , half]] = nearest(map, x, z);
  if (d > RIM) return [0, 0];
  const whole = Math.min(1, half / 0.8); // shallower and narrower where it rises
  // Its banks jut out and draw back as broken rock does, only ever inwards: the map's edge stays whole.
  const jut = noise(x, z, 1.7, 91) * 0.95 + noise(x, z, 0.9, 92) * 0.25;
  const t = Math.min(1, Math.max(0, (RIM - (d + jut * Math.max(0, d / RIM) ** 2) / (0.35 + 0.65 * whole)) / (RIM - FLOOR)));
  return [t * t * (3 - 2 * t) * whole, Math.exp(-((Math.max(0, d) / 0.45) ** 2)) * whole * (0.6 + 0.8 * noise(x, z, 1.3, 93))];
}

/**
 * Where the river falls to a lower level: its pictures run down the fall's own length, not drawn out over it, and how steep it is
 * there goes in the length of the line's way (lie.zw: 1 on the flat, 2 on a fall), eased three tiles above and five below, where it stays torn.
 */
function falls(g: BufferGeometry, wide: number): void {
  const { position: p, lie, whirl } = g.attributes, rows = p.count / wide, mid = (k: number) => k * wide + (wide >> 1);
  const steep = Array.from({ length: rows }, (_, k) => {
    const run = k ? lie.getX(mid(k)) - lie.getX(mid(k - 1)) : 0;
    return run > 0 ? Math.abs(p.getY(mid(k)) - p.getY(mid(k - 1))) / run : 0;
  });
  let [more, was] = [0, 0];
  for (let k = 0; k < rows; k++) {
    const x = lie.getX(mid(k)), run = k ? x - was : 0;
    more = run > 0 ? more + run * (Math.hypot(1, steep[k]) - 1) : 0;
    let fall = 0;
    for (let j = -11; j <= 7; j++) if (steep[k + j]) fall = Math.max(fall, Math.min(1, Math.max(0, steep[k + j] - 0.35) / 0.5) * (1 - Math.max(0, j < 0 ? (-j - 5) / 7 : (j - 3) / 5)));
    was = x;
    for (let i = k * wide; i < (k + 1) * wide; i++) {
      lie.setXYZW(i, x + more, lie.getY(i), lie.getZ(i) * (1 + fall), lie.getW(i) * (1 + fall));
      whirl.setX(i, whirl.getX(i) + more);
    }
  }
}

/** The lava itself, laid on the land whose height is `ground`. `spill`: above 0 where it is, where it falls sheer (9 elsewhere). `bare`: where the land has a bed and cliffs of its own (1; 2 on its banks, the ribbon hidden under them), the lava then all over its ribbon and none of its bed's painted walls. */
export function lavaMesh(map: GameMap, ground: (x: number, z: number) => number, bare?: (x: number, z: number) => number, spill?: (x: number, z: number) => number): Mesh | null {
  const across = Array.from({ length: 9 }, (_, i) => i / 4 - 1);
  const g = ribbon(lavaRivers(map), [-99, -99, 999, 999], (x, z) => ground(x, z) + LEVEL_HEIGHT, 0.05, across, (half) => (half / BED[2]) * (BED[1] / 2), POOL);
  if (g) falls(g, across.length);
  if (g && bare) {
    const p = g.attributes.position, on = Array.from({ length: p.count }, (_, i) => bare(p.getX(i), p.getZ(i))), ix = g.getIndex()!;
    g.setAttribute('bare', new Float32BufferAttribute(on.map((v) => Math.min(1, v)), 1));
    // None of it all under banks: where it falls a level it stood there, a sheet with straight edges before their cliffs.
    const torn = spill && on.map((_, i) => spill(p.getX(i), p.getZ(i)));
    if (torn) g.setAttribute('spill', new Float32BufferAttribute(torn, 1));
    // (but where it falls sheer: it spreads past its bed's end there, torn)
    g.setIndex(Array.from(ix.array).filter((_, k, all) => { const t = k - (k % 3); return !(on[all[t]] === 2 && on[all[t + 1]] === 2 && on[all[t + 2]] === 2 && !(torn && Math.min(torn[all[t]], torn[all[t + 1]], torn[all[t + 2]]) < 9)); }));
    // Finer round a sheer fall, each triangle in four, thrice: three vertices down its flank drew its side in steps.
    const sheer = torn ? on.flatMap((_, i) => (torn[i] < 9 ? [[p.getX(i), p.getZ(i)]] : [])) : [];
    for (let pass = 0; sheer.length && pass < 3; pass++) {
      const names = ['position', 'lie', 'wide', 'whirl', 'bare', 'spill'], size = names.map((n) => g.attributes[n].itemSize);
      const data = names.map((n) => Array.from(g.attributes[n].array)), [at, , , , bared, spilt] = data;
      const by = (i: number) => sheer.some(([x, z]) => Math.hypot(at[i * 3] - x, at[i * 3 + 2] - z) < 3);
      const mids = new Map<number, number>(), cut: number[] = [];
      const mid = (a: number, b: number) => {
        const key = Math.min(a, b) * 1e6 + Math.max(a, b), i = mids.get(key) ?? at.length / 3;
        if (mids.has(key)) return i;
        mids.set(key, i);
        data.forEach((d, n) => { for (let s = 0; s < size[n]; s++) d.push((d[a * size[n] + s] + d[b * size[n] + s]) / 2); });
        const [x, z] = [at[i * 3], at[i * 3 + 2]];
        [at[i * 3 + 1], bared[i], spilt[i]] = [ground(x, z) + 0.05, Math.min(1, bare(x, z)), spill!(x, z)];
        return i;
      };
      const all = g.getIndex()!.array;
      for (let t = 0; t < all.length; t += 3) {
        const [a, b, c] = [all[t], all[t + 1], all[t + 2]];
        if (![a, b, c].some(by)) { cut.push(a, b, c); continue; }
        const [ab, bc, ca] = [mid(a, b), mid(b, c), mid(c, a)];
        cut.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      }
      names.forEach((n, k) => g.setAttribute(n, new Float32BufferAttribute(data[k], size[k])));
      g.setIndex(cut);
    }
  }
  const sheet = g && carved(g, bare ? 'lava-river-bare' : 'lava-river', 3, looked(`
    ${MATTER_FLOW.replaceAll('lavaTime', '(lavaTime * 0.62)').replace('vWhirl.w * 0.75', 'vWhirl.w * 0.45')} // (a whirl's turn: 24 s, 22 at its eye)
    // Its heart shows seldom, and wide: the crust holds over long stretches, whole along the rock, then gives way.
    float gives = texture2D(matterMap, hit * vec2(0.36, 0.13) + vec2(0.31 - lavaTime * 0.003, 0.17)).g;
    float fall = clamp(length(vLie.zw) - 1.0, 0.0, 1.0);
    float rare = 0.13 * (sin(hit.x * 3.4 + 0.6) + sin(hit.x * 8.5 + 1.9)); // here a long glowing stretch, there none
    float heart = max(smoothstep(0.48 + rare, 0.66 + rare, gives), max(0.62 * smoothstep(1.2, 1.7, vWide.x), 0.85 * fall)), // (the pools and the falls always hot)
      rim = 1.0 - smoothstep(0.02, 0.24, d);
    open_ = smoothstep(0.32, 0.18, skin + mix(0.46, -0.16, heart) * (1.0 - 0.7 * hold) + rim * mix(0.5, 0.08, heart) - 0.42 * fall * smoothstep(0.0, 0.5, fall));
    // The crust, near black and rough, reddening as it thins; under it the heart, orange to yellow, whitest where it wells up.
    vec3 matter = vec3(0.030, 0.021, 0.019) * (0.45 + a.r * 0.9) * clamp(1.0 + lean2 * 3.6, 0.25, 3.0);
    matter += vec3(0.30, 0.028, 0.0) * smoothstep(0.52, 0.26, skin + (0.16 + rim * 0.4) * (1.0 - heart));
    float heat = clamp(smoothstep(0.35, 0.9, a.g * 0.55 + a.r * 0.5) * 0.55 + smoothstep(0.22, 0.04, skin) * 0.32, 0.0, 1.0);
    vec3 deep = mix(vec3(0.66, 0.055, 0.001), vec3(1.0, 0.31, 0.020), heat) + vec3(0.0, 0.18, 0.05) * smoothstep(0.72, 0.95, heat);
    matter = mix(matter, deep, open_);`, `
    // Its walls: basalt, lit from the sun's side above, by the lava from below.
    vec4 bare = bareRock(vAt + look * (1.0 - down));
    float lean = tall - texture2D(bedMap, hit + sun * 0.06).b;
    vec3 stone = vec3(0.105, 0.095, 0.088) * max(0.12, 3.6 * bare.z - 0.1);
    vec3 rock = stone * (0.10 + 0.55 * down * down) * clamp(1.0 + lean * 1.6, 0.35, 2.0);
    rock += stone * vec3(5.0, 0.9, 0.06) * (0.5 + bed.g * 0.5) * (0.12 + 0.88 * heart) * (1.0 - 0.7 * fall) * exp(-down / 0.2);`, !!bare) + (spill ? `
    // Where it falls sheer, its sides (terrain.ts, spill).
    diffuseColor.a *= smoothstep(0.0, 0.05, vSpill);` : ''));
  // In a bed of the land's own it lies well over the floor: drawn before what stands near it (carved), it ran over the cliffs' feet in the ribbon's straight edges.
  if (sheet && bare) (sheet.material as MeshBasicMaterial).polygonOffset = false;
  return sheet;
}

/** Where broken stones lie on the rivers' lips, on the map's side, which hides their bed from the game's one angle: by handfuls, else its edge is a clean cut. */
export function lavaLips(map: GameMap): Point[] {
  return lavaRivers(map).flatMap((l) => l.flatMap(([x, z, half], i): Point[] => {
    const pick = noise(i, 0, 5, 95) + noise(i, 0, 1.1, 96) * 0.6;
    if (i % 2 || half < 0.8 || pick < 0.68) return [];
    const [cx, cz] = [Math.min(map.width, Math.max(0, x)), Math.min(map.height, Math.max(0, z))], far = Math.hypot(x - cx, z - cz) || 1;
    const off = half + 0.55 + noise(i, 0, 0.7, 97) * 0.6;
    return [[x + ((cx - x) / far) * off, z + ((cz - z) / far) * off, pick]];
  }));
}
