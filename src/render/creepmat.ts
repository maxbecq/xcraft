import { BufferAttribute, BufferGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter, type Material, RepeatWrapping, RGBAFormat } from 'three';
import { PITCH } from '../camera';
import { type GameMap, heightAt } from '../map';
import { canvas2d } from './canvas';
import { FILM } from './creepanchor';
import { creepFlat, creepReach, type Zone } from './creepzones';
import { type Board, chamfer, layBoard, MAT, MAT_TILES, offset, type P } from './pcb';

/**
 * The Z creep as a thick circuit board lying on the ground (backlog 762, the user 01/01: « du relief : après tout c'est un
 * circuit imprimé posé sur le sol. y inclure des bandes très rapprochées qui transportent de l'électricité »; « que cela
 * suive la courbure du sol »): its cut edge and its shadow in sight, bending with the ground, sunk in it where it rises.
 */

/** The board's thickness, in tiles. */
export const THICK = 0.09;
/** Set by main.ts before the first image. `lively`, false at the lowest level: no diodes, no current but the ribbons'.
 * `veil`, its dust, through which the ground shows: thinner in the Thermes (the user 01/01, « B, plus sombre »). */
export const creepFx = { lively: true, veil: 1 };
/** Vertices to a tile, each way: every corner of the ground's own tiles is one of them. */
const STEP = 2;

/** How far apart a ribbon's tracks run: closer than the circuit's. */
const CLOSE = 0.7;
export interface Ribbon { mid: P[]; half: number; lines: P[][]; charge: number }

/** The arteries: ribbons of 7 to 9 tracks side by side, turning together at 45°, each right round the pattern to meet
 * itself. The circuit fills the ground between them (the user 01/01: « il faudrait aussi les circuits imprimés à côté »). */
export function layRibbons(seed = 41): Ribbon[] {
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const taken = new Uint8Array(MAT * MAT);
  const wrap = (v: number) => ((Math.round(v) % MAT) + MAT) % MAT;
  /** Is the way free, `r` to each side of it? Or takes it. Looked at coarsely first: most tries end there. */
  const way = (pts: P[], r: number, set: boolean, step = 1): boolean => {
    const R = Math.ceil(r);
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step) || 1;
      for (let k = 0; k <= n; k++)
        for (let dy = -R; dy <= R; dy += step)
          for (let dx = -R; dx <= R; dx += step) {
            if (dx * dx + dy * dy > r * r) continue;
            const c = wrap(a[1] + ((b[1] - a[1]) * k) / n + dy) * MAT + wrap(a[0] + ((b[0] - a[0]) * k) / n + dx);
            if (set) taken[c] = 1;
            else if (taken[c]) return false;
          }
    }
    return true;
  };
  const ribbons: Ribbon[] = [];
  for (let i = 0; i < 4000 && ribbons.length < 4; i++) {
    const k = int(7, 9), half = ((k - 1) / 2) * CLOSE + 0.35, c = 0.8 * k;
    const up = (2 * c + int(0, 14)) * (rnd() < 0.5 ? 1 : -1), a = 2 * c + int(2, 30), b = 2 * c + int(2, 30);
    if (MAT - a - b < 2 * c + 4) continue;
    const x = int(0, MAT - 1), y = int(0, MAT - 1);
    // along, aside, along, back, along; its ends half way down a straight run
    const mid = chamfer([[x, y], [x + a / 2, y], [x + a / 2, y + up], [x + a / 2 + b, y + up], [x + a / 2 + b, y], [x + MAT, y]], c);
    if (!way(mid, half + 10, false, 4) || !way(mid, half + 10, false)) continue;
    way(mid, half, true);
    ribbons.push({ mid, half, lines: Array.from({ length: k }, (_, j) => offset(mid, (j - (k - 1) / 2) * CLOSE)), charge: rnd() });
  }
  return ribbons;
}

let laid: { ribbons: Ribbon[]; board: Board } | null = null;
/** The ribbons and the circuit between them, laid out once. */
export function layMat(): { ribbons: Ribbon[]; board: Board } {
  if (laid) return laid;
  const ribbons = layRibbons();
  return (laid = { ribbons, board: layBoard(ribbons) });
}

const gap = (a: P, b: P): number => Math.hypot(...([0, 1] as const).map((i) => { const d = Math.abs(a[i] - b[i]) % MAT; return Math.min(d, MAT - d); }));

/** The pads that carry a diode: here and there, one to three together (the user 01/01: « des petites diodes qui
 * scintillent dessus par endroits »). */
export function diodes(board: Board): P[] {
  const pads = board.tracks.flatMap((t) => [t.pts[0], t.pts[t.pts.length - 1]].filter((_, i) => t.vias[i]));
  const out: P[] = [], places: P[] = [];
  for (let i = 0; i < pads.length && places.length < 14; i++) {
    const p = pads[(i * 97) % pads.length];
    if (places.some((q) => gap(p, q) < 22)) continue;
    places.push(p);
    out.push(p, ...pads.filter((q) => gap(p, q) > 1.8 && gap(p, q) < 5).slice(0, places.length % 3));
  }
  return out;
}

/** A ribbon's pulses follow one another this far apart (pitches). */
const APART = 60;

/** Red what stands up (the pour a little, then the tracks); green what is not a track: a part's dark body, bare metal, a
 * diode; blue whose current it is, a ribbon's from a half up; alpha how far along its track. */
export function paintMat(size: number): DataTexture {
  const [, g] = canvas2d(size), [, a] = canvas2d(size);
  const u = size / MAT;
  const { ribbons, board } = layMat();
  /** On both, wherever it shows across the wrap. */
  const wrapped = (l: P[], r: number, draw: () => void) => {
    const xs = l.map((p) => p[0]), ys = l.map((p) => p[1]);
    for (let ox = Math.ceil((-r - Math.max(...xs)) / MAT); Math.min(...xs) + ox * MAT < MAT + r; ox++)
      for (let oy = Math.ceil((-r - Math.max(...ys)) / MAT); Math.min(...ys) + oy * MAT < MAT + r; oy++) {
        g.setTransform(u, 0, 0, u, ox * size, oy * size);
        a.setTransform(u, 0, 0, u, ox * size, oy * size);
        draw();
      }
    g.setTransform(1, 0, 0, 1, 0, 0);
    a.setTransform(1, 0, 0, 1, 0, 0);
  };
  const stroke = (t: CanvasRenderingContext2D, l: P[], w: number, style: string) => {
    t.strokeStyle = style;
    t.lineWidth = w;
    t.beginPath();
    l.forEach(([x, y], i) => (i ? t.lineTo(x, y) : t.moveTo(x, y)));
    t.stroke();
  };
  const dot = (t: CanvasRenderingContext2D, [x, y]: P, r: number, style: string) => {
    t.fillStyle = style;
    t.beginPath();
    t.arc(x, y, r, 0, 7);
    t.fill();
  };
  /** How far along, wider than the track: its own edge never mixes with the bare board's 0. */
  const along = (l: P[], w: number, step: number, far: (s: number) => number, whose: number) => {
    let s = 0;
    for (let i = 1; i < l.length; i++) {
      const [p, q] = [l[i - 1], l[i]], len = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.ceil(len / step);
      const at = (k: number): P => [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n];
      for (let k = 0; k < n; k++) stroke(a, [at(k), at(k + 1)], w, `rgb(${Math.round(far(s + (len * k) / n))},0,${whose})`);
      s += len;
    }
  };
  const long = (l: P[]) => l.reduce((n, p, i) => n + (i ? Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
  const red = (v: number) => `rgb(${v},0,0)`, metal = (v: number) => `rgb(0,${v},0)`;
  g.fillStyle = red(30); // the pour
  a.fillStyle = '#000';
  g.fillRect(0, 0, size, size);
  a.fillRect(0, 0, size, size);
  g.lineJoin = a.lineJoin = g.lineCap = a.lineCap = 'round';
  const ends = (t: Board['tracks'][number]) => [t.pts[0], t.pts[t.pts.length - 1]].filter((_, i) => t.vias[i]);
  // the clearance cut in the pour round everything, first
  for (const t of board.tracks) wrapped(t.pts, 2, () => (stroke(g, t.pts, t.w + 0.56, '#000'), ends(t).forEach((p) => dot(g, p, 0.72, '#000'))));
  for (const q of ribbons) wrapped(q.mid, 6, () => stroke(g, q.mid, q.half * 2 + 0.7, '#000'));
  for (const t of board.tracks) wrapped(t.pts, 2, () => (stroke(g, t.pts, t.w, red(120)), stroke(g, t.pts, t.w * 0.6, red(255))));
  board.tracks.forEach((t, i) => {
    const k = Math.min(4, 250 / long(t.pts)), whose = 6 + 4 * ((i * 11) % 26);
    wrapped(t.pts, 2, () => (along(t.pts, t.w * 1.5, 0.5, (s) => s * k, whose), t.vias[0] && dot(a, t.pts[0], 0.5, `rgb(0,0,${whose})`), dot(a, t.pts[t.pts.length - 1], 0.5, `rgb(${Math.round(long(t.pts) * k)},0,${whose})`)));
  });
  const via = (p: P, r: number, bare: number) => wrapped([p], 1, () => (dot(g, p, r, red(255)), bare && dot(a, p, r * 1.1, metal(bare)), dot(g, p, r * 0.42, '#000')));
  for (const t of board.tracks) for (const p of ends(t)) via(p, 0.46, 0);
  for (const p of board.stitches) via(p, 0.3, 0);
  for (const p of board.holes) wrapped([p], 1, () => dot(g, p, 0.7, '#000')), via(p, 0.56, 170);
  for (const q of board.parts)
    wrapped([[q.x, q.y]], 3, () => {
      for (const t of [g, a]) {
        t.translate(q.x, q.y);
        if (!q.along) t.rotate(Math.PI / 2);
        t.fillStyle = t === g ? '#000' : metal(0);
        t.fillRect(-1.55, -0.75, 3.1, 1.5);
        t.fillStyle = t === g ? red(255) : metal(170);
        t.fillRect(-1.35, -0.55, 2.7, 1.1);
      }
      a.fillStyle = metal(90);
      a.fillRect(-0.85, -0.5, 1.7, 1);
    });
  diodes(board).forEach((p, i) => {
    const whose = 6 + 4 * ((i * 7) % 26);
    wrapped([p], 1, () => (dot(g, p, 0.72, '#000'), dot(g, p, 0.58, red(255)), dot(a, p, 0.75, `rgb(0,0,${whose})`), dot(a, p, 0.62, `rgb(0,170,${whose})`), dot(a, p, 0.44, `rgb(0,255,${whose})`)));
  });
  for (const { lines, charge } of ribbons)
    lines.forEach((l, j) => {
      const k = (Math.round(long(l) / APART) * APART) / long(l); // whole pulses, so they pass where it meets itself
      wrapped(l, 2, () => {
        stroke(g, l, CLOSE * 0.68, red(120));
        stroke(g, l, CLOSE * 0.46, red(255));
        along(l, CLOSE, 0.5, (s) => ((s * k * 120) / APART) % 240, Math.round(140 + 110 * ((charge + j * 0.37) % 1)));
      });
    });
  const [top, far] = [g.getImageData(0, 0, size, size).data, a.getImageData(0, 0, size, size).data];
  const px = new Uint8Array(top.length); // not the canvas: its colours are lost where its alpha is 0
  for (let i = 0; i < px.length; i += 4) (px[i] = top[i]), (px[i + 1] = far[i + 1]), (px[i + 2] = far[i + 2]), (px[i + 3] = far[i]);
  return repeated(px, size, 4);
}

/** A pattern's texture from its bytes, the right way up as a canvas'. */
function repeated(px: Uint8Array, size: number, anisotropy: number): DataTexture {
  const t = new DataTexture(px, size, size, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.flipY = true;
  t.needsUpdate = true;
  return t;
}

/** Tileable value noise, `cells` lattice cells across, two octaves, in [0, 1]. */
function tileNoise(size: number, cells: number, seed: number): Float32Array {
  let k = seed;
  const rnd = () => ((k = (k * 16807) % 2147483647) / 2147483647);
  const out = new Float32Array(size * size);
  for (const [n, amp] of [[cells, 0.65], [cells * 2, 0.35]] as const) {
    const lat = Array.from({ length: n * n }, rnd);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * n;
        const fy = (y / size) * n;
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const tx = fx - x0;
        const ty = fy - y0;
        const sx = tx * tx * (3 - 2 * tx);
        const sy = ty * ty * (3 - 2 * ty);
        const v = (i: number, j: number) => lat[((j + n) % n) * n + ((i + n) % n)];
        const top = v(x0, y0) + (v(x0 + 1, y0) - v(x0, y0)) * sx;
        const bot = v(x0, y0 + 1) + (v(x0 + 1, y0 + 1) - v(x0, y0 + 1)) * sx;
        out[y * size + x] += (top + (bot - top) * sy) * amp;
      }
  }
  return out;
}

/** What the board's outline follows, by place in the pattern: red how near a ribbon, in straight cuts and 45° corners; green its unevenness; blue the dust; alpha fine grain. */
function layTexture(): DataTexture {
  const N = 512, k = N / MAT;
  const d = new Float32Array(N * N).fill(1e3);
  for (const { lines } of layMat().ribbons)
    for (const l of lines)
      for (let i = 1; i < l.length; i++) {
        const [p, q] = [l[i - 1], l[i]], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) * k);
        for (let s = 0; s <= n; s++) {
          const [x, y] = [Math.floor((p[0] + ((q[0] - p[0]) * s) / n) * k), Math.floor((p[1] + ((q[1] - p[1]) * s) / n) * k)];
          d[(((y % N) + N) % N) * N + (((x % N) + N) % N)] = 0;
        }
      }
  // an octagon's distance, two sweeps each way, twice round for the wrap
  const at = (x: number, y: number) => ((y + N) % N) * N + ((x + N) % N);
  for (let turn = 0; turn < 2; turn++) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) d[at(x, y)] = Math.min(d[at(x, y)], d[at(x - 1, y)] + 1, d[at(x, y - 1)] + 1, d[at(x - 1, y - 1)] + 1.414, d[at(x + 1, y - 1)] + 1.414);
    for (let y = N - 1; y >= 0; y--) for (let x = N - 1; x >= 0; x--) d[at(x, y)] = Math.min(d[at(x, y)], d[at(x + 1, y)] + 1, d[at(x, y + 1)] + 1, d[at(x + 1, y + 1)] + 1.414, d[at(x - 1, y + 1)] + 1.414);
  }
  // smoothed, or the cut shows its teeth
  let near = d.map((v) => Math.max(0, 1 - Math.max(0, v - 2 * k) / (k * 18)));
  for (let pass = 0; pass < 3; pass++) {
    const was = near;
    near = was.map((_, i) => {
      const [x, y] = [i % N, Math.floor(i / N)];
      let sum = 0;
      for (let j = -1; j <= 1; j++) for (let h = -1; h <= 1; h++) sum += was[at(x + h * 2, y + j * 2)];
      return sum / 9;
    });
  }
  const [fold, dust, grain] = [tileNoise(N, 20, 3), tileNoise(N, 10, 7), tileNoise(N, 90, 11)];
  const px = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    px[i * 4] = 255 * near[i];
    px[i * 4 + 1] = 255 * fold[i];
    px[i * 4 + 2] = 255 * dust[i];
    px[i * 4 + 3] = 255 * grain[i];
  }
  return repeated(px, N, 1);
}

/** The outline is a threshold over ragged zones drawn out along the ribbons: it closes small holes and leaves small scraps.
 * A hole under 4 tiles is filled, a scrap under 1.5 dropped; never a well's opening nor the void.
 * A cliff's wall, where no board is drawn, parts what lies above from what lies below. `at`: each place's vertex, or -1;
 * `keys`: each vertex's place. */
function mend(rim: number[], at: Int32Array, keys: number[], W: number, pos: number[], lie: number[]): void {
  const lay = kept?.lay.image as { data: Uint8Array; width: number } | undefined;
  if (!lay) return;
  const N = lay.width, was = rim.slice(), scraps = new Set<number>();
  const place = (v: number) => ((Math.floor((v / MAT_TILES) * N) % N) + N) % N;
  const on = keys.map((_, n) => was[n] + (0.32 * lay.data[(place(pos[n * 3 + 2]) * N + place(pos[n * 3])) * 4]) / 255 > 0.75);
  const wall = (n: number) => lie[n * 2] > 0.7; // (the shader's own limit)
  const seen = new Uint8Array(keys.length);
  for (let n = 0; n < keys.length; n++) {
    if (seen[n] || wall(n)) continue;
    const cells = [n];
    let open = false; // it meets the sheet's edge, a wall, a well or the void
    seen[n] = 1;
    for (const c of cells) {
      if (was[c] === 0) open = true;
      for (const o of [1, -1, W, -W]) {
        const m = at[keys[c] + o] ?? -1;
        if (m < 0 || wall(m)) open = true;
        else if (!seen[m] && on[m] === on[n]) (seen[m] = 1), cells.push(m);
      }
    }
    if (!on[n] && !open && cells.length < 16) for (const c of cells) rim[c] = Math.max(rim[c], 0.85);
    if (on[n] && cells.length < 6) for (const c of cells) scraps.add(c);
  }
  // with what surrounds them, or splinters stay between the vertices; but for what a kept piece leans on
  const round = (c: number) => [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1].map((o) => at[keys[c] + o] ?? -1).filter((m) => m >= 0);
  for (const c of scraps) for (const m of [c, ...round(c)]) if (scraps.has(m) || !round(m).some((o) => !scraps.has(o) && !wall(o) && on[o])) rim[m] = 0;
}

/**
 * What a map's sheets are made from, kept from one to the next, as a building gained or lost lays its side's whole sheet
 * again: by place, the ground (height, normal, how sunk, how bent; NaN, not looked at yet); by zone, its reach at each
 * place of its square and a little east, west, south and north of it. Worked out anew each time, it held a frame 70 ms.
 */
interface Ground { at: Float32Array; reach: Map<string, Float32Array> }
const grounds = new WeakMap<GameMap, Ground>();
const reachKey = (q: Zone) => `${q.x},${q.z},${q.r}`;
/** Drops the reach of every zone but `zones`, the match's present ones of every side (one fallen kept its 40 KB to the match's end). Returns how many are held. */
export function keepReach(map: GameMap, zones: Zone[]): number {
  const held = grounds.get(map)?.reach, live = new Set(zones.map(reachKey));
  for (const k of held?.keys() ?? []) if (!live.has(k)) held!.delete(k);
  return held?.size ?? 0;
}
/** A zone's square, in vertices. */
const square = (map: GameMap, { x, z, r }: Zone) => {
  const R = r * 1.13;
  return [Math.max(0, Math.floor((x - R) * STEP)), Math.min(map.width * STEP, Math.ceil((x + R) * STEP)), Math.max(0, Math.floor((z - R) * STEP)), Math.min(map.height * STEP, Math.ceil((z + R) * STEP))] as const;
};

/** One sheet for all of a side's zones, so none shows its edge over another: draped over the ground, each vertex at the ground's height there. */
export function matSheet(map: GameMap, zones: Zone[]): BufferGeometry {
  const W = (map.width + 2) * STEP, H = (map.height + 2) * STEP;
  let ground = grounds.get(map);
  if (!ground) grounds.set(map, (ground = { at: new Float32Array(W * H * 6).fill(NaN), reach: new Map() }));
  const look = (i: number, j: number, k: number) => {
    const x = i / STEP, z = j / STEP, h = heightAt(map, x, z);
    const E = 0.5, [e, w, s, o] = [heightAt(map, x + E, z), heightAt(map, x - E, z), heightAt(map, x, z + E), heightAt(map, x, z - E)];
    let around = 0;
    for (let a = 0; a < 8; a++) around += heightAt(map, x + 1.3 * Math.cos((a * Math.PI) / 4), z + 1.3 * Math.sin((a * Math.PI) / 4)) / 8;
    const flat = creepFlat(map, x, z), l = Math.hypot(w - e, 2 * E, o - s);
    // sunk where the ground rises: a swell's top, the way up to a cliff; creased where it bends
    ground.at.set([h, (w - e) / l, (2 * E) / l, (o - s) / l, 1 - flat + 1.5 * Math.max(0, h - around - 0.06) * flat, Math.min(1, Math.abs(h - around) * 6)], k * 6);
  };
  const wells = (map.fields ?? []).filter((f) => f[2] === 3);
  const reachOf = (q: Zone): Float32Array => {
    const key = reachKey(q);
    let list = ground.reach.get(key);
    if (list) return list;
    // open round a well: its glow lies on the ground, the board would hide it
    const open = (px: number, pz: number) => wells.reduce((m, [wx, wy]) => Math.min(m, Math.max(0, Math.hypot(px - wx - 1.5, pz - wy - 1.5) - 0.75)), 1);
    const reach = (px: number, pz: number) => { const v = creepReach(map, q, px, pz); return v && v * open(px, pz); };
    const [i0, i1, j0, j1] = square(map, q);
    list = new Float32Array((i1 - i0 + 1) * (j1 - j0 + 1) * 5);
    for (let j = j0, n = 0; j <= j1; j++)
      for (let i = i0; i <= i1; i++, n += 5) {
        const x = i / STEP, z = j / STEP;
        list.set([reach(x, z), reach(x + 0.4, z), reach(x - 0.4, z), reach(x, z + 0.4), reach(x, z - 0.4)], n);
      }
    ground.reach.set(key, list);
    return list;
  };
  const at = new Int32Array(W * H).fill(-1), keys: number[] = [], dist: number[] = [], most: number[] = [];
  for (const q of zones) {
    const [i0, i1, j0, j1] = square(map, q), list = reachOf(q);
    for (let j = j0, m = 0; j <= j1; j++)
      for (let i = i0; i <= i1; i++, m += 5) {
        const k = j * W + i;
        let n = at[k];
        if (n < 0) (n = at[k] = keys.length), keys.push(k), dist.push(99), most.push(0, 0, 0, 0, 0);
        const d = Math.hypot(i / STEP - q.x, j / STEP - q.z);
        if (d >= q.r * 1.13) continue; // the square's corner
        dist[n] = Math.min(dist[n], d);
        for (let c = 0; c < 5; c++) if (list[m + c] > most[n * 5 + c]) most[n * 5 + c] = list[m + c];
      }
  }
  const pos: number[] = [], nrm: number[] = [], rim: number[] = [], lie: number[] = [], cut: number[] = [], index: number[] = [];
  const g0 = ground.at;
  keys.forEach((k, n) => {
    const [i, j] = [k % W, Math.floor(k / W)], o = k * 6, m = n * 5;
    if (Number.isNaN(g0[o])) look(i, j, k);
    pos.push(i / STEP, g0[o] + FILM, j / STEP);
    nrm.push(g0[o + 1], g0[o + 2], g0[o + 3]);
    lie.push(g0[o + 4], g0[o + 5]);
    rim.push(most[m]);
    cut.push((most[m + 1] - most[m + 2]) / 0.8, (most[m + 3] - most[m + 4]) / 0.8);
  });
  keys.forEach((k, a) => {
    const [b, c, d] = [at[k + 1], at[k + W + 1], at[k + W]];
    if (b < 0 || c < 0 || d < 0 || rim[a] + rim[b] + rim[c] + rim[d] <= 0) return;
    const [p, q, r, s] = [pos[a * 3 + 1], pos[b * 3 + 1], pos[c * 3 + 1], pos[d * 3 + 1]];
    if (Math.max(p, q, r, s) - Math.min(p, q, r, s) < 0.45) index.push(a, d, c, a, c, b);
  });
  mend(rim, at, keys, W, pos, lie);
  const g = new BufferGeometry();
  for (const [name, list, n] of [['position', pos, 3], ['normal', nrm, 3], ['aRim', rim, 1], ['aDist', dist, 1], ['aLie', lie, 2], ['aCut', cut, 2]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(list), n));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

let kept: { ribbons: DataTexture; lay: DataTexture } | null = null;
/** Its two pictures, painted once, `size` pixels wide: before the first sheet, whose outline follows them (mend). */
export const matTextures = (size = 2048) => (kept ??= { ribbons: paintMat(size), lay: layTexture() });

/** How far along each of the ground's axes the view goes for a tile of height (it looks from +x +z). */
const LEAN = Math.SQRT1_2 / Math.tan(PITCH);

/**
 * The board in the shader, on the sheet above. The view is orthographic and the cut edge straight from near by: where the
 * eye's ray meets the top, the cut or the ground is worked out, not searched for. The sheet itself stays at the film's
 * height, so the units' feet are drawn over it as before.
 */
export function matPatch(sh: Parameters<Material['onBeforeCompile']>[0], t: NonNullable<typeof kept>): void {
  sh.uniforms.ribbons = { value: t.ribbons };
  sh.uniforms.lay = { value: t.lay };
  sh.vertexShader = `attribute float aRim;\nattribute float aDist;\nattribute vec2 aLie;\nattribute vec2 aCut;\nvarying vec2 vCut;\nvarying float vRim;\nvarying float vDist;\nvarying vec2 vLie;\nvarying vec3 vAt;\nvarying vec3 vUp;\n${sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRim = aRim;\nvDist = aDist;\nvLie = aLie;\nvCut = aCut;\nvAt = position;\nvUp = normal;')}`;
  sh.fragmentShader = `uniform vec3 tint;
uniform float time;
uniform sampler2D ribbons;
uniform sampler2D lay;
varying float vRim;
varying float vDist;
varying vec2 vLie;
varying vec2 vCut;
varying vec3 vAt;
varying vec3 vUp;
const vec2 SUN = vec2(-0.878, -0.479); // where it stands (main.ts), on the ground
vec2 matUv(vec2 p) { return vec2(p.x, -p.y) / ${MAT_TILES.toFixed(1)}; }
${sh.fragmentShader
    .replace(
      '#include <map_fragment>',
      `vec2 flatAt = vAt.xz, dxAt = dFdx(matUv(flatAt)), dyAt = dFdy(matUv(flatAt));
      vec2 rise = -vUp.xz / vUp.y; // the ground's own slope
      float lean = ${LEAN.toFixed(4)} / max(0.7, 1.0 - ${LEAN.toFixed(4)} * (rise.x + rise.y)); // over ground that climbs away the ray runs longer
      vec2 foot = flatAt - ${FILM.toFixed(3)} * lean; // the ground the eye would see here
      vec4 l0 = texture2D(lay, matUv(foot));
      vec4 lx = texture2D(lay, matUv(foot + vec2(0.1, 0.0))), lz = texture2D(lay, matUv(foot + vec2(0.0, 0.1)));
      float grit = texture2D(lay, matUv(foot) * 5.0 + 0.3).a; // dust, grain by grain
      // How far inside the cut, in tiles: the zone's reach, drawn out along the ribbons.
      vec2 gCut = vCut + vec2(lx.r - l0.r, lz.r - l0.r) * (0.32 / 0.1);
      float steep = max(length(gCut), 0.16);
      float inside = (vRim - dot(vCut, flatAt - foot) + 0.32 * l0.r - 0.75) / steep;
      vec2 into = gCut / steep;
      float bend = vLie.y;
      float fold = 0.008 + 0.012 * bend; // stiff: it bends with the ground, it does not crease
      float sunk = max(0.0, vLie.x - 0.25) * 1.8 ;
      float lap = (0.14 * (l0.g - 0.5) + 0.06 * (l0.a - 0.5) + 0.015 * (grit - 0.5)) * smoothstep(0.1, 0.4, vLie.x); // where it goes under, the ground laps over unevenly
      float top = ${THICK.toFixed(3)} + fold * (l0.g - 0.5) - 0.18 * sunk;
      float across = (into.x + into.y) * lean;
      float onTop = inside + across * top;      // where the ray crosses the top's height
      float soft = fwidth(inside) + 0.004;
      float flatTop = smoothstep(-soft, soft, onTop);
      // in front of the cut, the ray under the top's height meets it, 'up' of the way
      float up = clamp(-inside / (across * max(top, 0.001)), 0.0, 1.0);
      float cut = (1.0 - flatTop) * smoothstep(-soft, soft, inside) * step(0.001, top);
      float board = smoothstep(-0.002, 0.002, top - lap + 0.005 * (grit - 0.5)) * max(flatTop, cut) * smoothstep(0.75, 0.6, vLie.x); // (never down a cliff's wall)
      vec2 on = foot + lean * max(top, 0.0);
      vec4 rib = textureGrad(ribbons, matUv(on), dxAt, dyAt);
      float rx = textureGrad(ribbons, matUv(on + vec2(0.018, 0.0)), dxAt, dyAt).r, rz = textureGrad(ribbons, matUv(on + vec2(0.0, 0.018)), dxAt, dyAt).r;
      float shaded = textureGrad(ribbons, matUv(on + SUN * 0.045), dxAt, dyAt).r;
      float track = smoothstep(0.25, 0.7, rib.r);
      float artery = smoothstep(0.44, 0.52, rib.b);
      float bare = smoothstep(0.2, 0.32, rib.g);
      float diode = smoothstep(0.74, 0.90, rib.g);
      float wear = smoothstep(0.35, 0.75, l0.b * 0.5 + l0.a * 0.5);
      float lum = dot(tint, vec3(0.2126, 0.7152, 0.0722));
      vec3 deep = mix(vec3(0.026, 0.029, 0.034), tint * 0.045, 0.4);             // the varnish
      vec3 enamel = mix(tint * mix(0.24, 0.40, artery) + 0.007, vec3(0.095, 0.085, 0.075), mix(0.35, 0.6, artery) * wear) * mix(0.95, 1.1, artery);
      enamel = mix(enamel, mix(vec3(0.022), vec3(0.20, 0.18, 0.155), smoothstep(0.40, 0.62, rib.g) * (1.0 - diode)), bare); // solder, and a part's dark body
      vec3 face = mix(deep * (0.7 + 0.5 * smoothstep(0.02, 0.10, rib.r)) * (0.62 + 0.45 * l0.a + 0.35 * grit) * (1.0 - 0.45 * shaded * (1.0 - track)), enamel, track);
      face = mix(face, vec3(0.21, 0.18, 0.15), 0.8 * (1.0 - smoothstep(0.02, 0.04, onTop)) * flatTop); // its rim, worn
      vec3 layers = mix(vec3(0.034, 0.032, 0.030), vec3(0.15, 0.075, 0.035), smoothstep(0.50, 0.56, up) * (1.0 - smoothstep(0.66, 0.72, up)));
      layers *= mix(0.35, 1.0, up);
      diffuseColor.rgb = mix(layers, face, flatTop);
      // Dust: thin all over, thicker by the cut and where the board goes under. The ground itself shows through.
      float dusty = ${creepFx.veil.toFixed(2)} * (0.10 + 0.55 * smoothstep(0.0, 0.30, l0.b + 0.16 * (grit - 0.5) + 0.25 * (l0.a - 0.5) - 0.72)) * (1.0 - 0.5 * track) + 0.5 * smoothstep(0.3, 0.8, grit) * (1.0 - smoothstep(0.0, 0.04, top));
      diffuseColor.rgb *= mix(0.45, 1.0, smoothstep(0.0, 0.022, top - lap)); // in the shade of the ground that laps over it
      float solid = board * (1.0 - min(0.9, dusty) * flatTop);
      // Its shadow on the ground, away from the sun, and the dark at its foot.
      float fall = smoothstep(-0.02, 0.05, inside + dot(into, SUN) * max(top, 0.0) * 1.9) * 0.68;
      fall *= smoothstep(0.42, 0.25, -inside);
      fall = max(fall, 0.72 * (1.0 - smoothstep(0.0, 0.08, -inside))) * smoothstep(0.01, 0.04, top) * smoothstep(0.8, 0.6, vLie.x);
      float shade = fall * (1.0 - board);
      diffuseColor.rgb = mix(vec3(0.0), diffuseColor.rgb, solid / max(solid + shade * (1.0 - solid), 0.001));
      float bright = opacity; // (brighter while a building is placed: power.ts)
      diffuseColor.a = solid + shade * (1.0 - solid);
      if (diffuseColor.a < 0.004) discard;`,
    )
    .replace(
      '#include <normal_fragment_maps>',
      `// The ground's slope, a little unevenness, the tracks: what the light turns on.
      vec2 tilt = rise * 2.2 + vec2(lx.g - l0.g, lz.g - l0.g) * (fold / 0.04) * 3.2;
      tilt += vec2(rx - rib.r, rz - rib.r) * 0.8 * flatTop;
      vec3 lit3 = normalize(vec3(-tilt.x, 1.0, -tilt.y));
      lit3 = normalize(mix(normalize(vec3(-into.x, 0.25, -into.y)), lit3, flatTop));
      normal = normalize((viewMatrix * vec4(lit3, 0.0)).xyz);`,
    )
    .replace(
      '#include <emissivemap_fragment>',
      `// A dull sheen on the bends that face the sun, their backs dark: painted, so the ground's shape shows on a dark board.
      float facing = -dot(tilt, SUN);
      diffuseColor.rgb *= mix(1.0, 1.0 - 0.45 * smoothstep(0.0, 0.5, -facing), flatTop);
      totalEmissiveRadiance = (0.030 + 0.07 * track) * smoothstep(0.05, 0.8, facing) * mix(vec3(0.75, 0.85, 1.0), tint, 0.35) * flatTop * solid;
      // Current: pulses running down the tracks, a bright head and a tail that dies away, each at its own time; quick in
      // the ribbons, slow and faint in the circuit.
      float neon = 1.5 / sqrt(lum);
      float whose = floor(rib.b * 63.75);
      float run = fract(rib.a * 2.125 - time * 0.38 + whose * 0.377);
      float pulse = smoothstep(0.62, 0.95, run) * (1.0 - smoothstep(0.95, 1.0, run)) * step(0.5, fract(whose * 0.618)) * artery;
      float charged = 1.0 - smoothstep(0.35, 0.9, vDist / 11.0);
      vec3 current = artery * mix(tint * neon, vec3(1.0), 0.28 * pulse * pulse * pulse) * pulse * pulse * (0.45 + 0.45 * charged);
      ${creepFx.lively ? `float creeping = fract(rib.a * 0.708 - time * 0.09 + whose * 0.377);
      float glide = smoothstep(0.80, 0.975, creeping) * (1.0 - smoothstep(0.975, 1.0, creeping));
      current += (1.0 - artery) * (1.0 - bare) * tint * neon * glide * glide * 0.42;
      // Diodes: each its own colour, pace and time; lit a moment, out the most of it.
      float own = fract(whose * 0.618);
      float beat = smoothstep(0.35, 0.95, sin(time * (0.9 + 1.3 * own) + whose * 2.4)) * (0.8 + 0.2 * sin(time * 9.0 + whose));
      totalEmissiveRadiance += (diode * (0.02 + 3.8 * beat) + bare * (1.0 - diode) * step(0.5, whose) * 0.45 * beat) * flatTop * solid * (own < 0.72 ? vec3(1.0, 0.42, 0.06) : vec3(0.38, 0.95, 0.06));` : ''}
      totalEmissiveRadiance += track * flatTop * solid * bright * (tint * neon * mix(0.029, 0.055, artery) * (1.0 - bare) + current * mix(0.35, 1.0, smoothstep(0.6, 0.95, rib.r)));`,
    )}`;
}
