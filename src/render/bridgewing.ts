import { BufferGeometry, type Color, ExtrudeGeometry, Float32BufferAttribute, Path, Shape } from 'three';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import { type GameMap, LEVEL_HEIGHT } from '../map';
import { fbm } from './textures';
import { weld } from './weld';

/**
 * The rock under a giant natural bridge (Les Ponts; the user's pick 21/12, piste C, after the arches of Arches
 * National Park): a fin of rock pierced by a round window, a band of rock under it, and feet flaring down and out into
 * the dark, reaching well under both rims. Its outline is drawn in the vertical plane along the bridge's middle line
 * (from rim to rim, so a diagonal or curved bridge gets no staircase), extruded across the bridge's width with rounded,
 * bulging sides, then roughened and stepped in strata. For the eye only.
 */
export interface Wing {
  geometry: BufferGeometry;
  /** Where the bridge's middle is (tiles): the editor draws a wing with the piece of map holding it. */
  at: [number, number];
}

/** How far under the bridge's top the wing starts (hidden by the bridge's short flanks down to there). */
const WING_TOP = 0.8;
/** How far the feet reach under each rim (tiles). */
const FEET = 4.5;

const noise = (x: number, z: number, scale: number, seed: number) => fbm((((x / scale) % 1024) + 1024) % 1024 / 1024, (((z / scale) % 1024) + 1024) % 1024 / 1024, 3, 1024, seed);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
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

    // The outline, in (u along the line from the first foot's end, y under the bridge's top).
    const L = span + 2 * FEET;
    const c = L / 2;
    // A ring, as on the user's pick (piste C): a wide oval window whose round top comes up near the bridge's top, a thin
    // band of rock under it, and legs that bulge out under the rims and spread into the dark, all of one piece.
    const R = Math.min(11, Math.max(1.3, span * 0.4));
    const RY = Math.max(1.2, R * 0.8);
    const winTop = 1.2;
    const wmid = winTop + RY;
    const low = wmid + RY + 2.5; // the band's underside at the middle
    const under = (u: number) => -(low + (depth - low) * Math.pow(Math.min(1, Math.abs(u - c) / (span * 0.4)), 2.5));
    // The outer edge: out from under the rim in a round shoulder, then down and a little back in, into the dark.
    const bell = (d: number) => FEET * (0.4 * Math.sin((Math.PI / 2) * Math.min(1, Math.max(0, (d - 0.8) / 5))) - 0.3 * smooth(6, 20, d));
    const shape = new Shape();
    shape.moveTo(FEET - 0.3, -WING_TOP);
    shape.lineTo(FEET + span + 0.3, -WING_TOP);
    for (let d = WING_TOP + 0.5; d < depth; d += 0.5) shape.lineTo(FEET + span + 0.3 + bell(d), -d);
    shape.lineTo(L, -depth);
    for (let u = c + span * 0.4; u >= c - span * 0.4; u -= 0.5) shape.lineTo(u, under(u));
    shape.lineTo(0, -depth);
    for (let d = depth - 0.5; d > WING_TOP; d -= 0.5) shape.lineTo(FEET - 0.3 - bell(d), -d);
    shape.closePath();
    const hole = new Path();
    hole.absellipse(c, -wmid, R, RY, 0, Math.PI * 2, true, 0);
    shape.holes.push(hole);
    // The outline's points, every quarter tile: how far a point is inside the rock, to round it like a pillow.
    const rim: [number, number][] = [];
    for (const path of [shape.getPoints(40), hole.getPoints(80)])
      for (let k = 0; k < path.length; k++) {
        const [a, b] = [path[k], path[(k + 1) % path.length]];
        const n = Math.max(1, Math.ceil(a.distanceTo(b) / 0.25));
        for (let j = 0; j < n; j++) rim.push([a.x + ((b.x - a.x) * j) / n, a.y + ((b.y - a.y) * j) / n]);
      }
    const inside = (u: number, y: number) => {
      let m = Infinity;
      for (const [a, b] of rim) m = Math.min(m, (a - u) * (a - u) + (b - y) * (b - y));
      return Math.sqrt(m);
    };
    let g: BufferGeometry = new ExtrudeGeometry(shape, { depth: 1, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.6, bevelSegments: 3, curveSegments: 40, steps: 1 });
    g.deleteAttribute('normal');
    g = new TessellateModifier(0.7, 8).modify(g.index ? g.toNonIndexed() : g);
    const p = g.getAttribute('position');
    const pos: number[] = [];
    const col: number[] = [];
    const uv: number[] = [];
    for (let k = 0; k < p.count; k++) {
      let [u, y] = [p.getX(k), p.getY(k)];
      const edge = inside(u, y);
      const zn = Math.max(-1, Math.min(1, (p.getZ(k) - 0.5) / 0.85)); // -1 to 1 across the bridge
      const d = -y;
      // Rough rock: bumps, and bands 0.9 high each swelling out to a rounded ledge (the chasm's walls' strata).
      const n = noise(u * 1.1 + zn * 3.7, d + 40, 1.3, 11) - 0.5;
      const strata = d / 0.9 + (noise(u * 0.3, 50 + zn, 1, 91) - 0.5) * 1.6;
      const f = strata - Math.floor(strata);
      const ledge = (Math.pow(Math.sin(Math.PI * f), 2) - 0.5) * 0.6;
      u += (noise(u * 0.9 + 7, d * 0.9 + 70, 1, 13) - 0.5) * 0.5;
      y = Math.min(-WING_TOP, y + (noise(u * 0.9 + 17, d * 0.9 + 20, 1, 17) - 0.5) * 0.35); // never over the bridge's top
      // Across: the bridge's own width under its flanks, bulging below them, the feet flaring wider and wider down.
      const out = Math.max(0, Math.max(FEET - u, u - FEET - span) / FEET);
      // Across, round as a pillow: thin at the outline's edges, full a few tiles in. The rock wraps under the bridge's lip
      // and round the window (its intrados a rounded roll), no flat band, no sharp edge. Read before the roughening.
      const bulge = (0.4 + 0.75 * Math.sqrt(Math.min(1, edge / 3.5))) * (1 - 0.12 * smooth(10, depth, d));
      const flare = 1 + 0.25 * out * smooth(1, 9, d); // little: under the rims the feet stay behind the chasm's walls
      const s = Math.min(span, Math.max(0, u - FEET));
      const lateral = zn * half(s) * bulge * flare + Math.sign(zn) * Math.pow(Math.abs(zn), 3) * (n * 1.1 + ledge);
      const [x, z] = along(u - FEET);
      const e = 0.4;
      const [ax, az] = along(u - FEET - e);
      const [bx, bz] = along(u - FEET + e);
      const [tx, tz] = norm(bx - ax, bz - az);
      // Across = up × along turned (-tz, tx): the extrusion's own turn kept, its faces still facing out.
      pos.push(x - tz * lateral, top + y, z + tx * lateral);
      const shade = (1 + (noise(Math.floor(strata) * 3.1, 5, 1, 95) - 0.5) * 0.6) * (0.85 + n * 0.35) * (0.62 + 0.38 * Math.sin(Math.PI * f)); // each band's groove darker (its shade, as ambient occlusion)
      // Under the rims darker and darker: there the chasm's own walls, gone black in the void, hang in front of the feet.
      const cc = rock.clone().lerp(dark, Math.min(1, d / 18) * 0.6).multiplyScalar(shade * (1 - 0.45 * Math.min(1, out * 1.6)));
      col.push(cc.r, cc.g, cc.b);
      uv.push((u + lateral) / 3, y / 3);
    }
    let out = new BufferGeometry();
    out.setAttribute('position', new Float32BufferAttribute(pos, 3));
    out.setAttribute('color', new Float32BufferAttribute(col, 3));
    out.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    out = weld(out);
    out.computeVertexNormals();
    const m = along(span / 2);
    wings.push({ geometry: out, at: [m[0], m[1]] });
    g.dispose();
  }
  return wings;
}

function norm(x: number, z: number): [number, number] {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
}
