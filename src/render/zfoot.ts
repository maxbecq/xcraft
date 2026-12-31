import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, MeshStandardMaterial, RepeatWrapping, type Scene, SRGBColorSpace, Vector3 } from 'three';
import { TEAM_COLORS } from '../access';
import { type GameMap, heightAt } from '../map';
import { canvas2d } from './canvas';
import { creep, creepLight, type Zone } from './creepzones';
import { KeptTexture } from './kept';
import { BOARD, layBoard, type Track } from './pcb';

/**
 * The foot of the Z buildings (backlog 643). The user, 27/12: « Tenter le soubassement générique Z. Socle couleur sombre
 * basalte. Tester aussi la connection creep bâtiment », then « OK pour soubassement avec connexion. » The same dark plinth
 * under each, down to the ground wherever the relief falls away from it; the creep's own tracks that reach it go on up
 * its side, to a lit pad on its top.
 */

/**
 * Each building's plinth about its middle, in tiles: its west, east, north and south edges, and how much its corners are
 * cut. The Pod's and the Centre de socles' are those the user saw; the others follow their model's own foot (its points
 * less than a quarter of a tile up, measured in the game), a little wider.
 */
export const FOOT: Record<string, [west: number, east: number, north: number, south: number, cut: number]> = {
  pod: [-0.86, 0.86, -0.86, 0.86, 0.5],
  centresocles: [-1.47, 1.47, -1.47, 1.47, 0.3],
  nid: [-1.47, 1.47, -1.47, 1.47, 0.3], grandnid: [-1.47, 1.47, -1.47, 1.47, 0.3],
  grandetaniere: [-1.47, 1.47, -1.47, 1.47, 0.3], // the Tanière's model for now
  intelligence: [-2, 2, -2.2, 2.2, 1.1],
  supreme: [-2, 2, -2.07, 2.04, 0.8],
  podsup: [-0.92, 1.04, -0.92, 0.92, 0.43],
  assimilateur: [-1.45, 1.45, -1.45, 1.45, 0.79],
  plateforme: [-1.25, 1.25, -1.42, 1.62, 0.1],
  tourelle: [-0.51, 0.51, -0.51, 0.51, 0.27],
  armement: [-1.46, 1.46, -1.14, 1.15, 0.06],
  armementplus: [-1.46, 1.46, -1.14, 1.15, 0.06], // the Centre A's model for now
  centrerecherche: [-1.37, 1.37, -1.37, 1.51, 0.74],
  centrek: [-1.57, 1.57, -1.57, 1.64, 0.12],
  optimisation: [-1.35, 1.35, -1.22, 1.22, 0.68],
  balisecreep: [-0.61, 0.61, -0.56, 0.5, 0.2],
  vacarme: [-0.61, 0.61, -0.56, 0.5, 0.2],
};
/** Its lip's height, and how much its sides lean out going down. */
const LIP = 0.08, LEAN = 0.16;
/** The hollow under a building's edge from which it gets a plinth, in tiles: on flat ground there is nothing to fill. */
const HOLLOW = 0.1;
/** How far apart the creep's tracks lie, in tiles (power.ts lays the board over 12 of them). */
const PITCH = 12 / BOARD;
/** How far out from the wall a track plugged in stays lit, though in the building's shadow. */
const LIT = 1.1;

type P = [number, number];

/** A building's plinth about its middle, its corners cut, from the north-west. */
export function outline(type: string): P[] {
  const [w, e, n, s, c] = FOOT[type];
  return [[w + c, n], [e - c, n], [e, n + c], [e, s - c], [e - c, s], [w + c, s], [w, s - c], [w, n + c]];
}

/** Whether the ground falls away under the edge of a building standing at (x, z). */
export function overHollow(map: GameMap, type: string, x: number, z: number): boolean {
  if (!FOOT[type]) return false;
  const y = heightAt(map, x, z);
  return outline(type).some(([a, b], i, all) => [0, 0.25, 0.5, 0.75].some((k) => y - heightAt(map, x + a + (all[(i + 1) % 8][0] - a) * k, z + b + (all[(i + 1) % 8][1] - b) * k) > HOLLOW));
}

/** Whether (px, pz) lies within the plinth of a building standing at (x, z), if it has one. */
export function inPlinth(map: GameMap, type: string, x: number, z: number, px: number, pz: number): boolean {
  return overHollow(map, type, x, z) && outline(type).every(([a, b], i, all) => { const [c, d] = all[(i + 1) % 8]; return (px - x - a) * (d - b) - (pz - z - b) * (c - a) < 0; });
}

/** Where the board's tracks come into a shape (convex, as `outline`) laid at (cx, cz): the point on its side `n`, the way
 * out along the track, along with that way. Its sides turned to the player alone (south and east). */
export function plugs(shape: P[], cx: number, cz: number, tracks: Track[]): { at: P; n: P; path: P[] }[] {
  const out: { at: P; n: P; path: P[] }[] = [];
  const S = BOARD * PITCH, R = 4;
  const sides = shape.map((a, i) => {
    const b = shape[(i + 1) % shape.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { a, b, n: [(b[1] - a[1]) / l, -(b[0] - a[0]) / l] as P };
  });
  const inside = (p: P) => sides.every(({ a, n }) => (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1] < 0);
  for (const t of tracks) {
    const base = t.pts.map(([x, y]) => [x * PITCH, y * PITCH] as P);
    const [ox, oz] = [Math.round((cx - base[0][0]) / S), Math.round((cz - base[0][1]) / S)];
    for (let i = ox - 1; i <= ox + 1; i++)
      for (let j = oz - 1; j <= oz + 1; j++) {
        const pts = base.map(([x, z]) => [x + i * S - cx, z + j * S - cz] as P);
        if (pts.every(([x, z]) => Math.abs(x) > R || Math.abs(z) > R)) continue;
        for (let k = 1; k < pts.length; k++) {
          const [p, q] = [pts[k - 1], pts[k]];
          if (inside(p) === inside(q)) continue;
          const [from, to, way] = inside(p) ? [p, q, 1] : [q, p, -1];
          // the first side met on the way out
          let best = 1, side = sides[0];
          for (const s of sides) {
            const away = (to[0] - from[0]) * s.n[0] + (to[1] - from[1]) * s.n[1];
            const u = -((from[0] - s.a[0]) * s.n[0] + (from[1] - s.a[1]) * s.n[1]) / away;
            if (away > 0 && u < best) [best, side] = [u, s];
          }
          if (side.n[0] < -0.1 || side.n[1] < -0.1) continue;
          const at: P = [from[0] + (to[0] - from[0]) * best, from[1] + (to[1] - from[1]) * best];
          const path: P[] = [at];
          for (let m = way > 0 ? k : k - 1, left = LIT; left > 0 && m >= 0 && m < pts.length; m += way) {
            const a = path[path.length - 1], l = Math.hypot(pts[m][0] - a[0], pts[m][1] - a[1]), f = Math.min(1, left / (l || 1));
            path.push([a[0] + (pts[m][0] - a[0]) * f, a[1] + (pts[m][1] - a[1]) * f]);
            left -= l;
          }
          out.push({ at, n: side.n, path });
        }
      }
  }
  return out;
}

let basalt: MeshStandardMaterial | undefined;
/** Prisms of basalt side by side under a plain slab, their light and shade painted. */
function basaltMaterial(): MeshStandardMaterial {
  if (basalt) return basalt;
  const [W, H] = [1024, 512];
  const [c, g] = canvas2d(W, H);
  let seed = 643;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const grey = (l: number) => `rgb(${Math.round(l * 0.82)},${Math.round(l * 0.94)},${Math.round(l * 1.16)})`;
  for (let x = 0; x < W; ) {
    let w = 56 + rnd() * rnd() * 170;
    if (W - x - w < 56) w = W - x;
    const l = 34 + rnd() * 16, k = 0.2 + rnd() * 0.6; // a prism: the face to the light, the face away from it
    g.fillStyle = grey(l * 1.15);
    g.fillRect(x, 0, w * k, H);
    g.fillStyle = grey(l * 0.82);
    g.fillRect(x + w * k, 0, w * (1 - k), H);
    g.fillStyle = grey(l * 1.45);
    g.fillRect(x + w * k - 2, 0, 3, H);
    g.fillStyle = grey(12);
    g.fillRect(x - 2, 0, 4, H);
    for (let y = 90 + rnd() * 120; y < H; y += 90 + rnd() * 170) {
      g.fillStyle = grey(16);
      g.fillRect(x, y, w, 3);
      g.fillStyle = grey(l * 1.6);
      g.fillRect(x, y + 3, w, 2);
    }
    x += w;
  }
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '150,152,158'},${0.05 + rnd() * 0.08})`;
    g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 5, 1 + rnd() * 5);
  }
  const shade = g.createLinearGradient(0, 40, 0, 150); // under the slab
  shade.addColorStop(0, 'rgba(0,0,0,0.65)');
  shade.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = shade;
  g.fillRect(0, 40, W, 110);
  // the slab: its edge, then its top
  g.fillStyle = grey(50);
  g.fillRect(0, 0, W, 40);
  g.fillStyle = grey(84);
  g.fillRect(0, 17, W, 4);
  g.fillStyle = grey(20);
  for (let x = 0; x < W; x += 256) g.fillRect(x, 0, 4, 40);
  const map = new KeptTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = RepeatWrapping;
  map.anisotropy = 8;
  return (basalt = new MeshStandardMaterial({ map, roughness: 0.95, metalness: 0 }));
}

/** The plinth of a building standing at (x, y, z), its sides down into the ground. */
export function plinthShape(map: GameMap, type: string, x: number, y: number, z: number): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  const shape = outline(type), top = y + 0.03;
  const push = (px: number, py: number, pz: number, u: number, v: number) => (pos.push(px, py, pz), uv.push(u, 1 - v), pos.length / 3 - 1);
  let run = 0;
  shape.forEach((a, s) => {
    const b = shape[(s + 1) % shape.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(l / 0.25));
    let last: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const [px, pz] = [a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps];
      // out from the middle rather than square to the side, so that two sides meet at their corner
      const h = Math.hypot(px, pz), [ox, oz] = [px / h, pz / h], u = (run + (l * i) / steps) / 2;
      const low = Math.min(...[0, 0.15, 0.3].map((o) => heightAt(map, x + px + ox * o, z + pz + oz * o))) - 0.12;
      const deep = Math.max(0.02, top - LIP - low);
      const col = [
        push(0, top, 0, u, 0), push(px, top, pz, u, 0.034),
        push(px, top, pz, u, 0.038), push(px, top - LIP, pz, u, 0.076),
        push(px * 0.985, top - LIP, pz * 0.985, u, 0.08), push(px + ox * LEAN * deep, top - LIP - deep, pz + oz * LEAN * deep, u, 0.08 + deep),
      ];
      if (i) for (const k of [0, 2, 4]) index.push(last[k], col[k], last[k + 1], col[k], col[k + 1], last[k + 1]);
      last = col;
    }
    run += l;
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos.map((p, i) => p + [x, 0, z][i % 3]), 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

let tracks: Track[] | undefined;
const glows = new Map<number, MeshBasicMaterial>();
/** The plugged tracks' light in a player's colour, as bright as the creep's own (power.ts: its neon). */
function glowOf(owner: number): MeshBasicMaterial {
  let m = glows.get(owner);
  if (!m) {
    const tint = new Color(TEAM_COLORS[owner]);
    const color = tint.clone().multiplyScalar((0.36 * 1.55) / Math.sqrt(0.2126 * tint.r + 0.7152 * tint.g + 0.0722 * tint.b));
    m = new MeshBasicMaterial({ color, vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
    glows.set(owner, m);
  }
  return m;
}

/** The tracks plugged into a plinth: their light over the ground, up its side, and the pad each ends on. */
function plugMesh(map: GameMap, zones: Zone[], type: string, owner: number, x: number, y: number, z: number): Mesh | undefined {
  const pos: number[] = [], col: number[] = [];
  const half = 0.18 * PITCH, top = y + 0.03;
  // its walls stand at the plinth's edge: no room for a pad, the tracks go in under them
  const flush = FOOT[type][1] - FOOT[type][0] < 2 || ['assimilateur', 'centrerecherche', 'optimisation'].includes(type);
  const point = (p: Vector3, light: number) => (pos.push(p.x, p.y, p.z), col.push(1, 1, 1, light));
  /** A ring's part, or a whole disc, lying across `n`: over a bend, or a pad. */
  const ring = (at: Vector3, n: Vector3, inner: number, outer: number, light: number) => {
    const u = new Vector3(1, 0, 0).cross(n).normalize(), v = n.clone().cross(u);
    const on = (k: number, r: number) => at.clone().addScaledVector(u, Math.cos((k * Math.PI) / 6) * r).addScaledVector(v, Math.sin((k * Math.PI) / 6) * r).addScaledVector(n, 0.002);
    for (let k = 0; k < 12; k++) for (const p of [on(k, inner), on(k, outer), on(k + 1, outer), on(k, inner), on(k + 1, outer), on(k + 1, inner)]) point(p, light);
  };
  const strip = (a: Vector3, b: Vector3, n: Vector3, la: number, lb: number, across?: Vector3) => {
    const s = (across ?? b.clone().sub(a).cross(n).normalize()).clone().multiplyScalar(half);
    for (const [p, way, l] of [[a, -1, la], [a, 1, la], [b, 1, lb], [a, -1, la], [b, 1, lb], [b, -1, lb]] as const) point(p.clone().addScaledVector(s, way), l);
  };
  const up = new Vector3(0, 1, 0);
  // just over the creep's film (power.ts), or its own track would show beside
  const ground = (q: P) => new Vector3(x + q[0], heightAt(map, x + q[0], z + q[1]) + 0.082, z + q[1]);
  for (const { at, n, path } of plugs(outline(type), x, z, (tracks ??= layBoard().tracks))) {
    const edge = at[0] * n[0] + at[1] * n[1]; // how far its side is from the middle
    // where the track comes under the leaning side: the plinth's outline, seen from the middle, let out by as much
    const walk: P[] = [];
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]], m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.02));
      for (let j = i > 1 ? 1 : 0; j <= m; j++) walk.push([a[0] + ((b[0] - a[0]) * j) / m, a[1] + ((b[1] - a[1]) * j) / m]);
    }
    const rimOf = (q: P): P => { const k = edge / (q[0] * n[0] + q[1] * n[1]); return [q[0] * k, q[1] * k]; };
    const first = walk.findIndex((q) => { const r = rimOf(q); return Math.hypot(q[0] - r[0], q[1] - r[1]) >= LEAN * Math.max(0, top - LIP - ground(q).y); });
    if (first < 0 || first > walk.length - 10) continue;
    const foot = walk[first], rim = rimOf(foot);
    if (outline(type).some((p, i, all) => { const q = all[(i + 1) % 8]; return (rim[0] - p[0]) * (q[1] - p[1]) - (rim[1] - p[1]) * (q[0] - p[0]) > 1e-4; })) continue; // past its side's end
    // lit where there is creep under it, on up the side by the creep at its foot
    const at0 = creepLight(map, zones, x + foot[0], z + foot[1]);
    if (at0 < 0.02) continue;
    const light = (i: number) => Math.min(1, 1.6 * (1 - (i - first) / (walk.length - 1 - first))) * creepLight(map, zones, x + walk[i][0], z + walk[i][1]);
    for (let i = first; i < walk.length - 1; i = Math.min(walk.length - 1, i + 6)) {
      const j = Math.min(walk.length - 1, i + 6);
      strip(ground(walk[i]), ground(walk[j]), up, light(i), light(j));
    }
    // from the foot to the pad every piece is cut along the side, so that each takes over where the last one ends
    const out = new Vector3(n[0], 0, n[1]), along = up.clone().cross(out).negate(), lean = out.clone().addScaledVector(up, LEAN).normalize();
    const lip = (h: number, o: number) => new Vector3(x + rim[0], h, z + rim[1]).addScaledVector(out, o);
    const low = ground(foot).addScaledVector(out, 0.008);
    if (low.y < top - LIP) strip(low, lip(top - LIP, 0.008), lean, at0, at0, along), ring(ground(foot), up, 0, half * 1.1, at0);
    strip(lip(Math.max(top - LIP, low.y), 0.008), lip(flush ? top - LIP * 0.6 : top + 0.006, 0.008), out, at0, at0, along);
    if (flush) continue;
    const pad = lip(top + 0.006, -0.085);
    strip(lip(top + 0.006, 0.008), pad.clone().addScaledVector(out, 0.03), up, at0, at0, along);
    ring(pad, up, 0.024, 0.056, at0);
  }
  if (!pos.length) return undefined;
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 4));
  const m = new Mesh(g, glowOf(owner));
  m.renderOrder = 2; // over the creep's own film (power.ts)
  return m;
}

/** What a building's view tells its foot. */
interface Stood { root: { visible: boolean }; ghost?: unknown }

/** A plinth laid: the building's place, the creep its tracks were last lit by. */
interface Foot { id: number; type: string; owner: number; x: number; y: number; z: number; plinth: Mesh; plugged?: Mesh; by: string; version: number }

/** The plinths of the Z buildings, each kept as long as its building's view, a ghost's in the fog too. */
export class ZFeet {
  private readonly laid = new Map<Stood, Foot>();
  private readonly met = new WeakSet<Stood>();

  constructor(private readonly scene: Scene, private readonly map: GameMap) {}

  /** A building finished, standing at (x, y, z): laid once. */
  stand(id: number, v: Stood, type: string, owner: number, x: number, y: number, z: number): void {
    if (this.met.has(v)) return;
    this.met.add(v);
    if (!overHollow(this.map, type, x, z)) return;
    const plinth = new Mesh(plinthShape(this.map, type, x, y, z), basaltMaterial());
    plinth.castShadow = plinth.receiveShadow = plinth.userData.noPick = true;
    this.scene.add(plinth);
    this.laid.set(v, { id, type, owner, x, y, z, plinth, by: '', version: -1 });
  }

  /** After every building: those whose view is gone taken off, the others shown as it is (their light out in the fog). */
  sweep(kept: (id: number, v: Stood) => boolean): void {
    let plugging = true; // one a frame: a Pod raised or lost in the middle of a base changes the creep of all round it
    for (const [v, f] of this.laid) {
      if (!kept(f.id, v)) {
        this.drop(f);
        this.laid.delete(v);
        continue;
      }
      if (plugging && f.version !== creep.version) plugging = !this.plug(f);
      f.plinth.visible = v.root.visible;
      if (f.plugged) f.plugged.visible = v.root.visible && !v.ghost;
    }
  }

  /** Its tracks lit by the creep as it is now; whether they had to be laid again. */
  private plug(f: Foot): boolean {
    f.version = creep.version;
    const zones = creep.zones.filter((q) => q.owner === f.owner && Math.hypot(q.x - f.x, q.z - f.z) < q.r * 1.12 + 5);
    const by = zones.map((q) => `${q.x},${q.z},${q.r}`).sort().join('|');
    if (by === f.by) return false;
    f.by = by;
    if (f.plugged) this.scene.remove(f.plugged), f.plugged.geometry.dispose();
    f.plugged = zones.length ? plugMesh(this.map, zones, f.type, f.owner, f.x, f.y, f.z) : undefined;
    if (f.plugged) (f.plugged.userData.noPick = true), this.scene.add(f.plugged);
    return true;
  }

  dispose(): void {
    for (const f of this.laid.values()) this.drop(f);
    this.laid.clear();
  }

  private drop(f: Foot): void {
    for (const m of [f.plinth, f.plugged]) if (m) this.scene.remove(m), m.geometry.dispose();
  }
}

/** For the warm-up (render/prewarm.ts): the basalt painted, the board's tracks laid out and both programs compiled before the first plinth in play. */
export function footSamples(): Mesh[] {
  tracks ??= layBoard().tracks;
  const plain = new BufferGeometry(), lit = new BufferGeometry();
  for (const g of [plain, lit]) g.setAttribute('position', new Float32BufferAttribute(9, 3));
  plain.setAttribute('normal', new Float32BufferAttribute(9, 3));
  plain.setAttribute('uv', new Float32BufferAttribute(6, 2));
  lit.setAttribute('color', new Float32BufferAttribute(12, 4));
  const stone = new Mesh(plain, basaltMaterial());
  stone.castShadow = stone.receiveShadow = true;
  return [stone, new Mesh(lit, glowOf(0))].map((m) => ((m.userData.keep = true), (m.visible = false), m));
}
