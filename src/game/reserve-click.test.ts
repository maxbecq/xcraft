import { BoxGeometry, Group, Mesh, MeshBasicMaterial, OrthographicCamera, Raycaster, Vector2 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  (globalThis as { document?: unknown }).document ??= { documentElement: { style: { setProperty() {} } } };
});

// Backlog 692: with its trial key, a click on the Réserve psy's vat goes through to what is behind; on its base, still it.
afterEach(() => vi.unstubAllGlobals());
const clicked = async (key: string | null, at: number) => {
  vi.resetModules();
  vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'xcraft.essai.reserve-clic' ? key : null) });
  const { Input } = await import('./input');
  const reserve = { id: 5, type: 'reservepsy', def: { kind: 'building' } };
  const root = new Group();
  root.userData.id = 5;
  root.position.y = 1; // on a plateau: the height is counted from its ground
  const body = new Mesh(new BoxGeometry(1, 2, 1), new MeshBasicMaterial());
  body.position.y = 1;
  root.add(body);
  root.updateMatrixWorld(true);
  const camera = new OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
  camera.position.set(0, 1 + at, 10);
  camera.updateMatrixWorld(true);
  const input = Object.assign(Object.create(Input.prototype), {
    raycaster: new Raycaster(),
    hooks: { camera: () => camera, roots: () => [root] },
    world: { entities: new Map([[5, reserve]]) },
    ndc: () => new Vector2(0, 0),
  });
  return input.rayHits(0, 0).length > 0;
};

it("the Réserve psy's vat is see-through for clicks with the trial key alone, its base never", async () => {
  expect(await clicked(null, 1.5)).toBe(true);
  expect(await clicked('1', 1.5)).toBe(false);
  expect(await clicked('1', 0.4)).toBe(true);
});
