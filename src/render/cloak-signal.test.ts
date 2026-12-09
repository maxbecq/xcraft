import { Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, ShaderLib, SphereGeometry, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { setCloak, type View } from './views';

// A Double's see-through copy (views.ts setCloak 'signal'), its shader as three would hand it to onBeforeCompile.
const compiled = (mat: MeshStandardMaterial | MeshBasicMaterial, lib: 'standard' | 'basic') => {
  const model = new Group();
  const mesh = new Mesh(new SphereGeometry(), mat);
  model.add(mesh);
  const v = { model } as unknown as View;
  setCloak(v, true, 'signal');
  const copy = mesh.material as MeshStandardMaterial;
  const shader = { uniforms: { ...ShaderLib[lib].uniforms }, vertexShader: ShaderLib[lib].vertexShader, fragmentShader: ShaderLib[lib].fragmentShader };
  copy.onBeforeCompile(shader as never, {} as WebGLRenderer);
  setCloak(v, false);
  expect(mesh.material).toBe(mat);
  return { copy, shader };
};

describe('le rendu « signal » du Double', () => {
  it('un matériau éclairé reçoit les glitchs, une seule fois déclarés', () => {
    const { copy, shader } = compiled(new MeshStandardMaterial(), 'standard');
    expect(copy.transparent).toBe(true);
    expect(shader.vertexShader).toContain('vSigBug = step');
    expect(shader.fragmentShader.match(/uniform float veinTime;/g)).toHaveLength(1);
    expect(shader.fragmentShader).toContain('sigEdge');
  });
  it('un matériau sans éclairage (lueur) reste une simple copie translucide : son shader compile', () => {
    const { copy, shader } = compiled(new MeshBasicMaterial(), 'basic');
    expect(copy.transparent).toBe(true);
    expect(shader.fragmentShader).not.toContain('vViewPosition');
    expect(shader.fragmentShader).not.toContain('sigEdge');
    expect(shader.vertexShader).not.toContain('vSigBug');
  });
});
