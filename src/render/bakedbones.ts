import { type Bone, BufferAttribute, type BufferGeometry, DataTexture, FloatType, Group, Matrix4, Mesh, type Object3D, RGBAFormat, Skeleton, SkinnedMesh, Sphere } from 'three';

/**
 * The Branche d'Yggdrasill's movements (589), made in Blender on its full model and approved there: here the same model,
 * lighter, on bones whose matrices were worked out from them (sources-3d/branche-d-2812/jeu/squelette.py), picture by
 * picture, and played as they are. At rest its shape is the planted tree; `branche-clips.bin` holds, for each movement,
 * each bone's turn and place. The Yggdrasill protecteur of 589 likewise (sources-3d/protecteur-a-3012/jeu), its own file.
 */
export type Clip = 'marche' | 'deracinement' | 'enracinement' | 'claque' | 'construction' | 'tir';
export type Tree = 'branche' | 'protecteur';
interface Head {
  os: number;
  /** ground covered in one cycle of its walk, tiles */
  cycle: number;
  clips: { nom: Clip; images: number; t: number[] }[];
  /** where each root goes into the ground, its way there, and when it comes out or goes in (s in its clip) */
  trous: [number, number, number][];
  sens: [number, number, number][];
  sort: number[];
  plonge?: number[];
  /** taking root: where each root goes into the ground (x, z), picture by picture */
  entree?: [number, number][][];
  /** how high each bone counts as the trunk twists (`aim`): a creeper as high as what it hangs from, or it came off the arm */
  haut?: number[];
  /** where its creepers' points stand at rest: they come out last as it grows (branchslap.ts) */
  tard?: [number, number, number][];
  /** the Protecteur's volley: when its thorns leave (s in `tir`) */
  coup?: number;
  /** of the Branche's earth, what each of its roots throws (rootdive.ts) */
  terre?: number;
}
export interface Baked extends Head {
  centre: Float32Array;
  data: Int16Array;
  at: Partial<Record<Clip, { first: number; t: number[] }>>;
}
/** The Branche's movements, once loaded with the model. */
export let BAKED: Baked | undefined;
/** Each tree's. */
export const BAKEDS: Partial<Record<Tree, Baked>> = {};

export function readBaked(buffer: ArrayBuffer): Baked {
  const n = new Uint32Array(buffer, 0, 1)[0];
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n))) as Head;
  const at: Baked['at'] = {};
  let first = 0;
  for (const c of head.clips) (at[c.nom] = { first, t: c.t }), (first += c.images);
  return { ...head, at, centre: new Float32Array(buffer, 4 + n, head.os * 3), data: new Int16Array(buffer, 4 + n + head.os * 12, first * head.os * 12) };
}

export async function loadBaked(tree: Tree = 'branche'): Promise<void> {
  if (BAKEDS[tree]) return;
  const res = await fetch(`${import.meta.env.BASE_URL}models/${tree}-clips.bin`);
  if (!res.ok) throw new Error(`${tree}-clips.bin: ${res.status}`);
  BAKEDS[tree] = readBaked(await res.arrayBuffer());
  if (tree === 'branche') BAKED = BAKEDS[tree];
}

/** One movement at `t` (s; the walk: its phase, 0 to 1, going round), counting for `w`. */
export type Layer = [clip: Clip, t: number, w: number];
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The way it comes to a halt or sets off (s), and the walk's phase it sets off on: every root down then, or barely up. */
const SET_OFF = 0.35;
const FIRST_STEP = 0.0806;

/** A tree's bones: no objects in the scene, only their matrices in the picture three's skinning reads, sent once a frame. */
export class BakedBones extends Skeleton {
  readonly m: Float32Array;
  private readonly sum: Float32Array;
  /** its walk: where it was, its phase, how far into it (0 standing) */
  private x = NaN;
  private z = NaN;
  private phase = FIRST_STEP;
  private go = 0;
  constructor(readonly baked: Baked) {
    super([], []);
    const side = Math.ceil(Math.sqrt(baked.os * 4) / 4) * 4;
    this.m = new Float32Array(side * side * 4);
    this.sum = new Float32Array(12);
    this.boneMatrices = this.m;
    this.boneTexture = new DataTexture(this.m, side, side, RGBAFormat, FloatType);
    // for whoever asks where a point of the tree is (a click, its bounds): the same matrices, read as bones
    const still = new Matrix4();
    for (let i = 0; i < baked.os; i++) {
      const matrixWorld = new Matrix4();
      matrixWorld.elements = this.m.subarray(i * 16, i * 16 + 16) as never;
      this.bones.push({ matrixWorld } as Bone);
      this.boneInverses.push(still);
    }
    this.stand();
  }
  override update(): void {}
  /** Standing on its roots, out of the ground: where the walk and both movements of its roots meet. */
  stand(): void {
    const c = this.baked.at.deracinement!;
    this.play([['deracinement', c.t[c.t.length - 1], 1]]);
  }
  /** `aim`: its trunk twisted that much more (rad), from its foot up, on its still roots; `whole`: the tree turned with its roots;
   * `about`: the movement itself turned that much about the trunk, the tree at rest where it stands (the Protecteur's volley,
   * made on a foe in front: thrown at one elsewhere, no root moved). */
  play(layers: Layer[], aim = 0, whole = 0, about = 0): void {
    const { data, centre, os, at, haut } = this.baked, { m, sum } = this;
    const reads: [number, number][] = [];
    for (const [clip, t, w] of layers) {
      const c = at[clip];
      if (!c || w <= 0) continue;
      const n = c.t.length;
      let a: number, b: number, f: number;
      if (clip === 'marche') {
        const k = (t - Math.floor(t)) * n;
        a = Math.floor(k) % n, b = (a + 1) % n, f = k - Math.floor(k);
      } else {
        b = 1;
        while (b < n - 1 && c.t[b] < t) b++;
        a = b - 1;
        f = Math.min(1, Math.max(0, (t - c.t[a]) / (c.t[b] - c.t[a])));
      }
      reads.push([(c.first + a) * os * 12, w * (1 - f)], [(c.first + b) * os * 12, w * f]);
    }
    for (let i = 0; i < os; i++) {
      sum.fill(0);
      for (const [from, w] of reads) for (let k = 0, o = from + i * 12; k < 12; k++) sum[k] += (data[o + k] * w) / (k < 9 ? 8192 : 4096);
      const x = centre[i * 3], y = centre[i * 3 + 1], z = centre[i * 3 + 2], o = i * 16;
      if (aim || whole) {
        const turn = aim * smooth(0.35, 1.35, haut?.[i] ?? y) + whole, c = Math.cos(turn), s = Math.sin(turn);
        for (let k = 0; k < 12; k += 3) {
          const u = sum[k], v = sum[k + 2];
          sum[k] = u * c + v * s, sum[k + 2] = v * c - u * s;
        }
      }
      for (let k = 0; k < 3; k++) (m[o + k * 4] = sum[k * 3]), (m[o + k * 4 + 1] = sum[k * 3 + 1]), (m[o + k * 4 + 2] = sum[k * 3 + 2]);
      for (let k = 0; k < 3; k++) m[o + 12 + k] = sum[9 + k] - sum[k] * x - sum[3 + k] * y - sum[6 + k] * z;
      m[o + 15] = 1;
      if (about) turnAbout(m, o, Math.cos(about), Math.sin(about));
    }
    this.boneTexture!.needsUpdate = true;
  }
  /** Each frame on its roots, at x, z in the world: its steps as long as the ground it covers. */
  walk(x: number, z: number, dt: number, moving: boolean, scale = 1): void {
    const d = Number.isNaN(this.x) ? 0 : Math.hypot(x - this.x, z - this.z);
    this.x = x, this.z = z;
    if (!moving && !this.go) return;
    if (!this.go) this.phase = FIRST_STEP;
    this.go = Math.min(1, Math.max(0, this.go + ((moving ? 1 : -1) * dt) / SET_OFF));
    if (d < 1) this.phase += d / (this.baked.cycle * scale);
    const c = this.baked.at.deracinement!, w = smooth(0, 1, this.go);
    this.play([['marche', this.phase, w], ['deracinement', c.t[c.t.length - 1], 1 - w]]);
  }
}

/** The matrix at `o` (column-major, as three's), M, made R M R⁻¹: R a turn about the vertical, of cosine `c` and sine `s`. */
export function turnAbout(m: Float32Array, o: number, c: number, s: number): void {
  for (let r = 0; r < 3; r++) {
    // M R⁻¹: its columns x and z
    const u = m[o + r], v = m[o + 8 + r];
    m[o + r] = u * c + v * s, m[o + 8 + r] = v * c - u * s;
  }
  for (let k = 0; k < 16; k += 4) {
    // R (M R⁻¹): its rows x and z
    const u = m[o + k], v = m[o + k + 2];
    m[o + k] = u * c + v * s, m[o + k + 2] = v * c - u * s;
  }
}

/** The walking tree's template out of its planted shape: its meshes skinned, their bounds as wide as its movements. */
export function bakedTemplate(scene: Group, tree: Tree = 'branche'): void {
  const bones = new BakedBones(BAKEDS[tree]!);
  const meshes: Mesh[] = [];
  scene.traverse((o) => o instanceof Mesh && o.geometry.getAttribute('skinIndex') && meshes.push(o));
  for (const o of meshes) {
    const geometry = o.geometry as BufferGeometry;
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    const s = new SkinnedMesh(geometry, o.material);
    s.name = o.name;
    s.bind(bones, new Matrix4());
    s.bindMode = 'detached';
    // three asks a skinned mesh its own bounds, else worked out from bones it has not got
    s.boundingSphere = new Sphere(geometry.boundingSphere!.center.clone(), geometry.boundingSphere!.radius * 1.35);
    s.boundingBox = geometry.boundingBox!.clone().expandByScalar(0.5);
    s.userData = { ...o.userData, baked: true };
    // bent, a thin twig turns inside out: post.ts mends its normals; its leaves are made to be seen from both sides
    if ((o.material as { name?: string }).name !== 'branche_feuilles') geometry.setAttribute('aUnit', new BufferAttribute(new Int8Array(geometry.getAttribute('position').count).fill(-1), 1));
    o.parent!.add(s);
    o.removeFromParent();
  }
}

/** A copy's own bones (its template's would move every tree at once), shared by its meshes. */
export function bakedCopy(copy: Object3D): void {
  let own: BakedBones | undefined;
  copy.traverse((o) => {
    if (!(o instanceof SkinnedMesh && o.userData.baked)) return;
    const from = o.skeleton as BakedBones;
    o.bind((own ??= new BakedBones(from.baked)), o.bindMatrix);
  });
}

/** The bones a view's model moves by, if it is such a tree. */
export function bakedOf(model: Object3D): BakedBones | undefined {
  let found: BakedBones | undefined;
  model.traverse((o) => {
    if (o instanceof SkinnedMesh && o.userData.baked) found ??= o.skeleton as BakedBones;
  });
  return found;
}
