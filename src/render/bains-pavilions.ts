// The Thermes' pavilions of plain blocks on level 1's banks, and the pieces hanging over the outer water.
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, ExtrudeGeometry, IcosahedronGeometry, type Material, Matrix4, OctahedronGeometry, type Path, PlaneGeometry, Quaternion, Shape, Vector3 } from 'three';
import type { Kit } from './bains-decor';
import { arch, box, eye, wall } from './bains-edicules';

const F = -0.25; // their foot, under the water
/** How far in from its outer face a parapet is stood over: its width and a hair. */
const OVER = 0.42;

/** A hollow block, its holes right through it: across (`h`, x and y) or along (`v`, minus z and y). */
const hollow = (k: Kit, m: Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, h: () => Path[], v: () => Path[] = () => []) => {
  const t = 0.2;
  for (const z of [z0, z1 - t]) wall(k, x0, x1, y0, y1, h(), z, z + t, m);
  for (const x of [x0, x1 - t]) {
    const s = new Shape().moveTo(t - z1, y0).lineTo(-z0 - t, y0).lineTo(-z0 - t, y1).lineTo(t - z1, y1).closePath() as Shape;
    s.holes.push(...v());
    k.put(new ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 24 }).rotateY(Math.PI / 2), m, x, 0, 0);
  }
  box(k, m, x0 + t, x1 - t, y1 - t, y1, z0 + t, z1 - t);
  box(k, m, x0 + t, x1 - t, y0, Math.max(1.27, y0 + 0.1), z0 + t, z1 - t);
};

/**
 * The pavilion in a corner of two banks (the user, 23/12: « Lui », « faire passer le parapet à travers le bâtiment »): x and
 * z from the corner of their parapets' outer faces, the land toward -x and +z. Its plinth stands over both parapets, to
 * their inner faces: they run into it and out of it.
 */
export function bay(k: Kit, m: Material): void {
  box(k, m, -OVER, 4.7, F, 1.85, -2.6, OVER);
  box(k, m, 1.5, 3.8, F, 2.4, -3.2, -0.9);
  box(k, m, 1.0, 5.4, 2.4, 2.95, -3.8, -1.35); // the slab, over the water
  box(k, m, 2.7, 3.6, 2.95, 4.75, -3.6, -2.75);
  box(k, m, 0.02, 1.2, F, 1.55, -4.4, -2.6);
}

/**
 * The long one on a straight bank, after the bases' own building: a wall pierced with three oculi on a plinth, a block, a
 * slab laid over it, a tower. x along the bank, z = 0 its parapet's outer face, the land toward +z; over the parapet
 * (the user, 23/12: « Le bâtiment doit être avancé pour le "manger" »).
 */
export function gallery(k: Kit, m: Material): void {
  box(k, m, -3.5, 0.6, F, 1.6, -1.9 + OVER, OVER);
  wall(k, -3.4, 0.62, 1.55, 2.9, [-2.75, -1.5, -0.25].map((x) => eye(x, 2.24, 0.48)), -1.55 + OVER, -1.2 + OVER, m);
  box(k, m, 0.6, 3.1, F, 1.85, -2.7 + OVER, OVER);
  box(k, m, 0.6, 3.1, 1.85, 2.25, -2.7 + OVER, -1.2 + OVER);
  box(k, m, 0.4, 3.5, 2.25, 2.8, -3.1 + OVER, -0.95 + OVER);
  hollow(k, m, 1.9, 2.75, 2.8, 4.4, -3.0 + OVER, -2.15 + OVER, () => [eye(2.325, 3.85, 0.28)]);
}

/** The west pavilion, in white marble (« Marbre blanc »), its windows `pale`: behind the bank's own parapet, x along it, z = 0 the bank's edge. */
export function belvedere(k: Kit, pale: Material): void {
  const m = k.trim;
  const f = -0.86;
  hollow(k, m, -3.0, 0.7, F, 2.5, -2.1, f, () => [-2.4, -1.35, -0.3].map((x) => arch(x, 0.8, 1.35, 1.85)), () => [eye(1.48, 1.95, 0.32)]);
  box(k, m, 0.7, 2.7, F, 2.3, -2.7, f);
  for (const x of [1.2, 1.75, 2.3]) k.put(new CylinderGeometry(0.17, 0.17, 0.03, 28).rotateX(Math.PI / 2), pale, x, 1.9, f + 0.004);
  // The slab over both, a ribbon window sunk round its three sides.
  const [x0, x1, z0, z1] = [0.35, 3.1, -3.85, -1.45];
  box(k, m, x0, x1, 2.3, 2.5, z0, z1); box(k, m, x0, x1, 2.78, 2.98, z0, z1); box(k, m, x0, x0 + 0.5, 2.5, 2.78, z0, z1);
  box(k, pale, x0 + 0.4, x1 - 0.08, 2.5, 2.78, z0 + 0.08, z1 - 0.08);
  for (let i = 1; i < 5; i++) for (const z of [z0 + 0.05, z1 - 0.05]) box(k, m, x0 + 0.5 + i * 0.45 - 0.03, x0 + 0.5 + i * 0.45 + 0.03, 2.5, 2.78, z - 0.04, z + 0.04);
  for (const z of [z0 + 0.05, z1 - 0.05]) box(k, m, x1 - 0.1, x1, 2.5, 2.78, z - 0.05, z + 0.05);
  wall(k, 1.5, 2.6, 2.95, 4.2, [eye(2.05, 3.6, 0.36)], -3.75, -2.85, m);
}

const shard = (k: Kit, x: number, y: number, z: number, s: number, seed: number) =>
  k.put(new IcosahedronGeometry(s, 0).scale(1.5, 0.7, 0.8).rotateY(seed * 2.1).rotateZ(seed * 0.7), k.trim, x, y, z);

/** The broken arch of the old mock-up: a quarter and a half of an arch, its blue panel set in its hollow, one end squared in a heavier stone. */
export function vault(k: Kit): void {
  const face = new Matrix4().makeRotationY(Math.PI / 5).multiply(new Matrix4().makeRotationZ(0.12)).scale(new Vector3(0.85, 0.85, 0.85));
  const put = (g: ExtrudeGeometry | BoxGeometry, m: Material) => k.put(g.applyMatrix4(face), m, 0, 0, 0);
  const sector = (r0: number, r1: number, a0: number, a1: number, d: number) => {
    const s = new Shape(); s.absarc(0, 0, r1, a0, a1, false); s.absarc(0, 0, r0, a1, a0, true); s.closePath();
    return new ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 40 }).translate(-0.8, -1.0, -d / 2);
  };
  const R = 2.3;
  put(sector(R - 0.55, R, -0.02, 1.95, 0.8), k.trim);
  put(sector(R - 0.6, R - 0.53, 0.02, 1.8, 0.52), k.blue);
  put(sector(R - 0.36, R - 0.18, 0.1, 1.75, 0.87), k.blue);
  put(sector(R - 0.62, R + 0.07, 1.93, 2.16, 0.94), k.trim);
  put(new BoxGeometry(0.62, 0.95, 0.88).translate(R - 0.28 - 0.8, -1.5, 0), k.trim);
  put(new BoxGeometry(0.2, 0.86, 0.94).translate(R - 0.28 - 0.8, -1.46, 0), k.blue);
  for (const [x, y, z, s, n] of [[-1.7, -0.3, 0.9, 0.2, 1], [-0.7, -1.3, 0.3, 0.15, 2], [1.6, -1.2, 0.5, 0.13, 4]]) shard(k, x, y, z, s, n);
}

/** The marble octahedron, thin threads of cyan down its edges, its shards round it. */
export function diamond(k: Kit, s: number): void {
  const [R, H] = [2 * s, 2.5 * s], turn = 0.35;
  const at = (x: number, y: number, z: number) => new Vector3(x * R, y * H, z * R).applyAxisAngle(new Vector3(0, 1, 0), turn);
  k.put(new OctahedronGeometry(1, 0).scale(R, H, R).rotateY(turn), k.trim, 0, 0, 0);
  const thread = (a: Vector3, b: Vector3, r = 0.012) => {
    const d = b.clone().sub(a), g = new CylinderGeometry(r, r, d.length(), 6).applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize()));
    const m = a.clone().add(b).multiplyScalar(0.502);
    k.put(g, k.cyan, m.x, m.y, m.z);
  };
  const mid = [at(1, 0, 0), at(0, 0, 1), at(-1, 0, 0), at(0, 0, -1)], [top, foot] = [at(0, 1, 0), at(0, -1, 0)];
  mid.forEach((p, i) => { thread(p, mid[(i + 1) % 4]); thread(foot, p); });
  thread(top, mid[1]);
  // Blue panels set along two of its edges.
  for (const [p, q, e] of [[top, mid[0], mid[1]], [foot, mid[1], mid[2]]]) {
    const c = p.clone().add(q).add(e).multiplyScalar(1 / 3).normalize().multiplyScalar(0.012);
    const on = (u: number, v: number) => p.clone().lerp(q, u).lerp(p.clone().lerp(e, u), v).add(c);
    const g = new BufferGeometry().setFromPoints([on(0.12, 0.03), on(0.96, 0.03), on(0.96, 0.17), on(0.12, 0.03), on(0.96, 0.17), on(0.96, 0.03)]);
    g.setAttribute('uv', new BufferAttribute(new Float32Array(12), 2)); g.computeVertexNormals();
    k.put(g, k.blue, 0, 0, 0);
  }
  for (const [x, y, z, r, n] of [[2.1, 0.7, -0.9, 0.24, 1], [-1.0, -0.5, 2.0, 0.2, 2], [1.9, -0.9, 1.1, 0.17, 3], [-2.0, 0.6, 0.4, 0.2, 5], [0.5, -1.9, 1.3, 0.14, 7]]) shard(k, x * s, y * s, z * s, r * s, n);
}

/** A floating pool, no house: a square basin on slabs stepping in under it, its water over one side down to the water below (`foot`). */
export function spout(k: Kit, foot: number): void {
  const [A, B, w] = [2.1, 1.7, 0.3];
  box(k, k.trim, -A, A, -0.55, -0.02, -B, B);
  for (const [x0, x1, z0, z1] of [[-A, A, -B, -B + w], [-A, -A + w, -B + w, B], [A - w, A, -B + w, B], [-A + w, -1.0, B - w, B], [1.0, A - w, B - w, B]]) box(k, k.trim, x0, x1, -0.02, 0.34, z0, z1);
  box(k, k.trim, -1.0, 1.0, -0.02, 0.19, B - w, B + 0.12);
  box(k, k.bed, -A + w, A - w, -0.02, 0.1, -B + w, B - w);
  k.put(new PlaneGeometry(2 * (A - w), 2 * (B - w)).rotateX(-Math.PI / 2), k.water, 0, 0.24, 0);
  k.put(new PlaneGeometry(2.0, w + 0.12).rotateX(-Math.PI / 2), k.water, 0, 0.24, B - w / 2 + 0.06);
  box(k, k.cliff, -A + 0.45, A - 0.45, -1.0, -0.55, -B + 0.4, B - 0.4);
  box(k, k.cliff, -A + 1.0, A - 1.0, -1.5, -1.0, -B + 0.8, B - 0.8);
  k.fall(-0.95, 0.95, 0.25, foot, B + 0.13);
}

/** A statue's plinth, a step round its foot and its top, `width` along x: the Creature's on two tiles, the Druid's on one. */
export const PLINTH_H = 0.6;
export function plinth(k: Kit, width: number, depth: number): void {
  const [w, d] = [width / 2, depth / 2];
  box(k, k.cliff, -w, w, 0, PLINTH_H - 0.09, -d, d);
  box(k, k.cliff, -w - 0.05, w + 0.05, PLINTH_H - 0.09, PLINTH_H, -d - 0.05, d + 0.05);
  box(k, k.cliff, -w - 0.05, w + 0.05, 0, 0.12, -d - 0.05, d + 0.05);
}
