import { AdditiveBlending, AmbientLight, AnimationMixer, Box3, Color, DirectionalLight, Group, Mesh, NoToneMapping, type Object3D, PerspectiveCamera, Scene, SRGBColorSpace, Texture, Vector3, type WebGLRenderer, WebGLRenderTarget } from 'three';
import { programsSince, sliced, useOnce } from './firstuse';
import { freePreview, holdShield, preview } from './models';

/**
 * The selected entity, alive in the selection panel: its own model turning slowly (units play their idle
 * clip), drawn by the game's renderer into a small picture of its own, then copied to the panel's canvas. The HUD tints
 * it like the rest of its screen. (It had a WebGL context of its own until 0.9.306, which held a second copy of every
 * model's pictures: some 450 MB of a 3 GB page, backlog 680.)
 */
/** Milliseconds between two pictures of the portrait (15 a second). */
const PACE = 1000 / 15 - 2;
/** The game's frames this far apart (ms): its graphics chip is behind, and the portrait slows to SLOW_PACE. */
const BUSY_GAP = 40;
const SLOW_PACE = 250;

/** Wings spread far wider than the body: the body fills the portrait and the wing tips leave it (12/12, the user's pick for point 308). */
const CLOSER: Record<string, number> = { plesiosaure: 1.9, drake: 1.6, drakegeant: 1.6 };

export class Portrait {
  readonly canvas = document.createElement('canvas');
  /** The game's renderer (main.ts): nothing is drawn without it. */
  renderer: WebGLRenderer | null = null;
  /** Drawn as onto a canvas: smoothed edges, colours written as the screen's (what three does for a headset's picture). */
  private readonly target = Object.assign(new WebGLRenderTarget(1, 1, { samples: 4, colorSpace: SRGBColorSpace, internalFormat: 'RGBA8' }), { isXRRenderTarget: true });
  private readonly before = new Color();
  private pixels = new Uint8Array(0);
  private image: ImageData | null = null;
  /** A picture on its way back from the graphics chip. */
  private reading = false;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(28, 1, 0.05, 100);
  private readonly holder = new Group();
  private mixer: AnimationMixer | null = null;
  private key = '';
  /** The subject last drawn. */
  private drawn = '';
  private last = performance.now();
  /** When render was last asked (once a frame while the portrait shows). */
  private asked = 0;

  constructor() {
    this.canvas.className = 'portrait';
    this.canvas.hidden = true; // until something is selected
    this.scene.add(this.holder, new AmbientLight(0xffffff, 1.4));
    const sun = new DirectionalLight(0xffffff, 2.6);
    sun.position.set(2, 4, 3);
    this.scene.add(sun);
  }

  /** Shows a type for an owner, with its research's props once `researched`; null clears. Cheap when nothing changed. */
  show(type: string | null, owner = 0, researched = false): void {
    const key = type ? `${type}/${owner}${researched ? '/researched' : ''}` : '';
    if (key === this.key) return;
    this.key = key;
    for (const o of this.holder.children) freePreview(o);
    this.holder.clear();
    this.mixer = null;
    if (!type) return;
    const { object, clips } = preview(type, owner, researched);
    this.holder.add(object);
    // An additive glow adds to nothing on this transparent canvas and shows as a black square (Asgard, the Puits divin): left out here, as on the map it stays.
    object.traverse((o) => o instanceof Mesh && o.name.startsWith('fx_') && (o.material as { blending?: number }).blending === AdditiveBlending && (o.visible = false));
    const idle = clips.find((c) => c.name === 'idle');
    if (idle) {
      this.mixer = new AnimationMixer(object);
      this.mixer.clipAction(idle).play();
    }
    // The whole subject always shows (12/12, point 308): the camera looks at the middle of its box, backed off until the
    // sphere round the box fits the frame. A unit turns on its spot, so its width counts as the box's horizontal diagonal.
    const box = new Box3();
    object.updateWorldMatrix(true, true);
    object.traverse((o) => o instanceof Mesh && !o.name.startsWith('fx_') && box.expandByObject(o)); // the glows' planes are not the subject
    if (box.isEmpty()) box.setFromObject(object);
    const size = box.getSize(new Vector3());
    const unit = !!idle || size.y < 1.2;
    const focus = box.getCenter(new Vector3());
    // The holder turns about its own axis: the subject's middle goes onto it, or an off-centre model swings out of the frame.
    object.position.set(-focus.x, 0, -focus.z);
    focus.set(0, focus.y, 0);
    const reach = unit ? Math.max(size.y, Math.hypot(size.x, size.z)) * 1.06 : size.length();
    const dist = reach / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
    this.camera.position.copy(focus).add(new Vector3(0, unit ? 0.12 : 0.45, 1).normalize().multiplyScalar(dist));
    this.camera.lookAt(focus);
    this.holder.rotation.y = unit ? 0.35 : 0.8;
    this.focus.copy(focus);
    this.closer = CLOSER[type] ?? 1;
    this.fitting = true; // render() frames it on what it really draws, once
  }

  private readonly focus = new Vector3();
  private fitting = false;
  private closer = 1;
  private scratch: HTMLCanvasElement | null = null;
  /** Where fit() put the camera, by subject and canvas size: [focus, camera position]. */
  private readonly framed = new Map<string, [Vector3, Vector3]>();

  /**
   * Frames the subject on its drawn pixels, not its box (a flat glow plane, wide wings or a bind pose made the box far
   * bigger than what shows): it fills the portrait. A subject that turns is measured at four angles at once.
   */
  private fit(renderer: WebGLRenderer, w: number, h: number): void {
    const hidden: Object3D[] = [];
    this.holder.traverse((o) => o.name.startsWith('fx_') && o.visible && (hidden.push(o), (o.visible = false)));
    const g = (this.scratch ??= document.createElement('canvas'));
    g.width = w;
    g.height = h;
    const c2 = g.getContext('2d', { willReadFrequently: true });
    const turn = this.holder.rotation.y;
    const angles = this.mixer ? [turn] : [turn, turn + Math.PI / 2, turn + Math.PI, turn + 1.5 * Math.PI];
    const dir = this.camera.position.clone().sub(this.focus).normalize();
    let dist = this.camera.position.distanceTo(this.focus);
    const half = Math.tan((this.camera.fov * Math.PI) / 360);
    for (let pass = 0; c2 && pass < 3; pass++) {
      let x0 = w, x1 = -1, y0 = h, y1 = -1;
      for (const a of angles) {
        this.holder.rotation.y = a;
        this.draw(renderer);
        renderer.readRenderTargetPixels(this.target, 0, 0, this.target.width, this.target.height, this.pixels);
        this.paint();
        c2.clearRect(0, 0, w, h);
        c2.drawImage(this.canvas, 0, 0, w, h);
        const d = c2.getImageData(0, 0, w, h).data;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 24) (x < x0 && (x0 = x), x > x1 && (x1 = x), y < y0 && (y0 = y), y > y1 && (y1 = y));
      }
      if (x1 < 0) break;
      const cx = ((x0 + x1 + 1) / 2 / w) * 2 - 1;
      const cy = 1 - ((y0 + y1 + 1) / 2 / h) * 2;
      const scale = Math.min(6, Math.max(0.2, 0.92 / Math.max((x1 - x0 + 1) / w, (y1 - y0 + 1) / h)));
      const right = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
      const up = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
      this.focus.addScaledVector(right, cx * dist * half * this.camera.aspect).addScaledVector(up, cy * dist * half);
      dist /= scale;
      this.camera.position.copy(this.focus).addScaledVector(dir, dist);
      this.camera.lookAt(this.focus);
      this.camera.updateMatrixWorld();
      if (Math.abs(scale - 1) < 0.03 && Math.abs(cx) < 0.03 && Math.abs(cy) < 0.03) break;
    }
    this.camera.position.copy(this.focus).addScaledVector(dir, dist / this.closer);
    this.camera.lookAt(this.focus);
    this.holder.rotation.y = turn;
    for (const o of hidden) o.visible = true;
  }

  /**
   * Readies the portraits of these (type, owner) pairs behind the loading screen: their shader programs (compiled side by side where the browser can) and its textures. Without it the
   * first click on a type froze the game for a third to half a second while its portrait's programs were built.
   *
   * `pictures` false (phones and tablets below haute, main.ts): the programs only, no texture sent and no first draw,
   * which would send them all; a portrait sends its own few on its first show instead.
   */
  async prewarm(entries: [string, number][], stop: () => boolean = () => false, pictures = true): Promise<void> {
    // `stop`: the loading screen's wait is over (an online match must start); asked before each step, the rest left out.
    const renderer = this.renderer;
    if (stop() || !renderer) return;
    // A scene of its own, lit as the portrait's (the same programs), so nothing of it ever shows.
    const warm = new Scene();
    warm.add(...this.scene.children.filter((o) => o !== this.holder).map((o) => o.clone()));
    const previews: Object3D[] = [];
    for (const [type, owner] of entries) {
      if (stop()) break;
      previews.push(preview(type, owner).object);
    }
    if (!stop()) warm.add(...previews); // else nothing more is gone through: only the previews made are freed
    // Each texture sent to the graphics chip is a step of its own: the time is asked before every one.
    const textures = new Set<Texture>();
    if (pictures && !stop()) warm.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      for (const m of [o.material].flat()) for (const v of Object.values(m)) if (v instanceof Texture) textures.add(v);
    });
    await sliced(textures, (t) => renderer.initTexture(t), stop);
    try {
      const known = new Set(renderer.info.programs);
      if (!stop()) await this.aside(renderer, () => renderer.compileAsync(warm, this.camera));
      // The programs' first use a slice at a time, the page breathing in between (the loading bar moves): in the draw
      // below, all in one, it held the page 1.5 s (CPU slowed 4 times).
      await sliced(programsSince(renderer, known), useOnce, stop);
      // A first draw through an empty scissor: the programs' first use (uniforms, link check) is paid now too.
      if (pictures && !stop()) {
        this.target.scissorTest = true;
        this.target.scissor.set(0, 0, 0, 0);
        this.aside(renderer, () => renderer.render(warm, this.camera));
        this.target.scissorTest = false;
        this.target.scissor.set(0, 0, this.target.width, this.target.height);
      }
    } catch {
      // a lost context: the first click builds them as before
    }
    // The copies' own parts (bone textures) go; the programs and shared textures stay compiled.
    previews.forEach(freePreview);
  }

  /** Draws a frame when the portrait is on screen. */
  render(): void {
    const now = performance.now();
    const gap = now - this.asked;
    this.asked = now;
    // 15 times a second, and at once for a new subject: it is a second picture (skinning, a read back),
    // drawn on top of the game's every frame it shows; a slow turn and an idle sway read the same at that pace.
    // Frames far apart (the chip behind), 4 times a second: in a Safari game the hud step, where the portrait is drawn,
    // took 55 to 106 ms a frame while one unit was picked, the browser's own wait falling to almost nothing (2026-12-05).
    const pace = gap > BUSY_GAP && gap < 1000 ? SLOW_PACE : PACE;
    if (!this.key || (this.drawn === this.key && now - this.last < pace)) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const renderer = this.renderer;
    if (!renderer || !this.canvas.isConnected || this.canvas.offsetParent === null) return;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    const first = this.drawn !== this.key;
    this.drawn = this.key;
    const ratio = Math.min(2, window.devicePixelRatio);
    const [pw, ph] = [Math.floor(w * ratio), Math.floor(h * ratio)];
    if (this.target.width !== pw || this.target.height !== ph) {
      this.target.setSize(pw, ph);
      this.canvas.width = pw;
      this.canvas.height = ph;
      this.pixels = new Uint8Array(pw * ph * 4);
      this.image = null;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    this.mixer?.update(this.fitting ? 0 : dt);
    if (this.mixer) holdShield(this.holder.children[0], 1); // its idle clip
    if (this.fitting) {
      this.fitting = false;
      // Framed once per subject and size: each framing reads the picture back from the graphics chip (a wait for it).
      const k = `${this.key}|${w}x${h}`;
      const had = this.framed.get(k);
      if (had) [this.focus.copy(had[0]), this.camera.position.copy(had[1]), this.camera.lookAt(had[0])];
      else {
        this.fit(renderer, w, h);
        this.framed.set(k, [this.focus.clone(), this.camera.position.clone()]);
      }
    }
    if (!this.mixer) this.holder.rotation.y += dt * 0.35; // buildings turn slowly
    this.draw(renderer);
    // A new subject at once, in this very frame; then without holding the page up: read once the chip is done with it.
    if (first) {
      renderer.readRenderTargetPixels(this.target, 0, 0, pw, ph, this.pixels);
      this.paint();
    } else if (!this.reading) {
      const [key, pixels] = [this.key, new Uint8Array(this.pixels.length)];
      this.reading = true;
      renderer.readRenderTargetPixelsAsync(this.target, 0, 0, pw, ph, pixels).then(() => {
        if (key !== this.key || pixels.length !== this.pixels.length) return; // another subject since
        this.pixels = pixels;
        this.paint();
      }).catch(() => {}).finally(() => (this.reading = false)); // a lost context: the next one is read
    }
  }

  /** `body` run with the game's renderer set as a plain one of the portrait's own: onto its picture, see-through where
   * nothing is drawn, no tone mapping. */
  private aside<T>(renderer: WebGLRenderer, body: () => T): T {
    const [target, tone, alpha] = [renderer.getRenderTarget(), renderer.toneMapping, renderer.getClearAlpha()];
    renderer.getClearColor(this.before);
    renderer.toneMapping = NoToneMapping;
    renderer.setClearColor(0, 0);
    renderer.setRenderTarget(this.target);
    try {
      return body();
    } finally {
      renderer.setRenderTarget(target);
      renderer.setClearColor(this.before, alpha);
      renderer.toneMapping = tone;
    }
  }

  private draw(renderer: WebGLRenderer): void {
    this.aside(renderer, () => renderer.render(this.scene, this.camera));
  }

  /** The pixels read, onto the canvas. */
  private paint(): void {
    const c = this.canvas.getContext('2d');
    if (!c) return;
    const { width, height } = this.canvas;
    this.image ??= c.createImageData(width, height);
    upright(this.pixels, this.image.data, width, height);
    c.putImageData(this.image, 0, 0);
  }
}

/** Pixels as WebGL gives them (bottom row first, colours already dimmed by their transparency) as a canvas takes them. */
export function upright(from: Uint8Array, to: Uint8ClampedArray, w: number, h: number): void {
  for (let y = 0; y < h; y++) {
    let i = (h - 1 - y) * w * 4;
    for (let o = y * w * 4, end = o + w * 4; o < end; o += 4, i += 4) {
      const a = from[i + 3];
      const k = a ? 255 / a : 0;
      to[o] = from[i] * k;
      to[o + 1] = from[i + 1] * k;
      to[o + 2] = from[i + 2] * k;
      to[o + 3] = a;
    }
  }
}
