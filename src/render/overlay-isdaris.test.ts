import { BoxGeometry, Group, Mesh, OrthographicCamera, Scene, Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { DEFS } from '../data';
import { type GameMap, flyAt } from '../map';
import { FP } from '../sim/fixed';
import { type Entity, type World } from '../sim/world';
import { Overlay } from './overlay';
import { EntityRenderer, ringRadius } from './units';

const map: GameMap = {
  width: 1, height: 1, level: new Uint8Array(1), ramp: [null], rampStep: new Uint8Array(1),
};
const units = Object.entries(DEFS).filter(([, def]) => def.kind === 'unit' && def.faction === 'isdaris');

afterEach(() => vi.unstubAllGlobals());

it.each(units)('%s places both bars above its rendered model', (type, def) => {
  const size = 800;
  const fillRect = vi.fn();
  const ctx = {
    fillRect, setTransform: vi.fn(), clearRect: vi.fn(), setLineDash: vi.fn(),
    createRadialGradient: () => ({ addColorStop: vi.fn() }),
  };
  vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => ctx }) });
  vi.stubGlobal('window', { innerWidth: size, innerHeight: size, devicePixelRatio: 1 });

  const overlay = new Overlay(map);
  const scene = new Scene();
  const renderer = new EntityRenderer(scene, map);
  const root = new Group();
  const model = new Group();
  const hull = new Mesh(new BoxGeometry(2, 1, 1));
  hull.position.y = 0.5;
  model.scale.setScalar(2);
  if (def.kind === 'unit' && def.flying) model.position.y = flyAt(map, 0, 0);
  model.add(hull);
  root.add(model);
  scene.add(root);
  const id = 1;
  (renderer as unknown as { views: Map<number, { type: string; root: Group; model: Group }> })
    .views.set(id, { type, root, model });

  overlay.top = (id, built) => renderer.top(id, built);
  overlay.showAll = true;
  const e = { id, type, def, x: 0, y: 0, px: 0, py: 0, owner: 0, hp: 1, maxHp: 1, shield: 1, maxShield: 1, radius: def.kind === 'unit' ? def.radius * FP : 0 } as unknown as Entity;
  const world = { entities: new Map([[id, e]]) } as World;
  const camera = new OrthographicCamera(-10, 10, 10, -10, 0.1, 100);
  camera.position.z = 10;
  camera.updateMatrixWorld();

  fillRect.mockClear();
  overlay.draw(world, camera, new Set(), () => true, 1);
  const screenY = (height: number) => size / 2 * (1 - height / 10);
  expect(fillRect.mock.calls[1][1]).toBeCloseTo(screenY(model.position.y + 2.25));
  // As wide as most of its selection ring (40 px a tile here), never under 26 px.
  expect(fillRect.mock.calls[1][2]).toBeCloseTo(Math.max(26, 0.7 * 2 * ringRadius(e) * 40));
  expect(fillRect.mock.calls[3][1]).toBeLessThan(fillRect.mock.calls[1][1]);

  if (def.kind === 'unit' && def.flying) {
    fillRect.mockClear();
    root.position.y = 1;
    model.position.y -= 1;
    hull.rotation.z = Math.PI / 2;
    overlay.draw(world, camera, new Set(), () => true, 1);
    expect(fillRect.mock.calls[1][1]).toBeCloseTo(screenY(flyAt(map, 0, 0) + 3.25));

    // Seen from above, its bar clears its far rim, as far back as its selection ring.
    camera.position.set(0, 10, 10);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    fillRect.mockClear();
    overlay.draw(world, camera, new Set(), () => true, 1);
    const rim = new Vector3(0, flyAt(map, 0, 0) + 3.25, -ringRadius(e)).project(camera);
    expect(fillRect.mock.calls[1][1]).toBeCloseTo(((1 - rim.y) / 2) * size);
  }
});
