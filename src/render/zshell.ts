import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, MathUtils, Matrix4, Mesh, MeshStandardMaterial, type Object3D, Quaternion, SphereGeometry, Vector3 } from 'three';
import { eggMap, eggShape, owned } from './models';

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
/** A box met by clicks and never drawn. */
const UNSEEN = new MeshStandardMaterial({ visible: false });

type Plate = { hinge: Object3D; upper: boolean; axis: Vector3 };

export class ZShell {
  readonly mesh = new Group();
  private readonly mat: MeshStandardMaterial;
  private readonly uni = { uP: { value: 0 }, uT: { value: 0 }, uOpen: { value: 0 } };
  private readonly plates: Plate[] = [];
  private readonly legs: [Object3D, Vector3][] = [];
  private age = 0;
  /** Time since the evolution ended (s), while the shell opens; undefined before. */
  private gone?: number;
  /** A unit curled up in its egg: how small, its own scale, its middle over its own origin, its top before; the box that keeps its clicks. */
  private readonly curl?: { k: number; scale: Vector3; mid: number; top: number; hit: Mesh };
  /** The top of the unit, or of its egg once shut, over the view's root: where its bars go. */
  top = 0;

  /** `machine`: the socle's model, `root`: what the shell is added to (the unit's view root); `unit`: it curls up in a
   * small egg, on the ground or where it flies (none: a building's, zmorph.ts). */
  constructor(private readonly machine: Object3D, minR: number, root: Object3D, unit?: keyof typeof CURL) {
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

    const cut = cutMeshy();
    if (cut) {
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
        const rim = new Vector3(-Math.cos(phi), 0, Math.sin(phi)).multiplyScalar(cut?.rim ?? 1);
        const hinge = new Group();
        hinge.position.copy(rim);
        // the plate's geometry starts at phi 0: turned to its place, then set back from the hinge (Meshy's in place)
        const plate = new Mesh(cut ? cut.geo[upper ? 1 : 0][i] : HALVES[upper ? 1 : 0], this.mat);
        if (!cut) plate.rotation.y = (i * Math.PI * 2) / PLATES;
        plate.userData.noPick = true;
        plate.castShadow = !!unit;
        const g = new Group();
        g.add(plate);
        g.position.copy(rim).negate();
        hinge.add(g);
        this.mesh.add(hinge);
        this.plates.push({ hinge, upper, axis: new Vector3(Math.sin(phi), 0, Math.cos(phi)) });
      }
  }

  /** One frame at evolution progress p (0..1), or done (it opens); false once open again. */
  step(p: number, done: boolean, dt: number): boolean {
    this.age += dt;
    this.uni.uT.value = this.age;
    if (done) this.gone = (this.gone ?? 0) + dt;
    this.uni.uP.value = done ? 1 : p;
    this.uni.uOpen.value = MathUtils.smoothstep(this.gone ?? 0, 0.3, 0.9);
    const k = (t: number, [a, b]: number[]) => MathUtils.smootherstep(t, a, b);
    const g = this.gone;
    const low = g === undefined ? k(this.age, LOW) : Math.min(k(this.age, LOW), 1 - k(g, UNLOW));
    const high = g === undefined ? k(this.age, HIGH) : Math.min(k(this.age, HIGH), 1 - k(g, UNHIGH));
    // the legs draw into the body as the bowl forms from them
    const leg = 1 - MathUtils.smoothstep(low, 0, 0.75);
    for (const [o, s] of this.legs) o.scale.copy(s).multiplyScalar(Math.max(leg, 0.001));
    const c = this.curl;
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
    return g === undefined || g < UNLOW[1];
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
    for (const [o, s] of this.legs) o.scale.copy(s);
    if (this.curl) {
      this.machine.scale.copy(this.curl.scale);
      this.curl.hit.removeFromParent();
      this.curl.hit.geometry.dispose();
    }
    this.mesh.removeFromParent();
    this.mat.dispose();
  }
}
