import { Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { FirstDraw } from './firstdraw';

/** A renderer as FirstDraw sees it: compile() gives each material a program, linked once `linked` says so. */
function fake() {
  const props = new WeakMap<object, Record<string, unknown>>();
  let linked = false;
  let compiles = 0;
  const renderer = {
    properties: { get: (m: object) => props.get(m) ?? (props.set(m, {}), props.get(m)!) },
    getRenderTarget: () => null,
    setRenderTarget: () => {},
    compile: (batch: { traverse: (f: (o: Mesh) => void) => void }) => {
      compiles++;
      batch.traverse((o) => {
        const p = renderer.properties.get(o.material as object);
        p.programs = new Map();
        p.currentProgram = { program: {}, isReady: () => linked, getUniforms: () => {}, getAttributes: () => {} };
      });
    },
  };
  return { renderer: renderer as unknown as WebGLRenderer, link: () => (linked = true), compiles: () => compiles };
}

describe('FirstDraw', () => {
  it('keeps a new material out of the frame until its program is linked, then shows it', () => {
    const { renderer, link, compiles } = fake();
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const mesh = new Mesh(undefined, new MeshBasicMaterial());
    scene.add(mesh);
    const f = new FirstDraw(renderer);
    f.hide([scene], camera, null);
    expect(mesh.visible).toBe(false); // drawn without it
    f.show();
    expect(mesh.visible).toBe(true);
    f.hide([scene], camera, null);
    expect(mesh.visible).toBe(false); // still linking
    f.show();
    link();
    f.hide([scene], camera, null);
    expect(mesh.visible).toBe(true); // linked: drawn
    f.show();
    expect(compiles()).toBe(1); // asked for once
  });

  it('leaves alone what is already compiled', () => {
    const { renderer, compiles } = fake();
    const scene = new Scene();
    const mesh = new Mesh(undefined, new MeshBasicMaterial());
    (renderer.properties.get(mesh.material) as { programs?: unknown }).programs = new Map();
    scene.add(mesh);
    new FirstDraw(renderer).hide([scene], new PerspectiveCamera(), null);
    expect(mesh.visible).toBe(true);
    expect(compiles()).toBe(0);
  });
});
