import { BoxGeometry, Group, Mesh, MeshStandardMaterial, type Object3D, Scene } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type GameMap } from '../map';
import { EntityRenderer } from './units';

const map: GameMap = { width: 8, height: 8, level: new Uint8Array(64), ramp: new Array(64).fill(null), rampStep: new Uint8Array(64) };

type Internals = { ruinQueue: { v: unknown; id: number; wait: number }[]; ruins: { fall?: { pieces: { obj: Object3D }[] } }[]; ruinStarts(dt: number): void };

/** A Humains granary of six heavy parts, destroyed: its renderer and its model. */
function destroyed() {
  // a canvas whose drawing does nothing (the renderer's contact shadows paint one)
  const ctx = new Proxy({}, { get: (o: Record<string, unknown>, k: string) => (o[k] ??= () => ctx) });
  vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => ctx }) });
  const scene = new Scene();
  const renderer = new EntityRenderer(scene, map) as unknown as Internals;
  const root = new Group();
  const model = new Group();
  for (let i = 0; i < 6; i++) {
    const part = new Mesh(new BoxGeometry(1, 2, 1, 8, 16, 8), new MeshStandardMaterial());
    part.position.set((i % 3) - 1, 1 + (i >> 1) * 0.5, (i >> 2) - 0.5);
    model.add(part);
  }
  root.add(model);
  root.position.set(4, 0, 4);
  scene.add(root);
  renderer.ruinQueue.push({ v: { type: 'grenier', root, model }, id: 7, wait: 0 });
  return { renderer, model };
}

afterEach(() => (vi.restoreAllMocks(), vi.unstubAllGlobals()));

describe('a destroyed building broken up a step at a time (ruinStarts)', () => {
  it('a frame with no time left does one step only, the building standing and its pieces hidden till the last', () => {
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (t += 100));
    const { renderer, model } = destroyed();
    renderer.ruinStarts(1 / 60);
    expect(renderer.ruins).toHaveLength(0);
    expect(model.visible).toBe(true);
    let frames = 1;
    while (!renderer.ruins.length && frames < 100) renderer.ruinStarts(1 / 60), frames++;
    // a step for the top, one a part, one for the pieces' sizes, one a piece, the last one closing
    expect(frames).toBeGreaterThan(8);
    expect(renderer.ruins).toHaveLength(1);
    expect(renderer.ruinQueue).toHaveLength(0);
    expect(model.visible).toBe(false);
    const pieces = renderer.ruins[0].fall!.pieces;
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.every((p) => p.obj.visible)).toBe(true);
  });

  it('pieces drawn before they show write nothing, and are as they should be once shown', () => {
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (t += 100));
    const { renderer } = destroyed();
    const meshesOf = (scene: Object3D) => {
      const list: Mesh[] = [];
      scene.traverse((o) => o instanceof Mesh && o.material instanceof MeshStandardMaterial && list.push(o));
      return list;
    };
    const scene = (renderer as unknown as { scene: Object3D }).scene;
    const early: Mesh[] = [];
    for (let frames = 0; !renderer.ruins.length && frames < 100; frames++) {
      renderer.ruinStarts(1 / 60);
      if (renderer.ruins.length) break;
      // a piece already drawn before the last step: no colour, no depth, no shadow
      for (const m of meshesOf(scene)) {
        let shown = true;
        for (let q: Object3D | null = m; q; q = q.parent) if (!q.visible) shown = false;
        const mat = m.material as MeshStandardMaterial;
        if (!shown || mat.colorWrite) continue;
        expect(mat.depthWrite).toBe(false);
        expect(m.castShadow).toBe(false);
        early.push(m);
      }
    }
    expect(early.length).toBeGreaterThan(0);
    for (const m of early) {
      expect((m.material as MeshStandardMaterial).colorWrite).toBe(true);
      expect((m.material as MeshStandardMaterial).depthWrite).toBe(true);
    }
  });

  it('with time to spare, all of it in one frame, as before', () => {
    vi.spyOn(performance, 'now').mockReturnValue(0);
    const { renderer, model } = destroyed();
    renderer.ruinStarts(1 / 60);
    expect(renderer.ruins).toHaveLength(1);
    expect(model.visible).toBe(false);
  });
});
