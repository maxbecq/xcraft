import { BoxGeometry, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, Scene, ShaderMaterial, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { Batcher, instanceAware, instanced, unbatched } from './batch';

describe('identical parts drawn instanced', () => {
  const renderer = { info: { render: { frame: 0 } } } as unknown as WebGLRenderer;
  const draw = (scene: Scene, body: () => void = () => {}) => {
    scene.updateMatrixWorld();
    scene.onBeforeRender(renderer, scene, undefined as never, undefined as never, undefined as never, undefined as never);
    body();
    scene.onAfterRender(renderer, scene, undefined as never, undefined as never, undefined as never, undefined as never);
    renderer.info.render.frame++;
  };
  const shown = (scene: Scene) => scene.children.filter((o): o is InstancedMesh => o instanceof InstancedMesh && o.visible);

  it('draws a kind of two or more in one stand-in, where its parts stand, the parts off the draw only while it lasts', () => {
    const scene = new Scene();
    const geo = new BoxGeometry();
    const mat = new MeshStandardMaterial();
    const roots = [0, 1, 2].map((k) => {
      const root = new Group();
      root.position.x = k * 10;
      root.add(new Mesh(geo, mat), new Mesh(new BoxGeometry(), mat)); // the second a geometry of its own: alone
      scene.add(root);
      return root;
    });
    const b = new Batcher(scene, () => roots);
    b.trust = true;
    let seen: InstancedMesh[] = [];
    let partsShown = 0;
    draw(scene, () => {
      seen = shown(scene);
      partsShown = roots.filter((r) => r.children[0].layers.mask !== 0).length;
    });
    // trusted (the warm-up's): every kind, the lone ones too
    expect(seen.length).toBe(4);
    const box = seen.find((m) => m.geometry === geo)!;
    expect(box.count).toBe(3);
    expect(box.instanceMatrix.array[16 + 12]).toBe(10);
    expect(partsShown).toBe(0);
    // after the draw: the parts back on their layers, the stand-ins hidden (no ray, no other pass sees them)
    expect(roots.every((r) => r.children[0].layers.mask === 1)).toBe(true);
    expect(shown(scene).length).toBe(0);
    roots[1].visible = false; // in the fog
    draw(scene, () => (seen = shown(scene)));
    expect(seen.find((m) => m.geometry === geo)!.count).toBe(2);
    b.dispose();
    expect(scene.children.filter((o) => o instanceof InstancedMesh).length).toBe(0);
  });

  it('leaves alone what cannot be instanced, and waits for the program outside the warm-up', () => {
    const scene = new Scene();
    const geo = new BoxGeometry();
    const parts = [new MeshBasicMaterial({ transparent: true }), new ShaderMaterial(), new MeshStandardMaterial()];
    const root = new Group();
    for (const m of parts) root.add(new Mesh(geo, m), new Mesh(geo, m));
    const mirrored = new Mesh(geo, parts[2]);
    mirrored.scale.x = -1;
    root.add(mirrored);
    scene.add(root);
    const b = new Batcher(scene, () => [root]);
    let seen: InstancedMesh[] = [];
    draw(scene, () => (seen = shown(scene)));
    expect(seen.length).toBe(0); // its program not asked for yet
    expect((b as unknown as { asks: unknown[] }).asks.length).toBe(1); // only the plain pair
    // asked for and ready: drawn instanced from then on, the mirrored part on its own
    (b as unknown as { asks: { program: unknown }[] }).asks[0].program = { isReady: () => true, getUniforms: () => ({}) };
    draw(scene, () => (seen = shown(scene)));
    expect(seen.length).toBe(1);
    expect(seen[0].count).toBe(2);
    expect(mirrored.layers.mask).toBe(1);
    b.dispose();
  });

  it("reads an instance's place in a patched vertex shader, keeping the material's program key", () => {
    const v = 'void main() {\n#include <begin_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvec4 c = modelViewMatrix * vec4(0.0);\n}';
    const out = instanced(v);
    expect(out).toContain('(XC_MODEL * vec4(transformed');
    expect(out).toContain('XC_MODELVIEW * vec4(0.0)');
    expect(out).toContain('#define XC_MODEL (modelMatrix * instanceMatrix)');
    expect(out).toContain('#include <begin_vertex>');
    expect(instanced('void main() {\n#include <begin_vertex>\n}')).toBe('void main() {\n#include <begin_vertex>\n}'); // nothing to place
    expect(instanced('mat4 m = modelMatrix * instanceMatrix;')).toBe('mat4 m = modelMatrix * instanceMatrix;'); // already instanced

    const m = new MeshStandardMaterial();
    m.onBeforeCompile = (sh) => void (sh.vertexShader += '\nvW = modelMatrix[3].xyz;');
    const key = m.customProgramCacheKey();
    instanceAware(m);
    expect(m.customProgramCacheKey()).toBe(key);
    const plain = { vertexShader: 'x', fragmentShader: '', uniforms: {}, instancing: false };
    const inst = { vertexShader: 'x', fragmentShader: '', uniforms: {}, instancing: true };
    m.onBeforeCompile(plain as never, renderer);
    m.onBeforeCompile(inst as never, renderer);
    expect(plain.vertexShader).toBe('x\nvW = modelMatrix[3].xyz;');
    expect(inst.vertexShader).toContain('vW = XC_MODEL[3].xyz;');
  });
});

describe('a part taken off the draw', () => {
  it('leaves what hangs under it drawn (a ring carrying its halo)', () => {
    const renderer = { info: { render: { frame: 0 } } } as unknown as WebGLRenderer;
    const scene = new Scene();
    const geo = new BoxGeometry();
    const mat = new MeshStandardMaterial();
    const roots = [0, 1].map(() => {
      const root = new Group();
      const ring = new Mesh(geo, mat);
      ring.add(new Mesh(geo, new MeshBasicMaterial({ transparent: true }))); // its halo
      root.add(ring);
      scene.add(root);
      return root;
    });
    const b = new Batcher(scene, () => roots);
    b.trust = true;
    let halos = 0;
    scene.updateMatrixWorld();
    scene.onBeforeRender(renderer, scene, undefined as never, undefined as never, undefined as never, undefined as never);
    for (const r of roots) {
      const halo = r.children[0].children[0];
      let shown = halo.layers.mask !== 0;
      for (let o: Object3D | null = halo; o; o = o.parent) shown &&= o.visible;
      if (shown) halos++;
    }
    scene.onAfterRender(renderer, scene, undefined as never, undefined as never, undefined as never, undefined as never);
    expect(halos).toBe(2);
    b.dispose();
  });
});

describe('a copy of an instanced material (a hit flash)', () => {
  it('keeps its source key, wrapped once', () => {
    const src = new MeshStandardMaterial();
    const patch = (sh: { vertexShader: string }) => void (sh.vertexShader += '\n// patched');
    src.onBeforeCompile = patch as MeshStandardMaterial['onBeforeCompile'];
    instanceAware(src);
    const key = src.customProgramCacheKey();
    const copy = src.clone();
    copy.onBeforeCompile = src.onBeforeCompile;
    copy.customProgramCacheKey = src.customProgramCacheKey;
    instanceAware(copy);
    expect(copy.onBeforeCompile).toBe(src.onBeforeCompile);
    expect(copy.customProgramCacheKey()).toBe(key);
    expect(key).toBe(patch.toString());
    // a copy wrapping the source's patch in one of its own (a merged mesh's glow put out) keeps that one's key too
    const own = src.clone();
    const glowOut = ((sh, r) => src.onBeforeCompile.call(own, sh, r)) as MeshStandardMaterial['onBeforeCompile'];
    own.onBeforeCompile = glowOut;
    own.customProgramCacheKey = src.customProgramCacheKey;
    const before = own.customProgramCacheKey();
    instanceAware(own);
    expect(own.customProgramCacheKey()).toBe(before);
  });
});

describe('a copy made before its source was aware (Codex review 22/12)', () => {
  it('three\'s own key copied onto it counts as none: two patches, two keys', () => {
    const a = new MeshStandardMaterial();
    const b = new MeshStandardMaterial();
    a.onBeforeCompile = ((sh: { vertexShader: string }) => void (sh.vertexShader += '\n// a')) as MeshStandardMaterial['onBeforeCompile'];
    b.onBeforeCompile = ((sh: { vertexShader: string }) => void (sh.vertexShader += '\n// b')) as MeshStandardMaterial['onBeforeCompile'];
    for (const m of [a, b]) m.customProgramCacheKey = MeshStandardMaterial.prototype.customProgramCacheKey;
    instanceAware(a);
    instanceAware(b);
    expect(a.customProgramCacheKey()).not.toBe(b.customProgramCacheKey());
  });
});

describe('the warm-up drawn plain', () => {
  it('every batcher of the scene off for the draw, as it was after', () => {
    const scene = new Scene();
    const a = new Batcher(scene, () => []);
    const b = new Batcher(scene, () => []);
    b.off = true; // a dev's before/after
    let during: boolean[] = [];
    unbatched(scene, () => (during = [a.off, b.off]));
    expect(during).toEqual([true, true]);
    expect([a.off, b.off]).toEqual([false, true]);
    a.dispose();
    b.dispose();
  });
});
