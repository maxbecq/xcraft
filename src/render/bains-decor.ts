import {
  BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, DoubleSide, Euler, ExtrudeGeometry, LatheGeometry, type Material, MeshStandardMaterial, OctahedronGeometry, Path, PlaneGeometry, Shape, ShapeGeometry, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import MODELS from './bains-plantes.json';

/**
 * The Thermes' set pieces the user validated on 22/12 (boards planche-lot2-v2-1 and -9, planche-lot2-v3-7 and -8), each
 * drawn round its own origin on the ground (tiles; y up), by `put` in the pool rooms' materials (bains.ts, pieces()).
 */
export interface Kit {
  put: (g: BufferGeometry, m: Material, x: number, y: number, z: number) => void;
  trim: Material;
  plain: Material;
  tiles: Material;
  blue: Material;
  cyan: Material;
  leaf: Material;
  cliff: Material;
  /** Building A's marble, near level 3's cream tiles. */
  marble: Material;
  water: Material;
  /** A pool's bed under its water. */
  bed: Material;
  /** The monument's blue glass. */
  lens: Material;
  /** Falling water from `x0` to `x1`, off `lip` down to `foot`, its sheet at `z` facing +z. */
  fall: (x0: number, x1: number, lip: number, foot: number, z: number) => void;
}

const box = (k: Kit, m: Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
  k.put(new BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
const round = (x: number, y: number, r: number) => new Path().absarc(x, y, r, 0, Math.PI * 2, true);

/** The rim along a cliff's top (the mockups' rebord): its height and width. */
export const LIP_H = 0.3;
export const LIP_W = 0.38;
/** The groove along the cornice's top, its cyan thread at its bottom (the user, 22/12: « au milieu de la margelle, en léger renfoncement »). */
export const GROOVE_W = 0.07;
export const GROOVE_D = 0.025;
/** The parapets' top edges softened: in by EDGE_W over the last EDGE_H. */
export const EDGE_W = 0.012;
export const EDGE_H = 0.03;

/** The obelisk hanging point down over its base, on the ground (« OK »). */
export function obelisk(k: Kit): void {
  box(k, k.trim, -0.95, 0.95, 0, 0.3, -0.95, 0.95);
  box(k, k.trim, -0.62, 0.62, 0.3, 0.52, -0.62, 0.62);
  for (const s of [-1, 1]) {
    box(k, k.cyan, -0.8, 0.8, 0.297, 0.307, s * 0.78 - 0.02, s * 0.78 + 0.02);
    box(k, k.cyan, s * 0.78 - 0.02, s * 0.78 + 0.02, 0.297, 0.307, -0.8, 0.8);
  }
  box(k, k.blue, -0.965, 0.965, 0.02, 0.1, -0.965, 0.965);
  const ring = (r: number, y: number) => [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, z]) => new Vector3(x, y, z));
  const at = [ring(0.001, 0.72), ring(0.42, 1.2), ring(0.28, 3.5), ring(0.001, 3.95)];
  const pos: Vector3[] = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) {
    const [a, b, c, d] = [at[i][j], at[i][(j + 1) % 4], at[i + 1][(j + 1) % 4], at[i + 1][j]];
    pos.push(a, c, b, a, d, c);
  }
  const g = new BufferGeometry().setFromPoints(pos);
  g.setAttribute('uv', new BufferAttribute(new Float32Array(pos.length * 2), 2));
  g.computeVertexNormals();
  k.put(g, k.plain, 0, 0, 0);
  k.put(new CircleGeometry(0.28, 32).rotateX(-Math.PI / 2), k.cyan, 0, 0.527, 0);
  // Its two slits of light, on the faces turned to the view, leaning with them.
  k.put(new BoxGeometry(0.036, 1.7, 0.04).rotateX(-0.061), k.cyan, 0, 2.35, 0.355);
  k.put(new BoxGeometry(0.04, 1.7, 0.036).rotateZ(0.061), k.cyan, 0.355, 2.35, 0);
}

/** A parapet that runs on alone, `long` tiles along +z: the « accident » by the obelisk's basin, kept. */
export function parapet(k: Kit, long: number): void {
  box(k, k.trim, -0.19, 0.19, -0.12, 0.3, 0, long);
  box(k, k.cyan, -0.03, 0.03, 0.297, 0.307, 0.1, long);
}

/** An arch on its own pier, thrown over a passage toward -x and cut clean before the far side (« OK »). */
export function bow(k: Kit): void {
  const [w, H, rx, ry, A, N] = [0.8, 2.9, 3.6, 2, 1.9, 48];
  const mid = (a: number): [number, number] => [-rx + rx * Math.cos(a), H + ry * Math.sin(a)];
  const out = [new Vector2(-w / 2, 0), new Vector2(w / 2, 0), new Vector2(w / 2, H)];
  const inn: Vector2[] = [];
  for (let i = 0; i <= N; i++) {
    const a = (A * i) / N;
    const [x, y] = mid(a);
    const l = Math.hypot(ry * Math.cos(a), rx * Math.sin(a));
    const h = 0.4 - (0.15 * i) / N; // thinner toward its free end
    const [u, v] = [(ry * Math.cos(a) * h) / l, (rx * Math.sin(a) * h) / l];
    out.push(new Vector2(x + u, y + v));
    inn.push(new Vector2(x - u, y - v));
  }
  k.put(new ExtrudeGeometry(new Shape([...out, ...inn.reverse()]), { depth: 0.7, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2 }), k.trim, 0, 0, -0.35);
  const line = [new Vector3(0, 0.35, 0), new Vector3(0, H * 0.6, 0)];
  for (let i = 0; i <= 40; i++) line.push(new Vector3(...mid((A * 0.94 * i) / 40), 0));
  for (const z of [0.376, -0.376]) k.put(new TubeGeometry(new CatmullRomCurve3(line), 120, 0.024, 6), k.cyan, 0, 0, z);
  box(k, k.trim, -0.56, 0.56, 0, 0.3, -0.52, 0.52);
  box(k, k.blue, -0.575, 0.575, 0.02, 0.11, -0.535, 0.535);
}

/** Building A's half length and depth (tiles). */
export const BATHS = { half: 4.25, deep: 1.3 };

/**
 * Building A (planche-lot2-v2-1): the tiled wall and its three oculi on a marble plinth, then the marble block under its
 * overhanging slab, its low terrace, and the tower. Long along x, the tower at +x, its fronts toward +z.
 */
export function baths(k: Kit): void {
  const { half, deep } = BATHS;
  const J = 1.15; // where the wall meets the block
  box(k, k.marble, -half, J, 0, 0.28, -0.85, 0.85);
  const T = 0.25; // the wall's half thickness: thin enough for the game's view to go right through the oculi (the user, 22/12)
  box(k, k.cyan, -half + 0.2, J, 0.278, 0.3, -T - 0.05, T + 0.05); // the thread at the wall's foot
  // The wall, its edges chamfered; the bevel grows the outline and closes the holes by its size: both drawn for it.
  const b = 0.08;
  const wall = new Shape([new Vector2(-half + 0.25 + b, 0.28), new Vector2(J, 0.28), new Vector2(J, 2.35 - b), new Vector2(-half + 0.25 + b, 2.35 - b)]);
  const R = 0.64;
  const eyes = [-3.01, -1.38, 0.25]; // clear of the wall's end: a hole touching the outline came out filled
  for (const x of eyes) wall.holes.push(round(x, 1.3, R + b));
  k.put(new ExtrudeGeometry(wall, { depth: 2 * (T - b), bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 1, curveSegments: 40 }), k.tiles, 0, 0, -T + b);
  // The block: a terrace, the support, a blue band, the slab hanging over the terrace.
  const inlay = (x0: number, x1: number, y: number, z0: number, z1: number) => box(k, k.tiles, x0 + 0.12, x1 - 0.12, y - 0.02, y + 0.012, z0 + 0.12, z1 - 0.12);
  box(k, k.marble, J, half, 0, 0.72, -deep, deep);
  inlay(J, half, 0.72, -deep, deep);
  box(k, k.marble, J, 2.1, 0.72, 1.7, -1.15, 1.15);
  box(k, k.marble, 2.1, 3.2, 0.72, 1.7, -1.15, -0.25);
  box(k, k.blue, J - 0.02, 3.8, 1.6, 1.76, -1.22, 1.22);
  box(k, k.marble, J - 0.1, 3.86, 1.76, 2.6, -deep, deep);
  inlay(J - 0.1, 3.86, 2.6, -deep, deep);
  // The tower, its oculus right through, its blue stripe down the front.
  const [tx0, tx1, tz] = [2.85, 4.15, 0.15];
  const tower = new Shape([new Vector2(tx0, 0.72), new Vector2(tx1, 0.72), new Vector2(tx1, 4.3), new Vector2(tx0, 4.3)]);
  tower.holes.push(round(3.4, 3.5, 0.44));
  k.put(new ExtrudeGeometry(tower, { depth: tz + 1.2, bevelEnabled: false, curveSegments: 32 }), k.marble, 0, 0, -1.2);
  inlay(tx0, tx1, 4.3, -1.2, tz);
  box(k, k.blue, 3.95, 4.07, 0.73, 4.28, tz, tz + 0.02);
}

/**
 * How far past the joint the parapets stop either side of the fountain's spout, for its pool's rim to take over: the
 * cliff's, in line, a little on to its rounded end; the lower basin's, in biais, short of the bend.
 */
export const SPOUT_ENDS = [0.11, -0.472] as const;

/** A path's corners turned in arcs, `r` the radius at each inner point. */
function bent(pts: [number, number][], r: number[]): Vector2[] {
  const P = pts.map(([x, z]) => new Vector2(x, z));
  const out = [P[0]];
  for (let i = 1; i + 1 < P.length; i++) {
    const [u, v] = [P[i - 1].clone().sub(P[i]).normalize(), P[i + 1].clone().sub(P[i]).normalize()];
    const half = Math.acos(u.dot(v)) / 2;
    const T = r[i - 1] / Math.tan(half);
    const mid = P[i].clone().add(u.clone().add(v).normalize().multiplyScalar(r[i - 1] / Math.sin(half)));
    const [a, b] = [u, v].map((w) => P[i].clone().add(w.multiplyScalar(T)).sub(mid));
    const turn = Math.atan2(a.cross(b), a.dot(b));
    for (let j = 0; j <= 12; j++) out.push(a.clone().rotateAround(new Vector2(), (turn * j) / 12).add(mid));
  }
  return [...out, P[P.length - 1]];
}

/** A profile (t to the path's right, y up; counted round so its faces look out) swept along a path on the ground. */
function swept(k: Kit, m: Material, path: Vector2[], profile: [number, number][], flip: boolean): void {
  const s = flip ? -1 : 1;
  const side = path.map((_, i) => {
    const [a, b] = [path[Math.max(0, i - 1)], path[Math.min(path.length - 1, i + 1)]];
    return b.clone().sub(a).normalize().rotateAround(new Vector2(), Math.PI / 2);
  });
  const pos: number[] = [];
  for (let i = 0; i + 1 < path.length; i++) for (let j = 0; j < profile.length; j++) {
    const at = (n: number, [t, y]: [number, number]) => [s * (path[n].x + side[n].x * t), y, path[n].y + side[n].y * t];
    const [p, q] = [profile[j], profile[(j + 1) % profile.length]];
    const [a, b, c, d] = [at(i, p), at(i + 1, p), at(i + 1, q), at(i, q)];
    for (const v of flip ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) pos.push(...v);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.computeVertexNormals();
  k.put(g, m, 0, 0, 0);
}

/**
 * The monument over the pools (planche-lot2-v3-3, « Intégrer tel quel »): a block and its glass disc, whose water falls
 * into an upper pool, then off the platform's edge into the pool below; its rim takes the cliff's parapets. Long along x,
 * on the platform (y = 0) whose edge is z = 0, its front toward +z; `flip`: its left for its right (a mirrored map's copy).
 */
export function monument(k: Kit, flip: boolean): void {
  // The pool's rim is the parapets' own line (the user, 23/12, on the two junctions: « La jonction avec ce parapet doit être
  // mieux travaillée », « il n'y a pas de continuité »): their width, height, groove and thread. On the left the cliff's parapet
  // is its front, up to the spout; on the right it bends round the spout into the lower basin's, in biais.
  const s = flip ? -1 : 1;
  const TOP = LIP_H;
  const wy = TOP - 0.09; // its water
  const put = (m: Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => box(k, m, Math.min(s * x0, s * x1), Math.max(s * x0, s * x1), y0, y1, z0, z1);
  const [w, gw, gy] = [LIP_W / 2, GROOVE_W / 2, TOP - GROOVE_D];
  const X = 2 - w; // its sides' middle
  const FRONT = 0.2; // the cliff's parapet's middle
  const left = bent([[-X, -1.9], [-X, FRONT - gw]], []);
  const right = bent([[X, -1.9], [X, -0.788], [0.824, 0.198], [1.107, 0.481]], [0.6, 0.4]);
  for (const [path, foot] of [[left, 0], [right, -2.65]] as const) { // the right one down to the lower basin's floor
    swept(k, k.trim, path, [[-w, foot], [-w, TOP - EDGE_H], [EDGE_W - w, TOP], [-gw, TOP], [-gw, gy], [gw, gy], [gw, TOP], [w - EDGE_W, TOP], [w, TOP - EDGE_H], [w, foot]], flip);
    swept(k, k.cyan, path, [[0.01 - gw, gy], [0.01 - gw, gy + 0.012], [gw - 0.01, gy + 0.012], [gw - 0.01, gy]], flip);
  }
  put(k.trim, w - X, X - w, 0, TOP, -1.95, -1.57);
  // The cliff's parapet's rounded end at the spout.
  k.put(new LatheGeometry([[0, TOP], [w - EDGE_W, TOP], [w, TOP - EDGE_H], [w, -0.04]].reverse().map(([r, y]) => new Vector2(r, y)), 24), k.trim, s * -0.99, 0, FRONT);
  // Its bed and its water, under the rim to its middle; the spout's lip out over the drop.
  const plan = new Shape([[-X, -1.9], [X, -1.9], [X, -0.788], [0.95, 0.07], [0.95, 0.2], [-X, 0.2]].map(([x, z]) => new Vector2(s * x, -z)));
  k.put(new ExtrudeGeometry(plan, { depth: wy - 0.03, bevelEnabled: false }).rotateX(-Math.PI / 2), k.bed, 0, 0, 0);
  k.put(new ShapeGeometry(plan).rotateX(-Math.PI / 2), k.water, 0, wy, 0);
  put(k.trim, -0.8, 0.95, -0.04, wy - 0.05, 0.02, 0.55);
  put(k.bed, -0.8, 0.95, wy - 0.05, wy - 0.03, 0.19, 0.5);
  put(k.trim, -0.8, 0.95, wy - 0.05, wy - 0.01, 0.5, 0.55);
  k.put(new PlaneGeometry(1.75, 0.35).rotateX(-Math.PI / 2), k.water, s * -0.02, wy, 0.375);
  k.fall(-0.77, 0.77, wy + 0.01, -1.5, 0.55);
  // The block, its glass disc in a round opening.
  const face = new Shape([new Vector2(-2.3, 0), new Vector2(2.3, 0), new Vector2(2.3, 3.9), new Vector2(-2.3, 3.9)]);
  face.holes.push(round(0, 2.35, 0.95));
  k.put(new ExtrudeGeometry(face, { depth: 0.75, bevelEnabled: false, curveSegments: 64 }), k.cliff, 0, 0, -2.6);
  box(k, k.cliff, -2.3, 2.3, 0, 3.9, -3.5, -2.59);
  box(k, k.trim, -2.42, 2.42, 3.9, 4.12, -3.62, -1.73);
  box(k, k.cyan, -2.25, 2.25, 4.116, 4.126, -2.71, -2.64);
  k.put(new SphereGeometry(0.95, 48, 32).scale(1, 1, 0.8), k.lens, 0, 2.35, -2.05);
  k.put(new TorusGeometry(0.99, 0.05, 10, 64), k.cyan, 0, 2.35, -1.83);
  k.fall(-0.5, 0.5, 1.7, wy + 0.02, -1.84);
}

/** The ring leaning over the monument's last pool, leant in the map's own frame; high enough to leave the fall and the ground's units clear (the user, 23/12: « B, plus haut »). */
export const HOOP = { at: [-2.1, 3, 4.9], lean: new Euler(0.3, 0, 0.3) } as const; // its middle from the piece's point

/** That ring, flat round its own middle: it turns on its axis (the user, 23/12: « Rotation continue »). */
export function hoop(k: Kit): void {
  const R = 3.5; // its radius
  const ring = (g: BufferGeometry, m: Material) => k.put(g, m, 0, 0, 0);
  const arc = (r0: number, r1: number, a0: number, a1: number, h: number) => {
    const s = new Shape();
    if (a1 - a0 >= Math.PI * 2) { s.absarc(0, 0, r1, 0, Math.PI * 2, false); s.holes.push(round(0, 0, r0)); } else { s.absarc(0, 0, r1, a0, a1, false); s.absarc(0, 0, r0, a1, a0, true); }
    return new ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: a1 - a0 >= 6 ? 96 : 24 }).rotateX(-Math.PI / 2);
  };
  ring(arc(R - 0.44, R, 0, Math.PI * 2, 0.4), k.trim);
  for (const a of [0.4, 2.5, 4.6]) ring(arc(R - 0.452, R + 0.012, a, a + 0.5, 0.424).translate(0, -0.012, 0), k.blue);
  ring(new TorusGeometry(R - 0.22, 0.028, 8, 128).rotateX(Math.PI / 2).translate(0, 0.405, 0), k.cyan);
}

/** The fountain's half width, and its back over the plateau and its front on the low ground (tiles, from its origin). */
export const FOUNTAIN = { half: 1.825, back: -3.15, front: 1.5 };

/**
 * Fountain B1 (planche-fontaine-b1-v5, « Oui »): three pools down a cliff one level high, each spilling into the next, the
 * upper one let into the plateau; an octahedron and a cube hang over it. On the low ground at the cliff's foot, its front
 * toward +z, the cliff's line at z = -1.5; `flip`: its left for its right (a mirrored map's copy).
 */
export function fountain(k: Kit, flip: boolean): void {
  const { half, back, front } = FOUNTAIN;
  const s = flip ? -1 : 1;
  const put = (m: Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => box(k, m, Math.min(s * x0, s * x1), Math.max(s * x0, s * x1), y0, y1, z0, z1);
  const sheet = (x0: number, x1: number, y: number, z0: number, z1: number) =>
    k.put(new PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), k.water, (s * (x0 + x1)) / 2, y, (z0 + z1) / 2);
  // A pool from z0 to z1, its walls `w` thick and `lip` at the front, open there on a spout [from, to] (its water falling
  // to `foot`), or whole; a cyan thread down its rim's middle, all round only where its back shows.
  const pool = (z0: number, z1: number, base: number, top: number, w: number, lip: number, round: boolean, spout?: [number, number, number]) => {
    const wy = top - 0.09;
    const zf = z1 - lip;
    const [m, zm, y0, y1] = [w / 2, z1 - lip / 2, top - 0.004, top + 0.006];
    put(k.trim, -half, half, base, top, z0, z0 + w);
    for (const [x0, x1] of [[-half, w - half], [half - w, half]]) put(k.trim, x0, x1, base, top, z0 + w, zf);
    for (const [x0, x1] of spout ? [[-half, spout[0]], [spout[1], half]] : [[-half, half]]) put(k.trim, x0, x1, base, top, zf, z1);
    for (const x of [m - half, half - m]) put(k.cyan, x - 0.03, x + 0.03, y0, y1, z0 + (round ? m : 0), zm);
    if (round) put(k.cyan, m - half - 0.03, half - m + 0.03, y0, y1, z0 + m - 0.03, z0 + m + 0.03);
    for (const [x0, x1] of spout ? [[m - half - 0.03, spout[0] - 0.02], [spout[1] + 0.02, half - m + 0.03]] : [[m - half - 0.03, half - m + 0.03]]) put(k.cyan, x0, x1, y0, y1, zm - 0.03, zm + 0.03);
    put(k.bed, w - half, half - w, base, wy - 0.03, z0 + w, zf);
    sheet(w - half, half - w, wy, z0 + w, zf);
    if (!spout) return;
    // The spout's lip out over the drop, between two cheeks.
    const [a, b, foot] = spout;
    put(k.trim, a, b, base, wy - 0.02, zf, z1);
    put(k.trim, a - 0.1, b + 0.1, wy - 0.16, wy - 0.02, z1, z1 + 0.26);
    for (const [x0, x1] of [[a - 0.1, a], [b, b + 0.1]]) put(k.trim, x0, x1, wy - 0.02, top, z1, z1 + 0.26);
    sheet(a, b, wy, zf, z1 + 0.26);
    const [u, v] = [s * (a + 0.03), s * (b - 0.03)];
    k.fall(Math.min(u, v), Math.max(u, v), wy + 0.01, foot, z1 + 0.26);
  };
  pool(back, -1.08, 1.25, 1.7, 0.38, 0.5, true, [-0.875, 0.425, 0.85]);
  pool(-1.14, 0.25, 0, 0.95, 0.34, 0.34, false, [-0.625, 0.675, 0.37]);
  pool(0.1, front, 0, 0.45, 0.34, 0.34, false);
  // One body with the cliff: the marble under the upper pool runs back into the rock.
  put(k.trim, -half, half, 0, 1.25, -2.9, -1.08);
  put(k.blue, -half - 0.015, half + 0.015, 0.02, 0.11, front, front + 0.015);
  for (const x of [-half - 0.015, half]) put(k.blue, x, x + 0.015, 0.02, 0.11, -1.2, front);
  const shard = new OctahedronGeometry(1, 0);
  k.put(shard.scale(0.36, 0.95, 0.36).rotateY(0.3), k.trim, s * -1.175, 3, -2.55);
  k.put(new BoxGeometry(0.5, 0.5, 0.5).rotateZ(0.3).rotateY(0.25).rotateX(0.35), k.plain, s * -1.875, 1.4, 1.3);
}

/** The plants' material: their vertex colours, glowing a little of themselves (« légèrement lumineuses »). */
export function leafMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.55, metalness: 0 });
  m.customProgramCacheKey = () => 'bains-plantes';
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vColor.rgb * 0.55;');
  };
  return m;
}

/** The board's own ramp (planche-lot2-v2-9): night violet in the shade, violet, blue, cyan at the light's edge. */
const RAMP = [0x120a30, 0x3a2470, 0x7a52b4, 0x7ea8ea, 0x9cf6f0].map((c) => new Color(c));
const hue = (t: number): Color => {
  const f = Math.min(0.999, Math.max(0, t)) * (RAMP.length - 1);
  return RAMP[Math.floor(f)].clone().lerp(RAMP[Math.floor(f) + 1], f % 1);
};

/** In flower (the user, 22/12: « des fleurs au niveau N1 »): water lilies on the pads, or irises among the ferns. */
export type Bloom = 'lotus' | 'iris';

/**
 * A flower's petal out of `o`, turned `way` round the upright: `long`, `wide` at its broadest, leaving at `rise` over the
 * flat and bending by `bend` to its tip, its sides cupped up by `cup`; its colour from its foot to its tip.
 */
function petal(tri: (p: Vector3[], c: Color[]) => void, o: Vector3, way: number, long: number, wide: number, rise: number, bend: number, cup: number, shades: Color[]): void {
  const [R, C] = [6, 4];
  const at: Vector3[][] = [];
  const mid = o.clone();
  for (let r = 0; r <= R; r++) {
    const a = rise + (bend * r) / R;
    if (r) mid.add(new Vector3(Math.cos(way) * Math.cos(a), Math.sin(a), Math.sin(way) * Math.cos(a)).multiplyScalar(long / R));
    const w = (wide / 2) * (0.22 * (1 - r / R) + Math.sin(Math.PI * Math.min(1, 0.06 + (r / R) * 0.94) ** 1.25) ** 0.75);
    const up = new Vector3(-Math.cos(way) * Math.sin(a), Math.cos(a), -Math.sin(way) * Math.sin(a));
    at.push(Array.from({ length: C + 1 }, (_, c) => {
      const e = (2 * c) / C - 1;
      return mid.clone().add(new Vector3(-Math.sin(way), 0, Math.cos(way)).multiplyScalar(e * w)).addScaledVector(up, cup * w * e * e);
    }));
  }
  const shade = (r: number, c: number) => {
    const f = Math.min(0.999, r / R) * (shades.length - 1);
    return shades[Math.floor(f)].clone().lerp(shades[Math.floor(f) + 1], f % 1).multiplyScalar(c === C / 2 ? 0.86 : 1); // its midrib
  };
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
    const [p, q] = [[r, c], [r + 1, c + 1]];
    for (const t of [[p, [r, c + 1], q], [p, q, [r + 1, c]]]) tri(t.map(([y, x]) => at[y][x]), t.map(([y, x]) => shade(y, x)));
  }
}

/**
 * The alien plants at a wall's foot (planche-lot2-v2-9): Monsteras and ferns out of a violet moss line, creepers down the
 * wall from `height`, lily pads on the water (`wet`); all but the creepers modelled in
 * Blender (bains-plantes.json, from sources-3d/thermes-plantes/plantes.py). Along x, the wall behind (z = 0), growing toward +z;
 * `seed` its own shape. The pads aside, all within 0.7 tile of the wall at size 1, and 0.9 either side. `bloom`: in flower.
 */
export function plants(k: Kit, size: number, height: number, wet: boolean, seed: number, bloom?: Bloom): void {
  const wall = height / size; // drawn at size 1, scaled at the end
  const pos: number[] = [];
  const col: number[] = [];
  let s = seed;
  const rnd = () => { s = (s * 16807 + 11) % 2147483647; return s / 2147483647; };
  const tri = (a: Vector3, b: Vector3, c: Vector3, ta: number, tb: number, tc: number) => {
    for (const [p, t] of [[a, ta], [b, tb], [c, tc]] as const) { pos.push(p.x, p.y, p.z); const h = hue(t); col.push(h.r, h.g, h.b); }
  };
  const up = new Vector3(0, 1, 0);
  // A Blender model at `at`, `big` times its size, its own y along `along` and its face to `face`, its tones moved by `tone`.
  const stamp = (m: { p: number[]; t: number[]; i: number[] }, at: Vector3, big: number, along: Vector3, face: Vector3, tone: number) => {
    const y = along.clone().normalize();
    const x = new Vector3().crossVectors(y, face).normalize();
    const z = new Vector3().crossVectors(x, y);
    const p = (i: number) => at.clone().addScaledVector(x, (m.p[i * 3] * big) / 1000).addScaledVector(y, (m.p[i * 3 + 1] * big) / 1000).addScaledVector(z, (m.p[i * 3 + 2] * big) / 1000);
    for (let j = 0; j < m.i.length; j += 3) {
      const [a, b, c] = m.i.slice(j, j + 3);
      tri(p(a), p(b), p(c), m.t[a] / 100 + tone, m.t[b] / 100 + tone, m.t[c] / 100 + tone);
    }
  };
  // The Monstera in the middle: two broad leaves to the light, two in their shade, each on its stalk; then a fern
  // either side, and the moss.
  // The creepers keep the shapes the user saw: their draws came after 1886 others (the first moss, leaves and ferns).
  for (let i = 0; i < 1886; i++) rnd();
  const after = s;
  s = seed + 1;
  const j = () => (rnd() - 0.5) * 0.12;
  const flip = rnd() < 0.5 ? -1 : 1;
  for (const [x, y, z, big, tx, ty, tz, fx, tone] of [
    [-0.07, 0.16, 0.13, 0.25, -0.6, -0.35, 0.5, -0.3, -0.34],
    [0.17, 0.2, 0.12, 0.25, 0.9, -0.2, 0.35, 0.3, -0.3],
    [-0.09, 0.42, 0.12, 0.33, -0.6, -0.3, 0.45, -0.2, 0.06],
    [0.08, 0.34, 0.18, 0.35, 0.25, -0.55, 0.55, 0.15, 0.11],
  ]) {
    const root = new Vector3(flip * x + j() * 0.4, y + j() * 0.5, z);
    stamp(MODELS.leaf, root, big * (1 + j()), new Vector3(flip * tx + j(), ty + j(), tz), new Vector3(flip * fx, 0.75, 0.65), tone);
    const foot = new Vector3(flip * x * 0.3, 0, 0.07);
    const knee = new Vector3(flip * x * 0.5, y * 0.75, 0.07);
    for (const [a, b] of [[foot, knee], [knee, root]]) for (const [u, v] of [[0.012, 0], [0, 0.012]]) {
      const w = new Vector3(u, 0, v);
      tri(a.clone().sub(w), a.clone().add(w), b.clone().add(w), 0.25, 0.3, 0.5);
      tri(a.clone().sub(w), b.clone().add(w), b.clone().sub(w), 0.25, 0.5, 0.45);
    }
  }
  const out = new Vector3(0, 0, 1);
  for (const d of [-1, 1]) stamp(MODELS.fern, new Vector3(d * (0.6 + rnd() * 0.08), 0.005, 0.13), 0.82 + j(), out.clone().setX(j() * 4), up, j() * 0.4);
  stamp(MODELS.moss, new Vector3(0, 0, 0.09), 1, out, up, 0);
  s = after;
  // The creepers, off the cornice, their leaves smaller to the tip.
  if (wall > 0.8) for (let i = 0; i < 3; i++) {
    const x = (rnd() - 0.5) * 0.5 + (i - 1) * 0.16;
    const L = wall * (0.35 + rnd() * 0.3);
    for (let y = 0; y < L; y += 0.055) {
      const o = new Vector3(x + Math.sin(y * 9 + i) * 0.03, wall - 0.12 - y, 0.1);
      const d = rnd() < 0.5 ? -1 : 1;
      const r = 0.09 * (1 - (0.5 * y) / L);
      const tip = o.clone().add(new Vector3(d * r, -r * 0.9, 0.05));
      const t = 0.5 + rnd() * 0.2;
      tri(o, o.clone().add(new Vector3(d * r * 0.75, -r * 0.15, 0.04)), tip, 0.35, t, t + 0.12);
      tri(o, tip, o.clone().add(new Vector3(d * r * 0.2, -r * 0.8, 0.04)), 0.35, t + 0.12, t);
    }
  }
  // The pads, off the wall on the water: four together to one side, two smaller to the other.
  if (wet) for (const [x, z, r] of [[-0.42, 0.62, 0.13], [-0.2, 0.74, 0.12], [-0.5, 0.86, 0.12], [-0.25, 1, 0.14], [0.38, 0.66, 0.09], [0.52, 0.82, 0.075]]) {
    const a = rnd() * 6.283;
    stamp(MODELS.pad, new Vector3(flip * x + j() * 0.3, 0.008, z + j() * 0.3), r * (1 + j()), new Vector3(Math.cos(a), 0, Math.sin(a)), up, 0.1 + j() * 0.4);
  }
  const face = (p: Vector3[], c: Color[]) => { for (const q of p) pos.push(q.x, q.y, q.z); for (const q of c) col.push(q.r, q.g, q.b); };
  const C = (...h: number[]) => h.map((c) => new Color(c));
  if (bloom === 'lotus' && wet) {
    const [outer, inner, gold] = [C(0xb58ae0, 0xe9d9ff, 0xf3e8ff, 0xc98cf2), C(0xf2d9a0, 0xfaf0ff, 0xe3bcfa), C(0xc87a10, 0xffd766)];
    // Two open on their pads, large and small, and one half shut.
    for (const [x, z, r, open] of [[-0.25, 1, 0.19, 1], [0.42, 0.66, 0.13, 1], [-0.44, 0.63, 0.13, 0.35]]) {
      const o = new Vector3(flip * x, 0.03, z);
      const turn = rnd() * 6.283;
      const ring = (n: number, l: number, rise: number, c: Color[], a0: number) => {
        for (let i = 0; i < n; i++) petal(face, o, turn + a0 + (i / n) * 6.283, r * l * (0.95 + rnd() * 0.1), r * 0.46, 1.45 - (1.45 - rise) * open, 0.45, 0.45, c);
      };
      ring(9, 1.1, 0.12, outer, 0);
      ring(8, 1, 0.5, outer, 0.35);
      ring(7, 0.8, 0.85, inner, 0.1);
      if (open === 1) for (let i = 0; i < 14; i++) petal(face, o.clone().setY(0.04), turn + i * 2.4, r * (0.22 + 0.02 * i), r * 0.08, 1.35 - 0.05 * i, 0.3, 0, gold);
    }
  }
  if (bloom === 'iris') {
    const [stand, fall, stem] = [C(0x4a1fb0, 0x8a55ea, 0xb48cff), C(0xf0c050, 0xc9b2f0, 0x5a28c8, 0x4316a6, 0x7a48e0), C(0x1c1a50, 0x4a5fb0, 0x86c4e8)];
    for (const [x, z, h, big] of [[-0.42, 0.2, 0.62, 0.15], [-0.6, 0.26, 0.46, 0.13], [0.4, 0.22, 0.56, 0.145], [0.58, 0.17, 0.7, 0.14], [0.3, 0.36, 0.38, 0.12]]) {
      const foot = new Vector3(flip * x, 0, z);
      const turn = rnd() * 6.283;
      const top = foot.clone().add(new Vector3(0, h, 0));
      petal(face, foot, 0.8, h * 1.02, 0.026, Math.PI / 2, 0, 0, stem);
      for (let i = 0; i < 3; i++) petal(face, foot, turn + i * 2.1, h * (0.75 + rnd() * 0.25), 0.05, 1.45, -0.5, 0.3, stem); // its blades
      for (let i = 0; i < 3; i++) {
        petal(face, top, turn + i * 2.094, big, big * 0.72, 0.5, -2.1, -0.25, fall);
        petal(face, top, turn + 1.047 + i * 2.094, big * 0.92, big * 0.62, 0.95, 0.9, 0.5, stand);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.scale(size, size, size).computeVertexNormals();
  k.put(g, k.leaf, 0, 0, 0);
}
