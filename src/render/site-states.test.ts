import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, Scene } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import type { GameMap } from '../map';
import type { BuildingDef } from '../data';
import { createMatch } from '../sim/setup';
import { FP, ticks } from '../sim/fixed';
import { templates } from './models';
import { SITE_STATES, siteModels, siteState } from './site-states';
import { decks, SiteShift } from './sites';
import { EntityRenderer } from './units';
import type { View } from './views';

// Node's file system, reached at run time (the project carries no Node types): the files as served.
const fs = 'node:fs';
const { existsSync } = (await import(/* @vite-ignore */ fs)) as { existsSync(path: string): boolean };

afterEach(() => (vi.unstubAllGlobals(), vi.restoreAllMocks(), templates.clear()));

it('the state follows the work: the first to 45 %, the second after, the building only once finished', () => {
  expect([0, 0.2, 0.4499, 0.45, 0.8, 0.9999, 1].map((p) => siteState('caserne', p))).toEqual([0, 0, 0, 1, 1, 1, 2]);
  expect(siteState('grenier', 0.3)).toBe(0);
});

it('each type has one or two states, in order up to the end of the work, and their models', () => {
  for (const [type, ends] of Object.entries(SITE_STATES)) {
    expect([1, 2]).toContain(ends.length);
    expect(ends.at(-1)).toBe(1);
    expect([...ends].sort((a, b) => a - b)).toEqual(ends);
    for (const m of siteModels(type)) expect(existsSync(`public/models/${m}-meshy.glb`)).toBe(true);
  }
});

it('planks and dust are over within a second, on the decks', () => {
  const deck = new Group().add(new Mesh(new BoxGeometry(2, 1, 2)));
  deck.position.y = 0.5;
  const spots = decks(deck, 6);
  expect(spots).toHaveLength(6);
  for (const p of spots) expect(p.y).toBeCloseTo(1);
  for (const done of [false, true]) {
    const s = new SiteShift(spots, 1.5, new Color(), done);
    expect(s.idle).toBe(false);
    for (let t = 0; t < 1; t += 1 / 60) s.step(1 / 60);
    expect(s.idle).toBe(true);
    s.dispose();
  }
});

/** A Caserne's site drawn in a small world; its models plain boxes, named after them. */
function site(type = 'caserne', faction: 'humains' | 'z' = 'humains') {
  const ctx = new Proxy({}, { get: (o: Record<string, unknown>, k: string) => (o[k] ??= () => ctx) });
  vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => ctx }) });
  let clock = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  for (const [name, h] of [['caserne', 3], ['caserne-etat1', 1], ['caserne-etat2', 2], ['grenier', 2]] as const) {
    const mesh = new Mesh(new BoxGeometry(name.includes('etat') ? 3.2 : 2.6, h, 2.6).translate(0, h / 2, 0), new MeshStandardMaterial());
    mesh.name = name;
    templates.set(name, new Group().add(mesh));
  }
  const map: GameMap = { width: 40, height: 40, level: new Uint8Array(1600), ramp: new Array(1600).fill(null), rampStep: new Uint8Array(1600) };
  const w = createMatch([faction, 'z']);
  w.entities.clear();
  const b = w.spawn(type, 0, 20 * FP, 20 * FP);
  const total = ticks((b.def as BuildingDef).buildTime);
  const r = new EntityRenderer(new Scene(), map) as unknown as { views: Map<number, View>; settling: SiteShift[]; ruinQueue: { v: View }[]; sync: EntityRenderer['sync'] };
  const draw = (p: number, seen = true) => {
    b.buildLeft = Math.round((1 - p) * total);
    clock += 16;
    r.sync(w, 1, new Set(), 1, () => seen, () => seen);
    const names: string[] = [];
    const v = r.views.get(b.id);
    v?.model.traverse((o) => void (o instanceof Mesh && names.push(o.name)));
    return { names, v, scale: v?.model.scale.y, shifts: r.settling.length };
  };
  return { w, b, r, draw, wait: (ms: number) => (clock += ms) };
}

it('one state alone in the view, at its own size, planks and dust as it passes to the next and at the end', () => {
  const { draw } = site();
  expect(draw(0.1)).toMatchObject({ names: ['caserne-etat1'], scale: 1, shifts: 0 });
  expect(draw(0.44)).toMatchObject({ names: ['caserne-etat1'], scale: 1, shifts: 0 });
  expect(draw(0.5)).toMatchObject({ names: ['caserne-etat2'], scale: 1, shifts: 1 });
  expect(draw(0.9)).toMatchObject({ names: ['caserne-etat2'], scale: 1, shifts: 1 });
  const end = draw(1);
  expect(end).toMatchObject({ names: ['caserne'], scale: 1, shifts: 2 });
  expect(end.v!.stages).toBeUndefined();
});

it('out of sight the state last seen stays; seen again, the present one shows without planks or dust', () => {
  const { draw, wait } = site();
  draw(0.3);
  expect(draw(0.8, false).names).toEqual(['caserne-etat1']);
  wait(3000);
  expect(draw(0.8)).toMatchObject({ names: ['caserne-etat2'], shifts: 0 });
});

it('destroyed, the state standing breaks up; cancelled, nothing does', () => {
  for (const cancel of [false, true]) {
    const { w, b, r, draw } = site();
    draw(0.5);
    w.entities.delete(b.id);
    if (cancel) w.cancelled.add(b.id);
    const v = r.views.get(b.id)!;
    r.sync(w, 1, new Set(), 1, () => true, () => true);
    const names: string[] = [];
    v.model.traverse((o) => void (o instanceof Mesh && o.visible && names.push(o.name)));
    if (!cancel) expect(names).toEqual(['caserne-etat2']);
    expect(v.root.parent !== null).toBe(!cancel);
    vi.restoreAllMocks();
  }
});

it('a type without states keeps the common scaffolding', () => {
  const { v } = site('grenier').draw(0.3);
  expect(v!.stages).toBeUndefined();
  expect(v!.site!.storeys.length).toBeGreaterThan(1);
});
