import { primeBatches, unbatched } from './batch';
import { BackSide, type Camera, Color, type DirectionalLight, DoubleSide, FrontSide, InstancedBufferGeometry, InstancedMesh, type Material, Mesh, MeshBasicMaterial, type MeshDepthMaterial, type MeshStandardMaterial, type Object3D, Plane, Scene, type ShaderMaterial, type Texture, Vector3, type WebGLRenderer } from 'three';
import type { CameraRig } from '../camera';
import { type BuildingDef, type Cost, DEFS, KIT } from '../data';
import { FP, ticks } from '../sim/fixed';
import { type Entity, World } from '../sim/world';
import { shotReady, slapEnd, slapReady } from './branchslap';
import { type Effects, spellSamples } from './effects';
import { restoreHolo, setHolo } from './holo';
import { type Pixels, readPixels, sendPixels, stopReading } from './pixels';
import { keepPrograms, type Post } from './post';
import { stableShadowDepth } from './shadowdepth';
import { SITE_STATES } from './site-states';
import { siteDust } from './sites';
import { burstSamples, EntityRenderer, toLight } from './units';

/** Keep the warm-up material copies alive so their programs stay. */
const WARM_KEEP: Material[] = [];
import { hitTint } from './views';
import { breathe } from './slices';
import { pictureSwaps, picturesOf, type Program, programsSince, sliced, type Swap, useOnce, withoutPictures } from './firstuse';
import { drawXray } from './xray';

/** What the match's warm-up draws with: the match's own renderer, scene, camera and sun. */
interface Prewarm {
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
  /** How far the warm-up has gone, 0 to 1 (the loading bar). */
  progress?: (f: number) => void;
  /** False: the warm-up in play makes the programs only, no picture sent (phones below haute, firstuse.ts withoutPictures). */
  pictures?: boolean;
}

/** compileScene's stages, as shares of its time (the loading bar; prod build, CPU slowed 4 times, 10/12). */
const SHARE = { views: 0.05, catalogue: 0.15, linked: 0.45, uploaded: 0.65, compiled: 0.8 };

/**
 * The match's own shader programs, compiled behind the loading screen: what lies off screen at first (decor,
 * deposits, the other base under the fog) would otherwise compile when the camera first scrolls over it, a frame
 * held up for 60 to 380 ms (CPU slowed 4 times). The entities' views are made first (before the first frame there
 * are none), then one draw of the whole map and its unit silhouettes through an empty scissor, hidden things shown
 * for it: the shadow pass's programs, the silhouettes' and those that differ from one object to the next (skinned,
 * shadowed) are built too.
 */
export async function compileScene(m: Prewarm, catalog: [string, number][]): Promise<void> {
  // The selection rings, hidden, are off their views (units.ts showRing): on them for the warm-up, as they stayed before.
  m.units.keepRings(true);
  try {
    await warm(m, catalog);
  } finally {
    m.units.keepRings(false);
  }
}

/** The work left (ticks) of a site to ready for each of the type's modelled states (site-states.ts), of one nearly done for the others. */
const sitesLeft = (type: string): number[] => (SITE_STATES[type] ?? [1]).map((end) => 1 + Math.ceil((1 - end) * ticks((DEFS[type] as BuildingDef).buildTime)));

/** The support kits a Z socle wears, all at once, on one more of each kind; but Invisibilité, a look (units.ts spellLooks). */
const KITS_WORN = KIT.detection | KIT.reparateur | KIT.patte;

/** The dust of a site's change of state (sites.ts siteDust), for its programs. */
function dustSamples(at: Vector3): Mesh[] {
  const { group } = siteDust(1, new Color());
  const meshes: Mesh[] = [];
  group.traverse((o) => void (o instanceof Mesh && meshes.push(o)));
  for (const o of meshes) o.position.copy(at);
  return meshes;
}

async function warm(m: Prewarm, catalog: [string, number][]): Promise<void> {
  const { renderer, scene, world, units, rig, post } = m;
  const map = world.map;
  if (m.stop?.()) return;
  units.sync(world, 0, m.selected, m.player, m.sees, m.seenAt);
  m.progress?.(SHARE.views);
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
    if ('tiers' in DEFS[type]) spare.spawn(type, owner, (map.width / 2) * FP, (map.height / 2) * FP).support = KITS_WORN;
    if (DEFS[type].kind === 'building') for (const left of sitesLeft(type)) spare.spawn(type, owner, (map.width / 2) * FP, (map.height / 2) * FP).buildLeft = left;
  }
  if (m.stop?.()) return;
  const shapes = new EntityRenderer(scene, map);
  shapes.keepRings(true);
  shapes.batch.trust = true; // its parts drawn instanced at once, their programs made here (primeBatches)
  try {
    shapes.sync(spare, 0, new Set(), m.player, () => true, () => true);
  } catch (e) {
    shapes.clear(); // a view that failed to build must not leave the catalogue standing in the middle of the map
    throw e;
  }
  m.progress?.(SHARE.catalogue);
  if (m.stop?.()) return shapes.clear();
  // The death bursts' points too: the first death of a match compiled their two programs.
  const bursts = burstSamples(new Vector3(map.width / 2, 1, map.height / 2));
  scene.add(...bursts);
  // The effects' particles and stains too: an ability's first cloud in play compiled them.
  const fx = [...(m.effects?.samples(new Vector3(map.width / 2, 1, map.height / 2), world.players.some((p) => p.faction === 'humains'), world.players.some((p) => p.faction === 'isdaris')) ?? []), ...(m.extras ?? []), ...(catalog.some(([type]) => SITE_STATES[type]) ? dustSamples(new Vector3(map.width / 2, 1, map.height / 2)) : [])];
  for (const o of fx) if (!o.userData.ownScene) scene.add(o); // one in a scene of its own stays there
  stableShadowDepth(scene, true); // the decor, deposits and ground (each entity's view gets it when made)
  // Hidden while their programs compile (hidden things are compiled too, and shown for the draws below): should the
  // match start before the compiling ends, none of the catalogue ever shows in the middle of the map.
  for (const o of [...shapes.roots, ...bursts, ...fx]) if (!o.userData.ownScene) o.visible = false;
  let dropped = false;
  const drop = () => {
    if (dropped) return;
    dropped = true;
    units.keepRings(false);
    keepPrograms(renderer); // before the catalogue's own materials go: their programs stay
    shapes.clear();
    for (const b of bursts) {
      scene.remove(b);
      b.geometry.dispose();
    }
    for (const o of fx) {
      o.removeFromParent();
      if (!o.userData.keep) ((o as Mesh).material as Material).dispose();
    }
  };
  const into = post.sceneTarget;
  if (m.stop?.()) return drop();
  // The match starting takes the catalogue off the scene at once, whatever the compiling does (in a tab left behind
  // it may never end: it then ends for nothing).
  void m.stopped?.then(drop);
  await breathe();
  if (m.stop?.()) return drop();
  let failed = false;
  try {
    // The programs are made as the call begins, for the target then set (tone mapping and colour space differ by
    // target); it is let go before waiting for them, so a match started meanwhile draws where it should.
    const known = new Set(renderer.info.programs);
    primeBatches(scene);
    renderer.setRenderTarget(into);
    // The effects' scene too, with its own lights (none): the passes below draw only the world's.
    const compiled = Promise.all([renderer.compileAsync(scene, rig.camera), renderer.compileAsync(post.fx, rig.camera)]);
    renderer.setRenderTarget(null);
    // The bar moves as the programs come ready (asked without waiting, where the browser compiles in parallel).
    const fresh = programsSince(renderer, known);
    const ticker = setInterval(() => {
      const done = fresh.filter((p) => p.isReady()).length / Math.max(1, fresh.length);
      m.progress?.(SHARE.catalogue + (SHARE.linked - SHARE.catalogue) * done);
    }, 100);
    await compiled.finally(() => clearInterval(ticker));
    // Each program's first use (2.6 s of the loading, CPU slowed 4 times) and every picture sent to the graphics chip
    // (in the first draw: 1.2 s of it), a slice at a time between which the page breathes: the bar moves, rather than
    // standing through the first draw.
    await sliced(fresh, useOnce, m.stop, (i) => m.progress?.(SHARE.linked + ((SHARE.uploaded - SHARE.linked) * i) / fresh.length));
    const pictures = picturesOf(scene);
    await sliced(pictures, (t) => renderer.initTexture(t), m.stop, (i) => m.progress?.(SHARE.uploaded + ((SHARE.compiled - SHARE.uploaded) * i) / pictures.length));
    m.progress?.(SHARE.compiled);
  } catch {
    failed = true; // a lost context: nothing more to ready
  }
  // Failed, or stopped meanwhile (the match may be running): the catalogue goes, nothing else is touched.
  if (failed || m.stop?.()) return drop();
  const ctx: PassContext = { m, scene, shapes, into, gods: false };
  try {
    for (const [i, pass] of PASSES.entries()) {
      if (m.stop?.()) return;
      // Each pass's own programs first, in parallel where the browser can (compiling()), then its draw: drawn at once,
      // it compiled them one after the other.
      const pending = compiling(renderer, () => overview(m, scene, into, () => pass(ctx)));
      if (pending) await sliced(await pending, useOnce, m.stop);
      await breathe();
      if (m.stop?.()) return;
      overview(m, scene, into, () => pass(ctx));
      m.progress?.(SHARE.compiled + ((1 - SHARE.compiled) * (i + 1)) / PASSES.length);
      await breathe();
    }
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
  // The effects' instanced meshes stand empty until their first use, which held a frame as the driver readied them: one of each drawn.
  const empty: ({ count: number } | { instanceCount: number })[] = [];
  if (reveal) for (const s of [scene, m.post.fx]) s.traverse((o) => {
    const { geometry } = o as Mesh;
    if (o instanceof InstancedMesh && o.count === 0) (o.count = 1), empty.push(o);
    else if (geometry instanceof InstancedBufferGeometry && geometry.instanceCount === 0) (geometry.instanceCount = 1), empty.push(geometry);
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
    for (const o of empty) Object.assign(o, 'count' in o ? { count: 0 } : { instanceCount: 0 });
    Object.assign(sun.shadow.camera, { left: box.left, right: box.right, top: box.top, bottom: box.bottom, far: box.far });
    sun.shadow.camera.updateProjectionMatrix();
    rig.target.copy(target);
    rig.viewHeight = view;
    rig.update(aspect);
  }
}

/** Longest wait for programs compiled in parallel: past it (a lost context never says they are ready) the draw goes on. */
const COMPILE_WAIT_MS = 4000;

/**
 * `body` run with the renderer's draws turned into compiles (the scene's override material, as the normal and
 * silhouette passes set it, compiled for what the camera's layers show): the programs a draw of it needs are linked
 * in parallel where the browser can (KHR_parallel_shader_compile) and the frame goes on. Settled when they are ready,
 * so the real draw that follows holds no frame up for them (on an iPhone each held one 0.2 to 0.8 s, mesures 10/12).
 * Null when nothing new was asked for. Without the extension the programs are ready at once, the draw compiles them.
 */
export function compiling(renderer: WebGLRenderer, body: () => void): Promise<Program[]> | null {
  const known = new Set(renderer.info.programs);
  const waits: Promise<unknown>[] = [];
  const render = renderer.render;
  renderer.render = (scene, camera) => {
    const over = (scene as Scene).overrideMaterial;
    primeBatches(scene as Scene); // the instanced programs of what the draw would batch, under the override material too
    const swapped: [Mesh, Material | Material[]][] = [];
    if (over)
      scene.traverse((o) => {
        const m = o as Mesh; // or a sprite, points, lines: the override is worn by all that is drawn
        if (!m.material || !o.layers.test(camera.layers)) return;
        swapped.push([m, m.material]);
        m.material = over;
      });
    try {
      waits.push(renderer.compileAsync(scene, camera));
      if (!over && renderer.shadowMap.enabled && (renderer.shadowMap.needsUpdate || renderer.shadowMap.autoUpdate)) askShadows(renderer, scene as Scene, camera);
      if (!over) askBacks(renderer, scene as Scene, camera);
    } finally {
      for (const [o, mat] of swapped) o.material = mat;
    }
  };
  try {
    body();
  } finally {
    renderer.render = render;
  }
  const fresh = programsSince(renderer, known);
  if (!fresh.length) return null;
  // Each new program waited for, not only each material's last one (compileAsync's): a depth material has several.
  const until = performance.now() + COMPILE_WAIT_MS;
  const linked = async () => {
    while (performance.now() < until && !fresh.every((p) => p.isReady())) await new Promise((r) => setTimeout(r, 10));
  };
  return Promise.race([Promise.all([...waits, linked()]), new Promise((r) => setTimeout(r, COMPILE_WAIT_MS))]).then(() => fresh);
}

/** The back faces of the see-through crystals (two-sided, light passing through: three draws their backs first, apart, in
 * its transmission pass), left out by compile() as the shadows are. */
function askBacks(renderer: WebGLRenderer, scene: Scene, camera: Camera): void {
  const clear: Mesh[] = [];
  scene.traverse((o) => void (o instanceof Mesh && !Array.isArray(o.material) && o.material.transmission > 0 && o.material.side === DoubleSide && clear.push(o)));
  if (!clear.length) return;
  const each = (f: (o: Object3D) => void) => {
    for (const o of clear) {
      const m = o.material as Material;
      m.side = BackSide;
      try {
        f(o);
      } finally {
        m.side = DoubleSide;
        m.needsUpdate = true; // its both-sided program picked again at the next draw
      }
    }
  };
  renderer.compile({ traverse: each, traverseVisible: () => {} } as unknown as Object3D, camera, scene);
}

/** The side a shadow is drawn with, as three's shadow pass picks it (WebGLShadowMap's shadowSide). */
const SHADOW_SIDE = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide } as const;

/**
 * The shadow pass's programs for every caster of `scene`, asked for as compile() asks for the picture's, which leaves
 * them out: made by the draw itself, each held its frame up until linked (point 397: the only programs the warm-up
 * still waited for in play). Each caster lends its depth material (shadowdepth.ts) what three's shadow pass sets on
 * it before drawing; no fog nor surroundings, as there.
 */
function askShadows(renderer: WebGLRenderer, scene: Scene, camera: Camera): void {
  const { fog, environment } = scene;
  const casters: Mesh[] = [];
  scene.traverse((o) => void (o instanceof Mesh && o.castShadow && o.customDepthMaterial && !Array.isArray(o.material) && casters.push(o)));
  const each = (f: (o: Object3D) => void) => {
    for (const o of casters) {
      const own = o.material as MeshStandardMaterial;
      const { visible, wireframe, alphaMap, map, displacementMap, clipShadows, clipIntersection } = own;
      const depth = Object.assign(o.customDepthMaterial as MeshDepthMaterial, {
        visible, wireframe, alphaMap, map, displacementMap, clipShadows, clipIntersection,
        side: own.shadowSide ?? SHADOW_SIDE[own.side],
        alphaTest: own.alphaToCoverage ? 0.5 : own.alphaTest,
        clippingPlanes: clipShadows ? own.clippingPlanes : null,
      });
      o.material = depth;
      try {
        f(o);
      } finally {
        o.material = own;
      }
    }
  };
  try {
    scene.fog = scene.environment = null;
    renderer.compile({ traverse: each, traverseVisible: () => {} } as unknown as Object3D, camera, scene);
  } finally {
    Object.assign(scene, { fog, environment });
  }
}

/**
 * The cuts the transitions draw a model with (units.ts), by the type cut: how many clipping planes, intersected or not,
 * and whether its shadow is cut too. Each is a program of its own per material, which compiled when the transition
 * first played: the Récepteur armed (assemblyStart: its model hidden in a prism of five planes intersected, its slabs
 * kept between six) held a frame 1 s (point 397, mesures du 20/12 rejouées). The Émetteur's laser is left out: its
 * shader is its own (onBeforeCompile), compiled in a frame of 30 ms.
 */
const CUTS: Record<string, { planes: number; intersect: boolean; shadows: boolean }[]> = {
  recepteurarme: [
    { planes: 5, intersect: true, shadows: false },
    { planes: 6, intersect: false, shadows: true },
  ],
  conseil: [{ planes: 1, intersect: false, shadows: true }], // its dome cut as the Grand conseil's comes down (crownStart)
  // an Élémentaire changing form (shiftStart): the new body between two planes, the old one too, or out of the band
  ...Object.fromEntries(['elembase', 'elementaire', 'elemeau', 'elemterre', 'elemair'].map((t) => [t, [{ planes: 2, intersect: false, shadows: true }, { planes: 2, intersect: true, shadows: false }]])),
};

/** The warm-up's draws, each the programs of one way of showing the catalogue. */
const PASSES: ((c: PassContext) => void)[] = [
  // the scene as it is, and the shadow pass's programs (the map is only drawn when asked for); at loading, the effects'
  // scene too: compiled but never drawn, its first shot of a kind still held a frame (60 ms) as the graphics driver readied it
  ({ m, scene, gods: inPlay }) => {
    m.renderer.shadowMap.needsUpdate = true;
    m.renderer.render(scene, m.rig.camera);
    if (!inPlay) m.renderer.render(m.post.fx, m.rig.camera);
  },
  // The same with every part drawn on its own: the warm-up draws its catalogue instanced (trust), and in play most
  // kinds stand alone, drawn plain; their plain programs and plain shadows' (compileAsync draws no shadow) made here.
  ({ m, scene }) =>
    unbatched(scene, () => {
      m.renderer.shadowMap.needsUpdate = true;
      m.renderer.render(scene, m.rig.camera);
    }),
  // The buildings' depth and the silhouettes, one per side; not where they are off (the basse level): their programs
  // and their depth buffer, the size of the picture, would be kept for nothing. But there too a Grand Nid shows the units
  // behind it (units.ts veiled).
  ({ m, scene, shapes, into }) => {
    if (m.post.xray || shapes.modelsOf('grandnid').length) drawXray(m.renderer, scene, m.rig.camera, into, m.stop);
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
  // Every model a transition cuts, with each of its cuts (CUTS), drawn as it is and through the ambient occlusion's
  // normal pass, which takes the planes of a cut body (post.ts lendPlanes). Planes that cut nothing, as the Z pass's. The
  // copies are left to go, never freed: their programs stay (keepPrograms). Only the meshes shown are cut: in play,
  // LateWarm shows one at a time.
  ({ m, scene, shapes }) => {
    for (const [type, cuts] of Object.entries(CUTS))
      for (const model of shapes.modelsOf(type))
      for (const c of cuts) {
        const planes = Array.from({ length: c.planes }, () => new Plane(new Vector3(0, -1, 0), 1e6));
        const cut = (mat: Material) => Object.assign(mat.clone(), { clippingPlanes: planes, clipIntersection: c.intersect, clipShadows: c.shadows });
        const whole: [Mesh, Material | Material[]][] = [];
        model.traverse((o) => {
          if (!(o instanceof Mesh) || !o.visible || [o.material].flat().some((x) => (x as ShaderMaterial).isShaderMaterial)) return;
          whole.push([o, o.material]);
          o.material = Array.isArray(o.material) ? o.material.map(cut) : cut(o.material);
        });
        m.renderer.shadowMap.needsUpdate = true;
        m.renderer.render(scene, m.rig.camera);
        const normal = m.post.normalMaterial;
        if (normal) {
          [normal.clippingPlanes, normal.clipIntersection] = [planes, c.intersect];
          scene.overrideMaterial = normal;
          try {
            m.renderer.render(scene, m.rig.camera);
          } finally {
            scene.overrideMaterial = null;
            [normal.clippingPlanes, normal.clipIntersection] = [null, false];
          }
        }
        for (const [o, mat] of whole) o.material = mat;
      }
  },
  // The shadows of those cuts, for the whole catalogue, at loading: a cut whose shadow is cut too needs depth programs
  // of its own, which LateWarm can only compile one by one in a frame (compileAsync draws no shadow): a Récepteur armed
  // readied in play still held frames 124 ms and 52 ms for them. The depth programs hang on the mesh (its
  // customDepthMaterial) and on what its material lends a shadow (side, cut-out), not on its colour: each mesh drawn
  // under a plain copy of those, so the colour adds few programs.
  ({ m, scene, gods: inPlay }) => {
    if (inPlay) return;
    for (const n of new Set(Object.values(CUTS).flat().filter((c) => c.shadows).map((c) => c.planes))) {
      const planes = Array.from({ length: n }, () => new Plane(new Vector3(0, -1, 0), 1e6));
      const plain = new Map<string, MeshBasicMaterial>();
      const standIn = (mat: Material) => {
        const { map, alphaMap, alphaTest, side, shadowSide } = mat as MeshBasicMaterial;
        const key = [map && alphaTest > 0, !!alphaMap, alphaTest > 0, side, shadowSide].join();
        if (!plain.has(key))
          plain.set(key, new MeshBasicMaterial({ map: alphaTest > 0 ? map : null, alphaMap, alphaTest, side, shadowSide, clippingPlanes: planes, clipShadows: true }));
        return plain.get(key)!;
      };
      const whole: [Mesh, Material | Material[]][] = [];
      scene.traverse((o) => {
        if (!(o instanceof Mesh) || !o.castShadow || [o.material].flat().some((x) => (x as ShaderMaterial).isShaderMaterial)) return;
        whole.push([o, o.material]);
        o.material = Array.isArray(o.material) ? o.material.map(standIn) : standIn(o.material);
      });
      try {
        m.renderer.shadowMap.needsUpdate = true;
        m.renderer.render(scene, m.rig.camera);
      } finally {
        for (const [o, mat] of whole) o.material = mat;
      }
    }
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
    const models = shapes.homeHoloModels();
    if (!models.length) return;
    try {
      for (const model of models) setHolo(model, 1, 0, { top: 1e9, solid: 0.5, look: 'cyan' }); // as units.ts homeHolo draws it
      m.renderer.render(scene, m.rig.camera);
    } finally {
      for (const model of models) WARM_KEEP.push(...restoreHolo(model));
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
  // Every unit and building that dies in a program of its own (units.ts dyingAll), compiled at the first such death.
  ({ m, scene, shapes }) => {
    const back = shapes.dyingAll();
    if (!back) return;
    try {
      m.renderer.render(scene, m.rig.camera);
    } finally {
      WARM_KEEP.push(...back());
    }
  },
  // Every unit and building in each look a spell gives it (units.ts spellLooks): their programs, which the first such
  // spell compiled in play. Kept before each look is taken off, which frees its materials. Not at loading, 1 to 3 s
  // longer for it: those on the map are readied again in play (main.ts).
  ({ m, scene, shapes, gods: inPlay }) => {
    if (!inPlay) return;
    for (const _ of shapes.spellLooks()) {
      m.renderer.render(scene, m.rig.camera);
      keepPrograms(m.renderer);
    }
  },
  // Through the ambient occlusion's normal pass (post.ts): its skinned variant compiled in play when the first animated
  // character (a Human soldier, under a Z player's first Lance-flammes jet) came into view.
  ({ m, scene }) => {
    if (!m.post.normalMaterial) return;
    scene.overrideMaterial = m.post.normalMaterial;
    m.renderer.render(scene, m.rig.camera);
    scene.overrideMaterial = null;
  },
  // Every planted Branche as while it slaps (branchslap.ts), drawn skinned: its picture's, shadow's and normals' programs.
  // Its walking form's are the same, but it may not be readied yet at the first blow.
  ({ m, scene, shapes }) => {
    // (and every planted Protecteur as while it shoots)
    const slappers = shapes.modelsOf('branche'), shooters = shapes.modelsOf('protecteur'), trees = [...slappers, ...shooters];
    if (!trees.length) return;
    slappers.forEach(slapReady);
    shooters.forEach(shotReady);
    try {
      m.renderer.shadowMap.needsUpdate = true;
      m.renderer.render(scene, m.rig.camera);
      if (!m.post.normalMaterial) return;
      scene.overrideMaterial = m.post.normalMaterial;
      m.renderer.render(scene, m.rig.camera);
    } finally {
      scene.overrideMaterial = null;
      trees.forEach(slapEnd);
    }
  },
  // Last, as it greys the catalogue for good: every building as the grey ghost an enemy's turns into once out of sight
  // (views.ts), compiled when the first enemy building left the view.
  ({ m, scene, shapes }) => {
    if (!m.ghosts) return;
    shapes.ghostAll();
    m.renderer.render(scene, m.rig.camera);
  },
];

/** What a type costs (its first level's, for a god), minerals and energy together. */
export function priceOf(type: string): number {
  const cost = [(DEFS[type] as { cost?: Cost | Cost[] }).cost ?? []].flat()[0];
  return cost ? cost.minerals + cost.energy : 0;
}

/** How many buildings stand in the way of a type, one behind the other (its tech tree's depth): 0 for what needs none. */
export function techDepth(type: string, seen = new Set<string>()): number {
  const needs = Object.keys((DEFS[type] as { requires?: Record<string, number> }).requires ?? {}).filter((t) => t in DEFS && !seen.has(t));
  if (!needs.length) return 0;
  seen.add(type);
  return 1 + Math.max(...needs.map((t) => techDepth(t, seen)));
}

/** In LateWarm's queue, in place of a type: what the spells of the match's factions draw (effects.ts spellSamples). */
export const SPELLS: [string, number] = ['', 0];

/**
 * The rest of the catalogue, readied in play (the user 09/12, loading paths 1 and 4): the loading screen readies only
 * the types on the map at the start; every other type, and the gods' death light, is readied after the match has
 * started, one type and one pass of it at a time (step), on calm frames only (main.ts), in a small scene of its own
 * lit by the match's lights, borrowed for the draw. A type the game shows before its turn compiles then, as before.
 */
export class LateWarm {
  /** Type, owner and, for one of its weapons alone (a building's kit), that weapon; SPELLS: what the spells draw. */
  private readonly queue: [string, number, string?][];
  private readonly scene = new Scene();
  private shapes: EntityRenderer | null = null;
  /** What the spells draw, while readied (SPELLS). */
  private laid: Object3D[] = [];
  /** The type's meshes, drawn one at a time. */
  private meshes: Mesh[] = [];
  private pass = 0;
  private mesh = 0;
  /** The programs of the draw under way, compiling in parallel: nothing is drawn until they are ready. */
  private waiting: Promise<unknown> | null = null;
  /** The type's pictures not yet sent to the graphics chip, sent before its first draw, a few a frame: sent by the draw,
   * a type's all went in one frame (30 to 110 ms of it, CPU slowed 4 times). */
  private pictures: Texture[] = [];
  /** The last of them, its bytes read (pixels.ts), sent next. */
  private pixels: Pixels | null = null;
  /** Phones below haute: the type's pictures and their stand-ins (firstuse.ts withoutPictures), for the pass swapsFor. */
  private swaps: Swap[] = [];
  private swapsFor = -1;
  /** Programs just compiled in parallel, not used yet: their first use asks the graphics driver for their uniforms one
   * by one, each answer awaited (up to 140 ms of a frame for one, CPU slowed 4 times); asked a program a frame here. */
  private fresh: Program[] = [];
  /** The draw under way's programs are ready: it is drawn for real next. */
  private compiled = false;
  /** One world for every type, emptied between them: a world of its own per type built the map's grid each time
   * (40 to 75 ms of a frame, CPU slowed 4 times). */
  private spare: World | null = null;

  constructor(private readonly m: Prewarm, rest: [string, number][], gods: [string, number][]) {
    // What can come in soonest first (fewest buildings needed before it, then the cheapest): in order of the catalogue, a
    // Yggdrasill raised in the first half-minute compiled in play, its turn not come (mesures 10/12).
    const order = rest.filter(([t]) => DEFS[t].kind !== 'resource').map((item, i) => [item, techDepth(item[0]) * 1e6 + priceOf(item[0]), i] as const);
    order.sort((a, b) => a[1] - b[1] || a[2] - b[2]);
    this.queue = [...order.map(([item]) => item), ...gods];
  }

  /**
   * Works on until STEP_MS have gone, or a draw has compiled something: a type's pictures sent to the graphics chip, then
   * for each pass its programs asked for (compiling(): linked in parallel, the next frames go on meanwhile),
   * each new program's first use, one a frame, and the draw itself, which then compiles nothing.
   * False once all is ready (or the context is lost).
   */
  step(): boolean {
    if (this.waiting) return true; // programs still compiling, off this frame
    const t0 = performance.now();
    const count = () => this.m.renderer.info.programs?.length ?? 0;
    do {
      if (!this.shapes && !this.next()) {
        stopReading();
        return false;
      }
      if (!this.shapes) continue;
      if (this.pictures.length) {
        const picture = this.pictures.at(-1)!;
        // Safari: a big one's bytes read off this thread first (pixels.ts), the next frames go on meanwhile.
        const reading = this.pixels ? null : readPixels(this.m.renderer, picture);
        if (reading) {
          const waiting = (this.waiting = reading.then((pixels) => {
            if (this.waiting !== waiting) return;
            this.waiting = null;
            this.pixels = pixels;
          }));
          return true;
        }
        if (this.pixels) sendPixels(this.m.renderer, picture, this.pixels);
        else this.m.renderer.initTexture(picture);
        this.pixels = null;
        this.pictures.pop();
        continue;
      }
      if (this.fresh.length) {
        useOnce(this.fresh.pop()!);
        continue;
      }
      if (!this.compiled && this.mesh === 0) {
        // First the pass's programs, the whole type's at once, compiled in parallel; its draws wait for them, a later
        // frame. Asked for again before each mesh's draw, every mesh was gone through as many times as there are meshes.
        const pending = this.draw(true);
        if (pending) {
          const waiting = (this.waiting = pending.then((fresh) => {
            if (this.waiting !== waiting) return;
            this.waiting = null;
            this.compiled = true;
            this.fresh = fresh;
          }));
          return true;
        }
      }
      this.compiled = false;
      const before = count();
      this.draw(false);
      if (count() > before) break;
    } while (performance.now() - t0 < LateWarm.STEP_MS);
    return true;
  }

  /** These next, once each: their models have just come in (main.ts loadSites). */
  first(items: [string, number][]): void {
    const rest = this.queue.filter(([t, , kit]) => kit || !items.some(([type]) => type === t));
    this.queue.splice(0, this.queue.length, ...items, ...rest);
  }

  static readonly STEP_MS = 4;

  /** The next type of the queue built, hidden, in the warm-up's own scene; false when there is none left. */
  private next(): boolean {
    const { m } = this;
    const item = this.queue.shift();
    if (!item) return false;
    const [type, owner, kit] = item;
    const map = m.world.map;
    const spare = (this.spare ??= new World(map, m.world.players.length));
    spare.players.forEach((p, i) => (p.faction = m.world.players[i].faction));
    for (const e of [...spare.entities.values()]) spare.remove(e);
    const at = [(map.width / 2) * FP, (map.height / 2) * FP] as const;
    if (item === SPELLS) this.scene.add(...(this.laid = [...new Set(m.world.players.map((p) => p.faction))].flatMap(spellSamples)));
    else if (kit) spare.spawn(type, owner, ...at).kit = kit;
    else {
      spare.spawn(type, owner, ...at);
      if ('tiers' in DEFS[type]) spare.spawn(type, owner, ...at).support = KITS_WORN;
      if (DEFS[type].kind === 'building') for (const left of sitesLeft(type)) spare.spawn(type, owner, ...at).buildLeft = left;
      // Each weapon a step of its own, next: built all in one, the Assimilateur's eight held a frame 400 ms (QA 0.9.256).
      this.queue.unshift(...((DEFS[type] as { weapons?: string[] }).weapons ?? []).map((k): [string, number, string] => [type, owner, k]));
    }
    this.scene.fog = m.scene.fog;
    this.scene.environment = m.scene.environment;
    this.shapes = new EntityRenderer(this.scene, map);
    this.shapes.keepRings(true);
    // Its parts drawn instanced, alone as they are, as in loading's warm-up: their instanced programs and instanced
    // shadows made too (a kind of two or more in play drew its first shadow mid-game); the plain ones in the pass after.
    this.shapes.batch.trust = true;
    try {
      this.shapes.sync(spare, 0, new Set(), m.player, () => true, () => true);
    } catch {
      this.done(); // that type is left to compile when it shows
      return true;
    }
    stableShadowDepth(this.scene, true);
    this.meshes = [];
    this.scene.traverse((o) => void (o instanceof Mesh && this.meshes.push(o)));
    this.pictures = m.pictures === false ? [] : picturesOf(this.scene);
    this.swapsFor = -1;
    for (const o of [...this.shapes.roots, ...this.laid]) o.visible = false;
    [this.pass, this.mesh] = [0, 0];
    if (!this.meshes.length) this.done();
    return true;
  }

  /** One pass drawn with one of the type's meshes alone shown; or, `compile`, the whole type's programs for it only
   * asked for (compiling()), the pass not moved on. */
  private draw(compile = false): Promise<Program[]> | null {
    const { m } = this;
    const shapes = this.shapes!;
    // The ghosts' pass, last: the whole type greyed before its first draw (toGhost greys only what is shown).
    if (this.pass === PASSES.length - 1 && this.mesh === 0 && m.ghosts) shapes.ghostAll();
    const solo = this.meshes[this.mesh];
    const hidden: Object3D[] = [];
    this.scene.traverse((o) => {
      const show = compile || !(o instanceof Mesh) || o === solo;
      if (o.visible === show) return;
      hidden.push(o);
      o.visible = show;
    });
    const lights = m.scene.children.filter((o) => (o as { isLight?: boolean }).isLight);
    let pending: Promise<Program[]> | null = null;
    try {
      this.scene.add(...lights); // taken from the match's scene for this draw, given back below
      const pass = () => overview(m, this.scene, m.post.sceneTarget, () => PASSES[this.pass]({ m, scene: this.scene, shapes, into: m.post.sceneTarget, gods: true }), false);
      // The pictures found again for each pass: the ghosts' brings materials of its own.
      if (m.pictures === false && this.swapsFor !== this.pass) [this.swaps, this.swapsFor] = [pictureSwaps(this.scene), this.pass];
      const run = m.pictures === false ? () => withoutPictures(this.swaps, pass) : pass;
      if (compile) pending = compiling(m.renderer, run);
      else run();
    } catch {
      this.queue.length = 0; // a lost context: nothing more to ready
      this.done();
      return null;
    } finally {
      m.scene.add(...lights);
      for (const o of hidden) o.visible = !o.visible;
    }
    if (compile) return pending;
    if (++this.mesh < this.meshes.length) return null;
    this.mesh = 0;
    if (++this.pass >= PASSES.length) this.done();
    return null;
  }

  private done(): void {
    keepPrograms(this.m.renderer); // before the type's own materials go: their programs stay
    this.shapes?.clear();
    this.shapes = null;
    for (const o of this.laid) o.removeFromParent();
    this.laid = [];
    this.meshes = [];
    this.pictures = [];
    this.pixels = null;
    this.swaps = [];
  }
}
