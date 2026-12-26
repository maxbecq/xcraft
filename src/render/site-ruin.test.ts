import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { NodeIO } from '@gltf-transform/core';
import { MeshoptDecoder } from 'meshoptimizer';
import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Object3D, Scene, Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import type { GameMap } from '../map';
import { Scaffold } from './scaffold';
import { SCAFFOLDED, scaffoldModel } from './site-states';
import { EntityRenderer } from './units';

afterEach(() => (vi.restoreAllMocks(), vi.unstubAllGlobals()));

/** A scaffolding as served: its shapes alone, no texture. */
async function served(type: string): Promise<Group> {
  await MeshoptDecoder.ready;
  const root = (await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read(`public/models/${scaffoldModel(type)}-meshy.glb`)).getRoot();
  const out = new Group();
  for (const n of root.listNodes()) {
    const p = n.getMesh()?.listPrimitives()[0];
    let o = new Object3D();
    if (p) {
      const g = new BufferGeometry();
      for (const [as, name] of [['POSITION', 'position'], ['_PIECE', '_piece']]) {
        const a = p.getAttribute(as);
        if (a) g.setAttribute(name, new BufferAttribute(new Float32Array(a.getArray()!), a.getElementSize()));
      }
      g.setIndex(new BufferAttribute(new Uint32Array(p.getIndices()!.getArray()!), 1));
      g.computeVertexNormals();
      o = new Mesh(g, Object.assign(new MeshStandardMaterial(), { name: n.getName() }));
    }
    o.name = n.getName();
    o.position.fromArray(n.getTranslation());
    out.add(o);
  }
  return out;
}

type Piece = { obj: Object3D; landed: number };
type Internals = { ruinQueue: { v: unknown; id: number; wait: number }[]; ruins: { age: number; fall?: { pieces: Piece[] } }[]; ruinStarts(dt: number): void; collapse(r: unknown, f: unknown, dt: number): void };

// (the user 18/12: « les projectiles lointains doivent être petits. Les gros restent proches »)
it('a site destroyed: its hoist in small parts, none bigger than a quarter of its wheel come down over a tile from it', async () => {
  const map: GameMap = { width: 20, height: 20, level: new Uint8Array(400), ramp: new Array(400).fill(null), rampStep: new Uint8Array(400) };
  const ctx = new Proxy({}, { get: (o: Record<string, unknown>, k: string) => (o[k] ??= () => ctx) });
  vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => ctx }) });
  vi.spyOn(performance, 'now').mockReturnValue(0);
  let seed = 1; // the same falls at every run
  vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const type of SCAFFOLDED) {
    const file = await served(type);
    const wheel = (file.getObjectByName('roue') as Mesh).geometry;
    wheel.computeBoundingBox();
    const tall = new Box3().setFromObject(file.getObjectByName('treuil')!).getSize(new Vector3()).y;
    const quarter = wheel.boundingBox!.max.y * Math.SQRT2;
    let far = 0, whole = 0, seen = 0;
    for (let k = 0; k < 24; k++) {
      const scaffold = new Scaffold(file.clone(), 60);
      scaffold.work(0.15 + 0.035 * k);
      scaffold.wreck();
      const model = new Group();
      model.add(new Mesh(new BoxGeometry(2.6, 1.6, 2.4, 6, 4, 6).translate(0, 0.8, 0), new MeshStandardMaterial()), scaffold.root);
      const root = new Group().add(model);
      root.position.set(10, 0, 10);
      const scene = new Scene().add(root);
      const site = new Box3().setFromObject(root);
      const r = new EntityRenderer(scene, map) as unknown as Internals;
      r.ruinQueue.push({ v: { type, root, model, stages: { scaffold } }, id: k, wait: 0 });
      r.ruinStarts(1 / 60);
      const ruin = r.ruins[0];
      for (const p of ruin.fall!.pieces.slice(1)) p.obj.traverse((o) => {
        if (o instanceof Mesh && ['roue', 'treuil'].includes(o.material.name)) whole = Math.max(whole, new Box3().setFromObject(p.obj, true).getSize(new Vector3()).y);
      });
      const down = new Set<Piece>();
      for (let t = 0; t < 240; t++) {
        ruin.age += 1 / 60;
        r.collapse(ruin, ruin.fall, 1 / 60);
        for (const p of ruin.fall!.pieces) {
          if (p.landed < 0 || down.has(p)) continue;
          down.add(p);
          const b = new Box3().setFromObject(p.obj, true);
          if (b.getSize(new Vector3()).length() < quarter) continue;
          seen++;
          const c = b.getCenter(new Vector3()).setY(site.min.y);
          far = Math.max(far, site.distanceToPoint(c));
        }
      }
    }
    expect(seen).toBeGreaterThan(20);
    expect(far).toBeLessThan(1);
    expect(whole).toBeLessThan(Math.max(0.7 * tall, 1)); // its longest beam
  }
});
