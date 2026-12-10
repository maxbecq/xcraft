import { BoxGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { compiling } from './prewarm';

/** A renderer that only counts: compileAsync makes a program per material it is asked for, render must not run. */
function fake() {
  const programs: object[] = [];
  const seen: unknown[] = [];
  const r = {
    info: { programs },
    render: () => {
      throw new Error('drawn while compiling');
    },
    compileAsync: (scene: Scene) => {
      scene.traverse((o) => {
        if (o instanceof Mesh && !seen.includes(o.material)) {
          seen.push(o.material);
          programs.push({});
        }
      });
      return Promise.resolve();
    },
  };
  return { r: r as unknown as WebGLRenderer, seen };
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

  it('nothing new asked for: null, the draw follows at once', () => {
    const { r } = fake();
    expect(compiling(r, () => {})).toBeNull();
  });
});
