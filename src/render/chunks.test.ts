import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { chunkStatic } from './chunks';

describe('chunkStatic', () => {
  const ground = () => new PlaneGeometry(96, 96, 96, 96).rotateX(-Math.PI / 2).translate(48, 0, 48);

  it('cuts a big mesh into squares that share its vertices and keep every triangle once, each with its own bounds', () => {
    const root = new Group();
    const mat = new MeshBasicMaterial();
    const whole = new Mesh(ground(), mat);
    whole.receiveShadow = true;
    whole.userData.noPick = true;
    root.add(whole);
    expect(chunkStatic(root, 24, 100)).toBe(1);
    expect(root.children).toHaveLength(16);
    const parts = root.children as Mesh[];
    expect(parts.reduce((n, p) => n + p.geometry.index!.count, 0)).toBe(whole.geometry.index!.count);
    for (const p of parts) {
      expect(p.material).toBe(mat);
      expect(p.geometry.attributes.position).toBe(whole.geometry.attributes.position);
      expect(p.receiveShadow && p.userData.noPick).toBe(true);
      expect(p.geometry.boundingSphere!.radius).toBeLessThan(24);
      expect(p.parent).toBe(root);
    }
  });

  it('leaves small meshes, multi-material ones and lone squares whole', () => {
    const root = new Group();
    const multi = new Mesh(ground(), [new MeshBasicMaterial()]);
    multi.geometry.addGroup(0, Infinity, 0);
    const small = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 0, 1], 3));
    root.add(multi, new Mesh(small), new Mesh(ground()));
    expect(chunkStatic(root, 24, 2000)).toBe(0); // 18 432 triangles over 16 squares: 1 152 a square
    expect(root.children).toHaveLength(3);
  });
});
