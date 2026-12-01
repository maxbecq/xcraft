import { Group, InstancedMesh, Scene, WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { ContactShadows, contactShadow } from './sites';

// The disc's gradient is drawn on a canvas: a stand-in one, no DOM here.
const ctx = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
(globalThis as { document?: unknown }).document ??= { createElement: () => ({ getContext: () => ctx }) };

describe('contact discs as one instanced mesh', () => {
  const frame = (scene: Scene) => {
    scene.updateMatrixWorld();
    scene.onBeforeRender(undefined as unknown as WebGLRenderer, scene, undefined as never, undefined as never, undefined as never, undefined as never);
    return scene.children.find((o): o is InstancedMesh => o instanceof InstancedMesh)!;
  };

  it('draws the discs of shown views only, where their markers stand, and drops a view taken off', () => {
    const scene = new Scene();
    const contacts = new ContactShadows(scene);
    const views = [0, 1, 2].map((k) => {
      const root = new Group();
      root.position.x = k * 10;
      root.add(contactShadow(2), contactShadow(1));
      scene.add(root);
      contacts.add(root);
      return root;
    });
    expect(frame(scene).count).toBe(6);
    views[1].visible = false; // in the fog
    const mesh = frame(scene);
    expect(mesh.count).toBe(4);
    expect(mesh.instanceMatrix.array[12]).toBe(0); // first disc at its view
    expect(mesh.instanceMatrix.array[0]).toBeCloseTo(2.5); // 2 tiles, the disc's 1.25 margin
    expect(mesh.instanceMatrix.array[16 * 2 + 12]).toBe(20);
    scene.remove(views[2]);
    expect(frame(scene).count).toBe(2);
    scene.add(views[2]); // gone for good: not drawn again
    expect(frame(scene).count).toBe(2);
  });

  it('grows past its first size', () => {
    const scene = new Scene();
    const contacts = new ContactShadows(scene);
    const root = new Group();
    for (let k = 0; k < 300; k++) root.add(contactShadow(1));
    scene.add(root);
    contacts.add(root);
    expect(frame(scene).count).toBe(300);
    expect(scene.children.filter((o) => o instanceof InstancedMesh)).toHaveLength(1);
  });

  it('a second one on the same scene (the warm-up) leaves nothing behind once disposed', () => {
    const scene = new Scene();
    const first = new ContactShadows(scene);
    const root = new Group();
    root.add(contactShadow(1));
    scene.add(root);
    first.add(root);
    const hook = scene.onBeforeRender;
    const warm = new ContactShadows(scene);
    warm.add(root);
    expect(scene.children.filter((o) => o instanceof InstancedMesh)).toHaveLength(2);
    warm.dispose();
    expect(scene.onBeforeRender).toBe(hook);
    expect(scene.children.filter((o) => o instanceof InstancedMesh)).toHaveLength(1);
    expect(frame(scene).count).toBe(1);
  });
});
