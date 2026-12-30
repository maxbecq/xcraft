import { Mesh, type Object3D, Scene } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildMap, DEFAULT_MAP, mapFile } from '../maps';
import { FP } from '../sim/fixed';
import { World } from '../sim/world';
import { spellSamples } from './effects';
import { EntityRenderer } from './units';

beforeEach(() => {
  const picture = (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
  const ctx = new Proxy({ createImageData: picture, getImageData: (_x: number, _y: number, w: number, h: number) => picture(w, h) } as Record<string, unknown>, { get: (o: Record<string, unknown>, k: string) => (o[k] ??= () => ctx) });
  vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => ctx }), createElementNS: () => ({ style: {}, addEventListener() {}, removeEventListener() {} }) });
});
afterEach(() => vi.unstubAllGlobals());

it.each(['humains', 'isdaris', 'dieux', 'z'])("the warm-up gets what the spells of %s draw, kept and in no scene", (faction) => {
  const samples = spellSamples(faction);
  expect(samples.length).toBeGreaterThan(0);
  for (const o of samples) expect([o.parent, o.userData.keep]).toEqual([null, true]);
});

it('each look a spell gives the catalogue is taken off again, nothing left changed', () => {
  const map = buildMap(mapFile(DEFAULT_MAP), 2);
  const w = new World(map, 2);
  for (const type of ['walkyrie', 'nain', 'belluaire', 'druide', 'zespion', 'quadripode', 'thor', 'sphinx', 'gaia', 'portail', 'elemeau', 'drake', 'golem', 'furieux']) w.spawn(type, 0, 30 * FP, 30 * FP).buildLeft = 0;
  const shapes = new EntityRenderer(new Scene(), map);
  shapes.sync(w, 0, new Set(), 0, () => true, () => true);
  const state = () => {
    const out: [Object3D, unknown, boolean, boolean, unknown][] = [];
    for (const root of shapes.roots) root.traverse((o) => out.push([o, (o as Mesh).material, o.visible, o.castShadow, o.userData.noAo]));
    return out;
  };
  const same = (a: ReturnType<typeof state>, b: ReturnType<typeof state>) => a.length === b.length && a.every((x, i) => x.every((y, j) => y === b[i][j]));
  const before = state();
  let looks = 0;
  for (const _ of shapes.spellLooks()) {
    looks++;
    expect(same(before, state())).toBe(false);
  }
  expect(looks).toBeGreaterThanOrEqual(12); // five see-through ones, the aura, stone, hologram, link, balls, uprooted tree, egg, the Golem's
  expect(same(before, state())).toBe(true);
});
