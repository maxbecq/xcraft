import { BufferAttribute, BufferGeometry, CanvasTexture, type DataTexture, Group, Mesh, MeshStandardMaterial, type Object3D, PlaneGeometry, RepeatWrapping, SRGBColorSpace } from 'three';
import { DA } from '../da';
import { type BuildingDef, halfOf } from '../data';
import { type GameMap, heightAt, tileAt } from '../map';
import { FP } from '../sim/fixed';
import type { Entity, World } from '../sim/world';
import { fogMaterial } from '../terrain';
import { canvas2d } from './canvas';
import { BROKEN_PAVED } from './bains-holes';
import { KeptTexture } from './kept';

/** Texture size in pixels, and the world tiles one repeat covers. */
const S = 512;
const TILE = 5;
/** Paving round each building beyond its footprint, how gradually it frays out, half-width of the streets. */
const PLAZA = 2;
const FRAY = 1.6;
const STREET = 0.9;
const NOISE = 0.55;

const hash = (a: number, b: number, c = 0) => {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Smooth value noise, tiling every `per` cells. */
function vnoise(x: number, y: number, per: number, seed: number): number {
  return vnoiseOn(x, y, (i, j) => hash(((i % per) + per) % per, ((j % per) + per) % per, seed));
}
function vnoiseOn(x: number, y: number, h: (i: number, j: number) => number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const sx = (x - xi) * (x - xi) * (3 - 2 * (x - xi));
  const sy = (y - yi) * (y - yi) * (3 - 2 * (y - yi));
  return (h(xi, yi) * (1 - sx) + h(xi + 1, yi) * sx) * (1 - sy) + (h(xi, yi + 1) * (1 - sx) + h(xi + 1, yi + 1) * sx) * sy;
}

/** vnoise(x, y, per, seed)'s corners for 0 <= x, y < n - 1, worked out once: the cobbles asked them again for every
 * pixel, a quarter of a second of a phone's loading (CPU slowed 4 times). The very same values. */
function lattice(per: number, seed: number, n: number): (i: number, j: number) => number {
  const g = new Float64Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) g[j * n + i] = hash(((i % per) + per) % per, ((j % per) + per) % per, seed);
  return (i, j) => g[j * n + i];
}

/**
 * Worn flagstones in greys (pigeon, slate, pale stone), deep dark joints. The relief is painted in (the user, 24/12:
 * « les effets de lumière et de texture doivent être peints »): each stone has its own height and tilt, a lit bevel
 * on the sun's side, a dark one away from it, and casts its shadow on a lower neighbour. The alpha holds each stone's
 * threshold of appearance, so the edge of the paving frays stone by stone. Returns the colour map and, for the higher
 * levels, a normal map of the same relief.
 */
function cobbles(relief: boolean): [CanvasTexture, CanvasTexture | null] {
  const N = 14;
  const C = S / N;
  const img = new ImageData(S, S);
  const height = new Float32Array(S * S);
  const ids = new Int32Array(S * S);
  const TONES: [number, number, number][] = [[136, 140, 146], [112, 118, 126], [94, 100, 108], [146, 144, 140], [122, 124, 126]];
  // the seeds' jitter, each stone's tone, value, height, tilt and threshold, worked out once
  const jx = Array.from({ length: N * N }, (_, c) => hash(c % N, Math.floor(c / N), 1));
  const jy = Array.from({ length: N * N }, (_, c) => hash(c % N, Math.floor(c / N), 2));
  const tone = Array.from({ length: N * N }, (_, id) => TONES[Math.floor(hash(id, 3) * TONES.length)]);
  const value = Array.from({ length: N * N }, (_, id) => 0.62 + 0.42 * hash(id, 4));
  // a few stones sunk or lifted well clear of the others
  const lift = Array.from({ length: N * N }, (_, id) => { const r = hash(id, 6); return r < 0.2 ? -7 : r > 0.8 ? 11 : (r - 0.5) * 8; });
  const tiltX = Array.from({ length: N * N }, (_, id) => (hash(id, 8) - 0.5) * 0.3);
  const tiltY = Array.from({ length: N * N }, (_, id) => (hash(id, 10) - 0.5) * 0.3);
  const show = Array.from({ length: N * N }, (_, id) => (0.04 + 0.9 * hash(id, 5)) * 255);
  const fine = lattice(S / 3, 7, Math.ceil(S / 3) + 2), soots = lattice(S / 40, 9, Math.ceil(S / 40) + 2), bumps = lattice(S / 12, 11, Math.ceil(S / 12) + 2), wob = lattice(S / 8, 13, Math.ceil(S / 8) + 2);
  const DOME = C * 0.22;
  const JOINT = 0.2;
  const edges = new Float32Array(S * S);
  // Height in pixels: each stone a domed slab with its own height and tilt; the joints keep their stone's rim height.
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      // Voronoi on a jittered grid that wraps: distance to the nearest seed and to the joint with the next one.
      const cx = Math.floor(x / C);
      const cy = Math.floor(y / C);
      let d1 = 1e9;
      let d2 = 1e9;
      let d3 = 1e9;
      let id = 0;
      let sx = 0;
      let sy = 0;
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const wi = (((cx + i) % N) + N) % N;
          const wj = (((cy + j) % N) + N) % N;
          const c = wi + wj * N;
          const px = (cx + i + 0.15 + 0.7 * jx[c]) * C;
          const py = (cy + j + 0.15 + 0.7 * jy[c]) * C;
          // squared distances, and plain assignments: the array swaps and Math.hypot were most of the loading time
          const dd = (x + 0.5 - px) ** 2 + (y + 0.5 - py) ** 2;
          if (dd < d1) {
            d3 = d2;
            d2 = d1;
            d1 = dd;
            id = c;
            sx = px;
            sy = py;
          } else if (dd < d2) {
            d3 = d2;
            d2 = dd;
          } else if (dd < d3) d3 = dd;
        }
      d1 = Math.sqrt(d1);
      d2 = Math.sqrt(d2);
      d3 = Math.sqrt(d3);
      const k = y * S + x;
      // distance to the joint, its corners rounded (a smooth min with the third seed) and its line wobbling
      const e2 = (d2 - d1) / 2;
      const e3 = (d3 - d1) / 2;
      const edge = Math.min(e2, e3) - 1.5 * Math.log1p(Math.exp(-Math.abs(e2 - e3) / 1.5)) - JOINT + (vnoiseOn(x / 8, y / 8, wob) - 0.5) * 1.6;
      edges[k] = edge;
      ids[k] = edge > -1 ? id : -1;
      // joints keep the nearest stone's rim height: a step between stones still shades, but no spike of slope
      // runs along every joint (it beaded them close up). A domed top: rounded across the stone, its own height and tilt, a few bumps
      const b = Math.max(0, Math.min(1, edge / DOME));
      height[k] = 10 + lift[id] + tiltX[id] * (x - sx) + tiltY[id] * (y - sy) + 4 * Math.sqrt(b * (2 - b)) + (vnoiseOn(x / 12, y / 12, bumps) - 0.5) * 2;
    }
  const H = (x: number, y: number) => height[((y + S) % S) * S + ((x + S) % S)];
  // bilinear, so the cast shadows have smooth edges
  // read from a copy padded with the wrapped heights on the sun's side, so the shadow rays need no modulo
  const P = 32;
  const W = S + P;
  const pad = new Float32Array(W * W);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) pad[y * W + x] = H(x - P, y - P);
  const Hb = (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const i = (yi + P) * W + xi + P;
    return (pad[i] * (1 - fx) + pad[i + 1] * fx) * (1 - fy) + (pad[i + W] * (1 - fx) + pad[i + W + 1] * fx) * fy;
  };
  // the highest point a shadow ray can meet from each 16-pixel block: the blocks it crosses towards the sun (up to 28
  // pixels in x, 16 in y), so a ray stops as soon as it is above all of them
  const BL = 16;
  const NB = S / BL;
  const blockTop = new Float32Array(NB * NB).fill(-1e9);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const q = Math.floor(y / BL) * NB + Math.floor(x / BL); if (height[y * S + x] > blockTop[q]) blockTop[q] = height[y * S + x]; }
  const reach = new Float32Array(NB * NB);
  for (let by = 0; by < NB; by++)
    for (let bx = 0; bx < NB; bx++) {
      let m = -1e9;
      for (let j = -2; j <= 0; j++) for (let i = -2; i <= 0; i++) m = Math.max(m, blockTop[((by + j + NB) % NB) * NB + ((bx + i + NB) % NB)]);
      reach[by * NB + bx] = m;
    }
  // The sun comes from -x, -z in the world, which is up and left in the texture; low enough to read the steps.
  const [lx, ly, lz] = [-0.62, -0.34, 0.71];
  const RISE = lz / Math.hypot(lx, ly);
  const [ux, uy] = [lx / Math.hypot(lx, ly), ly / Math.hypot(lx, ly)];
  const d = img.data;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const id = ids[k];
      const grain = vnoiseOn(x / 3, y / 3, fine) - 0.5;
      const h = height[k];
      const dx = (H(x + 1, y) - H(x - 1, y)) / 2;
      const dy = (H(x, y + 1) - H(x, y - 1)) / 2;
      const nl = (-dx * lx - dy * ly + lz) / Math.sqrt(dx * dx + dy * dy + 1);
      // Cast shadow: something higher between here and the sun.
      // stops once the shadow is full, or once the ray climbs above every stone it could still meet: the same result, far fewer steps
      let over = 0;
      const roof = reach[Math.floor(y / BL) * NB + Math.floor(x / BL)];
      for (let t = 0.75; t <= 30 && over < 2 && h + t * RISE < roof; t += 0.75) over = Math.max(over, Hb(x + ux * t, y + uy * t) - h - t * RISE);
      const lit = 1 - 0.55 * Math.min(1, over / 2);
      // joints: dark grey-brown grit, not black
      const jv = (0.75 + grain * 0.12) * (0.65 + 0.35 * lit);
      const joint = [70 * jv, 64 * jv, 57 * jv];
      if (id < 0) {
        [d[k * 4], d[k * 4 + 1], d[k * 4 + 2], d[k * 4 + 3]] = [joint[0], joint[1], joint[2], 0.6 * 255];
        continue;
      }
      // Lambert with a strong ambient, then a bright lip where the bevel turns to the sun.
      const light = (0.42 + 0.78 * Math.max(0, nl)) * lit + Math.max(0, nl - 0.82) * 3 * lit;
      const soot = vnoiseOn(x / 40, y / 40, soots) * 0.3;
      // a painted dark lip just inside the rim: the joint reads sunk, smoothly, without a slope spike
      const v = value[id] * light * (1 + grain * 0.14) * (0.62 + 0.38 * Math.min(1, Math.max(0, edges[k] / 2.5)));
      const [r, g, bl] = tone[id];
      // the stone's rim blends into the joint over a pixel and a half: no stair steps
      const a = Math.min(1, Math.max(0, (edges[k] + 1) / 1.5));
      const mix = (st: number, jn: number) => jn + (st * v - jn) * a;
      [d[k * 4], d[k * 4 + 1], d[k * 4 + 2], d[k * 4 + 3]] = [mix(r * (1 - soot) + 60 * soot, joint[0]), mix(g * (1 - soot) + 60 * soot, joint[1]), mix(bl * (1 - soot) + 60 * soot, joint[2]), show[id]];
    }
  const [c, cg] = canvas2d(S);
  cg.putImageData(img, 0, 0);
  const map = new KeptTexture(c);
  map.colorSpace = SRGBColorSpace;
  let normal: CanvasTexture | null = null;
  if (relief) {
    const nimg = new ImageData(S, S);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const dx = (H(x + 1, y) - H(x - 1, y)) * 0.3;
        const dy = (H(x, y + 1) - H(x, y - 1)) * 0.3;
        const l = Math.hypot(dx, dy, 1);
        nimg.data.set([(-dx / l) * 127 + 128, (dy / l) * 127 + 128, (1 / l) * 127 + 128, 255], (y * S + x) * 4);
      }
    const [n, ng] = canvas2d(S);
    ng.putImageData(nimg, 0, 0);
    normal = new KeptTexture(n);
  }
  for (const t of [map, normal]) {
    if (!t) continue;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = 4;
  }
  return [map, normal];
}

/** On a pale ground (Biome.paleGround), the same stones pale, worn and calmer: the darker buildings stand clear of them (the user, 26/12). */
const PALE = 'diffuseColor.rgb = mix(vec3(0.13), diffuseColor.rgb, 0.6) * vec3(2.5, 2.4, 2.25);';

/** Takes a town's paving away, and the slabs it lays round its Mines. */
function drop(mesh: Mesh): void {
  mesh.traverse((o) => (o as Mesh).geometry.dispose());
  mesh.removeFromParent();
}

/**
 * Humans: cobbles spread round their finished buildings and along streets from each building to its
 * neighbour, like a town growing out of the ground. Decoration only. One draped mesh per player, rebuilt
 * when their buildings change.
 */
/** A Caserne volante paves only where it was built (the balancer, 05/12: « pas de dallage à l'atterrissage, l'ancien
 * dallage reste au décollage »): its first paving stays when it lifts off, and it lays none where it lands. */
export class Paving {
  private readonly root = new Group();
  private material: MeshStandardMaterial | null = null;
  private key = '';
  /** Each building's type last time: a Caserne volante landing or lifting off shows as a change of type. */
  private readonly was = new Map<number, string>();
  /** Each Caserne volante where it was built: its paving, kept there whatever it does after. */
  private readonly home = new Map<number, Entity>();
  /** Each player's paving, and what it was made from. */
  private readonly towns = new Map<number, { key: string; mesh: Mesh }>();
  /** Towns being paved again, a little each frame; what they had stays until then. */
  private readonly laying = new Map<number, { key: string; own: Entity[]; steps: ReturnType<typeof paveSteps> }>();
  private sample: Mesh | null = null;

  constructor(scene: Object3D, private readonly map: GameMap, private readonly fog: DataTexture, private readonly relief: boolean, private readonly pale = false, private readonly floor?: { shards: number[]; wells: [number, number][] } | null) {
    scene.add(this.root);
  }

  update(world: World, sees: (e: Entity) => boolean): void {
    this.lay();
    for (const e of world.entities.values()) {
      if (e.type === 'casernevolante' && e.buildLeft <= 0 && !this.was.has(e.id)) this.home.set(e.id, { ...e });
      if (e.type === 'casernevol') this.was.set(e.id, e.type);
    }
    for (const id of this.home.keys()) if (!world.entities.get(id)) this.home.delete(id);
    // a Caserne volante that has flown paves nothing where it stands; its first paving shows instead
    const built = [...world.entities.values()].filter((e) => e.def.kind === 'building' && e.buildLeft <= 0 && (e.def as BuildingDef).faction === 'humains' && !this.was.has(e.id) && !this.home.has(e.id) && sees(e));
    for (const h of this.home.values()) if (sees(h)) built.push(h);
    const share = new Map<number, number>();
    const key = built.map((e) => `${e.id}:${e.type}:${(share.get(e.id) ?? 1).toFixed(2)}`).join(',');
    if (key === this.key) return;
    this.key = key;
    if (this.sample) {
      this.sample.geometry.dispose();
      this.sample.removeFromParent();
      this.sample = null;
    }
    // Only the players whose town changed are paved again (one building seen, built or lost redid every town).
    const owners = new Set(built.map((e) => e.owner));
    for (const [owner, town] of this.towns) {
      if (owners.has(owner)) continue;
      drop(town.mesh);
      this.towns.delete(owner);
      this.laying.delete(owner);
    }
    for (const owner of owners) {
      const own = built.filter((e) => e.owner === owner);
      const ownKey = own.map((e) => `${e.id}:${e.type}:${(share.get(e.id) ?? 1).toFixed(2)}`).join(',');
      const town = this.towns.get(owner);
      if (town?.key === ownKey) this.laying.delete(owner);
      else if (!town) this.towns.set(owner, { key: ownKey, mesh: this.build(own, share) });
      else if (this.laying.get(owner)?.key !== ownKey) this.laying.set(owner, { key: ownKey, own, steps: paveSteps(this.map, own, share) });
    }
  }

  /** Goes on with the towns being paved again, LAY_MS a frame: at once, a big town held the frame its building was finished in. */
  private lay(): void {
    const until = performance.now() + LAY_MS;
    for (const [owner, { key, own, steps }] of this.laying) {
      let step = steps.next();
      while (!step.done && performance.now() < until) step = steps.next();
      if (!step.done) return;
      this.laying.delete(owner);
      const old = this.towns.get(owner);
      this.towns.set(owner, { key, mesh: this.build(own, new Map(), step.value) });
      if (old) drop(old.mesh);
      return; // the geometry made is enough for this frame
    }
  }

  /** With Humans in the match: the cobbles' texture drawn now, behind the loading screen (its 512 x 512 stones took
   * 0.4 s of the first frame a Human building was seen in, more on a slow machine), and a hidden mesh of them for the
   * warm-up to compile their program; gone at the first real paving. */
  warm(): void {
    this.sample = new Mesh(new PlaneGeometry(0.01, 0.01), this.paving());
    this.sample.visible = false;
    this.root.add(this.sample);
  }

  /** Made on the first Human building (or by warm), so matches without Humans never pay for the texture. */
  private paving(): MeshStandardMaterial {
    if (this.material) return this.material;
    const [map, normalMap] = cobbles(this.relief);
    const m = new MeshStandardMaterial({ map, normalMap, roughness: 0.9, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = `attribute float aCov;\nvarying float vCov;\n${sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCov = aCov;')}`;
      // A stone shows once the coverage passes its own threshold (the map's alpha): the rim frays stone by stone.
      sh.fragmentShader = `varying float vCov;\n${sh.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float th = sampledDiffuseColor.a;
        diffuseColor.a = smoothstep(th - 0.03, th + 0.03, vCov * 1.15);
        ${this.pale ? PALE : ''}`,
      )}`;
    };
    fogMaterial(m, this.fog, this.map);
    if (DA) m.defines = { ...m.defines, DA_PAVING: '' }; // on trial (render/da.ts): quiet slate flags, not bright cobbles
    return (this.material = m);
  }

  private build(own: Entity[], share: Map<number, number>, parts = pave(this.map, own, share)): Mesh {
    const { p, uv, cov, index, normal } = parts;
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(p, 3));
    geo.setAttribute('uv', new BufferAttribute(uv, 2));
    geo.setAttribute('aCov', new BufferAttribute(cov, 1));
    geo.setAttribute('normal', new BufferAttribute(normal, 3));
    geo.setIndex(index);
    const mesh = new Mesh(geo, this.paving());
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    // Round a Mine on the Thermes' broken floor, the stones follow its slabs (the user, 26/12).
    const mined = (this.floor?.wells ?? []).filter(([x, z]) => own.some((e) => e.type === 'mine' && Math.hypot(e.x / FP - x, e.y / FP - z) < 1));
    if (mined.length) {
      const inside = (x: number, z: number) => mined.some((w) => Math.hypot(w[0] - x, w[1] - z) < BROKEN_PAVED);
      geo.setIndex(index.filter((_, i) => { const v = index[i - (i % 3)]; return !inside(p[v * 3], p[v * 3 + 2]); }));
      const at = this.floor!.shards.filter((_, i, s) => { const k = i - (i % 9); return inside((s[k] + s[k + 3] + s[k + 6]) / 3, (s[k + 2] + s[k + 5] + s[k + 8]) / 3); });
      const n = at.length / 3;
      const laid = new BufferGeometry();
      laid.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
      laid.setAttribute('uv', new BufferAttribute(new Float32Array(Array.from({ length: n }, (_, i) => [(at[i * 3] + at[i * 3 + 1]) / TILE, -at[i * 3 + 2] / TILE]).flat()), 2));
      laid.setAttribute('aCov', new BufferAttribute(new Float32Array(n).fill(1), 1));
      laid.computeVertexNormals();
      const slabs = new Mesh(laid, this.paving());
      slabs.receiveShadow = true;
      slabs.renderOrder = 1;
      mesh.add(slabs);
    }
    this.root.add(mesh);
    return mesh;
  }
}

/** The time a frame gives to paving a town again (ms). */
const LAY_MS = 2;

type Paved = { p: Float32Array; uv: Float32Array; cov: Float32Array; index: number[]; normal: Float32Array };

/** One player's paving, all at once. */
export function pave(map: GameMap, own: Entity[], share: Map<number, number>): Paved {
  const steps = paveSteps(map, own, share);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/**
 * One player's paving as a draped grid: positions, texture coordinates, each vertex's coverage, and the triangles kept.
 * Each building and street only touches the vertices it can cover (its square, the street's box): a town's whole grid
 * against every building and street, at each change, held a frame 49 to 117 ms (backlog 152 b). Same numbers as that
 * for every vertex drawn; one no square of it reaches is left at height 0, never drawn. In steps: a building, a street
 * or a row of the grid at a time.
 */
function* paveSteps(map: GameMap, own: Entity[], share: Map<number, number>): Generator<void, Paved> {
  const pos = (e: Entity) => [e.x / FP, e.y / FP] as const;
  const reach = (e: Entity) => (halfOf(e.def as BuildingDef) + PLAZA) * (share.get(e.id) ?? 1);
  // Streets: each building to the nearest one already linked, starting from the town hall.
  const hall = own.find((e) => (e.def as BuildingDef).dropoff) ?? own[0];
  const linked = [hall, ...own.filter((e) => e !== hall)];
  const streets: [number, number, number, number][] = [];
  for (let i = 1; i < linked.length; i++) {
    const e = linked[i];
    const n = linked.slice(0, i).reduce((a, b) => (Math.hypot(b.x - e.x, b.y - e.y) < Math.hypot(a.x - e.x, a.y - e.y) ? b : a));
    // A paving still spreading or shrinking has no street yet, or no longer.
    if (Math.hypot(n.x - e.x, n.y - e.y) / FP < 22 && (share.get(e.id) ?? 1) >= 1 && (share.get(n.id) ?? 1) >= 1) streets.push([...pos(e), ...pos(n)]);
  }
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const e of own) {
    const [x, z] = pos(e);
    const r = reach(e) + 1;
    [x0, z0, x1, z1] = [Math.min(x0, x - r), Math.min(z0, z - r), Math.max(x1, x + r), Math.max(z1, z + r)];
  }
  const step = 0.5;
  const nx = Math.ceil((x1 - x0) / step) + 1;
  const nz = Math.ceil((z1 - z0) / step) + 1;
  const p = new Float32Array(nx * nz * 3);
  const uv = new Float32Array(nx * nz * 2);
  const cov = new Float32Array(nx * nz);
  const segDist = (x: number, z: number, [ax, az, bx, bz]: [number, number, number, number]) => {
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - ax - dx * t, z - az - dz * t);
  };
  // The coverage before the wobble: 0 where nothing reaches (a building or street only raises it where it is positive).
  const c = new Float64Array(nx * nz);
  // The grid's columns i0..i1 and rows j0..j1 within [xa, xb] x [za, zb], a little wider so no covered vertex is missed.
  const stamp = (xa: number, za: number, xb: number, zb: number, at: (x: number, z: number) => number) => {
    const i0 = Math.max(0, Math.floor((xa - x0) / step) - 1);
    const i1 = Math.min(nx - 1, Math.ceil((xb - x0) / step) + 1);
    const j0 = Math.max(0, Math.floor((za - z0) / step) - 1);
    const j1 = Math.min(nz - 1, Math.ceil((zb - z0) / step) + 1);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * nx + i;
        c[k] = Math.max(c[k], at(x0 + i * step, z0 + j * step));
      }
  };
  for (const e of own) {
    const [ex, ez] = pos(e);
    const r = reach(e);
    // None on the plateau over it, nor under it down a cliff (backlog 635); a ramp by it is paved.
    const level = tileAt(map, Math.floor(ex), Math.floor(ez))?.level;
    const same = (x: number, z: number) => { const t = tileAt(map, Math.floor(x), Math.floor(z)); return !t || !!t.ramp || t.level === level; };
    stamp(ex - r, ez - r, ex + r, ez + r, (x, z) => (same(x, z) ? (r - Math.hypot(x - ex, z - ez)) / FRAY : 0));
    yield;
  }
  for (const s of streets) {
    stamp(Math.min(s[0], s[2]) - STREET, Math.min(s[1], s[3]) - STREET, Math.max(s[0], s[2]) + STREET, Math.max(s[1], s[3]) + STREET, (x, z) => (STREET - segDist(x, z, s)) / FRAY);
    yield;
  }
  // Only the corners of a square something reaches can be drawn: the others (most of a town's box, between a base and
  // its expansion) are given no height nor wobble, and stay unused (a town's paving held a frame 28 ms, backlog 152 b).
  const near = new Uint8Array(nx * nz);
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      if (c[a] > 0 || c[a + 1] > 0 || c[a + nx] > 0 || c[a + nx + 1] > 0) near[a] = near[a + 1] = near[a + nx] = near[a + nx + 1] = 1;
    }
  for (let j = 0; j < nz; j++) {
    yield;
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const x = x0 + i * step;
      const z = z0 + j * step;
      p[k * 3] = x;
      p[k * 3 + 2] = z;
      uv[k * 2] = x / TILE;
      uv[k * 2 + 1] = -z / TILE;
      if (!near[k]) continue;
      p[k * 3 + 1] = heightAt(map, x, z) + 0.03;
      const wobble = (vnoise(x * 0.6, z * 0.6, 1e6, 3) - 0.5) * 2 * NOISE + (vnoise(x * 1.7, z * 1.7, 1e6, 4) - 0.5) * NOISE;
      // Only where a building or street reaches: the wobble frays the rim, it scattered loose stones over the whole box
      // between a base and its expansion before (point 373, annotation 18/12).
      cov[k] = c[k] > 0 ? Math.max(0, Math.min(1, c[k] + wobble)) : 0;
    }
  }
  // A vertex over the void (chasm tile): heightAt gives the ground's height there, so stones would float in space
  // (point 373, asteroids: a Caserne volante's first paving far from the base stretches the grid over the void).
  const chasm = map.chasm;
  const overVoid = (k: number) => {
    if (!chasm) return false;
    const tx = Math.floor(p[k * 3]);
    const tz = Math.floor(p[k * 3 + 2]);
    return tx < 0 || tz < 0 || tx >= map.width || tz >= map.height || chasm[tz * map.width + tx] > 0;
  };
  const index: number[] = [];
  for (let j = 0; j < nz - 1; j++) {
    yield;
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      const [b, d, e] = [a + 1, a + nx, a + nx + 1];
      if (cov[a] <= 0 && cov[b] <= 0 && cov[d] <= 0 && cov[e] <= 0) continue;
      if (overVoid(a) || overVoid(b) || overVoid(d) || overVoid(e)) continue;
      const [ya, yb, yd, ye] = [p[a * 3 + 1], p[b * 3 + 1], p[d * 3 + 1], p[e * 3 + 1]];
      if (Math.max(ya, yb, yd, ye) - Math.min(ya, yb, yd, ye) > 0.6) continue; // not draped down a cliff
      index.push(a, d, b, b, d, e);
    }
  }
  // As BufferGeometry.computeVertexNormals: at once it was half of the whole.
  const normal = new Float32Array(p.length);
  for (let t = 0; t < index.length; t += 3) {
    if (t % 384 === 0) yield;
    const [a, b, d] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
    const [ux, uy, uz] = [p[d] - p[b], p[d + 1] - p[b + 1], p[d + 2] - p[b + 2]];
    const [vx, vy, vz] = [p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]];
    const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const k of [a, b, d]) {
      normal[k] += x;
      normal[k + 1] += y;
      normal[k + 2] += z;
    }
  }
  for (let k = 0; k < normal.length; k += 3) {
    if (k % 1536 === 0) yield;
    if (!normal[k] && !normal[k + 1] && !normal[k + 2]) continue; // a vertex never drawn
    const f = 1 / Math.sqrt(normal[k] * normal[k] + normal[k + 1] * normal[k + 1] + normal[k + 2] * normal[k + 2]);
    normal[k] *= f;
    normal[k + 1] *= f;
    normal[k + 2] *= f;
  }
  return { p, uv, cov, index, normal };
}
