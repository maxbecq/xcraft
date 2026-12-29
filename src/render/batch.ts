import { type BufferGeometry, type Camera, InstancedMesh, Material, type Mesh, Object3D, type Scene, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { type Program, useOnce } from './firstuse';
import { depthFor } from './shadowdepth';
import { sendFirst } from './sendfirst';

/**
 * Identical parts of the views drawn in one call each (instancing): the same geometry in the same material, on the
 * same layers, casting and taking shadows alike. 144 Moissonneurs were 4 000 draws over the whole map, ten parts each,
 * drawn again for the shadow, the silhouettes and the ambient occlusion (mesures 21/12).
 *
 * Each draw of the scene, the views' shown parts are gathered by kind; a kind's parts are taken off the draw and one
 * instanced mesh draws them all where they stand, then they are put back. Nothing else sees the stand-ins: hidden
 * outside the draws, they take no rays. Left to draw on their own: skinned and morphed parts, see-through ones, those
 * with clipping planes or hooks of their own on each draw, mirrored ones (three turns a mirrored part's faces by its
 * own matrix, not an instance's), and shader materials (their vertex shaders know no instances). A material's shader
 * patches that read the part's place (`modelMatrix` and its kin) read the instance's in the instanced program
 * (`instanceAware`).
 *
 * A kind's instanced program is asked for beside the game (`settle`, where the browser compiles in parallel) and used
 * once ready: until then its parts draw on their own, as before. The warm-up's (`trust`) are used at once, their
 * programs made with the scene's (`primeBatches`).
 */
interface Group {
  readonly geometry: BufferGeometry;
  readonly material: Material;
  mesh: InstancedMesh;
  readonly members: Mesh[];
  /** 0 never asked for, 1 asked for (program known once compiled), 2 ready. */
  state: 0 | 1 | 2;
  program?: Program;
  /** Gatherings in a row with no part. */
  idle: number;
  readonly flags: number;
  /** Let go (its parts find their kind anew). */
  gone?: boolean;
}

type Props = { currentProgram?: Program };

const NO_HOOK = Object3D.prototype.onBeforeRender;
const NO_AFTER = Object3D.prototype.onAfterRender;
const NO_MAT_HOOK = Material.prototype.onBeforeRender;
/** Gatherings a kind waits with no part before it is let go (its material and geometry no longer held). */
const IDLE = 600;

/** Every batcher hooked on a scene (the warm-up primes them all). */
const onScene = new WeakMap<Scene, Set<Batcher>>();

/** The batchers' stand-ins made for every kind of part in their views, hidden: compiled with the scene that follows. */
export function primeBatches(scene: Scene): void {
  onScene.get(scene)?.forEach((b) => b.prime());
}

/** `body` drawn with every part of the scene's batchers on its own (the warm-up's plain programs, shadows' included). */
export function unbatched(scene: Scene, body: () => void): void {
  const all = [...(onScene.get(scene) ?? [])];
  const was = all.map((b) => b.off);
  for (const b of all) b.off = true;
  try {
    body();
  } finally {
    all.forEach((b, i) => (b.off = was[i]));
  }
}

export class Batcher {
  /** Kinds by geometry, material, then layers and shadow flags. */
  private readonly kinds = new Map<BufferGeometry, Map<Material, Map<number, Group>>>();
  private readonly list: Group[] = [];
  /** The kinds drawn instanced in the current gathering. */
  private readonly live: Group[] = [];
  /** The parts taken off every layer for the draw under way, and their layers, put back after it. Off their layers,
   * not hidden: hiding a part hides what hangs under it (the Suprême's rings carry their halos). */
  private readonly hidden: Mesh[] = [];
  private readonly masks: number[] = [];
  /** The frame count the last gathering saw. */
  private gathered = -2;
  /** Kinds whose instanced program is to be asked for (settle). */
  private readonly asks: Group[] = [];
  /** Materials already drawn instanced: their other kinds are asked for whatever their size, so that a material is
   * not drawn both ways (three would rebuild its program parameters at each switch). */
  private readonly instanced = new WeakSet<Material>();
  private readonly eligible = new WeakMap<Material, boolean>();
  private readonly plainGeometry = new WeakMap<BufferGeometry, boolean>();
  /** Each part's kind, or the material it cannot be drawn instanced with. */
  private readonly partKind = new WeakMap<Mesh, Group | Material>();
  /** The warm-up's: every kind drawn instanced at once, alone or not. */
  trust = false;
  /** Every part drawn on its own (a dev's before/after). */
  off = false;
  private readonly prev: Scene['onBeforeRender'];
  private readonly prevAfter: Scene['onAfterRender'];
  private readonly hook: Scene['onBeforeRender'];
  private readonly hookAfter: Scene['onAfterRender'];

  constructor(
    private readonly scene: Scene,
    private readonly roots: () => Iterable<Object3D>,
  ) {
    const prev = (this.prev = scene.onBeforeRender);
    const prevAfter = (this.prevAfter = scene.onAfterRender);
    scene.onBeforeRender = this.hook = (...a) => {
      prev.apply(scene, a);
      this.before(a[0]);
    };
    scene.onAfterRender = this.hookAfter = (...a) => {
      this.after();
      prevAfter.apply(scene, a);
    };
    let all = onScene.get(scene);
    if (!all) onScene.set(scene, (all = new Set()));
    all.add(this);
  }

  /** Off the scene for good, the stand-ins freed (the parts' own geometries and materials are not theirs). */
  dispose(): void {
    if (this.scene.onBeforeRender === this.hook) this.scene.onBeforeRender = this.prev;
    else this.before = () => {}; // another hook wraps this one: left in place, doing nothing
    if (this.scene.onAfterRender === this.hookAfter) this.scene.onAfterRender = this.prevAfter;
    else this.after = () => {};
    onScene.get(this.scene)?.delete(this);
    for (const g of this.list) this.free(g);
    this.list.length = this.live.length = this.asks.length = 0;
    this.kinds.clear();
  }

  /** Stand-ins for every kind of part in the views, shown or not (the warm-up compiles them with the scene). */
  prime(): void {
    for (const root of this.roots()) root.traverse(this.sort);
    for (const g of this.list) g.members.length = 0;
  }

  /**
   * After the frame's draw: the instanced programs the kinds wait for, asked for (linked in parallel where the browser
   * can), for where the scene is drawn (post.ts sceneTarget: tone mapping and colour space differ by target).
   */
  settle(renderer: WebGLRenderer, camera: Camera, target: WebGLRenderTarget | null): void {
    if (!this.asks.length) return;
    // One kind per material at a time: compiling leaves the material's last program as its current one.
    const batch: Group[] = [];
    const seen = new Set<Material>();
    for (let i = 0; i < this.asks.length; ) {
      const g = this.asks[i];
      if (seen.has(g.material) || batch.length >= 32) i++;
      else seen.add(g.material), batch.push(g), this.asks.splice(i, 1);
    }
    const holder = { traverse: (f: (o: Object3D) => void) => batch.forEach((g) => f(g.mesh)), traverseVisible: () => {} } as unknown as Object3D;
    const was = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(target);
      renderer.compile(holder, camera, this.scene);
      for (const g of batch) g.program = (renderer.properties.get(g.material) as Props).currentProgram;
    } catch {
      // a lost context: drawn on their own meanwhile, asked again
      for (const g of batch) g.state = 0;
    } finally {
      renderer.setRenderTarget(was);
    }
  }

  private before = (renderer: WebGLRenderer): void => {
    // The main draw gathers (the matrices are fresh, nothing overridden); the silhouettes' and the ambient occlusion's
    // draws of the same frame reuse its gathering, their layers picking from the stand-ins as from the parts. Three
    // counts the frame after this hook: the main draw sees F, the draws after it F + 1 (the silhouettes put the count
    // back before theirs). Any other draw before the next gathering draws the parts on their own.
    const frame = renderer.info.render.frame;
    if (this.off) this.live.length = 0;
    else if (this.scene.overrideMaterial === null && this.scene.matrixWorldAutoUpdate) (this.gathered = frame), this.gather();
    else if (frame !== this.gathered && frame !== this.gathered + 1) this.live.length = 0;
    for (const g of this.list) g.mesh.visible = false;
    for (const g of this.live) {
      for (const m of g.members) if (m.layers.mask !== 0) this.hidden.push(m), this.masks.push(m.layers.mask), (m.layers.mask = 0);
      g.mesh.visible = true;
    }
  };

  private after = (): void => {
    for (let i = 0; i < this.hidden.length; i++) this.hidden[i].layers.mask = this.masks[i];
    this.hidden.length = this.masks.length = 0;
    for (const g of this.live) g.mesh.visible = false;
  };

  private gather(): void {
    for (const g of this.list) g.members.length = 0;
    for (const root of this.roots()) if (root.visible && root.parent === this.scene) root.traverseVisible(this.sort);
    this.live.length = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const g = this.list[i];
      const n = g.members.length;
      if (!n) {
        if (++g.idle > IDLE) this.drop(g, i);
        continue;
      }
      g.idle = 0;
      if (!this.trust) {
        if (g.state === 0 && (n >= 2 || this.instanced.has(g.material))) (g.state = 1), this.asks.push(g);
        if (g.state === 1 && g.program?.isReady()) {
          useOnce(g.program);
          g.state = 2;
          this.instanced.add(g.material);
        }
        if (g.state !== 2) continue;
      }
      if (n > g.mesh.instanceMatrix.count) this.grow(g, n);
      const a = g.mesh.instanceMatrix.array as Float32Array;
      for (let k = 0; k < n; k++) a.set(g.members[k].matrixWorld.elements, k * 16);
      g.mesh.count = n;
      sendFirst(n, g.mesh.instanceMatrix);
      this.live.push(g);
    }
  }

  /** A shown part put with its kind, if it can be drawn instanced. */
  private readonly sort = (o: Object3D): void => {
    const m = o as Mesh;
    if (!m.isMesh || (m as { isSkinnedMesh?: boolean }).isSkinnedMesh || (m as { isInstancedMesh?: boolean }).isInstancedMesh || (m as { isBatchedMesh?: boolean }).isBatchedMesh) return;
    const material = m.material as Material;
    if (Array.isArray(material) || material.transparent || !material.visible || !(o.layers.mask & 1) || o.renderOrder !== 0) return;
    if (o.onBeforeRender !== NO_HOOK || o.onAfterRender !== NO_AFTER || o.userData.noAo || o.userData.painted) return;
    const flags = (o.layers.mask >>> 0) * 4 + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 2 : 0);
    // The part's kind of the frame before, most often its kind still: one lookup instead of the material's, the
    // geometry's and the kinds' (or the material it could not be drawn instanced with).
    const known = this.partKind.get(m);
    if (known === material) return;
    let g = known as Group | undefined;
    if (!g || g.gone || g.material !== material || g.geometry !== m.geometry || g.flags !== flags) {
      if (!this.plain(material) || !this.plainShape(m.geometry)) return void this.partKind.set(m, material);
      let byMaterial = this.kinds.get(m.geometry);
      if (!byMaterial) this.kinds.set(m.geometry, (byMaterial = new Map()));
      let byFlags = byMaterial.get(material);
      if (!byFlags) byMaterial.set(material, (byFlags = new Map()));
      g = byFlags.get(flags);
      if (!g) byFlags.set(flags, (g = this.make(m, flags)));
      this.partKind.set(m, g);
    }
    if (m.matrixWorld.determinant() > 0) g.members.push(m);
  };

  private plain(m: Material): boolean {
    let ok = this.eligible.get(m);
    if (ok === undefined) {
      const s = m as Material & { isShaderMaterial?: boolean; clippingPlanes: unknown[] | null };
      ok = !s.isShaderMaterial && !s.clippingPlanes?.length && m.onBeforeRender === NO_MAT_HOOK;
      this.eligible.set(m, ok);
    }
    return ok;
  }

  private plainShape(g: BufferGeometry): boolean {
    let ok = this.plainGeometry.get(g);
    if (ok === undefined) this.plainGeometry.set(g, (ok = !Object.keys(g.morphAttributes).length));
    return ok;
  }

  private make(part: Mesh, flags: number): Group {
    const material = part.material as Material;
    instanceAware(material);
    const g: Group = { geometry: part.geometry, material, mesh: this.standIn(part.geometry, material, 16, flags), members: [], state: 0, idle: 0, flags };
    this.list.push(g);
    return g;
  }

  private standIn(geometry: BufferGeometry, material: Material, size: number, flags: number): InstancedMesh {
    const mesh = new InstancedMesh(geometry, material, size);
    mesh.count = 0;
    mesh.layers.mask = Math.floor(flags / 4);
    mesh.castShadow = (flags & 1) !== 0;
    mesh.receiveShadow = (flags & 2) !== 0;
    mesh.frustumCulled = false; // spread over the map: drawn whole, its parts mostly in view (off-screen views are hidden)
    mesh.visible = false;
    mesh.raycast = () => {};
    mesh.userData.noPick = true;
    mesh.matrixAutoUpdate = false;
    mesh.customDepthMaterial = depthFor(mesh, material);
    this.scene.add(mesh);
    return mesh;
  }

  private grow(g: Group, n: number): void {
    let size = g.mesh.instanceMatrix.count;
    while (size < n) size *= 2;
    this.free(g);
    g.mesh = this.standIn(g.geometry, g.material, size, g.flags);
  }

  private free(g: Group): void {
    g.mesh.removeFromParent();
    g.mesh.dispose(); // its instance matrices; the geometry and material are the parts'
  }

  private drop(g: Group, i: number): void {
    g.gone = true;
    this.free(g);
    this.list.splice(i, 1);
    const byMaterial = this.kinds.get(g.geometry)!;
    const byFlags = byMaterial.get(g.material)!;
    for (const [k, v] of byFlags) if (v === g) byFlags.delete(k);
    if (!byFlags.size) byMaterial.delete(g.material);
    if (!byMaterial.size) this.kinds.delete(g.geometry);
    const ask = this.asks.indexOf(g);
    if (ask >= 0) this.asks.splice(ask, 1);
  }
}

const aware = new WeakSet<Material>();
/** Each wrapper instanceAware made, and the patch it wraps. */
const wrapped = new WeakMap<Material['onBeforeCompile'], Material['onBeforeCompile']>();
/** A material's patch under the wrappers: what its programs' key is made of, wrapped or not. */
const unwrapped = (f: Material['onBeforeCompile']): Material['onBeforeCompile'] => {
  while (wrapped.has(f)) f = wrapped.get(f)!;
  return f;
};
/**
 * A material's shader patches made to read an instance's place where they read the part's: in its instanced program,
 * `modelMatrix`, `modelViewMatrix` and `normalMatrix` in the patched vertex shader (three's own chunks, still
 * `#include`s then, untouched) times the instance's matrix. Its programs' key kept: its plain program stays the same.
 */
export function instanceAware(m: Material): void {
  if (aware.has(m)) return;
  aware.add(m);
  // A copy carrying an aware material's wrapper and key (views.ts hitTint): aware already, not wrapped twice.
  if (wrapped.has(m.onBeforeCompile)) return;
  const before = m.onBeforeCompile;
  const wrapper: Material['onBeforeCompile'] = function (this: Material, sh, r) {
    before.call(this, sh, r);
    if ((sh as { instancing?: boolean }).instancing) sh.vertexShader = instanced(sh.vertexShader);
  };
  wrapped.set(wrapper, before);
  // (three's own key copied onto a copy made before its source was aware (Material.copy): as good as none)
  if (!Object.hasOwn(m, 'customProgramCacheKey') || m.customProgramCacheKey === Material.prototype.customProgramCacheKey)
    m.customProgramCacheKey = function (this: Material) {
      // three's own key, the patch function's text: that of the patch under the wrappers, whichever material
      // carries this key (a copy given it keeps its program)
      return unwrapped(this.onBeforeCompile).toString();
    };
  m.onBeforeCompile = wrapper;
}

/** A patched vertex shader made to place each instance (see instanceAware); one that already does, as it is. */
export function instanced(vertex: string): string {
  if (vertex.includes('instanceMatrix') || !/\b(modelMatrix|modelViewMatrix|normalMatrix)\b/.test(vertex)) return vertex;
  return (
    '#define XC_MODEL (modelMatrix * instanceMatrix)\n#define XC_MODELVIEW (modelViewMatrix * instanceMatrix)\n#define XC_NORMAL (normalMatrix * mat3(instanceMatrix))\n' +
    vertex.replace(/\bmodelMatrix\b/g, 'XC_MODEL').replace(/\bmodelViewMatrix\b/g, 'XC_MODELVIEW').replace(/\bnormalMatrix\b/g, 'XC_NORMAL')
  );
}
