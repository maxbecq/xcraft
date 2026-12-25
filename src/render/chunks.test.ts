import { BufferAttribute, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { chunkStatic, pickCopy, still } from './chunks';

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

  it('gives each square its own vertices when asked, no list made: every triangle once, its other values with it', () => {
    const root = new Group();
    const g = ground().toNonIndexed();
    g.setAttribute('normal', new BufferAttribute(Int16Array.from({ length: g.attributes.position.count * 4 }, (_, i) => i % 32767), 4, true));
    const sum = (m: Mesh[], name: string) => m.reduce((n, p) => n + (p.geometry.attributes[name].array as Float32Array).reduce((a, b) => a + b, 0), 0);
    const whole = new Mesh(g, new MeshBasicMaterial());
    root.add(whole);
    expect(chunkStatic(root, 24, 100, true)).toBe(1);
    const parts = root.children as Mesh[];
    expect(parts).toHaveLength(16);
    expect(parts.every((p) => !p.geometry.index && p.geometry.attributes.normal.normalized && p.geometry.attributes.normal.array instanceof Int16Array)).toBe(true);
    expect(parts.reduce((n, p) => n + p.geometry.attributes.position.count, 0)).toBe(g.attributes.position.count);
    for (const name of ['position', 'normal', 'uv']) expect(sum(parts, name)).toBeCloseTo(sum([whole], name), 3);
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

describe('pickCopy', () => {
  it('meets the same ground as the meshes it copies, moved and cut or not', async () => {
    const { Raycaster, Vector3, DoubleSide } = await import('three');
    const root = new Group();
    const land = new Mesh(new PlaneGeometry(96, 96, 48, 48).rotateX(-Math.PI / 2).translate(48, 0, 48), new MeshBasicMaterial());
    const wall = new Mesh(new PlaneGeometry(10, 4).toNonIndexed().translate(30, 2, 0), new MeshBasicMaterial({ side: DoubleSide }));
    wall.position.set(0, 0, 40);
    root.add(land, wall);
    const copy = pickCopy(root, 8);
    expect(copy.children.length).toBeGreaterThan(2);
    const ray = new Raycaster();
    for (const [o, d] of [[[60, 50, 90], [-0.5, -0.6, -0.6]], [[30, 3, 60], [0, -0.1, -1]], [[10, 30, 10], [0.3, -1, 0.2]]] as const) {
      ray.set(new Vector3(...o), new Vector3(...d).normalize());
      const want = ray.intersectObject(root)[0]?.point;
      const got = ray.intersectObject(copy)[0]?.point;
      expect(got && want && got.distanceTo(want)).toBeLessThan(1e-6);
    }
  });
  it('leaves out a mesh drawn for the eye only (a natural bridge\'s wing): a ray goes through it to the ground', async () => {
    const { Raycaster, Vector3 } = await import('three');
    const root = new Group();
    const land = new Mesh(new PlaneGeometry(32, 32).rotateX(-Math.PI / 2).translate(16, 0, 16), new MeshBasicMaterial());
    const wing = new Mesh(new PlaneGeometry(32, 32).rotateX(-Math.PI / 2).translate(16, 2, 16), new MeshBasicMaterial());
    wing.userData.noPick = true;
    root.add(land, wing);
    const ray = new Raycaster(new Vector3(10, 10, 10), new Vector3(0, -1, 0));
    expect(ray.intersectObject(pickCopy(root, 8))[0]?.point.y).toBeCloseTo(0);
  });
});

describe('still', () => {
  it('places what it holds once, then what is added later, and is passed by each frame', () => {
    const scene = new Group();
    const root = new Group();
    const mesh = new Mesh();
    root.position.x = 5;
    root.add(mesh);
    scene.add(root);
    still(root);
    expect(mesh.matrixWorld.elements[12]).toBe(5);
    const late = new Mesh();
    late.position.x = 2;
    root.add(late);
    expect(late.matrixWorld.elements[12]).toBe(7);
    mesh.position.x = 1;
    scene.updateMatrixWorld();
    expect(mesh.matrixWorld.elements[12]).toBe(5);
  });
});
