import { type DirectionalLight, DoubleSide, type Material, Mesh, type Object3D, Plane, Scene, Vector3, type WebGLRenderer } from 'three';
import type { CameraRig } from '../camera';
import { DEFS } from '../data';
import { FP } from '../sim/fixed';
import { type Entity, World } from '../sim/world';
import type { Effects } from './effects';
import { keepPrograms, type Post } from './post';
import { stableShadowDepth } from './shadowdepth';
import { burstSamples, EntityRenderer, toLight } from './units';

/** The copies compiled in the warm-up (the gods' death light, the Béhémoth's holograms), kept so their programs stay. */
const WARM_KEEP: Material[] = [];
import { hitTint } from './views';
import { drawXray } from './xray';

/** What the match's warm-up draws with: the match's own renderer, scene, camera and sun. */
export interface Prewarm {
  renderer: WebGLRenderer;
  scene: Scene;
  world: World;
  units: EntityRenderer;
  selected: Set<number>;
  player: number;
  sees: (e: Entity) => boolean;
  seenAt: (x: number, y: number) => boolean;
  rig: CameraRig;
  sun: DirectionalLight;
  sunOffset: Vector3;
  post: Post;
  /** The effects, for their particles' and stains' programs. */
  effects?: Effects;
  /** Hidden meshes of what only shows later (an enemy's power network, the paving): compiled with the scene, kept. */
  extras?: Object3D[];
  /** The loading screen stopped waiting, or its time is up: asked before each pass, the rest of the warm-up is dropped
   * (never run over the match in play, never past the time an online match gives it by more than the pass under way). */
  stop?: () => boolean;
  /** Settled when the match starts, whether the warm-up is done or not: the catalogue leaves the scene then. */
  stopped?: Promise<void>;
  /** Whether the viewer has a fog of war (not a spectator): enemy buildings then turn to grey ghosts out of sight. */
  ghosts?: boolean;
}

/**
 * The match's own shader programs, compiled behind the loading screen: what lies off screen at first (decor,
 * deposits, the other base under the fog) would otherwise compile when the camera first scrolls over it, a frame
 * held up for 60 to 380 ms (CPU slowed 4 times). The entities' views are made first (before the first frame there
 * are none), then one draw of the whole map and its unit silhouettes through an empty scissor, hidden things shown
 * for it: the shadow pass's programs, the silhouettes' and those that differ from one object to the next (skinned,
 * shadowed) are built too.
 */
export async function compileScene(m: Prewarm, catalog: [string, number][]): Promise<void> {
  const { renderer, scene, world, units, rig, post } = m;
  const map = world.map;
  if (m.stop?.()) return;
  units.sync(world, 0, m.selected, m.player, m.sees, m.seenAt);
  if (m.stop?.()) return;
  // Every type the match can show (`catalog`: type and owner, for its colours), built and, for buildings, being built,
  // in a world of its own never stepped (the match's ids and simulation untouched), drawn by a renderer of its own:
  // a type first trained or built mid-game compiled its shaders then (the Marché held a frame 1.25 s, CPU slowed 4 times).
  const spare = new World(map, world.players.length);
  spare.players.forEach((p, i) => (p.faction = world.players[i].faction));
  for (const [type, owner] of catalog) {
    if (DEFS[type].kind === 'resource') continue; // already on the map
    spare.spawn(type, owner, (map.width / 2) * FP, (map.height / 2) * FP);
    // Each weapon module on its socles too: a weapon first seen mid-game would compile then.
    for (const kit of (DEFS[type] as { weapons?: string[] }).weapons ?? []) spare.spawn(type, owner, (map.width / 2) * FP, (map.height / 2) * FP).kit = kit;
    if (DEFS[type].kind === 'building') spare.spawn(type, owner, (map.width / 2) * FP, (map.height / 2) * FP).buildLeft = 1;
  }
  if (m.stop?.()) return;
  const shapes = new EntityRenderer(scene, map);
  try {
    shapes.sync(spare, 0, new Set(), m.player, () => true, () => true);
  } catch (e) {
    shapes.clear(); // a view that failed to build must not leave the catalogue standing in the middle of the map
    throw e;
  }
  if (m.stop?.()) return shapes.clear();
  // The death bursts' points too: the first death of a match compiled their two programs.
  const bursts = burstSamples(new Vector3(map.width / 2, 1, map.height / 2));
  scene.add(...bursts);
  // The effects' particles and stains too: an ability's first cloud in play compiled them.
  const fx = [...(m.effects?.samples(new Vector3(map.width / 2, 1, map.height / 2), world.players.some((p) => p.faction === 'humains')) ?? []), ...(m.extras ?? [])];
  scene.add(...fx);
  stableShadowDepth(scene); // the decor, deposits and ground (each entity's view gets it when made)
  // Hidden while their programs compile (hidden things are compiled too, and shown for the draws below): should the
  // match start before the compiling ends, none of the catalogue ever shows in the middle of the map.
  for (const o of [...shapes.roots, ...bursts, ...fx]) o.visible = false;
  let dropped = false;
  const drop = () => {
    if (dropped) return;
    dropped = true;
    keepPrograms(renderer); // before the catalogue's own materials go: their programs stay
    shapes.clear();
    for (const b of bursts) {
      scene.remove(b);
      b.geometry.dispose();
    }
    for (const o of fx) {
      scene.remove(o);
      if (!o.userData.keep) ((o as Mesh).material as Material).dispose();
    }
  };
  const into = post.sceneTarget;
  if (m.stop?.()) return drop();
  // The match starting takes the catalogue off the scene at once, whatever the compiling does (in a tab left behind
  // it may never end: it then ends for nothing).
  void m.stopped?.then(drop);
  let failed = false;
  try {
    // The programs are made as the call begins, for the target then set (tone mapping and colour space differ by
    // target); it is let go before waiting for them, so a match started meanwhile draws where it should.
    renderer.setRenderTarget(into);
    const compiled = renderer.compileAsync(scene, rig.camera);
    renderer.setRenderTarget(null);
    await compiled;
  } catch {
    failed = true; // a lost context: nothing more to ready
  }
  // Failed, or stopped meanwhile (the match may be running): the catalogue goes, nothing else is touched.
  if (failed || m.stop?.()) return drop();
  const ctx: PassContext = { m, scene, shapes, into, gods: false };
  try {
    overview(m, scene, into, () => {
      for (const pass of PASSES) {
        if (m.stop?.()) return;
        pass(ctx);
      }
    });
  } finally {
    drop();
  }
}

/** What a warm-up pass draws: the scene (the match's, or a small one of the type being readied in play), its catalogue. */
interface PassContext {
  m: Prewarm;
  scene: Scene;
  shapes: EntityRenderer;
  into: Post['sceneTarget'];
  /** The gods' death light too (not at loading: their programs come in play, the gods never fall that early). */
  gods: boolean;
}

/**
 * Draws `body` with the camera over the whole map and the sun's shadow box over all of it, through an empty scissor
 * (drawn, nothing shows), every hidden object of `scene` shown for it; all put back as it was before returning.
 */
function overview(m: Prewarm, scene: Scene, into: PassContext['into'], body: () => void, reveal = true): void {
  const { renderer, rig, sun, sunOffset: SUN_OFFSET, world } = m;
  const map = world.map;
  const aspect = window.innerWidth / window.innerHeight;
  const [target, view, box] = [rig.target.clone(), rig.viewHeight, { ...sun.shadow.camera }];
  const scissor = (on: boolean) => {
    if (into) [into.scissorTest, into.scissor.x, into.scissor.y, into.scissor.z, into.scissor.w] = on ? [true, 0, 0, 0, 0] : [false, 0, 0, into.width, into.height];
    else renderer.setScissorTest(on);
  };
  const hidden: Object3D[] = [];
  if (reveal) scene.traverse((o) => {
    if (o.visible) return;
    hidden.push(o);
    o.visible = true;
  });
  try {
    rig.lookAt(map.width / 2, map.height / 2);
    rig.viewHeight = rig.overview(aspect);
    rig.update(aspect);
    const reach = Math.max(map.width, map.height);
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, far: 400 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.target.position.copy(rig.target);
    sun.position.copy(rig.target).add(SUN_OFFSET);
    renderer.setScissor(0, 0, 0, 0);
    renderer.setRenderTarget(into);
    scissor(true);
    body();
  } finally {
    scissor(false);
    renderer.setScissorTest(false);
    renderer.setRenderTarget(null);
    for (const o of hidden) o.visible = false;
    Object.assign(sun.shadow.camera, { left: box.left, right: box.right, top: box.top, bottom: box.bottom, far: box.far });
    sun.shadow.camera.updateProjectionMatrix();
    rig.target.copy(target);
    rig.viewHeight = view;
    rig.update(aspect);
  }
}

/** The warm-up's draws, each the programs of one way of showing the catalogue. */
const PASSES: ((c: PassContext) => void)[] = [
  // the scene as it is, and the shadow pass's programs (the map is only drawn when asked for)
  ({ m, scene }) => {
    m.renderer.shadowMap.needsUpdate = true;
    m.renderer.render(scene, m.rig.camera);
  },
  // The buildings' depth and the silhouettes, one per side; not where they are off (the basse level): their programs
  // and their depth buffer, the size of the picture, would be kept for nothing.
  ({ m, scene, into }) => {
    if (m.post.xray) drawXray(m.renderer, scene, m.rig.camera, into, m.stop);
  },
  // Every unit of the catalogue lit by a hit (views.ts hitTint): a material that loses its emissive map then needs a
  // program of its own, which the first hits of a fight compiled.
  ({ m, scene, shapes }) => {
    const lit: [Mesh, Material | Material[]][] = [];
    for (const root of shapes.roots)
      root.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        lit.push([o, o.material]);
        o.material = Array.isArray(o.material) ? o.material.map(hitTint) : hitTint(o.material);
      });
    m.renderer.render(scene, m.rig.camera);
    for (const [o, mat] of lit) o.material = mat;
  },
  // Every Z unit cut by a plane, as a Plate-forme fabricates it layer by layer (units.ts): a cut, two-sided material is
  // a program of its own, which the first socle of each kind compiled in play (0.5 s of one frame on an Intel HD). The
  // copies are kept: freeing them would free their programs.
  ({ m, scene, shapes }) => {
    const plane = new Plane(new Vector3(0, -1, 0), 1e6);
    const cut = (mat: Material) => Object.assign(mat.clone(), { clippingPlanes: [plane], clipShadows: true, side: DoubleSide });
    const whole: [Mesh, Material | Material[]][] = [];
    for (const root of shapes.rootsOf('z'))
      root.traverse((o) => {
        if (!(o instanceof Mesh) || o.userData.noPick) return;
        whole.push([o, o.material]);
        o.material = Array.isArray(o.material) ? o.material.map(cut) : cut(o.material);
      });
    if (!whole.length) return;
    m.renderer.shadowMap.needsUpdate = true;
    m.renderer.render(scene, m.rig.camera);
    for (const [o, mat] of whole) o.material = mat;
  },
  // Every god turned to light, as when one dies (units.ts toLight): its own programs, which the first god to fall
  // compiled in play, a second's freeze just as its death began. The copies are kept: freeing them would free their
  // programs.
  ({ m, scene, shapes, gods: wanted }) => {
    if (!wanted) return;
    const gods: [Mesh, Material | Material[], boolean][] = [];
    for (const root of shapes.godRoots())
      root.traverse((o) => void (o instanceof Mesh && gods.push([o, o.material, o.castShadow])));
    if (!gods.length) return;
    for (const root of shapes.godRoots()) WARM_KEEP.push(...toLight(root, new Vector3(), 1).mats);
    m.renderer.render(scene, m.rig.camera);
    for (const [o, mat, cast] of gods) {
      o.material = mat;
      o.castShadow = cast;
    }
  },
  // Every Béhémoth under its Déphasage, as two holograms (views.ts setPhaseHolo): their programs, which the first
  // Déphasage compiled in play (a frame held 0.9 to 1.2 s, QA 0.9.248). The copies are kept, as the gods'.
  ({ m, scene, shapes }) => {
    if (!shapes.phaseAll()) return;
    m.renderer.render(scene, m.rig.camera);
    WARM_KEEP.push(...shapes.unphaseAll());
  },
  // Every unit a Druide may copy as a Double (views.ts setCloak 'signal'): its programs, which the first Double
  // énergétique of the match compiled in play.
  ({ m, scene, shapes }) => {
    if (!shapes.signalAll(true)) return;
    m.renderer.render(scene, m.rig.camera);
    shapes.signalAll(false);
  },
  // Through the ambient occlusion's normal pass (post.ts): its skinned variant compiled in play when the first animated
  // character (a Human soldier, under a Z player's first Lance-flammes jet) came into view.
  ({ m, scene }) => {
    if (!m.post.normalMaterial) return;
    scene.overrideMaterial = m.post.normalMaterial;
    m.renderer.render(scene, m.rig.camera);
    scene.overrideMaterial = null;
  },
  // Last, as it greys the catalogue for good: every building as the grey ghost an enemy's turns into once out of sight
  // (views.ts), compiled when the first enemy building left the view.
  ({ m, scene, shapes }) => {
    if (!m.ghosts) return;
    shapes.ghostAll();
    m.renderer.render(scene, m.rig.camera);
  },
];

/**
 * The rest of the catalogue, readied in play (the user 09/12, loading paths 1 and 4): the loading screen readies only
 * the types on the map at the start; every other type, and the gods' death light, is readied after the match has
 * started, one type and one pass of it at a time (step), on calm frames only (main.ts), in a small scene of its own
 * lit by the match's lights, borrowed for the draw. A type the game shows before its turn compiles then, as before.
 */
export class LateWarm {
  /** Type, owner and, for one of its weapons alone (a building's kit), that weapon. */
  private readonly queue: [string, number, string?][];
  private readonly scene = new Scene();
  private shapes: EntityRenderer | null = null;
  /** The type's meshes, drawn one at a time: each draw compiles one mesh's programs at most. */
  private meshes: Mesh[] = [];
  private pass = 0;
  private mesh = 0;

  constructor(private readonly m: Prewarm, rest: [string, number][], gods: [string, number][]) {
    this.queue = [...rest.filter(([t]) => DEFS[t].kind !== 'resource'), ...gods];
  }

  /**
   * Draws on until a draw has compiled something (a mesh's programs for one pass), or STEP_MS have gone: a frame holds
   * one mesh's compiling at most. False once all is ready (or the context is lost).
   */
  step(): boolean {
    const t0 = performance.now();
    const count = () => this.m.renderer.info.programs?.length ?? 0;
    do {
      if (!this.shapes && !this.next()) return false;
      if (!this.shapes) continue;
      const before = count();
      this.draw();
      if (count() > before) break;
    } while (performance.now() - t0 < LateWarm.STEP_MS);
    return true;
  }

  static readonly STEP_MS = 4;

  /** The next type of the queue built, hidden, in the warm-up's own scene; false when there is none left. */
  private next(): boolean {
    const { m } = this;
    const item = this.queue.shift();
    if (!item) return false;
    const [type, owner, kit] = item;
    const map = m.world.map;
    const spare = new World(map, m.world.players.length);
    spare.players.forEach((p, i) => (p.faction = m.world.players[i].faction));
    const at = [(map.width / 2) * FP, (map.height / 2) * FP] as const;
    if (kit) spare.spawn(type, owner, ...at).kit = kit;
    else {
      spare.spawn(type, owner, ...at);
      if (DEFS[type].kind === 'building') spare.spawn(type, owner, ...at).buildLeft = 1;
      // Each weapon a step of its own, next: built all in one, the Assimilateur's eight held a frame 400 ms (QA 0.9.256).
      this.queue.unshift(...((DEFS[type] as { weapons?: string[] }).weapons ?? []).map((k): [string, number, string] => [type, owner, k]));
    }
    this.scene.fog = m.scene.fog;
    this.scene.environment = m.scene.environment;
    this.shapes = new EntityRenderer(this.scene, map);
    try {
      this.shapes.sync(spare, 0, new Set(), m.player, () => true, () => true);
    } catch {
      this.done(); // that type is left to compile when it shows
      return true;
    }
    stableShadowDepth(this.scene);
    this.meshes = [];
    this.scene.traverse((o) => void (o instanceof Mesh && this.meshes.push(o)));
    for (const o of this.shapes.roots) o.visible = false;
    [this.pass, this.mesh] = [0, 0];
    if (!this.meshes.length) this.done();
    return true;
  }

  /** One pass drawn with one of the type's meshes alone shown. */
  private draw(): void {
    const { m } = this;
    const shapes = this.shapes!;
    // The ghosts' pass, last: the whole type greyed before its first draw (toGhost greys only what is shown).
    if (this.pass === PASSES.length - 1 && this.mesh === 0 && m.ghosts) shapes.ghostAll();
    const solo = this.meshes[this.mesh];
    const hidden: Object3D[] = [];
    this.scene.traverse((o) => {
      const show = !(o instanceof Mesh) || o === solo;
      if (o.visible === show) return;
      hidden.push(o);
      o.visible = show;
    });
    const lights = m.scene.children.filter((o) => (o as { isLight?: boolean }).isLight);
    try {
      this.scene.add(...lights); // taken from the match's scene for this draw, given back below
      overview(m, this.scene, m.post.sceneTarget, () => PASSES[this.pass]({ m, scene: this.scene, shapes, into: m.post.sceneTarget, gods: true }), false);
    } catch {
      this.queue.length = 0; // a lost context: nothing more to ready
      this.done();
      return;
    } finally {
      m.scene.add(...lights);
      for (const o of hidden) o.visible = !o.visible;
    }
    if (++this.mesh < this.meshes.length) return;
    this.mesh = 0;
    if (++this.pass >= PASSES.length) this.done();
  }

  private done(): void {
    keepPrograms(this.m.renderer); // before the type's own materials go: their programs stay
    this.shapes?.clear();
    this.shapes = null;
    this.meshes = [];
  }
}
