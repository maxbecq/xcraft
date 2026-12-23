import { BackSide, BoxGeometry, DoubleSide, FrontSide, Mesh, MeshBasicMaterial, MeshDepthMaterial, type Object3D, PerspectiveCamera, Plane, Scene, Sprite, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { compiling } from './prewarm';

/** A renderer that only counts: compileAsync makes a program per material it is asked for, render must not run. */
function fake() {
  const programs: object[] = [];
  const seen: unknown[] = [];
  /** What compile() alone is asked for (the shadows): each caster's material as it stood then. */
  const shadows: { material: unknown; side: number; planes: number }[] = [];
  const r = {
    info: { programs },
    shadowMap: { enabled: true, autoUpdate: false, needsUpdate: false },
    compile: (o: Object3D) => o.traverse((c) => {
      const m = (c as Mesh).material as MeshDepthMaterial;
      shadows.push({ material: m, side: m.side, planes: m.clippingPlanes?.length ?? 0 });
    }),
    render: () => {
      throw new Error('drawn while compiling');
    },
    compileAsync: (scene: Scene) => {
      scene.traverse((o) => {
        if ((o instanceof Mesh || o instanceof Sprite) && !seen.includes(o.material)) {
          seen.push(o.material);
          programs.push({ isReady: () => true });
        }
      });
      return Promise.resolve();
    },
  };
  return { r: r as unknown as WebGLRenderer, seen, shadows };
}

describe('compiling: a pass of the warm-up has its programs compiled in parallel before it is drawn', () => {
  const scene = new Scene();
  const own = new MeshBasicMaterial();
  const mesh = new Mesh(new BoxGeometry(), own);
  scene.add(mesh);
  const camera = new PerspectiveCamera();

  it('turns the pass draws into compiles, the render put back after', async () => {
    const { r, seen } = fake();
    const render = r.render;
    const pending = compiling(r, () => r.render(scene, camera));
    expect(pending).not.toBeNull();
    await pending;
    expect(seen).toEqual([own]);
    expect(r.render).toBe(render);
  });

  it('compiles the scene override for what the camera shows, the meshes their own material again after', () => {
    const { r, seen } = fake();
    const over = new MeshBasicMaterial();
    scene.overrideMaterial = over;
    compiling(r, () => r.render(scene, camera));
    scene.overrideMaterial = null;
    expect(seen).toEqual([over]);
    expect(mesh.material).toBe(own);
  });

  it('a sprite wears the override too, as in the draw', () => {
    const { r, seen } = fake();
    const over = new MeshBasicMaterial();
    const alone = new Scene();
    alone.add(new Sprite());
    alone.overrideMaterial = over;
    compiling(r, () => r.render(alone, camera));
    expect(seen).toEqual([over]);
  });

  it('compiles the shadows a draw would make, each caster in its depth material as the shadow pass sets it', () => {
    const { r, shadows } = fake();
    const lit = new Scene();
    const depth = new MeshDepthMaterial();
    const cut = Object.assign(new MeshBasicMaterial(), { clippingPlanes: [new Plane()], clipShadows: true });
    const whole = Object.assign(new MeshBasicMaterial({ side: DoubleSide }), { clippingPlanes: [new Plane()] });
    const casters = [own, cut, whole].map((m) => Object.assign(new Mesh(new BoxGeometry(), m), { castShadow: true, customDepthMaterial: depth }));
    lit.add(...casters, new Mesh(new BoxGeometry(), own)); // the last casts none
    compiling(r, () => r.render(lit, camera));
    expect(shadows).toEqual([]); // no shadow drawn, none asked for
    r.shadowMap.needsUpdate = true;
    compiling(r, () => r.render(lit, camera));
    expect(shadows).toEqual([
      { material: depth, side: BackSide, planes: 0 },
      { material: depth, side: BackSide, planes: 1 },
      { material: depth, side: DoubleSide, planes: 0 },
    ]);
    expect(casters.map((o) => o.material)).toEqual([own, cut, whole]);
    expect(own.side).toBe(FrontSide);
  });

  it('nothing new asked for: null, the draw follows at once', () => {
    const { r } = fake();
    expect(compiling(r, () => {})).toBeNull();
  });
});
