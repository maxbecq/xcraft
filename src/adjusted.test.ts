import { BoxGeometry, Group, Mesh, MeshBasicMaterial, OrthographicCamera, Raycaster, Vector2 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  (globalThis as { document?: unknown }).document ??= { documentElement: { style: { setProperty() {} } } };
});
import { ADJUSTED, type Adjusted } from './adjusted';
import { DEFS, type UnitDef } from './data';
import { Input } from './game/input';
import type { GameMap } from './map';
import { Overlay } from './render/overlay';
import { FP } from './sim/fixed';
import type { Entity, World } from './sim/world';

const map: GameMap = { width: 1, height: 1, level: new Uint8Array(1), ramp: [null], rampStep: new Uint8Array(1) };
const given = (type: string, set: Adjusted) => (ADJUSTED[type] = set);
const kept = { ...ADJUSTED };
afterEach(() => {
  for (const t of Object.keys(ADJUSTED)) delete ADJUSTED[t];
  Object.assign(ADJUSTED, kept);
  vi.unstubAllGlobals();
});

/** Every filled box of a unit's bars, 40 px a tile, its ground point at (400, 400). */
function bars(type: string, touch = false): number[][] {
  const fillRect = vi.fn();
  const ctx = { fillRect, setTransform: vi.fn(), clearRect: vi.fn(), setLineDash: vi.fn() };
  vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => ctx }) });
  vi.stubGlobal('window', { innerWidth: 800, innerHeight: 800, devicePixelRatio: 1 });
  const overlay = new Overlay(map);
  overlay.showAll = true;
  overlay.thick = touch;
  const def = DEFS[type] as UnitDef;
  const e = { id: 1, type, def, x: 0, y: 0, px: 0, py: 0, owner: 0, hp: 1, maxHp: 1, shield: 1, maxShield: 1, radius: def.radius * FP } as unknown as Entity;
  const camera = new OrthographicCamera(-10, 10, 10, -10, 0.1, 100);
  camera.position.z = 10;
  camera.updateMatrixWorld();
  overlay.draw({ entities: new Map([[1, e]]) } as World, camera, new Set(), () => true, 1);
  return fillRect.mock.calls;
}

it('draws the bars where they are set, one width, a shield set apart; a small one as ever on a touch screen', () => {
  const was = bars('legionnaire');
  const touch = bars('legionnaire', true);
  given('legionnaire', { barres: { x: 0.5, y: 3, w: 2, bouclier: 5 } });
  const [, life, , shield] = bars('legionnaire');
  expect(life).toEqual([400 + 20 - 40, 400 - 120 - life[3] / 2, 80, was[1][3]]);
  expect([shield[0], shield[2]]).toEqual([life[0], life[2]]);
  expect(life[1] - shield[1]).toBe(was[1][1] - was[3][1] + 5);
  expect(bars('legionnaire', true)).toEqual(touch);
});

/** What the ray straight through (x, y) meets of a building 2 high with a tower 1 more on it, a unit behind it. */
function met(x: number, y: number): number[] {
  vi.stubGlobal('window', { innerWidth: 800, innerHeight: 800 });
  const box = (name: string, h: number, up: number) => Object.assign(new Mesh(new BoxGeometry(1, h, 1).translate(0, up, 0), new MeshBasicMaterial()), { name });
  const root = new Group().add(box('corps_bas', 2, 1), box('tour', 1, 2.5));
  root.userData.id = 5;
  const behind = new Group().add(box('', 6, 3));
  behind.userData.id = 6;
  behind.position.z = -3;
  for (const r of [root, behind]) r.updateMatrixWorld(true);
  const camera = new OrthographicCamera(-10, 10, 10, -10, 0.1, 100);
  camera.position.z = 10;
  camera.updateMatrixWorld(true);
  const input = Object.assign(Object.create(Input.prototype), {
    map, raycaster: new Raycaster(), hooks: { camera: () => camera, roots: () => [root, behind] }, sees: () => true,
    world: { entities: new Map([[5, { id: 5, type: 'caserne', x: 0, y: 0, def: DEFS.caserne }], [6, { id: 6, type: 'drone', x: 0, y: 0, def: DEFS.drone }]]) },
    viewRect: () => ({ left: 0, top: 0, width: 800, height: 800 }), ndc: () => new Vector2(x / 10, y / 10),
  });
  return [...new Set((input.rayHits(400 + 40 * x, 400 - 40 * y) as { e: Entity }[]).map((h) => h.e.id))];
}

it('lets a click through above the cut, through a piece ignored, and takes a box for the building', () => {
  expect([met(0, 1), met(0, 2.5), met(2, 1)]).toEqual([[5, 6], [5, 6], []]);
  given('caserne', { coupe: { haut: 1.5 } });
  expect([met(0, 1), met(0, 1.8), met(0, 2.5)]).toEqual([[5, 6], [6], [6]]);
  given('caserne', { pieces: { tour: 1 } });
  expect([met(0, 1.8), met(0, 2.5)]).toEqual([[5, 6], [6]]);
  given('caserne', { clic: { x: 2, y: 1, w: 1, h: 1, boite: 1 } });
  expect([met(2, 1), met(2.6, 1), met(0, 1)]).toEqual([[5], [], [6]]);
  given('caserne', { clic: { x: 0, y: 1, w: 1, h: 1, boite: 1 } });
  expect(met(0, 1)).toEqual([5, 6]); // before what stands behind it
});
