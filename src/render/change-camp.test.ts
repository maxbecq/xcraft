import { Color, type Mesh, type MeshBasicMaterial, type Object3D, Scene } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { buildMap, DEFAULT_MAP, mapFile } from '../maps';
import { createMatch, sandboxSides } from '../sim/setup';
import { EntityRenderer } from './units';

afterEach(() => vi.unstubAllGlobals());

it('the other camp played (Bac à sable): every body made afresh once, friends and foes in their new ring colours', () => {
  const ctx = new Proxy({}, { get: (o: Record<string, unknown>, k: string) => (o[k] ??= () => ctx) });
  vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => ctx }) });
  const w = createMatch(['humains', 'z']);
  sandboxSides(w);
  const scene = new Scene();
  const r = new EntityRenderer(scene, buildMap(mapFile(DEFAULT_MAP), 2)) as unknown as { views: Map<number, { root: Object3D; ring: Object3D }>; sync: EntityRenderer['sync']; reset(): void };
  const draw = (player: number) => r.sync(w, 1, new Set(), player, () => true, () => true);
  const colour = (id: number) => new Color((((r.views.get(id)!.ring.userData.coreMesh as Mesh).material) as MeshBasicMaterial).color).getHex();
  w.step([]);
  draw(0);
  const [mine, foe] = [0, 1].map((o) => [...w.entities.values()].find((e) => e.owner === o)!.id);
  const [own, enemy] = [colour(mine), colour(foe)];
  expect(own).not.toBe(enemy);
  const drawn = scene.children.length;
  const before = r.views.get(mine)!.root;
  w.step([{ player: 0, kind: 'camp', ids: [] }]);
  r.reset();
  draw(1);
  expect([colour(mine), colour(foe)]).toEqual([enemy, own]);
  expect(before.parent).toBeNull();
  expect(r.views.size).toBe(w.entities.size);
  expect(scene.children.length).toBe(drawn);
});
