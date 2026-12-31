import { type Camera, type Line, type Material, type Mesh, type Object3D, type OrthographicCamera, type Points, PMREMGenerator, Scene, ShaderMaterial, type Sprite, type Texture, Vector2, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { VignetteShader } from 'three/examples/jsm/shaders/VignetteShader.js';
import { SMALL } from './gltf';
import { DA, daNight, daPass } from './da';
import { inkPass } from './ink';
import { LightBloom } from './lightbloom';
import { drawXray, XrayPass } from './xray';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * Soft image-based light so metal and glass pick up reflections. Without it the models' metal reads near black (the
 * map editor's view had none: Human buildings and units came out dark, 2026-11-27).
 */
export function lightByRoom(renderer: WebGLRenderer, scene: Scene): void {
  const environment = () => new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = DA && daNight() ? null : environment();
  scene.environmentIntensity = DA ? 0.12 : 0.35; // on trial (render/da.ts): the shade takes the sky's colour, not a grey room's
  // It lives in a render target, which comes back empty after a lost GPU context (a heavy job on the same GPU,
  // a driver reset): without it buildings and units turned flat dark grey. Baked again once the context is back.
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    scene.environment?.dispose();
    scene.environment = DA && daNight() ? null : environment();
  });
}

const KEPT = new WeakSet<object>();
let keptCount = 0;
/**
 * A shader program once compiled is kept for the whole match. Three gives a program back when the last material using
 * it is freed, and compiles it again for the next one alike: an effect that makes its own material each time (a damaged
 * building's cut copies, a smoke wall, a sheet of fire) compiled its shaders at every use, a frame held each time (on
 * an iPhone 0.6 to 6.8 s: the user's recordings, 08 and 09/12; 157 programs compiled and 110 given back in a 12 min
 * Isdaris–Z game on the bench). Counted as used once more, a program is never given back.
 */
export function keepPrograms(renderer: WebGLRenderer): void {
  const programs = renderer.info.programs as unknown as { usedTimes: number }[] | null;
  if (!programs || programs.length === keptCount) return;
  for (const p of programs) {
    if (KEPT.has(p) || typeof p.usedTimes !== 'number') continue;
    KEPT.add(p);
    p.usedTimes++;
  }
  keptCount = programs.length;
}

const PINNED = new Set<string>();
const PINS = new WeakSet<ShaderMaterial>();
const freeMaterial = ShaderMaterial.prototype.dispose;
/**
 * The same for a shader written by hand (ShaderMaterial): three numbers its two sources, forgets the numbers when the
 * last material with them is freed and gives new ones to the next, whose program then counts as another and compiles
 * again. The first material freed of each pair of sources is therefore not freed: it holds their numbers, and its
 * program, for good. The others are freed as before; the pairs are few (one per kind of effect), capped all the same.
 */
ShaderMaterial.prototype.dispose = function (this: ShaderMaterial): void {
  const sources = `${this.vertexShader}\n${this.fragmentShader}`;
  if (PINS.has(this)) return;
  if (!PINNED.has(sources) && PINNED.size < 500) return void (PINNED.add(sources), PINS.add(this));
  freeMaterial.call(this);
};

/**
 * Rendering pipeline: ambient occlusion for contact shadows, bloom for glowing chemicals and fire,
 * filmic tone mapping and anti-aliasing. `?lowfx` falls back to a plain render.
 */
export class Post {
  private readonly composer: EffectComposer | null;
  private readonly ao: GTAOPass | null = null;
  private readonly ink: ShaderPass | null = null;
  /** The silhouettes of units behind buildings (render/xray.ts); off at the basse level, where they cost two more
   * draws of the scene with no early depth test. */
  xray = true;
  /** Where they are off: what is drawn all the same, a few buildings and the units behind them (units.ts veiled). None, and
   * it costs nothing; else those alone are drawn again, not the scene. */
  veiled?: () => Object3D[];
  private readonly few = new Scene();
  private readonly xrayPass: XrayPass | null = null;

  /** `fx` holds particles: drawn after ambient occlusion, which would otherwise shade their quads. */
  /** `light` (phones and tablets): fewer occlusion samples, half-size bloom, no SMAA (the ink line already hides most jaggies). */
  constructor(private readonly renderer: WebGLRenderer, private readonly scene: Scene, readonly fx: Scene, private readonly camera: Camera, enabled: boolean, light = false, warmShadows = 1, vignette = 0) {
    lightByRoom(renderer, scene);
    // Shadows are drawn once per frame, in render(): the ambient occlusion pass renders the scene again
    // and would otherwise redraw the whole shadow map, every skinned unit included.
    renderer.shadowMap.autoUpdate = false;
    if (!enabled) {
      this.composer = null;
      return;
    }
    const size = renderer.getSize(new Vector2());
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass((this.xrayPass = new XrayPass(scene, camera)));
    this.ao = new GTAOPass(scene, camera, size.x, size.y);
    this.ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1, thickness: 1, scale: 1.2, samples: light ? 8 : 16 });
    this.ao.blendIntensity = 0.85;
    // Its depth-and-normal render also skips see-through overlays (selection rings, halos, effects): drawn
    // there as solid, a ring floating over the ground came out as a pale shaded disc, inked too.
    const ao = this.ao as unknown as { _overrideVisibility(): void; _visibilityCache: Object3D[]; _renderOverride(r: WebGLRenderer, m: Material, t: WebGLRenderTarget, color: number, alpha: number): void };
    // Its draw of the scene comes right after the picture's own, nothing moved in between: as the silhouettes' (xray.ts),
    // counted as the same frame, so the scene's matrices are not worked out again nor every skeleton's bones sent again.
    // With 300 units on a phone that draw was 29 % of the frame's work, a third of it those two.
    const drawOver = ao._renderOverride.bind(ao);
    ao._renderOverride = (r, m, t, color, alpha) => {
      const auto = scene.matrixWorldAutoUpdate;
      scene.matrixWorldAutoUpdate = false;
      r.info.render.frame--;
      drawOver(r, m, t, color, alpha);
      scene.matrixWorldAutoUpdate = auto;
    };
    const normal = this.ao.normalMaterial;
    // One walk through the scene, with three's own (points and lines hidden) folded in: two walks were 6 to 8 % of a
    // frame's sampled time with 8 500 objects, 4 % after (backlog 152 c).
    ao._overrideVisibility = () => {
      scene.traverse((o) => {
        if (o.visible && ((o as Points).isPoints || (o as Line).isLine || (o as { isLine2?: boolean }).isLine2)) {
          o.visible = false;
          ao._visibilityCache.push(o);
          return;
        }
        const m = (o as Mesh).material as Material | undefined;
        // So does a painted scenery (render/painted.ts): its shading and its lines are in the picture already; and an
        // Isdaris building materialising (render/materialise.ts), cut at its front, which this pass would draw whole.
        // A body cut by clipping planes (a transition, render/units.ts) is drawn cut, its planes lent to the normal material
        // while it is drawn: hidden, it would lose its occlusion and its ink until its last frame, then jump back to them
        // (the user 08/12: « un saut de luminosité brusque lors du relai avec le modèle du bâtiment cible »).
        if (o.visible && (o as Mesh).isMesh && m && !Array.isArray(m) && o.userData.noAo && m.clippingPlanes?.length && !(m.transparent && !m.depthWrite)) {
          lendPlanes(o as Mesh, normal);
          return;
        }
        if (o.visible && ((o as Mesh).isMesh || (o as Sprite).isSprite) && m && !Array.isArray(m) && ((m.transparent && !m.depthWrite) || o.userData.painted || o.userData.noAo)) {
          o.visible = false;
          ao._visibilityCache.push(o);
        }
      });
    };
    // Units leave alpha 0.5 in the normal buffer, so the ink pass can tell them apart: animated characters
    // (skinned), and static unit models, whose geometry carries aUnit = 1 (unset elsewhere, so read as 0).
    // aUnit = -1: the Branche's arm as it slaps (branchslap.ts). Bent, a thin claw turns inside out, its normals away from
    // the camera: wholly occluded, it came out black. What is seen faces the camera.
    this.ao.normalMaterial.onBeforeCompile = (sh) => {
      sh.vertexShader = `attribute float aUnit;\nvarying float vUnit;\n${sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvUnit = aUnit;')}`;
      sh.fragmentShader = `varying float vUnit;\n${sh.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  if (vUnit < -0.5 && normal.z < 0.0) normal = -normal;').replace(/}\s*$/, '#ifdef USE_SKINNING\n  gl_FragColor.a = 0.5;\n#endif\n  if (vUnit > 0.5) gl_FragColor.a = 0.5;\n}')}`;
    };
    composer.addPass(this.ao);
    // Its depth texture has no size until the pass first renders into it, but the ink pass samples it too: given
    // its target's size now, it is never bound as a 0×0 texture (WebGL: « dimensions must be greater than zero »).
    const target = (this.ao as unknown as { normalRenderTarget?: { width: number; height: number } }).normalRenderTarget;
    if (target) Object.assign(this.ao.depthTexture.image, { width: target.width, height: target.height });
    // `?noink` keeps the plain 3D look.
    if (!new URLSearchParams(location.search).has('noink')) {
      this.ink = DA ? daPass() : inkPass(this.ao.depthTexture, this.ao.normalTexture, camera as OrthographicCamera);
      this.ink.uniforms.resolution.value.set(size.x * renderer.getPixelRatio(), size.y * renderer.getPixelRatio());
      this.ink.uniforms.warmShadows.value = warmShadows;
      composer.addPass(this.ink);
    }
    const fxPass = new RenderPass(fx, camera);
    fxPass.clear = false;
    composer.addPass(fxPass);
    const bloom = new (light && SMALL ? LightBloom : UnrealBloomPass)(size, 0.5, 0.4, 0.9);
    // Light mode: the bloom at half resolution. The composer sizes every pass to the screen (on addPass and on
    // resize), so the halving goes in the pass's own setSize.
    if (light) {
      const full = bloom.setSize.bind(bloom);
      bloom.setSize = (w, h) => full(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
      // Its first pass then keeps one point for 4 x 4 of the picture's: a thin cyan line was caught or missed as the view
      // slid, and its halo flickered (point 624). All sixteen are read, each through the threshold on its own: averaged by
      // fours before it, a line one point wide came out right at the threshold, and the Drone de combat's cyan halo went
      // on and off as it or the view moved (Adrien 25/12: « Certaines unités scintillent parfois »).
      const pass = bloom.materialHighPassFilter;
      pass.fragmentShader = pass.fragmentShader.replace('void main() {', 'vec4 bright(vec4 texel) {').replace('vec4 texel = texture2D( tDiffuse, vUv );', '').replace('gl_FragColor =', 'return') + `
        void main() {
          ivec2 size = textureSize(tDiffuse, 0), at = ivec2(vUv * vec2(size)) - 2;
          vec4 sum = vec4(0.0);
          for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) sum += bright(texelFetch(tDiffuse, clamp(at + ivec2(x, y), ivec2(0), size - 1), 0));
          gl_FragColor = sum / 16.0;
        }`;
    }
    composer.addPass(bloom);
    // A darkened frame (the sanctuary): the eye drawn to the middle, the edges sunk in shadow.
    if (vignette > 0) {
      const v = new ShaderPass(VignetteShader);
      // It mixes towards 1 - darkness: past 1 the dark tones would go negative.
      v.uniforms.offset.value = 1.25;
      v.uniforms.darkness.value = Math.min(1, vignette);
      composer.addPass(v);
    }
    composer.addPass(new OutputPass());
    if (bloom instanceof LightBloom) bloom.addTo((composer.passes[composer.passes.indexOf(bloom) + 1] as ShaderPass).material);
    if (!light) {
      const smaa = new SMAAPass();
      shareScratch(this.ao, smaa);
      composer.addPass(smaa);
    }
    this.composer = composer;
  }

  /**
   * A colour grade after the tone mapping: `lut` a 256×1 picture, one curve per channel (red in red...). The pool
   * rooms use it to land on their mockup's colours (computed from the decor alone; render/bains.ts). Nothing at the
   * basse level, which has no post-processing.
   */
  grade(lut: Texture): void {
    if (!this.composer) return;
    const pass = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, lut: { value: lut } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform sampler2D lut; varying vec2 vUv;
        float curve(float v, int c) { vec4 k = texture2D(lut, vec2(clamp(v, 0.0, 1.0) * (255.0 / 256.0) + 0.5 / 256.0, 0.5)); return c == 0 ? k.r : c == 1 ? k.g : k.b; }
        void main() { vec4 c = texture2D(tDiffuse, vUv); gl_FragColor = vec4(curve(c.r, 0), curve(c.g, 1), curve(c.b, 2), c.a); }`,
    });
    const passes = this.composer.passes;
    const out = passes.findIndex((q) => q instanceof OutputPass);
    this.composer.insertPass(pass, out + 1);
  }

  /** Only what truly glows blooms: white stone in full light (the pool rooms) would pass the usual threshold and fog over. */
  bloomAbove(threshold: number, radius?: number, strength?: number): void {
    const bloom = this.composer?.passes.find((q) => q instanceof UnrealBloomPass);
    if (bloom) bloom.threshold = threshold;
    if (bloom && radius !== undefined) bloom.radius = radius; // a tight halo: thin lights, not a haze
    if (bloom && strength !== undefined) bloom.strength = strength;
  }

  /**
   * The moyenne level: no ambient occlusion shading. The pass still draws the scene's depth and normals, which the ink
   * lines are found in, but no longer works the occlusion out, smooths it and lays it over the picture (three
   * full-screen passes, the heaviest of the light post-processing on a phone's graphics chip). What goes: the soft
   * darkening where things meet the ground and each other.
   */
  noOcclusion(): void {
    if (!this.ao) return;
    const ao = this.ao as unknown as { _overrideVisibility(): void; _restoreVisibility(): void; _renderOverride(r: WebGLRenderer, m: Material, t: WebGLRenderTarget, color: number, alpha: number): void; normalRenderTarget: WebGLRenderTarget };
    this.ao.render = (renderer) => {
      ao._overrideVisibility();
      ao._renderOverride(renderer, this.ao!.normalMaterial, ao.normalRenderTarget, 0x7777ff, 1.0);
      ao._restoreVisibility();
    };
    this.ao.needsSwap = false; // it writes nothing to the picture
  }

  /**
   * Phones and tablets below the haute level: no ink lines at all, so the scene's depth and normals are no longer drawn
   * (one whole draw of the scene less; on an iPhone the frame waits on the graphics chip, not on the script: the user's
   * recordings, 08 and 09/12). What goes: the dark outline round units and buildings.
   */
  noInk(): void {
    if (this.ao) this.ao.enabled = false;
    if (this.ink) this.ink.enabled = false;
  }

  setSize(w: number, h: number): void {
    // The composer keeps a pixel ratio of its own, taken when it was made: the renderer's may have changed since (the
    // window moved to a screen of another density, or the basse level's cap), and its buffers would stay at the old one.
    this.composer?.setPixelRatio(this.renderer.getPixelRatio());
    this.composer?.setSize(w, h);
    this.ink?.uniforms.resolution.value.set(w * this.renderer.getPixelRatio(), h * this.renderer.getPixelRatio());
  }

  /** The ambient occlusion's depth-and-normal material, drawn over the whole scene: the warm-up draws with it too
   * (render/prewarm.ts), or its skinned variant compiled when the first animated character came into view. */
  get normalMaterial(): Material | null {
    return this.ao?.enabled ? this.ao.normalMaterial : null;
  }

  /** Where the scene itself is drawn: the composer's buffer, else the screen. Its programs differ (tone mapping,
   * colour space), so the scene is compiled there. */
  get sceneTarget(): WebGLRenderTarget | null {
    return this.composer?.readBuffer ?? null;
  }

  render(): void {
    this.renderer.shadowMap.needsUpdate = true;
    if (!this.xray) this.few.children = this.veiled?.() ?? []; // on loan: their parents and places stay the scene's
    const seenThrough = this.xray ? this.scene : this.few.children.length ? this.few : null;
    if (this.xrayPass && (this.xrayPass.enabled = !!seenThrough)) this.xrayPass.scene = seenThrough!;
    if (this.composer) this.composer.render();
    else {
      this.renderer.render(this.scene, this.camera);
      if (seenThrough) drawXray(this.renderer, seenThrough, this.camera);
      this.renderer.autoClear = false;
      this.renderer.render(this.fx, this.camera);
      this.renderer.autoClear = true;
    }
    keepPrograms(this.renderer);
  }
}

/** The smoothing works in the occlusion's two work pictures, of the same size and kind: the occlusion is laid over the
 * frame long before, and nothing reads them after (64 MB less on a big screen, backlog 680). */
export function shareScratch(ao: GTAOPass, smaa: SMAAPass): void {
  const { gtaoRenderTarget: a, pdRenderTarget: b } = ao as unknown as Record<string, WebGLRenderTarget>;
  const s = smaa as unknown as Record<'_edgesRT' | '_weightsRT', WebGLRenderTarget> & Record<'_uniformsWeights' | '_uniformsBlend', Record<string, { value: unknown }>>;
  [s._edgesRT, s._weightsRT] = [a, b];
  s._uniformsWeights.tDiffuse.value = a.texture;
  s._uniformsBlend.tDiffuse.value = b.texture;
}

/** Draws `mesh` cut by its own material's clipping planes when the override material `normal` stands in for it (the
 * ambient occlusion's depth-and-normal render). Hooked once; the planes are taken back as soon as it is drawn. */
function lendPlanes(mesh: Mesh, normal: Material): void {
  if (mesh.userData.lendsPlanes) return;
  mesh.userData.lendsPlanes = true;
  const before = mesh.onBeforeRender;
  const after = mesh.onAfterRender;
  mesh.onBeforeRender = function (r, sc, cam, g, mat, grp) {
    before.call(this, r, sc, cam, g, mat, grp);
    const own = mesh.material as Material;
    if (mat === normal && !Array.isArray(own) && own.clippingPlanes?.length) {
      [normal.clippingPlanes, normal.clipIntersection] = [own.clippingPlanes, own.clipIntersection];
      // its planes projected anew: the one material drawing mesh after mesh, three.js would keep the planes projected
      // for the mesh before (WebGLClipping's cache), cutting this one by another's (the user 08/12: still a jump of
      // light at the hand-off, « dans l'espace entre le socle et le corps principal »)
      (r.properties.get(normal) as { clippingState?: Float32Array | null }).clippingState = null;
    }
  };
  mesh.onAfterRender = function (r, sc, cam, g, mat, grp) {
    after.call(this, r, sc, cam, g, mat, grp);
    if (mat === normal) [normal.clippingPlanes, normal.clipIntersection] = [null, false];
  };
}
