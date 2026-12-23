import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import type { GameMap } from '../map';
import { createMatch } from '../sim/setup';
import { FP } from '../sim/fixed';
import { EntityRenderer } from './units';

const map: GameMap = { width: 8, height: 8, level: new Uint8Array(64), ramp: new Array(64).fill(null), rampStep: new Uint8Array(64) };
afterEach(() => vi.unstubAllGlobals());

/** A site drawn, then gone from the world by `end`: how many buildings break up, and whether its model is still there. */
function gone(end: 'cancel' | 'destroyed' | 'folded') {
  const ctx = new Proxy({}, { get: (o: Record<string, unknown>, k: string) => (o[k] ??= () => ctx) });
  vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => ctx }) });
  const w = createMatch(['humains', 'z']);
  const b = w.spawn('grenier', 0, 20 * FP, 20 * FP);
  b.buildLeft = 100;
  if (end === 'cancel') w.step([{ player: 0, kind: 'cancel', ids: [b.id] }]);
  else {
    if (end === 'folded') w.folded.add(b.id);
    b.hp = 0;
    w.step([]);
  }
  expect(w.entities.has(b.id)).toBe(false);
  // The sound of a building falling goes with the deaths.
  expect(w.deaths.some((d) => d.id === b.id)).toBe(end !== 'cancel');
  // Only what is gone is drawn here.
  w.entities.clear();
  const scene = new Scene();
  const renderer = new EntityRenderer(scene, map) as unknown as { views: Map<number, unknown>; ruinQueue: unknown[]; ruins: unknown[]; folding: unknown[]; foldStep(f: unknown, dt: number): boolean; sync: EntityRenderer['sync'] };
  const root = new Group();
  const model = new Group();
  model.add(new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial()));
  root.add(model);
  scene.add(root);
  renderer.views.set(b.id, { type: 'grenier', unit: false, owner: 0, root, model, ring: new Mesh() });
  renderer.sync(w, 1, new Set(), 0, () => true, () => true);
  const shown = root.parent === scene;
  for (let i = 0; i < 10; i++) renderer.folding = renderer.folding.filter((f) => renderer.foldStep(f, 0.1));
  return { broken: renderer.ruinQueue.length + renderer.ruins.length, shown, after: root.parent === scene };
}

it('a site cancelled goes at once, one the enemy destroys still breaks up (backlog 467)', () => {
  expect(gone('cancel')).toEqual({ broken: 0, shown: false, after: false });
  expect(gone('destroyed').broken).toBe(1);
});

it('a Porte temporelle shut by an order closes on itself, then goes, without breaking up (Adrien 23/12)', () => {
  expect(gone('folded')).toEqual({ broken: 0, shown: true, after: false });
});
