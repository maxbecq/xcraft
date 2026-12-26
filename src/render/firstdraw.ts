import type { Camera, Material, Object3D, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';
import { type Program, useOnce } from './firstuse';

type Drawn = Object3D & { material?: Material | Material[]; isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
type Props = { programs?: Map<string, Program>; currentProgram?: Program };

/** What a shown thing will hold next (a site's next state), off the scene yet, by that thing: its programs asked for once,
 * ahead, or its first frames would show a hole where the last one stood. */
export const COMING = new Map<Object3D, Object3D>();

/**
 * What shows in play with a material never drawn before (a building's transformation, a wreck's cut copies, a spell's
 * own) waits, out of the picture, while its programs compile beside the game, instead of holding the frame up while
 * they compile: an Orbe finished on Sanctuaire held one 1.4 s (mesures 20/12), as a cut, two-sided marble copy needed
 * programs the warm-up had not made. Its programs asked for (three's compile, which links them in parallel where the
 * browser can, KHR_parallel_shader_compile), it is hidden frame after frame until they are linked and first used.
 * Without that extension a program is ready as soon as asked for: drawn at once, as before.
 */
export class FirstDraw {
  /** Shown things waiting for their materials' programs. */
  private readonly waiting = new Set<Drawn>();
  private readonly hidden: Drawn[] = [];
  private readonly fresh: Drawn[] = [];
  /** A stand-in for a scene holding only the fresh things, for compile(), which walks whatever it is given. */
  private readonly batch = { traverse: (f: (o: Object3D) => void) => this.fresh.forEach(f), traverseVisible: () => {} } as unknown as Object3D;

  constructor(private readonly renderer: WebGLRenderer) {}

  /** Before the frame's draw: what has a material never compiled, or still compiling, hidden for this frame. */
  hide(scenes: Scene[], camera: Camera, target: WebGLRenderTarget | null): void {
    const props = this.renderer.properties;
    for (const scene of scenes) {
      this.fresh.length = 0;
      const fresh = (m: Material) => m.visible && (props.get(m) as Props).programs === undefined;
      const look = (o: Drawn) => {
        const m = o.material;
        if (!m || !(o.isMesh || o.isPoints || o.isLine || o.isSprite) || this.waiting.has(o)) return;
        // no array made for a single material: this runs for every shown thing, every frame
        if (Array.isArray(m) ? m.some(fresh) : fresh(m)) this.fresh.push(o);
      };
      scene.traverseVisible((o: Drawn) => {
        look(o);
        const next = COMING.size && COMING.get(o);
        if (next) COMING.delete(o), next.traverse(look);
      });
      if (!this.fresh.length) continue;
      // Compiled for where the scene is drawn (post.ts sceneTarget): its programs differ (tone mapping, colour space).
      const was = this.renderer.getRenderTarget();
      try {
        this.renderer.setRenderTarget(target);
        this.renderer.compile(this.batch, camera, scene);
      } catch {
        continue; // a lost context: drawn as before
      } finally {
        this.renderer.setRenderTarget(was);
      }
      for (const o of this.fresh) this.waiting.add(o);
    }
    for (const o of this.waiting) {
      if (!o.parent || !this.ready(o)) {
        if (!o.parent) this.waiting.delete(o); // gone meanwhile
        else if (o.visible) (o.visible = false), this.hidden.push(o);
        continue;
      }
      this.waiting.delete(o);
    }
  }

  /** After the frame's draw: the hidden shown again. */
  show(): void {
    for (const o of this.hidden) o.visible = true;
    this.hidden.length = 0;
  }

  /** Whether every material of `o` has its program linked; each first used (its uniforms asked for) once linked. */
  private ready(o: Drawn): boolean {
    let all = true;
    for (const m of [o.material ?? []].flat()) {
      const p = (this.renderer.properties.get(m) as Props).currentProgram;
      if (!p) continue;
      if (!p.isReady()) all = false;
      else useOnce(p);
    }
    return all;
  }
}
