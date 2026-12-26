import { Box3, BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Object3D, SkinnedMesh, Vector3 } from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { beforeAll, expect, it } from 'vitest';
import { findRig, procRig, RIGS } from './godrig';
import { BOW_TAIL, BOW_TIP, boltEnd, bowLine, layBow, levelBow, PLESIO_LAID, plesioBow, type PlesioBow, stepBow } from './plesiobow';

// Node's file system, reached at run time (the project carries no Node types): the files as served.
const fs = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fs)) as { readFileSync(path: string): Uint8Array };

interface Gltf {
  nodes: { name: string; translation?: number[]; scale?: number[]; children?: number[]; mesh?: number }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; normalized?: boolean }[];
  bufferViews: { extensions: { EXT_meshopt_compression: { byteOffset?: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string } } }[];
}
let make: (bank?: number) => { model: Group; bow: PlesioBow };
let nodes: Object3D[];

/** The game's own file, its positions only, rigged as in play. */
beforeAll(async () => {
  await MeshoptDecoder.ready;
  const b = readFileSync('public/models/plesiosaure-meshy.glb');
  const n = new DataView(b.buffer, b.byteOffset).getUint32(12, true);
  const j = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + n))) as Gltf;
  const bin = b.subarray(28 + n);
  const read = (i: number, wide: number) => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView].extensions.EXT_meshopt_compression;
    const raw = new Uint8Array(v.count * v.byteStride);
    MeshoptDecoder.decodeGltfBuffer(raw, v.count, v.byteStride, bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength), v.mode, v.filter);
    const d = new DataView(raw.buffer), out: number[] = [];
    const [size, get, top] = a.componentType === 5122 ? [2, (o: number) => d.getInt16(o, true), 32767] : a.componentType === 5123 ? [2, (o: number) => d.getUint16(o, true), 65535] : [4, (o: number) => (a.componentType === 5126 ? d.getFloat32(o, true) : d.getUint32(o, true)), 1];
    for (let k = 0; k < a.count; k++) for (let c = 0; c < wide; c++) out.push(get((a.byteOffset ?? 0) + k * (wide > 1 ? v.byteStride : size) + c * size) / (a.normalized ? top : 1));
    return out;
  };
  const mat = new MeshStandardMaterial({ name: 'meshy' });
  make = (bank = 0.2) => {
    nodes = j.nodes.map((q) => {
      const p = q.mesh === undefined ? undefined : j.meshes[q.mesh].primitives[0];
      const g = new BufferGeometry();
      if (p) (g.setAttribute('position', new BufferAttribute(new Float32Array(read(p.attributes.POSITION, 3)), 3)), g.setIndex(read(p.indices, 1)));
      const o = Object.assign(p ? new Mesh(g, mat) : new Object3D(), { name: q.name });
      o.position.fromArray(q.translation ?? [0, 0, 0]);
      o.scale.fromArray(q.scale ?? [1, 1, 1]);
      return o;
    });
    j.nodes.forEach((q, i) => q.children?.forEach((c) => nodes[i].add(nodes[c])));
    const scene = new Group();
    scene.add(...nodes.filter((o) => !o.parent));
    procRig(scene, RIGS.plesiosaure);
    const rig = findRig(scene, 1, 0)!;
    // as it flies: banked, nose down a little, turned, at the game's size
    const model = new Group();
    model.add(scene);
    scene.scale.setScalar(1.65);
    scene.rotation.set(0.06, 0.7, bank);
    model.position.set(12, 5.7, 12);
    return { model, bow: plesioBow(scene, rig)! };
  };
});

const skinOf = (m: Object3D) => {
  const all: SkinnedMesh[] = [];
  m.traverse((o) => void ((o as SkinnedMesh).isSkinnedMesh && all.push(o as SkinnedMesh)));
  return all;
};

it('its body and its crossbow are drawn as one mesh, at rest where the file puts them', () => {
  const { model, bow } = make();
  expect(skinOf(model).length).toBe(1);
  const pos = bow.skin.geometry.getAttribute('position');
  const at = new Vector3();
  let off = 0;
  for (let i = 0; i < pos.count; i++) off = Math.max(off, bow.skin.getVertexPosition(i, at).distanceTo(new Vector3().fromBufferAttribute(pos, i)));
  expect(off).toBeLessThan(1e-4);
  const find = (n: string) => nodes.find((o) => o.name === n)!;
  expect([find('pointe'), find('talon')].map((o) => o.position.toArray().map((x) => +x.toFixed(3)))).toEqual([BOW_TIP, BOW_TAIL]);
  expect(find('couronne').position.distanceTo(bow.crown.getWorldPosition(new Vector3()))).toBeLessThan(1e-6);
});

it('its bolt leaves on the line of its crossbow: on the ground, in the air, ahead, to its side, behind, right under it (the user 25/12)', () => {
  const [banked, level] = [make().bow, make(0).bow];
  let worst = 0;
  for (const y of [0.5, 1.75, 3, 6.2])
    for (let a = 0; a < 360; a += 15)
      for (const d of [0.05, 0.6, 1.5, 2.2, 3, 4]) {
        const to = new Vector3(12 + d * Math.sin((a * Math.PI) / 180), y, 12 + d * Math.cos((a * Math.PI) / 180));
        const bow = y < 5 ? banked : level; // at a flyer, its bolt waits for it to come level (units.ts loose)
        layBow(bow, to);
        const { tip, tail } = bowLine(bow);
        const way = tip.clone().sub(tail).normalize();
        const end = boltEnd(tip, way, to);
        // a flyer nearer, higher than its crossbow can rise: struck lower on its body, still on its line
        if (y < 5 || d > 2) worst = Math.max(worst, (way.angleTo(to.clone().sub(tip)) * 180) / Math.PI);
        expect((way.angleTo(end.sub(tip)) * 180) / Math.PI).toBeLessThan(0.01);
      }
  expect(worst).toBeLessThan(0.5);
});

it('comes round to its foe before its shot; dead, it is back level', () => {
  const { bow } = make();
  const to = new Vector3(9, 0.5, 10);
  for (let i = 0; i < 90; i++) stepBow(bow, to, 0.13, 0, 0);
  const { tip, tail } = bowLine(bow);
  expect(tip.clone().sub(tail).angleTo(to.sub(tip))).toBeLessThan(0.005);
  const pos = bow.skin.geometry.getAttribute('position');
  const box = () => {
    const b = new Box3(), p = new Vector3();
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) < -0.05) b.expandByPoint(bow.skin.getVertexPosition(i, p));
    return b;
  };
  levelBow(bow, 1);
  expect(box().min.y).toBeGreaterThan(-0.06);
});

it('dead, its crossbow stays over the ground whichever way it was turned', () => {
  const { model, bow } = make();
  const body = model.children[0];
  const own = ['couronne', 'fourche', 'arbalete', 'arc_g', 'arc_d', 'corde'].map((n) => bow.skin.skeleton.bones.findIndex((b) => b.name === `grig_${n}`));
  const { skinIndex, skinWeight } = bow.skin.geometry.attributes;
  const p = new Vector3();
  let low = Infinity;
  for (const side of [-1, 1]) {
    // as units.ts lays it: tilted, flattened, raised
    model.position.set(0, 0, 0);
    body.rotation.set(0, 0, side * 0.4);
    body.scale.set(1.65, 1.65 * 0.45, 1.65);
    body.position.y = PLESIO_LAID * 1.65;
    for (let yaw = 0; yaw < 360; yaw += 15) {
      bow.yaw = (yaw * Math.PI) / 180;
      levelBow(bow, 1);
      model.updateMatrixWorld(true);
      for (let i = 0; i < skinIndex.count; i++)
        for (let c = 0; c < 4; c++)
          if (skinWeight.getComponent(i, c) > 0.5 && own.includes(skinIndex.getComponent(i, c))) low = Math.min(low, bow.skin.localToWorld(bow.skin.getVertexPosition(i, p)).y);
    }
  }
  expect(low).toBeGreaterThan(0);
  expect(low).toBeLessThan(0.02); // nor hung in the air
});
