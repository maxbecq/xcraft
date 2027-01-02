import { Box3, BoxGeometry, BufferAttribute, type BufferGeometry, Color, Group, Mesh, MeshStandardMaterial, type Object3D, Scene, Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { afterEach, expect, it, vi } from 'vitest';
import type { GameMap } from '../map';
import { type BuildingDef, DEFS, LOOK_SCALE } from '../data';
import { createMatch } from '../sim/setup';
import { FP, ticks } from '../sim/fixed';
import { sameBody, templates } from './models';
import { Scaffold } from './scaffold';
import { COMING } from './firstdraw';
import { EVOLVED, HOIST_AT, OWN_PARTS, SCAFFOLDED, scaffoldModel, SITE_STATES, siteFiles, siteState } from './site-states';
import { siteDust } from './sites';
import { EntityRenderer } from './units';
import type { View } from './views';

// Node's file system, reached at run time (the project carries no Node types): the files as served.
const fs = 'node:fs';
const { existsSync, readFileSync } = (await import(/* @vite-ignore */ fs)) as { existsSync(path: string): boolean; readFileSync(path: string): Uint8Array };

afterEach(() => (vi.unstubAllGlobals(), vi.restoreAllMocks(), templates.clear(), SCAFFOLDED.add('caserne')));

it('the state follows the work, one third each, the building only once finished', () => {
  expect([0, 0.2, 0.3299, 0.33, 0.6599, 0.66, 0.9999, 1].map((p) => siteState('caserne', p))).toEqual([0, 0, 0, 1, 1, 2, 2, 3]);
  expect(siteState('grandealchimisterie', 0.3)).toBe(0);
});

it('each type has its states in order up to the end of the work, and their models', () => {
  for (const [type, ends] of Object.entries(SITE_STATES)) {
    expect((DEFS[type] as BuildingDef).morphOnly).toBeFalsy(); // built from scratch, never an evolution
    expect(ends.at(-1)).toBe(1);
    expect([...ends].sort((a, b) => a - b)).toEqual(ends);
    for (const m of siteFiles(type)) expect(existsSync(`public/models/${m}-meshy.glb`)).toBe(true);
  }
});

/** What a served model says of itself (its glTF header). */
function gltf(name: string, made = '-meshy') {
  const bytes = readFileSync(`public/models/${name}${made}.glb`);
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true))));
}

// (« meshy.001 », as Blender names a copy: no team colour, and half as light as the finished building)
it("a site's models are painted as the finished building is: their one material is « meshy », the one the game knows", () => {
  for (const type of [...Object.keys(SITE_STATES), ...EVOLVED]) for (const m of siteFiles(type)) expect(gltf(m).materials.map((k: { name: string }) => k.name), m).toEqual(['meshy']);
});

it("a scaffolding's model, as served, holds its pieces' ranks and its hoist's parts", () => {
  for (const type of [...SCAFFOLDED, ...EVOLVED]) {
    const j = gltf(scaffoldModel(type));
    const names = j.nodes.map((n: { name: string }) => n.name);
    expect(names).toEqual(expect.arrayContaining(['echafaudage', 'roue', 'treuil', 'charge', 'corde', 'charge_haut']));
    expect(j.meshes[j.nodes[names.indexOf('echafaudage')].mesh].primitives[0].attributes).toHaveProperty('_PIECE');
  }
});

it('the dust of an evolution\'s new parts is over within a second', () => {
  const dust = siteDust(1.5, new Color());
  expect(dust.idle).toBe(false);
  for (let t = 0; t < 1; t += 1 / 60) dust.step(1 / 60);
  expect(dust.idle).toBe(true);
  dust.dispose();
});

/** Ten one-box pieces, one above the other, their triangles out of order; and a hoist. */
function scaffolding(): Group {
  const boxes = Array.from({ length: 10 }, (_, i) => {
    const g = new BoxGeometry(3.4, 0.2, 3.4).translate(0, 0.1 + i * 0.3, 0);
    return g.setAttribute('_piece', new BufferAttribute(new Float32Array(g.attributes.position.count).fill(i), 1));
  });
  const o = new Group();
  const add = (name: string, geometry: BufferGeometry, y = 0) => {
    const m = new Mesh(geometry, new MeshStandardMaterial());
    m.name = name;
    m.position.y = y;
    return o.add(m), m;
  };
  add('echafaudage', mergeGeometries(boxes.reverse()));
  add('roue', new BoxGeometry(), 1);
  add('charge', new BoxGeometry(0.2, 0.2, 0.2), 0.3);
  add('corde', new BoxGeometry(0.02, 1, 0.02).translate(0, -0.5, 0), 3);
  const top = new Group();
  top.name = 'charge_haut';
  top.position.y = 2.5;
  o.add(top);
  return o;
}
const part = (o: Object3D, name: string) => o.getObjectByName(name) as Mesh;

it('the scaffolding goes up piece by piece from the bottom, each rising to its place at its own size', () => {
  const file = scaffolding();
  const before = new Scaffold(file.clone(), 20);
  before.work(1), before.release(); // its geometries lent again
  const root = file.clone();
  const s = new Scaffold(root, 20);
  const body = part(root, 'echafaudage');
  const movers = root.children.filter((o): o is Mesh => o instanceof Mesh && !o.name);
  let last = 0;
  const seen = new Map<number, number>();
  for (let p = 0; p <= 1; p += 1 / 2000) {
    s.work(p);
    expect(s.up).toBeGreaterThanOrEqual(last);
    if (s.up !== last) seen.clear();
    last = s.up;
    // the health bar stands over it: its highest piece, or the wheel's top (1.5), whichever way the wheel is turned
    root.updateMatrixWorld(true);
    expect(new Box3().setFromObject(root).max.y).toBeCloseTo(Math.max(3, 0.2 + (s.up - 1) * 0.3));
    expect(body.geometry.boundingBox!.max.y).toBeCloseTo(Math.max(1.5, 0.2 + (s.up - 1) * 0.3));
    movers.forEach((m, k) => {
      if (!m.visible) return;
      expect(m.scale.y).toBe(1);
      expect(m.position.y).toBeLessThanOrEqual(1e-9); // from under its place
      expect(m.position.y).toBeGreaterThanOrEqual((seen.get(k) ?? -Infinity) - 1e-9); // and only up
      seen.set(k, m.position.y);
      // the piece drawn is the one next up: its own twelve triangles, at its height
      const { start, count } = m.geometry.drawRange;
      expect(count).toBe(36);
      const y = m.geometry.attributes.position.getY(m.geometry.index!.getX(start));
      expect(Math.abs(y - 0.1 - (s.up + k) * 0.3)).toBeCloseTo(0.1);
    });
  }
  expect(s.up).toBe(10);
  expect(movers.some((m) => m.visible)).toBe(false);
  const heights: number[] = [];
  for (let k = 0; k <= 1; k += 0.1) s.down(k), heights.push(s.up);
  expect(heights).toEqual([...heights].sort((a, b) => b - a));
  s.down(1);
  expect(body.visible).toBe(false);
  // a hoist within the walls gone at once, never through the finished roof; one outside, a little later
  expect([false, true].map((inside) => (s.down(0, inside), part(root, 'roue').visible))).toEqual([true, false]);
});

it('the wheel turns and its load goes up with the work, both still while it is', () => {
  const root = scaffolding();
  const s = new Scaffold(root, 20);
  const at = (p: number) => (s.work(p), { turn: part(root, 'roue').quaternion.x, load: part(root, 'charge').position.y, rope: part(root, 'corde').scale.y });
  const [a, b] = [at(0.2), at(0.21)];
  expect(b.turn).not.toBeCloseTo(a.turn);
  expect(b.load).toBeGreaterThan(a.load);
  expect(b.load + b.rope).toBeCloseTo(3); // hung from the rope
  expect(at(0.21)).toEqual(b);
  // never off its rope, up to the top and back
  const round = Array.from({ length: 200 }, (_, k) => (s.work(k / 200), part(root, 'charge')));
  expect(round.every((o) => o.visible)).toBe(true);
  expect(Math.max(...Array.from({ length: 200 }, (_, k) => at(k / 200).load))).toBeCloseTo(2.5);
});

it('two sites share the buffers, never what each draws; a site gone leaves its geometries to the next', () => {
  const file = scaffolding();
  const [a, b] = [new Scaffold(file.clone(), 20), new Scaffold(file.clone(), 20)];
  const g = (s: Scaffold) => part(s.root, 'echafaudage').geometry;
  a.work(0.9), b.work(0.3);
  expect(g(a).drawRange.count).toBeGreaterThan(g(b).drawRange.count);
  expect(g(a).attributes.position).toBe(g(b).attributes.position);
  const lent = part(a.root, 'echafaudage').geometry;
  const disposed = vi.spyOn(lent, 'dispose');
  a.release();
  expect(disposed).not.toHaveBeenCalled();
  expect([0, 1, 2, 3].map(() => new Scaffold(file.clone(), 20)).some((s) => g(s) === lent || s.root.children.some((o) => (o as Mesh).geometry === lent))).toBe(true);
  // destroyed: what stood, alone, in a geometry of its own
  const n = g(b).drawRange.count;
  b.wreck();
  expect(g(b).attributes.position.count).toBe(n);
  expect(b.root.children.filter((o) => o instanceof Mesh && !o.name)).toHaveLength(0);
});

/** A Caserne's site drawn in a small world; its models plain boxes, named after them, with a scaffolding of its own if `own`. */
function site(type = 'caserne', own = false) {
  const faction = 'humains';
  if (own) templates.set(scaffoldModel('caserne'), scaffolding());
  else SCAFFOLDED.delete('caserne');
  const ctx = new Proxy({}, { get: (o: Record<string, unknown>, k: string) => (o[k] ??= () => ctx) });
  vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => ctx }) });
  let clock = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  for (const [name, h] of [['caserne', 3], ['caserne-etat1', 1], ['caserne-etat2', 1.5], ['caserne-etat3', 2], ['grandealchimisterie', 2]] as const) {
    const mesh = new Mesh(new BoxGeometry(name.includes('etat') ? 3.2 : 2.6, h, 2.6).translate(0, h / 2, 0), new MeshStandardMaterial());
    mesh.name = name;
    templates.set(name, new Group().add(mesh));
  }
  const map: GameMap = { width: 40, height: 40, level: new Uint8Array(1600), ramp: new Array(1600).fill(null), rampStep: new Uint8Array(1600) };
  const w = createMatch([faction, 'z']);
  w.entities.clear();
  const b = w.spawn(type, 0, 20 * FP, 20 * FP);
  const total = ticks((b.def as BuildingDef).buildTime);
  const r = new EntityRenderer(new Scene(), map) as unknown as { views: Map<number, View>; settling: unknown[]; ruinQueue: { v: View }[]; sync: EntityRenderer['sync'] };
  const draw = (p: number, seen = true) => {
    b.buildLeft = Math.round((1 - p) * total);
    clock += 16;
    r.sync(w, 1, new Set(), 1, () => seen, () => seen);
    const names: string[] = [];
    const v = r.views.get(b.id);
    v?.model.traverse((o) => void (o instanceof Mesh && names.push(o.name)));
    return { names, v, scale: v?.model.scale.y, dusts: r.settling.length };
  };
  return { w, b, r, draw, wait: (ms: number) => (clock += ms) };
}

it('one state alone in the view, at its own size, no dust as it passes to the next (the user 26/12), some as the finished building comes (27/12)', () => {
  const { draw } = site();
  expect(draw(0.1)).toMatchObject({ names: ['caserne-etat1'], scale: 1, dusts: 0 });
  expect(draw(0.32)).toMatchObject({ names: ['caserne-etat1'], scale: 1, dusts: 0 });
  expect(draw(0.5)).toMatchObject({ names: ['caserne-etat2'], scale: 1, dusts: 0 });
  expect(draw(0.7)).toMatchObject({ names: ['caserne-etat3'], scale: 1, dusts: 0 });
  const end = draw(1);
  expect(end).toMatchObject({ names: ['caserne'], scale: 1, dusts: 1 });
  expect(end.v!.stages).toBeUndefined();
});

it('out of sight the state last seen stays; seen again, the present one shows without dust', () => {
  const { draw, wait } = site();
  draw(0.3);
  expect(draw(0.8, false).names).toEqual(['caserne-etat1']);
  wait(3000);
  expect(draw(0.8)).toMatchObject({ names: ['caserne-etat3'], dusts: 0 });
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

it('its models not all in yet, a site keeps the common scaffolding to its end', () => {
  const { draw } = site('caserne', true);
  const late = templates.get(scaffoldModel('caserne'))!;
  templates.delete(scaffoldModel('caserne'));
  expect(draw(0.1).v!.site!.storeys.length).toBeGreaterThan(1);
  templates.set(scaffoldModel('caserne'), late);
  expect(draw(0.5).v!.stages).toBeUndefined();
  expect(draw(1).names).toContain('caserne');
});

it('a type without states keeps the common scaffolding', () => {
  const { v } = site('grandealchimisterie').draw(0.3);
  expect(v!.stages).toBeUndefined();
  expect(v!.site!.storeys.length).toBeGreaterThan(1);
});

it('with a scaffolding of its own: round the walls as the work goes, off the finished building at once taken down', () => {
  const { b, w, r, draw, wait } = site('caserne', true);
  const near = draw(0.32);
  expect(near.names).toEqual(expect.arrayContaining(['caserne-etat1', 'echafaudage', 'roue', 'charge', 'corde']));
  const s = near.v!.stages!.scaffold!;
  expect(s.up).toBeGreaterThan(2);
  const had = s.up;
  // out of sight, nothing goes on; seen again late, it stands at once as the work does
  draw(0.9, false);
  expect(s.up).toBe(had);
  wait(3000);
  draw(0.9);
  expect(s.up).toBeGreaterThan(had);
  // finished: the building there at once, the scaffolding soon gone from it
  expect(draw(1).names).toEqual(expect.arrayContaining(['caserne', 'echafaudage']));
  for (let i = 0; i < 80; i++) draw(1);
  expect(draw(1).names).toEqual(['caserne']);
  expect(r.views.get(b.id)!.stages).toBeUndefined();
  expect(w.entities.has(b.id)).toBe(true);
});

it("an evolution's scaffolding goes up round the building it starts from, never walls begun again; then the evolved one within it", () => {
  const { w, b, r, draw } = site('alchimisterie');
  templates.set('alchimisterie', new Group().add(Object.assign(new Mesh(new BoxGeometry(), new MeshStandardMaterial()), { name: 'alchimisterie' })));
  templates.set(scaffoldModel('grandealchimisterie'), scaffolding());
  templates.set('grandealchimisterie-cuves', new Group().add(Object.assign(new Mesh(new BoxGeometry(), new MeshStandardMaterial()), { name: 'cuves' })));
  const to = DEFS.grandealchimisterie as BuildingDef;
  const at = (p: number) => {
    b.queue = ['grandealchimisterie'];
    b.trainLeft = Math.round((1 - p) * ticks(to.buildTime));
    const { v, names } = draw(1);
    return { names, up: v!.morph!.scaffold!.up, vats: v!.root.getObjectByName('cuves')?.parent?.visible, under: !!v!.root.getObjectByName('echafaudage') };
  };
  const [a, mid, c] = [at(0.1), at(0.45), at(0.9)];
  for (const k of [a, c]) expect(k).toMatchObject({ names: ['alchimisterie'], under: true });
  // its vats, half built, from the middle of the work on, the scaffolding whole round them to the end (the user 27/12)
  expect(mid.up).toBeGreaterThan(a.up);
  expect(c.up).toBe(10);
  expect([a.vats, mid.vats, c.vats]).toEqual([false, false, true]);
  // cancelled: gone at once
  b.queue = [];
  expect(draw(1).v!.morph).toBeUndefined();
  expect(r.views.get(b.id)!.root.getObjectByName('cuves')).toBeUndefined();
  at(0.9);
  // done: the evolved building in the vats' place, its scaffolding quickly down round it
  b.queue = [];
  Object.assign(b, { type: 'grandealchimisterie', def: to });
  const dusts = r.settling.length, first = draw(1);
  expect(first.dusts).toBe(dusts + 1);
  expect(first.v!.root.getObjectByName('cuves')).toBeUndefined();
  expect(first.v!.root.getObjectByName('echafaudage')).toBeDefined();
  for (let i = 0; i < 80; i++) draw(1);
  const end = draw(1);
  expect(end.names).toEqual(['grandealchimisterie']);
  for (const name of ['cuves', 'echafaudage']) expect(end.v!.root.getObjectByName(name)).toBeUndefined();
  expect(r.views.get(b.id)!.morph).toBeUndefined();
  expect(w.entities.has(b.id)).toBe(true);
});

it("the Caserne volante's masts and rings stand on the Caserne from the middle of the work, nothing else of it, no blade; gone if cancelled", () => {
  const part = (name: string) => Object.assign(new Group().add(Object.assign(new Mesh(new BoxGeometry(), new MeshStandardMaterial()), { name: `${name}_geo` })), { name });
  const { b, r, draw } = site('caserne', true);
  Object.assign(b, { buildLeft: 0 });
  for (let i = 0; i < 80; i++) draw(1);
  templates.set('casernevolante', new Group().add(Object.assign(new Mesh(new BoxGeometry(), new MeshStandardMaterial()), { name: 'corps' }), ...['zmast_0', 'zduct_0', 'zrotor_0'].map(part)));
  const to = DEFS.casernevolante as BuildingDef;
  const at = (p: number) => {
    b.queue = ['casernevolante'];
    b.trainLeft = Math.round((1 - p) * ticks(to.buildTime));
    const m = draw(1).v!.morph!, meshes: string[] = [];
    m.parts!.traverse((o) => o instanceof Mesh && meshes.push(o.name));
    return { shown: m.parts!.visible, meshes, up: m.scaffold!.up };
  };
  const [a, c] = [at(0.4), at(0.9)];
  expect(a).toMatchObject({ shown: false });
  expect(a.up).toBeGreaterThan(0);
  expect(c).toEqual({ shown: true, meshes: ['zmast_0_geo', 'zduct_0_geo'], up: 10 });
  b.queue = [];
  expect(draw(1).v!.morph).toBeUndefined();
  for (const name of ['zmast_0', 'echafaudage']) expect(r.views.get(b.id)!.root.getObjectByName(name)).toBeUndefined();
});

it("the hoist of the Caserne's evolution clears what stands on its finished roof: its wheel beside the orb, not in it", () => {
  const span = (file: { nodes: any[]; meshes: any[]; accessors: any[] }, name: string, axis: number) => {
    const n = file.nodes.find((q) => q.name === name), child = n.mesh === undefined ? file.nodes[n.children[0]] : undefined;
    const a = file.accessors[file.meshes[(child ?? n).mesh].primitives[0].attributes.POSITION];
    const k = a.normalized ? ({ 5122: 32767, 5120: 127 } as Record<number, number>)[a.componentType] : 1;
    const at = (v: number) => (n.translation?.[axis] ?? 0) + (child?.translation?.[axis] ?? 0) + ((v / k) * ((child ?? n).scale?.[axis] ?? 1));
    return [at(a.min[axis]), at(a.max[axis])];
  };
  const wheel = span(gltf(scaffoldModel('casernevolante')), 'roue', 0)[0] + HOIST_AT.casernevolante[0];
  expect(span(gltf('caserne-dress', ''), 'armillary_0', 0)[1]).toBeLessThan(wheel);
});

it("the Caserne volante is the Caserne itself under its rotors: same geometry, nothing of it in its own file", () => {
  const file = gltf('casernevolante');
  expect(file.nodes.every((n: { name: string }) => /^z(mast|duct|rotor)_\d+(_geo)?$/.test(n.name))).toBe(true);
  expect(file.images).toBeUndefined();
  const body = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  templates.set('caserne', new Group().add(body));
  templates.set('casernevolante', new Group().add(Object.assign(new Group(), { name: 'zrotor_0' })));
  sameBody('casernevolante', 'caserne');
  const made = templates.get('casernevolante')!;
  expect((made.children[0] as Mesh).geometry).toBe(body.geometry);
  expect((made.children[0] as Mesh).material).toBe(body.material);
  expect(made.children.map((o) => o.name)).toEqual(['', 'zrotor_0']);
  expect(templates.get('caserne')!.children).toHaveLength(1);
});

it("a type's site pictures are let go once none has stood for a while, never the finished building's", () => {
  const { r, draw } = site('caserne', true);
  const freed: string[] = [];
  for (const name of [...siteFiles('caserne'), 'caserne']) templates.get(name)!.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const map = new Texture();
    map.addEventListener('dispose', () => freed.push(name));
    (o.material as MeshStandardMaterial).map = map;
  });
  const look = (now: number) => (r as unknown as { freeSites(now: number): void }).freeSites(now);
  draw(0.5);
  look(10_000), look(60_000);
  expect(freed).toEqual([]);
  for (let i = 0; i < 80; i++) draw(1);
  look(70_000);
  expect(freed).toEqual([]);
  look(80_000);
  expect(new Set(freed)).toEqual(new Set(siteFiles('caserne')));
});

it("the Conseil's evolution has the great dome's gold ribs, without its glass, and the tower's foot, at the Conseil's own size; the Silo's has its open tower over the Grenier's ridge", () => {
  const names = gltf('grandconseil').nodes.map((n: { name: string }) => n.name).filter((n: string) => OWN_PARTS.grandconseil.test(n));
  expect(names.sort()).toEqual(['nervures', 'tour_bas']);
  const part = (name: string) => Object.assign(new Mesh(new BoxGeometry(), new MeshStandardMaterial()), { name });
  const { b, r, draw } = site('conseil', true);
  Object.assign(b, { buildLeft: 0 });
  for (let i = 0; i < 80; i++) draw(1);
  templates.set('conseil', new Group().add(part('conseil')));
  templates.set(scaffoldModel('grandconseil'), scaffolding());
  templates.set('grandconseil', new Group().add(...['base', 'nervures', 'tour_bas', 'tour_haut'].map(part)));
  b.queue = ['grandconseil'];
  b.trainLeft = 2;
  const { parts } = draw(1).v!.morph!;
  expect(parts!.children.map((o) => o.name)).toEqual(['nervures', 'tour_bas']);
  expect(parts!.scale.x).toBe(LOOK_SCALE.conseil);
  expect(r.views.get(b.id)!.morph!.parts!.visible).toBe(true);
  expect(COMING.get(r.views.get(b.id)!.model)?.getObjectByName('base')).toBeDefined(); // its programs asked for ahead
  const top = (file: { nodes: any[]; meshes: any[]; accessors: any[] }) => {
    const [n] = file.nodes, a = file.accessors[file.meshes[n.mesh].primitives[0].attributes.POSITION];
    return (n.translation?.[1] ?? 0) + (a.normalized ? a.max[1] / ({ 5122: 32767, 5120: 127 } as Record<number, number>)[a.componentType] : a.max[1]) * (n.scale?.[1] ?? 1);
  };
  expect(top(gltf('silo-tour'))).toBeGreaterThan(top(gltf('grenier')));
});

it('on every site and every evolution the scaffolding stands from the start to the last change, the dust comes with that change alone (the user 27/12)', () => {
  const part = (name: string) => new Group().add(Object.assign(new Mesh(new BoxGeometry(), new MeshStandardMaterial()), { name }));
  for (const type of [...SCAFFOLDED, ...EVOLVED]) {
    const from = Object.keys(DEFS).find((t) => (DEFS[t] as BuildingDef).morphs?.includes(type)), to = DEFS[type] as BuildingDef;
    const { b, r, draw } = site(from && EVOLVED.has(type) ? from : type, true);
    for (const m of [type, from ?? type, ...siteFiles(type), ...siteFiles(from ?? type)]) templates.set(m, m.endsWith('-echafaudage') ? scaffolding() : part(m));
    const vats = type === 'grandealchimisterie' ? 1 : 0; // the dust at their foot, not the user's to change yet
    for (let k = 1; k < 100; k++) {
      if (EVOLVED.has(type)) Object.assign(b, { queue: [type], trainLeft: Math.max(1, Math.floor((1 - k / 100) * ticks(to.buildTime))) });
      const { v, dusts } = draw(EVOLVED.has(type) ? 1 : k / 100), s = (v!.morph ?? v!.stages)!.scaffold!;
      expect(s.root.children.some((o) => o.visible && ['echafaudage', ''].includes(o.name)), `${type} ${k}`).toBe(true); // '': a piece on its way up
      expect(dusts, `${type} ${k}`).toBe(k >= 50 ? vats : 0);
    }
    if (EVOLVED.has(type)) Object.assign(b, { queue: [], type, def: to });
    expect(draw(1).dusts, type).toBe(vats + 1);
    r.views.clear();
    vi.restoreAllMocks();
    templates.clear();
  }
});

it('what stood on the former roof is gone at once, the rest taken down from its top', () => {
  const s = new Scaffold(scaffolding(), 20);
  s.down(0, true, 4);
  expect(s.up).toBe(4);
  s.down(0.5, true, 4);
  expect(s.up).toBe(2);
});
