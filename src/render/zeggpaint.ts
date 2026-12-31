import { BufferAttribute, BufferGeometry, Color, DoubleSide, type Material, MathUtils, Mesh, type MeshStandardMaterial, type Object3D, RepeatWrapping, type Texture, type Vector3 } from 'three';
import { loadPicture } from './gltf';
import { owned } from './models';

/** Plates round the egg (zshell.ts), above its waist and below. */
const PLATES = 8;

/**
 * The units' egg paint on a building's egg (the user 23/12: « Pour l'oeuf, intègre les textures trouvées pour l'oeuf des
 * socles »: « Option C », sources-3d/z-oeuf-540), its panels larger and more of them, drawn clean (the user 23/12: « les textures de l'oeuf me semblent pas nettes, un peu gondolées »).
 * The shell of models/zoeuf-meshy.glb keeps in its relief the drawing it was made with, which bent any other laid on it;
 * so these plates are plain surfaces on its measured curve, and their paints (sources-3d/podsup-texture-481/oeuf) are
 * drawn at the shape each panel has there: a quarter of the egg an image, from its point down to FOOT; `-dos`, a
 * plate's inside, then its rim in the last fifth.
 */
const EGG: Record<string, string> = { supreme: 'ic', podsup: 'pod', grandnid: 'ic', grandetaniere: 'ic', armementplus: 'ic', centrek: 'ic' };
/** The foot of the images, from the egg's middle: what is lower is sunk in the ground. */
const FOOT = MathUtils.degToRad(-25);
/**
 * How thick a building's egg's plates are, of its radius, as the units' (the user 23/12: « Il faut donner de l'épaisseur
 * à ces pans supérieurs, comme pour les socles. Mais pas de LED »). The lower
 * ones, then the upper: as much as leaves the building clear of their inside (the Suprême's pipes at 0.945 of the shell
 * by its foot, its orb at 0.917 under its point, the Pod's arm at 0.899).
 */
const THICK: Record<string, readonly [number, number]> = { supreme: [0.05, 0.08], podsup: [0.1, 0.1], grandnid: [0.05, 0.08], grandetaniere: [0.05, 0.08], armementplus: [0.05, 0.08], centrek: [0.05, 0.08] };
/** How far out the building may show in its shut egg, of its shell: to the middle of its thinner plates. */
export const eggHold = (kind: string) => 1 - Math.min(...THICK[kind]) / 2;
/** How far the shell of models/zoeuf-meshy.glb stands from its middle, from its foot to its top by even angles, its
 * relief smoothed out (measured on it, the middle of forty rays at each), without the disc at its top. */
const SHELL = [1.28, 1.284, 1.26, 1.212, 1.154, 1.097, 1.047, 0.997, 0.96, 0.924, 0.899, 0.875, 0.86, 0.848, 0.84, 0.838, 0.839, 0.844, 0.849, 0.871, 0.865, 0.88, 0.895, 0.918, 0.943, 0.975, 1.013, 1.057, 1.101, 1.151, 1.196, 1.232, 1.24];
/** That disc: from what angle, how much higher. */
const HUB = MathUtils.degToRad(87.2), HUB_UP = 0.045;
/** That curve, its unevenness eased (as peindre.py does). */
export const CURVE = SHELL.map((r, i) => (i && i < SHELL.length - 1 ? (SHELL[i - 1] + 2 * r + SHELL[i + 1]) / 4 : r));
const reach = (angle: number) => {
  const x = MathUtils.clamp(angle / Math.PI + 0.5, 0, 1) * (CURVE.length - 1), i = Math.min(CURVE.length - 2, Math.floor(x));
  return MathUtils.lerp(CURVE[i], CURVE[i + 1], x - i);
};
/** On the joint before plate `i` (0..7 round the egg), `angle` up from its waist: where, in the egg's frame. */
export const eggSeam = (i: number, angle: number, to: Vector3) => {
  const w = (i * Math.PI * 2) / PLATES, wide = Math.cos(angle) * reach(angle);
  return to.set(-Math.cos(w) * wide, Math.sin(angle) * reach(angle), Math.sin(w) * wide);
};
/** Plate `i` (0..7 round the egg, its upper half or its lower), `thick` inwards: its outside, and its back (inside and rim all round). */
export function eggPlate(i: number, upper: boolean, thick: number): { out: BufferGeometry; back: BufferGeometry } {
  // a row for each step of CURVE and one between
  const ROWS = 32, COLS = 10, k = 1 - thick;
  const angle = (row: number) => ((upper ? row : row - ROWS) / ROWS) * (Math.PI / 2);
  // the disc's foot, its edge and its middle, past the curve's own rows
  const last = upper ? ROWS + 2 : ROWS;
  const rise = (row: number) => (upper && row >= ROWS ? (row === last ? Math.PI / 2 : HUB) : angle(row));
  const turn = (col: number) => ((i + col / COLS) * Math.PI * 2) / PLATES;
  const up = (t: number) => (Math.PI / 2 - t) / (Math.PI / 2 - FOOT); // the images' top is their first line
  const make = () => ({ p: [] as number[], n: [] as number[], uv: [] as number[], ix: [] as number[] });
  type Part = ReturnType<typeof make>;
  const grid = (to: Part, rows: number, cols: number, corner: (row: number, col: number) => void, flip = false) => {
    const from = to.p.length / 3;
    for (let row = 0; row <= rows; row++) for (let col = 0; col <= cols; col++) corner(row, col);
    for (let row = 0; row < rows; row++)
      for (let col = 0; col < cols; col++) {
        const a = from + row * (cols + 1) + col, b = a + 1, c = a + cols + 1, d = c + 1;
        to.ix.push(...(flip ? [a, d, b, a, c, d] : [a, b, d, a, d, c]));
      }
  };
  const place = (to: Part, t: number, w: number, far: number) => {
    const wide = Math.cos(t) * reach(t) * far;
    to.p.push(-Math.cos(w) * wide, Math.sin(t) * reach(t) * far, Math.sin(w) * wide);
  };
  /** The way the curve faces there. */
  const face = (to: Part, t: number, w: number, out: 1 | -1) => {
    const at = (h: number) => [Math.cos(h) * reach(h), Math.sin(h) * reach(h)];
    const [w0, y0] = at(t - 0.06), [w1, y1] = at(t + 0.06), l = Math.hypot(w1 - w0, y1 - y0) * out;
    to.n.push((-Math.cos(w) * (y1 - y0)) / l, -(w1 - w0) / l, (Math.sin(w) * (y1 - y0)) / l);
  };
  const out = make(), back = make();
  /** How far out a row of its outside is, of the curve: the disc's stand higher. */
  const far = (row: number) => (row > ROWS ? 1 + HUB_UP / reach(Math.PI / 2) : 1);
  grid(out, ROWS, COLS, (row, col) => {
    const t = rise(row), w = turn(col);
    place(out, t, w, 1);
    face(out, t, w, 1);
    out.uv.push(w / (Math.PI / 2), up(t));
  });
  // the disc: its side, its top
  if (upper) for (const from of [ROWS, ROWS + 1]) grid(out, 1, COLS, (step, col) => {
    const row = from + step, w = turn(col);
    place(out, rise(row), w, far(row));
    out.n.push(...(from === ROWS ? [-Math.cos(w), 0, Math.sin(w)] : [0, 1, 0]));
    out.uv.push(w / (Math.PI / 2), up(Math.max(rise(row), HUB + 0.003)));
  });
  grid(back, last, COLS, (row, col) => {
    const t = rise(row), w = turn(col);
    place(back, t, w, k);
    face(back, t, w, -1);
    back.uv.push((col / COLS) * 0.8, up(t));
  }, true);
  // its rim: the strip's outer edge first, a hair in from the inside's part of the image
  const rim = (deep: number) => 0.803 + 0.194 * deep;
  for (const col of [0, COLS]) {
    const w = turn(col), s = col ? 1 : -1;
    grid(back, last, 1, (row, deep) => {
      place(back, rise(row), w, deep ? k : far(row));
      back.n.push(Math.sin(w) * s, 0, Math.cos(w) * s);
      back.uv.push(rim(deep), up(rise(row)));
    }, !col);
  }
  grid(back, 1, COLS, (deep, col) => {
    place(back, 0, turn(col), deep ? k : 1);
    back.n.push(0, upper ? -1 : 1, 0);
    back.uv.push(rim(deep), 0.4 + (0.33 * col) / COLS);
  }, upper);
  const geo = ({ p, n, uv, ix }: Part) => new BufferGeometry().setIndex(ix)
    .setAttribute('position', new BufferAttribute(new Float32Array(p), 3)).setAttribute('normal', new BufferAttribute(new Float32Array(n), 3))
    .setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  return { out: geo(out), back: geo(back) };
}
/** Each building's sixteen, the lower eight then the upper; its images: made once, kept. */
const cuts = new Map<string, ReturnType<typeof eggPlate>[]>();
const pictures = new Map<string, Texture>();
function picture(name: string, colour: boolean): Texture {
  let t = pictures.get(name);
  if (t) return t;
  pictures.set(name, (t = loadPicture(`${import.meta.env.BASE_URL}textures/${name}.webp`, colour)));
  t.wrapS = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
const paints = (name: string) => ({ map: picture(name, true), normalMap: picture(`${name}-n`, false) });

/**
 * Paints a building's egg (its plates in `egg`, the lower eight then the upper eight, zshell.ts) in the units' egg paint
 * and in the steel and team colour of the building `body`; `lit` its waist's cells alight so far (0..1), one plate's after
 * another's, none on the plates' rims nor inside; `warm` holds what is drawn unseen ahead of time. The materials are the caller's to free.
 */
export function paintEgg(egg: Object3D, body: Object3D, kind: string, lit: { value: number }, warm: Object3D): MeshStandardMaterial[] {
  let skin: MeshStandardMaterial | undefined;
  body.traverse((o) => void (skin ??= o instanceof Mesh && !Array.isArray(o.material) && (o.material as Material).userData.teamColor ? (o.material as MeshStandardMaterial) : undefined));
  const from = skin!;
  const m = owned(from.clone());
  const name = `z-oeuf-${EGG[kind]}`; // (the glow and the vertex colours of its building left out: the Intelligence centrale's made it white, then black)
  Object.assign(m, paints(name), { roughnessMap: null, metalnessMap: null, emissive: new Color(0), emissiveMap: null, vertexColors: false, side: DoubleSide });
  m.onBeforeCompile = (sh, r) => {
    from.onBeforeCompile.call(from, sh, r);
    sh.uniforms.uEggLit = lit;
    sh.fragmentShader = `uniform float uEggLit;\n${sh.fragmentShader}`.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
  // the cells, cyan in the paint: dark till their turn comes, plate after plate (as zshell.ts paintSkin)
  vec3 eggC = texture2D(map, vMapUv).rgb;
  float eggCell = smoothstep(0.3, 0.5, eggC.g) * step(eggC.r, 0.4 * eggC.g);
  float eggOn = step(fract(vMapUv.x * 2.0), uEggLit);
  diffuseColor.rgb *= 1.0 - 0.9 * eggCell * (1.0 - eggOn);
  totalEmissiveRadiance += vec3(0.05, 0.85, 1.0) * eggCell * eggOn;`,
    );
  };
  m.customProgramCacheKey = () => `zegg-${from.customProgramCacheKey()}`;
  const plates: Mesh[] = [];
  egg.traverse((o) => void (o instanceof Mesh && plates.push(o)));
  const back = owned(from.clone());
  Object.assign(back, paints(`${name}-dos`), { roughnessMap: null, metalnessMap: null, emissive: new Color(0), emissiveMap: null, vertexColors: false });
  back.onBeforeCompile = from.onBeforeCompile;
  back.customProgramCacheKey = from.customProgramCacheKey;
  if (!cuts.has(kind)) cuts.set(kind, []);
  const cut = cuts.get(kind)!;
  const dress = (o: Mesh, n: number) => {
    const { out, back: inside } = (cut[n] ??= eggPlate(n % PLATES, n >= PLATES, THICK[kind][n < PLATES ? 0 : 1])), behind = new Mesh(inside, back);
    behind.userData.noPick = true;
    Object.assign(o, { geometry: out, material: m, visible: true });
    o.add(behind);
  };
  // one a frame, the sixteen at once held the game 10 ms: the egg only comes up later
  plates.forEach((o) => (o.visible = false));
  void (async () => {
    for (const [n, o] of plates.entries()) {
      if (!cut[n]) await new Promise(requestAnimationFrame);
      dress(o, n);
    }
  })();
  // its paints compiled and loaded now, not as the first plate comes up
  const first = new Mesh();
  dress(first, 0);
  first.traverse((o) => void (o.frustumCulled = false));
  warm.add(first);
  return [m, back];
}
