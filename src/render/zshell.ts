import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, MathUtils, Matrix4, Mesh, MeshStandardMaterial, type Object3D, Quaternion, SphereGeometry, Vector3 } from 'three';
import { footing, slice, type ZFold } from './zfold';
import { eggMap, eggPaint, eggShape, owned } from './models';

/**
 * A Z socle evolving (the balancer, 05/12: « socle en amélioration enfermé dans un œuf métallique »; the user, 07/12:
 * « l'œuf doit pouvoir tenir l'unité en lui [...] se développer à partir de l'unité comme un transformers, et pas surgir
 * du sol. Il faut d'abord que les pattes se transforment en la coquille inférieure, puis le corps du bâtiment évolue en
 * coquille supérieure »). The egg is built of plates, each hinged at its waist: the legs fold into the body as the lower
 * plates swing in from along them and close a bowl under it; then the upper plates rise from round the body, folding
 * in like petals, and shut over it. Its look follows the Z console of the reference (xcraft-revues/console-z/
 * inspiration): dark gunmetal panels, deep grooves between, a band of orange LCD cells round the waist filling as the
 * evolution goes on, teal readouts; worn and rusted, in relief like the console (raised keys, rivets, sunk screens).
 * When it is done it opens the other way and the legs come back.
 */
const PLATES = 8;
/** The egg's shape on a unit sphere: narrower above, 1.28 tall for 1 wide. */
function eggify(g: SphereGeometry): SphereGeometry {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const k = y > 0 ? 1 - 0.22 * y : 1 + 0.04 * y;
    p.setXYZ(i, p.getX(i) * k, y * 1.28, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}
const GAP = 0.025;
/** One plate's geometry per half (lower: theta PI/2..PI; upper: 0..PI/2), each turned into place by its hinge. */
const HALVES = [false, true].map((upper) =>
  eggify(new SphereGeometry(1, 8, 10, GAP / 2, (Math.PI * 2) / PLATES - GAP, upper ? 0 : Math.PI / 2 + 0.006, Math.PI / 2 - 0.006)),
);
/**
 * The egg of Meshy (the user 07/12: « Partie inférieure trop chargé. passer par Meshy »; reference
 * xcraft-revues/eq-0512-effets/z/oeuf-meshy/), cut into the same plates: its triangles sorted by their middle into the
 * eight sectors round it, above or below its waist, set in the egg's frame (1.28 up and down from its waist). Its waist
 * radius, for the hinges. Undefined while the model is not in (the plates above are drawn then).
 */
let meshyPlates: { geo: BufferGeometry[][]; rim: number } | undefined;
function cutMeshy(): typeof meshyPlates {
  if (meshyPlates || !eggShape) return meshyPlates;
  const g = eggShape.index ? eggShape.toNonIndexed() : eggShape;
  g.computeBoundingBox();
  const b = g.boundingBox!;
  const c = b.getCenter(new Vector3());
  const k = 2.56 / (b.max.y - b.min.y);
  const P = g.attributes.position;
  const N = g.attributes.normal;
  const U = g.attributes.uv;
  const out = [0, 1].map(() => Array.from({ length: PLATES }, () => ({ p: [] as number[], n: [] as number[], uv: [] as number[] })));
  const at = (i: number) => new Vector3((P.getX(i) - c.x) * k, (P.getY(i) - b.min.y) * k - 1.28, (P.getZ(i) - c.z) * k);
  let rim = 0;
  for (let t = 0; t < P.count; t += 3) {
    const v = [at(t), at(t + 1), at(t + 2)];
    const m = v[0].clone().add(v[1]).add(v[2]).divideScalar(3);
    const phi = (Math.atan2(m.z, -m.x) + Math.PI * 2) % (Math.PI * 2);
    const bucket = out[m.y > 0 ? 1 : 0][Math.min(PLATES - 1, Math.floor((phi / (Math.PI * 2)) * PLATES))];
    for (let j = 0; j < 3; j++) {
      bucket.p.push(v[j].x, v[j].y, v[j].z);
      if (N) bucket.n.push(N.getX(t + j), N.getY(t + j), N.getZ(t + j));
      if (U) bucket.uv.push(U.getX(t + j), U.getY(t + j));
      if (Math.abs(v[j].y) < 0.1) rim = Math.max(rim, Math.hypot(v[j].x, v[j].z));
    }
  }
  const geo = out.map((half) =>
    half.map(({ p, n, uv }) => {
      const pg = new BufferGeometry();
      pg.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
      if (n.length) pg.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
      else pg.computeVertexNormals();
      if (uv.length) pg.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
      return pg;
    }),
  );
  return (meshyPlates = { geo, rim: rim || 1 });
}

/** How thick a solid plate is, of the egg's radius. */
const THICK = 0.1;
/** A folding walker's plates come apart in this many segments, from the waist to the point, that slide into one another. */
const BANDS = 4;
/** Where they are cut, up a plate and down one (rad from the waist): each a little shorter than the one it slides behind. */
const CUTS = [[0, 0.66, 1.06, 1.34, Math.PI / 2], [0, 0.56, 0.98, 1.32, Math.PI / 2]];
/** Its lamps, up each side and along its waist (the user 23/12: « moins de LED sur l'épaisseur »: a third of the first ones). */
const SIDE_LAMPS = 3, WAIST_LAMPS = 2;
/**
 * The same egg cut clean along its eight meridians and its waist, its plates solid (the user 23/12, 540: « Les panneaux du
 * haut de l'oeuf ne semblent pas avoir d'épaisseur »): `geo` each one's outside, with its inside behind it, `edge` its rim
 * all round, its uv along it (one a lamp) and across it.
 */
type Solid = { geo: BufferGeometry; edge: BufferGeometry };
let solidPlates: { whole: Solid[][]; bands: Solid[][][]; rim: number } | undefined;
export function solidPlate(whole: BufferGeometry, i: number, upper: boolean, band?: number): Solid {
  // each cut's plane through the egg's middle: the plate is on the side its normal points to
  const across = (phi: number) => new Vector3(Math.sin(phi), 0, Math.cos(phi));
  const cuts = [new Vector3(0, upper ? 1 : -1, 0), across((i * Math.PI * 2) / PLATES), across(((i + 1) * Math.PI * 2) / PLATES).negate()];
  // one of its segments: between two heights, from its waist up or down
  const at = cuts.map(() => 0);
  if (band !== undefined) {
    const y = (k: number) => 1.28 * Math.sin(CUTS[upper ? 1 : 0][k]);
    if (band) at[0] = y(band);
    if (band < BANDS - 1) (cuts.push(cuts[0].clone().negate()), at.push(-y(band + 1)));
  }
  const facing = new Quaternion();
  let g = whole;
  cuts.forEach((n, c) => (g = slice(g, new Matrix4().makeRotationFromQuaternion(facing.setFromUnitVectors(n, new Vector3(0, 0, 1))), at[c], Infinity)));
  const P = g.attributes.position;
  const rim: number[] = [], uv: number[] = [];
  const [a, b] = [new Vector3(), new Vector3()];
  for (let t = 0; t < P.count; t += 3)
    for (let j = 0; j < 3; j++) {
      a.fromBufferAttribute(P, t + j);
      b.fromBufferAttribute(P, t + ((j + 1) % 3));
      const on = cuts.findIndex((n, c) => Math.abs(n.dot(a) - at[c]) < 1e-4 && Math.abs(n.dot(b) - at[c]) < 1e-4);
      if (on < 0 || a.distanceToSquared(b) < 1e-10) continue;
      // no lamp between two segments
      const along = (q: Vector3) => (on === 3 || at[on] ? 0 : on ? (Math.atan2(q.y, Math.hypot(q.x, q.z)) * SIDE_LAMPS) / (Math.PI / 2) : (Math.atan2(q.z, -q.x) * WAIST_LAMPS * PLATES) / (Math.PI * 2));
      for (const [q, k] of [[b, 1], [a, 1], [a, 1 - THICK], [b, 1], [a, 1 - THICK], [b, 1 - THICK]] as const) {
        rim.push(q.x * k, q.y * k, q.z * k);
        uv.push(along(q), k === 1 ? 1 : 0);
      }
    }
  const edge = new BufferGeometry();
  edge.setAttribute('position', new BufferAttribute(new Float32Array(rim), 3));
  edge.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  edge.computeVertexNormals();
  // the inside: the same faces, a little in, turned the other way
  const geo = new BufferGeometry();
  for (const [name, attr] of Object.entries(g.attributes)) {
    const w = attr.itemSize, n = attr.count;
    const out = new Float32Array(n * 2 * w);
    for (let v = 0; v < n; v++) for (let c = 0; c < w; c++) {
      const x = attr.getComponent(v, c);
      out[v * w + c] = x;
      out[(n + v - (v % 3) + (2 - (v % 3))) * w + c] = name === 'position' ? x * (1 - THICK) : name === 'normal' ? -x : x;
    }
    geo.setAttribute(name, new BufferAttribute(out, w));
  }
  // laid on the units' paint (models.ts eggPaint): across the plate, up it; a column for one plate in two, one for the
  // others, the last for their inside
  const Q = geo.attributes.position, uvs = new Float32Array(Q.count * 2);
  const mid = ((i + 0.5) * Math.PI * 2) / PLATES;
  for (let v = 0; v < Q.count; v++) {
    const inside = v >= Q.count / 2, k = inside ? 1 - THICK : 1;
    a.fromBufferAttribute(Q, v).divideScalar(k);
    const off = Math.atan2(a.z, -a.x) - mid;
    const u = Math.hypot(a.x, a.z) < 1e-3 ? 0 : (Math.atan2(Math.sin(off), Math.cos(off)) * PLATES) / Math.PI;
    uvs[v * 2] = ((inside ? 2 : i % 2) + 0.5 + MathUtils.clamp(u, -1, 1) * 0.484) / 3;
    uvs[v * 2 + 1] = Math.asin(MathUtils.clamp(a.y / 1.28, -1, 1)) / Math.PI + 0.5;
  }
  geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  return { geo, edge };
}
/** Cut once, as the egg loads (models.ts): a fifth of a second. */
export function cutSolid(): typeof solidPlates {
  for (const _ of cuttingSolid());
  return solidPlates;
}
/** The same a plate at a time, for the menu (models.ts `breathe`). */
export function* cuttingSolid(): Generator<void> {
  const cut = solidPlates ? undefined : cutMeshy();
  if (!cut) return;
  yield;
  const flat = cut.geo.flat();
  const whole = new BufferGeometry();
  for (const name of Object.keys(flat[0].attributes)) {
    const all = flat.map((g) => g.attributes[name].array as Float32Array);
    const out = new Float32Array(all.reduce((n, a) => n + a.length, 0));
    all.reduce((n, a) => (out.set(a, n), n + a.length), 0);
    whole.setAttribute(name, new BufferAttribute(out, flat[0].attributes[name].itemSize));
  }
  function* each<T>(f: (upper: boolean, i: number) => T): Generator<void, T[][]> {
    const all: T[][] = [[], []];
    for (const upper of [false, true])
      for (let i = 0; i < PLATES; i++) {
        all[upper ? 1 : 0].push(f(upper, i));
        yield;
      }
    return all;
  }
  const plates = yield* each((upper, i) => solidPlate(whole, i, upper));
  // the outside alone of a plate, the first half of it, to cut again
  const outside = ({ geo }: Solid) => {
    const g = new BufferGeometry();
    for (const [name, a] of Object.entries(geo.attributes)) g.setAttribute(name, new BufferAttribute((a.array as Float32Array).slice(0, a.array.length / 2), a.itemSize));
    return g;
  };
  solidPlates = {
    whole: plates,
    bands: yield* each((upper, i) => Array.from({ length: BANDS }, (_, b) => solidPlate(outside(plates[upper ? 1 : 0][i]), i, upper, b))),
    rim: cut.rim,
  };
}

/** The unit's own steel, in its player's colour. */
function unitSkin(machine: Object3D): MeshStandardMaterial | undefined {
  let skin: MeshStandardMaterial | undefined;
  machine.traverse((o) => void (skin ??= o instanceof Mesh && !Array.isArray(o.material) && o.material.userData.teamColor ? o.material : undefined));
  return skin;
}

/** Swing of a plate open (rad, about its hinge): lower ones hang out along the legs, upper ones splay out. */
const OPEN = [-1.15, 1.35];

/** Fold progress of each phase, closing: legs into the lower bowl, then the body into the upper dome. */
const LOW = [0, 0.95];
const HIGH = [0.75, 1.75];
/** Opening, once done: the dome first, then the bowl back into legs. */
const UNHIGH = [0, 0.7];
const UNLOW = [0.45, 1.25];

/**
 * A unit's egg, of the size that would hold it unfolded: the balancer, 22/12 (540): « les réduire chacun au moins de
 * moitié (donner le sentiment d'un insecte qui s'enfouit en se recroquevillant sur la taille minimum possible) »; a
 * flyer's (541) « le plus petit possible et flotter en l'air à la même hauteur que l'unité ». The unit shrinks to fit as
 * its legs fold.
 */
const CURL = { ground: 0.42, air: 0.3 };
/** The unit curling up, and back out once done (s). */
const TUCK = [0, 1.1];
const UNTUCK = [0.35, 1.25];
const _turn = new Matrix4(), _round = new Matrix4();
/** A box met by clicks and never drawn. */
const UNSEEN = new MeshStandardMaterial({ visible: false });

/** A folding walker's egg shutting, all told, and opening (s). */
const SHUT = 3.6, UNFOLD = 3;
/**
 * Its steps, from shut (0) to its unit out (1), run back as it shuts. The user 23/12: « ça se voit trop que les pans du haut
 * disparaissent […] Il faut vraiment qu'on ait l'impression qu'ils intègrent la structure »: no plate shrinks nor fades. The
 * upper ones part, their segments slide into one another then down inside the bowl (`TOP`); the bowl's own then slide up
 * into its rim (`BOWL`); the eight thick pieces left go in through the hull's flanks, one in two first (`INTO`).
 */
const PART = [0, 0.1], TOP = [0.05, 0.31], BOWL = [0.33, 0.49], INTO = [[0.47, 0.58], [0.52, 0.63]];
/** The clock of the unit's own fold (zfold.ts) at each of them. */
const FOLDED = [[0, 3.6], [0.49, 2.75], [0.62, 2.2], [0.73, 1.5], [1, 0]];
const foldAt = (c: number) => {
  const i = MathUtils.clamp(FOLDED.findIndex((k) => k[0] >= c), 1, FOLDED.length - 1);
  return MathUtils.mapLinear(c, FOLDED[i - 1][0], FOLDED[i][0], FOLDED[i - 1][1], FOLDED[i][1]);
};
/** How far the upper plates part (rad); how far in a segment lies behind the first, clear of its relief, and each next one (egg radii). */
const PARTED = 0.45, NEST = [0.045, 0.015];
/** How much further than flush a segment slides behind the next (rad). */
const OVER = 0.05;
/** Half a piece's width, and how far in from its middle its ends are (of its waist's radius). */
const HALF = Math.sin(Math.PI / PLATES), SAG = 1 - Math.cos(Math.PI / PLATES);

type Plate = { hinge: Object3D; upper: boolean; axis: Vector3; rest: Vector3; whole: Object3D; bands: Object3D[] };

export class ZShell {
  readonly mesh = new Group();
  private readonly mat: MeshStandardMaterial;
  private readonly uni = { uP: { value: 0 }, uT: { value: 0 }, uOpen: { value: 0 }, uLed: { value: 0 } };
  /** Its solid plates' rims, the upper ones' with their lamps (a walker that folds itself up). */
  private edges: MeshStandardMaterial[] = [];
  private readonly plates: Plate[] = [];
  private readonly legs: [Object3D, Vector3][] = [];
  private age = 0;
  /** A folding walker's clock (s): its age, faster in an evolution too short to shut and open its egg at their own pace. */
  private clock = 0;
  private readonly hurry: number;
  /** Where its unit's fold is, on its own clock (s). */
  private folded = 0;
  /** Time since the evolution ended (s), while the shell opens; undefined before. */
  private gone?: number;
  /** A unit curled up in its egg: how small, its own scale, its middle over its own origin, its top before; the box that keeps its clicks. */
  private readonly curl?: { k: number; scale: Vector3; mid: number; top: number; hit: Mesh };
  /** The top of the unit, or of its egg once shut, over the view's root: where its bars go. */
  top = 0;
  /** A walker folding itself up for it (zfold.ts), until its egg is shut on it. */
  private readonly folds: boolean;
  /** A folding walker's egg opening: how far (0..1), and how fast (a second). */
  private back?: { at: number; pace: number };

  /** `machine`: the socle's model, `root`: what the shell is added to (the unit's view root); `unit`: it curls up in a
   * small egg, on the ground or where it flies (none: a building's, zmorph.ts); `fold`: it folds itself up for it, in an
   * evolution of `total` s. */
  constructor(private readonly machine: Object3D, minR: number, root: Object3D, unit?: keyof typeof CURL, private fold?: ZFold, total = Infinity) {
    this.folds = !!fold;
    this.hurry = fold ? Math.max(1, (SHUT + 0.3 + UNFOLD) / total) : 1;
    root.updateMatrixWorld(true);
    // The body without its legs, in the root's frame: what the egg must hold once they are folded.
    const inv = new Matrix4().copy(root.matrixWorld).invert();
    const box = new Box3();
    const m = new Matrix4();
    machine.traverse((o) => {
      if (/^zleg_\d+_[lr]$/.test(o.name)) this.legs.push([o, o.scale.clone()]);
      if (!(o instanceof Mesh)) return;
      for (let a = o.parent; a; a = a.parent) if (/^zleg_/.test(a.name)) return;
      o.geometry.boundingBox ?? o.geometry.computeBoundingBox();
      box.union(o.geometry.boundingBox!.clone().applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld)));
    });
    const s = box.isEmpty() ? new Vector3(minR, minR, minR) : box.getSize(new Vector3());
    // Wide enough round the body, tall enough to reach over it standing on the ground (1.28 r up to its middle).
    const high = box.isEmpty() ? 0 : unit === 'air' ? s.y : box.max.y;
    let r = Math.max(minR * 0.8, Math.max(s.x, s.z) * 0.54, (high * 1.06) / 2.56);
    if (unit) {
      r *= CURL[unit];
      const hit = new Mesh(new BoxGeometry(s.x, s.y, s.z), UNSEEN);
      if (!box.isEmpty()) box.getCenter(hit.position);
      root.add(hit);
      this.curl = { k: CURL[unit] * 0.6, scale: machine.scale.clone(), mid: unit === 'air' ? hit.position.y - machine.position.y : NaN, top: box.isEmpty() ? 2 * r : box.max.y, hit };
      this.top = this.curl.top;
    }
    this.mesh.scale.setScalar(r);
    this.mesh.position.y = 1.28 * r;
    this.mesh.userData.noPick = true;

    const paint = unit && eggPaint && unitSkin(machine);
    const solid = paint && cutSolid();
    const cut = solid ? undefined : cutMeshy();
    const solidRim = solid || cut;
    if (solid) this.edges = [false, true].map((lamps) => this.rimSkin(lamps));
    if (solid) this.mat = this.paintSkin(paint);
    else if (cut) {
      // Meshy's painted shell; its orange cells (picked out of its paint) lit as the evolution goes on, a plate's along
      // it, its teal screens breathing; all dark once it opens.
      this.mat = owned(new MeshStandardMaterial({ map: eggMap ?? null, color: new Color(0.78, 0.76, 0.74), metalness: 0.55, roughness: 0.5, side: DoubleSide }));
      this.mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, this.uni);
        sh.vertexShader = `varying vec3 vShellP;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vShellP = position;');
        sh.fragmentShader = `uniform float uP; uniform float uT; uniform float uOpen; varying vec3 vShellP;\n${sh.fragmentShader}`.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
  float shA = atan(vShellP.z, vShellP.x) / 6.28318 + 0.5;
  float shPl = fract(shA * ${PLATES}.0);
  vec3 shC = diffuseColor.rgb;
  float shOrange = smoothstep(0.45, 0.65, shC.r) * smoothstep(0.15, 0.3, shC.r - shC.g) * smoothstep(0.3, 0.1, shC.b);
  float shTeal = smoothstep(0.08, 0.25, shC.g - shC.r) * smoothstep(0.35, 0.55, shC.g);
  float shLit = step(shPl, uP);
  float shPulse = 0.6 + 0.4 * sin(uT * 2.4);
  totalEmissiveRadiance += (vec3(1.0, 0.36, 0.08) * shOrange * (0.05 + 1.1 * shLit * (0.75 + 0.25 * shPulse)) + vec3(0.2, 0.95, 0.8) * shTeal * (0.35 + 0.3 * shPulse)) * (1.0 - uOpen);`,
        );
      };
      this.mat.customProgramCacheKey = () => 'zshell-meshy';
    } else {
    this.mat = owned(new MeshStandardMaterial({ color: new Color(0x2c2a27), metalness: 0.72, roughness: 0.42, emissive: new Color(0x000000) }));
    this.mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uni);
      sh.vertexShader = `varying vec3 vShellP;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vShellP = position;');
      sh.fragmentShader = `uniform float uP; uniform float uT; uniform float uOpen; varying vec3 vShellP;
float shH3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float shN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(shH3(i), shH3(i + vec3(1, 0, 0)), f.x), mix(shH3(i + vec3(0, 1, 0)), shH3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(shH3(i + vec3(0, 0, 1)), shH3(i + vec3(1, 0, 1)), f.x), mix(shH3(i + vec3(0, 1, 1)), shH3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
/** A raised rectangle in (u, v), soft edged: 1 inside. */
float shBox(vec2 q, vec2 lo, vec2 hi, float e) { vec2 a = smoothstep(lo, lo + e, q) * smoothstep(hi, hi - e, q); return a.x * a.y; }
${sh.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
  float shA = atan(vShellP.z, vShellP.x) / 6.28318 + 0.5;
  float shPl = fract(shA * ${PLATES}.0);
  float shY = vShellP.y;
  // panels: a recessed frame inside each plate, two rows of them a plate; dark grooves between
  float shRow = shY > 0.0 ? step(0.62, shY) : step(shY, -0.6);
  float shSide = min(shPl, 1.0 - shPl);
  float shFrame = max(smoothstep(0.1, 0.075, shSide) * smoothstep(0.06, 0.09, shSide), smoothstep(0.03, 0.0, abs(abs(shY) - 0.6)));
  // the LCD band round the waist, on the upper plates: 48 cells, six a plate, lit along each plate up to the progress
  float shBand = step(0.04, shY) * step(shY, 0.3);
  float shCell = fract(shA * 48.0);
  float shCellOn = shBand * step(0.16, shCell) * step(shCell, 0.84) * step(0.07, shY) * step(shY, 0.27);
  // teal readouts: a short stack of bars high on every other plate, in a recessed screen
  float shOdd = step(0.5, fract(floor(shA * ${PLATES}.0) * 0.5));
  float shScreen = shOdd * shBox(vec2(shPl, shY), vec2(0.3, 0.68), vec2(0.7, 1.02), 0.02);
  float shBars = shOdd * step(0.35, shPl) * step(shPl, 0.65) * step(0.72, shY) * step(shY, 0.98) * step(0.45, fract(shY * 14.0));
  // relief, as on the console of the reference: rows of raised keys on the lower plates, a block of keys on the
  // others' upper panel, rivets along the frames; the band and the screens sunk in
  vec2 shK = vec2(shPl * 3.0, (shY + 1.3) * 7.0);
  float shKeys = step(shY, -0.1) * step(-1.0, shY) * (1.0 - step(abs(shY + 0.6), 0.07)) * shBox(fract(shK), vec2(0.16, 0.2), vec2(0.84, 0.8), 0.08) * step(0.12, shSide);
  vec2 shK2 = vec2(shPl * 4.0, shY * 10.0);
  float shKeys2 = (1.0 - shOdd) * step(0.34, shY) * step(shY, 0.56) * shBox(fract(shK2), vec2(0.15, 0.18), vec2(0.85, 0.82), 0.1) * step(0.12, shSide);
  vec2 shRv = vec2(shSide * 40.0, shY * 7.0);
  float shRivet = smoothstep(0.32, 0.18, length(vec2(shRv.x - 4.6, (fract(shRv.y) - 0.5)))) * step(abs(abs(shY) - 0.6), 0.5);
  float shH = 0.8 * (shKeys + shKeys2) + 0.7 * shRivet - 0.9 * shFrame - 0.6 * shBand - 0.5 * shScreen;
  // rust: patches where a noise is high, runs of it streaking down from the grooves and the keys; wear: bare
  // metal on the raised edges
  float shN1 = shN(vShellP * 7.0) * 0.55 + shN(vShellP * 19.0) * 0.3 + shN(vShellP * 45.0) * 0.15;
  float shRun = shN(vec3(shA * 90.0, shY * 1.5, 0.0)) * smoothstep(0.35, 0.0, fract(shY * 1.666));
  float shRust = clamp(smoothstep(0.6, 0.76, shN1) * 0.8 + smoothstep(0.6, 0.85, shRun) * 0.6, 0.0, 1.0) * (1.0 - shBand) * (1.0 - shScreen);
  float shWear = clamp(fwidth(shH) * 6.0, 0.0, 1.0) * (0.5 + 0.5 * shN(vShellP * 30.0));
  diffuseColor.rgb *= 0.8 + 0.25 * shN(vShellP * 22.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), max(shFrame * 0.85, max(shBand, shScreen)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.07, 0.065), (shKeys + shKeys2) * 0.6);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.2, 0.08, 0.03), vec3(0.1, 0.045, 0.02), shN(vShellP * 40.0)), shRust * 0.8);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.4, 0.37), shWear * (1.0 - shRust));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.4, 0.12), shCellOn * step(shPl, uP) * 0.35);
  diffuseColor.rgb *= 0.88 + 0.12 * fract(sin(floor(shA * ${PLATES}.0) * 12.9898 + shRow * 78.233) * 43758.5453);`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
  metalnessFactor = mix(metalnessFactor, 0.12, shRust);
  roughnessFactor = mix(roughnessFactor, 0.9, shRust);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
  {
    // the relief as a bump on the shell's normal
    vec3 shDx = dFdx(-vViewPosition), shDy = dFdy(-vViewPosition);
    vec3 shR1 = cross(shDy, normal), shR2 = cross(normal, shDx);
    float shDet = dot(shDx, shR1);
    vec3 shG = sign(shDet) * (dFdx(shH) * shR1 + dFdy(shH) * shR2) * 0.03;
    normal = normalize(abs(shDet) * normal - shG);
  }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
  vec3 shO = vec3(1.0, 0.32, 0.07);
  vec3 shTl = vec3(0.2, 0.95, 0.8);
  float shLit = step(shPl, uP); // each plate's cells fill along it, so it shows from every side
  float shPulse = 0.6 + 0.4 * sin(uT * 2.4);
  totalEmissiveRadiance += (shO * shCellOn * (0.04 + 1.2 * shLit * (0.75 + 0.25 * shPulse)) + shTl * shBars * (0.35 + 0.3 * shPulse) + shO * shFrame * 0.03) * (1.0 - uOpen);`,
        );
    };
    this.mat.customProgramCacheKey = () => 'zshell-plates';
    }

    for (const upper of [false, true])
      for (let i = 0; i < PLATES; i++) {
        const phi = ((i + 0.5) * Math.PI * 2) / PLATES;
        // the plate's middle on the waist (three's sphere: x = -cos phi, z = sin phi), and the tangent there
        const rim = new Vector3(-Math.cos(phi), 0, Math.sin(phi)).multiplyScalar(solidRim?.rim ?? 1);
        const hinge = new Group();
        hinge.position.copy(rim);
        // the plate's geometry starts at phi 0: turned to its place, then set back from the hinge (Meshy's in place)
        const plate = new Mesh(solid ? solid.whole[upper ? 1 : 0][i].geo : cut ? cut.geo[upper ? 1 : 0][i] : HALVES[upper ? 1 : 0], this.mat);
        if (!solidRim) plate.rotation.y = (i * Math.PI * 2) / PLATES;
        plate.userData.noPick = true;
        plate.castShadow = !!unit;
        const g = new Group(), whole = new Group();
        g.add(whole.add(plate));
        const bands: Object3D[] = [];
        if (solid) {
          const rimmed = (o: Object3D, s: Solid) => {
            const edge = new Mesh(s.edge, this.edges[upper ? 1 : 0]);
            edge.userData.noPick = true;
            o.add(edge);
          };
          rimmed(whole, solid.whole[upper ? 1 : 0][i]);
          if (fold) for (const s of solid.bands[upper ? 1 : 0][i]) {
            const o = new Mesh(s.geo, this.mat);
            o.userData.noPick = true;
            o.castShadow = true;
            o.matrixAutoUpdate = false;
            rimmed(o, s);
            bands.push(o);
            g.add(o);
          }
        }
        g.position.copy(rim).negate();
        hinge.add(g);
        this.mesh.add(hinge);
        this.plates.push({ hinge, upper, axis: new Vector3(Math.sin(phi), 0, Math.cos(phi)), rest: rim, whole, bands });
      }
  }

  /** Its plates in the unit's own steel and team paint (the user 23/12: « des textures plus proches de celles utilisées par
   * les unités »), a few cyan cells at its waist lit one after the other as the evolution goes on, out once it opens. */
  private paintSkin(skin: MeshStandardMaterial): MeshStandardMaterial {
    const m = owned(skin.clone());
    Object.assign(m, eggPaint, { roughnessMap: null, metalnessMap: null, emissiveMap: null, side: DoubleSide });
    m.onBeforeCompile = (sh, r) => {
      skin.onBeforeCompile.call(skin, sh, r);
      Object.assign(sh.uniforms, this.uni);
      sh.vertexShader = `varying vec3 vShellP;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vShellP = position;');
      sh.fragmentShader = `uniform float uP; uniform float uT; uniform float uOpen; varying vec3 vShellP;\n${sh.fragmentShader}`.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
  vec3 shC = texture2D(map, vMapUv).rgb;
  float shCell = smoothstep(0.3, 0.5, shC.g) * step(shC.r, 0.4 * shC.g);
  float shLit = step(fract((atan(vShellP.z, vShellP.x) / 6.28318 + 0.5) * ${PLATES}.0), uP) * (1.0 - uOpen);
  diffuseColor.rgb *= 1.0 - 0.9 * shCell * (1.0 - shLit);
  totalEmissiveRadiance += vec3(0.05, 0.85, 1.0) * shCell * shLit * (0.8 + 0.25 * sin(uT * 2.4));`,
      );
    };
    m.customProgramCacheKey = () => `zshell-${skin.customProgramCacheKey()}`;
    return m;
  }

  /** A plate's rim: bare dark metal; with `lamps`, a few cyan lights along it, blinking by turns as on a road works
   * truck (the user 23/12: « des leds cyan clignotantes comme les camions de travaux pour signaler "manoeuvre en cours",
   * qui de fait disparaîtraient dès l'oeuf fermé »): out once it is shut (uLed). */
  private rimSkin(lamps: boolean): MeshStandardMaterial {
    const m = owned(new MeshStandardMaterial({ color: 0x24211e, metalness: 0.6, roughness: 0.55, side: DoubleSide }));
    if (!lamps) return m;
    m.defines = { USE_UV: '' };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uni);
      sh.fragmentShader = `uniform float uT; uniform float uLed;\n${sh.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  vec2 ledQ = vec2((fract(vUv.x) - 0.5) / 0.1, (vUv.y - 0.5) / 0.34);
  float led = smoothstep(1.0, 0.8, max(abs(ledQ.x), abs(ledQ.y)));
  // one lamp in two swelling and fading in 2 s, the others in turn (the user 23/12: « clignotement lent »)
  float ledOn = 0.5 + 0.5 * sin(3.14159 * (uT + mod(floor(vUv.x), 2.0)));
  ledOn *= ledOn;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.01, 0.05, 0.06), led);
  totalEmissiveRadiance += vec3(0.05, 0.85, 1.0) * led * uLed * (0.15 + 1.9 * ledOn);`);
    };
    m.customProgramCacheKey = () => 'zshell-lamps';
    return m;
  }

  /** Whether a folding walker's egg is to open, `left` s before its evolution ends: shut long enough to, or done already. */
  opens(left: number): boolean {
    return this.folds && !this.back && (left <= 0 || (this.clock >= SHUT && left <= UNFOLD / this.hurry));
  }

  /**
   * The egg opens on the unit it made (the user 23/12: « une animation similaire à celle de la fermeture, où l'œuf se
   * rétracte dans le noyau de la nouvelle unité qui se déploie »): `fold` is that unit's own, a tier up, folded in it; the
   * fold runs back, its plates parting, then drawn into its hull as this one spreads and its legs and gun come out.
   */
  unfold(fold: () => ZFold | undefined, left: number): void {
    this.fold?.dispose();
    this.machine.scale.copy(this.curl!.scale);
    this.fold = fold();
    const at = 1 - Math.min(this.clock / SHUT, 1);
    this.back = { at, pace: (1 - at) / (left > 0 ? left : UNFOLD) };
  }

  /** How much of its contact shadow a folding walker's foot has now, by its leg's pair (0..1): none while its legs are in. */
  footing(pair: number): number {
    return this.folds ? footing(this.folded, pair) : 1;
  }

  /** One frame at evolution progress p (0..1), or done (it opens), `left` s before it is; false once open again. */
  step(p: number, done: boolean, dt: number, left = 0): boolean {
    this.age += dt;
    this.clock += dt * this.hurry;
    this.uni.uT.value = this.age;
    if (this.back) return this.stepBack(dt, done ? undefined : left);
    if (this.folds) {
      this.uni.uP.value = p;
      this.uni.uOpen.value = 0;
      if (this.clock >= SHUT) {
        this.fold?.dispose();
        this.fold = undefined;
      }
      this.poseFold(1 - Math.min(this.clock / SHUT, 1));
      return true;
    }
    if (done) this.gone = (this.gone ?? 0) + dt;
    this.uni.uP.value = done ? 1 : p;
    this.uni.uOpen.value = MathUtils.smoothstep(this.gone ?? 0, 0.3, 0.9);
    const k = (t: number, [a, b]: number[]) => MathUtils.smootherstep(t, a, b);
    const g = this.gone;
    const age = this.age;
    const low = g === undefined ? k(age, LOW) : Math.min(k(age, LOW), 1 - k(g, UNLOW));
    const high = g === undefined ? k(age, HIGH) : Math.min(k(age, HIGH), 1 - k(g, UNHIGH));
    this.pose(low, high);
    return g === undefined || g < UNLOW[1];
  }

  /** The egg opening, one frame: the fold's clock back, held to the evolution's own. */
  private stepBack(dt: number, left?: number): boolean {
    const b = this.back!;
    b.at += dt * b.pace;
    if (left !== undefined) b.at = MathUtils.clamp(b.at, 1 - (left + 0.1) * b.pace, 1 - (left - 0.1) * b.pace);
    const c = Math.min(1, b.at);
    this.uni.uP.value = 1;
    this.uni.uOpen.value = MathUtils.smoothstep(c, 0, TOP[1]);
    this.poseFold(c);
    return b.at < 1;
  }

  /** A walker and its egg, `c` from shut on it (0) to the unit out (1). */
  private poseFold(c: number): void {
    const { machine, curl, mesh } = this;
    const k = (x: number, [a, b]: number[]) => MathUtils.smootherstep(x, a, b);
    const r = mesh.scale.y;
    this.folded = foldAt(c);
    // not drawn within its shut egg
    machine.visible = c > 0;
    this.uni.uLed.value = MathUtils.smoothstep(c, 0, 0.03) * (1 - MathUtils.smoothstep(c, BOWL[1], INTO[1][1]));
    this.top = MathUtils.lerp(2.56 * r, curl!.top, k(c, [BOWL[0], 1]));
    const bowl = k(c, BOWL);
    let hull: ReturnType<ZFold['hull']> | undefined;
    if (this.fold) {
      machine.scale.copy(curl!.scale);
      // small enough for its corners to clear the shell at its waist
      this.fold.step(this.folded, Math.min(1, (0.7 * r) / (this.fold.half * machine.scale.x)), 1.28 * r);
      hull = this.fold.hull();
    }
    // the rim left of the bowl comes down with the hull, half way up its flanks
    const belt = 1.28 * Math.sin(CUTS[0][1]);
    mesh.position.y = MathUtils.lerp(1.28 * r, (hull?.mid ?? 1.28 * r) + (belt / 2) * r, bowl);
    this.plates.forEach((pl, n) => {
      const i = n % PLATES;
      const into = k(c, INTO[i % 2]);
      pl.hinge.visible = into < 1 && (c < 1 || !hull);
      if (!pl.hinge.visible) return;
      pl.hinge.position.copy(pl.rest);
      if (hull && into) pl.hinge.position.multiplyScalar(MathUtils.lerp(1, this.berth(pl.rest, hull.wide / r, hull.long / r), into));
      const slid = (pl.upper ? BANDS : BANDS - 1) * (pl.upper ? k(c, [TOP[0] + 0.004 * ((i * 3) % PLATES), TOP[1]]) : bowl);
      pl.hinge.quaternion.setFromAxisAngle(pl.axis, pl.upper ? PARTED * k(c, PART) * (1 - MathUtils.smoothstep(slid, 1.5, 3)) : 0);
      pl.whole.visible = !slid;
      pl.bands.forEach((o, b) => this.slide(o, pl, b, slid));
    });
  }

  /** How far out a piece of the rim ends up, its two ends within a hull so wide and long (all in egg radii). */
  private berth(rest: Vector3, wide: number, long: number): number {
    const l = Math.hypot(rest.x, rest.z), [x, z] = [Math.abs(rest.x) / l, Math.abs(rest.z) / l];
    return MathUtils.clamp(Math.min((wide - z * l * HALF) / x, (long - x * l * HALF) / z) / l + SAG - 0.04, 0.05, 0.6);
  }

  /** The b-th segment of a plate from its waist, slid along the egg behind the next one, the point's first, `slid` segments on. */
  private slide(o: Object3D, pl: Plate, b: number, slid: number): void {
    o.visible = slid > 0;
    if (!slid) return;
    // by turns, all those beyond it along: a lower one till its point's end is behind the next one's, an upper one till
    // its foot is, the narrower the deeper
    const cuts = CUTS[pl.upper ? 1 : 0];
    let turn = 0;
    for (let j = b; j >= (pl.upper ? 0 : 1); j--) turn += (pl.upper && j ? cuts[j] - cuts[j - 1] : cuts[j + 1] - cuts[j] + OVER) * MathUtils.clamp(slid - (BANDS - 1 - j), 0, 1);
    if (!pl.upper) turn = -turn;
    const size = 1 - (!pl.upper && !b ? 0 : NEST[0] + NEST[1] * (pl.upper ? b : b - 1)) * MathUtils.clamp(slid - (BANDS - 1 - b), 0, 1);
    // round the egg's middle, along its own curve: an ellipse, 1.28 by its waist
    const w = Math.hypot(pl.rest.x, pl.rest.z);
    o.matrix.makeScale(w * size, 1.28 * size, w * size).multiply(_turn.makeRotationAxis(pl.axis, turn)).multiply(_round.makeScale(1 / w, 1 / 1.28, 1 / w));
    o.matrixWorldNeedsUpdate = true;
  }

  /** A unit that shrinks into its egg, its lower and upper plates so far shut. */
  private pose(low: number, high: number): void {
    const g = this.gone;
    const k = (t: number, [a, b]: number[]) => MathUtils.smootherstep(t, a, b);
    // the legs draw into the body as the bowl forms from them
    const leg = 1 - MathUtils.smoothstep(low, 0, 0.75);
    for (const [o, s] of this.legs) o.scale.copy(s).multiplyScalar(Math.max(leg, 0.001));
    const c = this.curl;
    // not drawn within its shut egg, whose point its claws came through
    if (c) this.machine.visible = low < 1 || high < 1;
    if (c) {
      const tuck = g === undefined ? k(this.age, TUCK) : Math.min(k(this.age, TUCK), 1 - k(g, UNTUCK));
      const size = MathUtils.lerp(1, c.k, tuck);
      this.machine.scale.copy(c.scale).multiplyScalar(size);
      const r = this.mesh.scale.y;
      // in the air, round its middle, bobbing with it
      if (!Number.isNaN(c.mid)) this.mesh.position.y = this.machine.position.y + c.mid * size;
      this.top = MathUtils.lerp(c.top, this.mesh.position.y + 1.28 * r, tuck);
    }
    const q = new Quaternion();
    for (const pl of this.plates) {
      const f = pl.upper ? high : low;
      pl.hinge.visible = f > 0.01;
      pl.hinge.quaternion.copy(q.setFromAxisAngle(pl.axis, OPEN[pl.upper ? 1 : 0] * (1 - f)));
      pl.hinge.scale.setScalar(0.25 + 0.75 * f);
    }
  }

  /**
   * Driven from outside instead (render/zmorph.ts, a building's evolution): `rise(i)` how far up out of the ground the
   * i-th column of plates (its lower and upper plate, 0..7 round the egg) stands (0 under it, 1 in place), `close` how
   * far the plates are shut from barely splayed, `p` its LCD band's progress, `centre` how high its waist stands (of its
   * size; 1.28 sits it on the ground). The egg itself stays put: each plate comes up on its own.
   */
  drive(rise: (i: number) => number, close: number, p: number, dt: number, centre = 1.28): void {
    this.age += dt;
    this.uni.uT.value = this.age;
    this.uni.uP.value = p;
    const r = this.mesh.scale.y;
    this.mesh.position.y = centre * r;
    const q = new Quaternion();
    this.plates.forEach((pl, n) => {
      const f = rise(n % PLATES);
      pl.hinge.visible = f > 0.001;
      pl.hinge.position.y = -(centre + 1.32) * (1 - f);
      // splayed only a little, so it keeps close to the building
      pl.hinge.quaternion.copy(q.setFromAxisAngle(pl.axis, (pl.upper ? 0.28 : 0) * (1 - close)));
    });
  }

  /** Where the i-th column of plates (0..7) comes out of the ground, in the root's frame: just in from its waist (the egg's bowl is sunk). */
  foot(i: number, out: Vector3): Vector3 {
    const h = this.plates[i].hinge.position;
    return out.set(h.x * this.mesh.scale.x * 0.95, 0, h.z * this.mesh.scale.z * 0.95).add(this.mesh.position).setY(0);
  }

  dispose(): void {
    this.fold?.dispose();
    for (const [o, s] of this.legs) o.scale.copy(s);
    if (this.curl) {
      this.machine.visible = true;
      this.machine.scale.copy(this.curl.scale);
      this.curl.hit.removeFromParent();
      this.curl.hit.geometry.dispose();
    }
    this.mesh.removeFromParent();
    this.mat.dispose();
    for (const m of this.edges) m.dispose();
  }
}
