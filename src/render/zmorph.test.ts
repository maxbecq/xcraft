import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { type BuildingDef, DEFS } from '../data';
import { setLite } from './textures';
import { fromGhost, toGhost, type View } from './views';
import { eggHold } from './zeggpaint';
import { zmorphEnd, zmorphStart, zmorphStep } from './zmorph';

vi.mock('./zeggpaint', async (load) => ({ ...(await load<typeof import('./zeggpaint')>()), paintEgg: () => [] }));
afterEach(() => vi.restoreAllMocks());

const building = () => {
  const skin = new MeshStandardMaterial(), body = new Group(), mesh = new Mesh(new BoxGeometry(2, 1, 2), skin);
  body.add(mesh);
  return { body, mesh, skin };
};

it('the evolving building keeps its own material till the one with traces has been drawn once, and gets it back', () => {
  const root = new Group(), old = building(), next = building();
  root.add(old.body, next.body);
  const freed = vi.spyOn(old.skin, 'dispose');
  const start = () => zmorphStart(root, old.body, next.body, 1, new Color(), 'supreme');
  // given up before it was drawn: its own material not freed
  zmorphEnd(start());
  expect(old.mesh.material).toBe(old.skin);
  expect(freed).not.toHaveBeenCalled();
  const z = start();
  expect(old.mesh.material).toBe(old.skin);
  const ahead = z.warm.children.filter((o) => (o as Mesh).geometry === old.mesh.geometry);
  for (const o of ahead) (o.onAfterRender as () => void)();
  expect(z.traced).toContain(old.mesh.material);
  expect(ahead.every((o: Object3D) => !o.visible)).toBe(true);
  zmorphEnd(z);
  expect(old.mesh.material).toBe(old.skin);
  expect(freed).not.toHaveBeenCalled();
});

it('lost from sight before its traces were compiled, its ghost stays grey, and they come once it is seen again', () => {
  const root = new Group(), old = building(), next = building();
  root.add(old.body, next.body);
  const z = zmorphStart(root, old.body, next.body, 1, new Color(), 'supreme');
  const draw = () => {
    for (const o of z.warm.children) if (o.visible && (o as Mesh).geometry === old.mesh.geometry) (o.onAfterRender as () => void)();
  };
  const v = { root } as unknown as View;
  toGhost(v);
  const grey = old.mesh.material;
  expect(grey).not.toBe(old.skin);
  draw();
  expect(old.mesh.material).toBe(grey);
  fromGhost(v);
  expect(old.mesh.material).toBe(old.skin);
  draw();
  expect(z.traced).toContain(old.mesh.material);
  zmorphEnd(z);
  expect(old.mesh.material).toBe(old.skin);
});

it('its plates meeting squeeze dust out of their joints, once, from its foot to its top, and it clears', () => {
  const root = new Group(), old = building(), next = building();
  root.add(old.body, next.body);
  const z = zmorphStart(root, old.body, next.body, 1, new Color(), 'supreme');
  const squeezed = z.dust.squeeze.bind(z.dust), heights: number[] = [];
  z.dust.squeeze = (at, ...rest) => (heights.push(at.y), squeezed(at, ...rest));
  for (let p = 0; p < 0.6; p += 0.01) zmorphStep(z, p, 0.1, root);
  expect(heights).toEqual([]);
  for (let p = 0.6; p < 1; p += 0.01) zmorphStep(z, p, 0.1, root);
  const top = Math.max(...heights);
  expect(heights).toHaveLength(5 * 18);
  expect(Math.min(...heights)).toBeGreaterThan(-0.05 * top);
  expect(Math.min(...heights)).toBeLessThan(0.15 * top);
  for (let i = 0; i < 60; i++) z.dust.step(0.1);
  expect(z.dust.idle).toBe(true);
  zmorphEnd(z);
});

it.each([false, true])('no puff nor clod still in the air is taken back for the next one (low quality: %s)', (lite) => {
  setLite(lite);
  try {
    const root = new Group(), old = building(), next = building();
    root.add(old.body, next.body);
    const z = zmorphStart(root, old.body, next.body, 1, new Color(), 'podsup', undefined, 1);
    let cut = 0;
    const watched = (pool: unknown[]) => new Proxy(pool, { set: (o, i, v) => ((cut += +!!(v && o[i as unknown as number])), Reflect.set(o, i, v)) });
    const dust = z.dust as unknown as { puffs: unknown[]; chips: unknown[] };
    [dust.puffs, dust.chips] = [watched(dust.puffs), watched(dust.chips)];
    const T = (DEFS.podsup as { buildTime: number }).buildTime / 1.4; // at the game's speed
    for (let t = 0; t < T; t += 1 / 60) zmorphStep(z, t / T, 1 / 60, root);
    expect(cut).toBe(0);
    zmorphEnd(z);
  } finally {
    setLite(false);
  }
});

it('every Z building that evolves has an egg to do it in, of one size whatever way the lights on it are turned', () => {
  const into = Object.values(DEFS).flatMap((d) => ((d as BuildingDef).faction === 'z' && d.kind === 'building' && (d as BuildingDef).morphs) || []);
  expect(into).toHaveLength(6);
  for (const kind of into) {
    expect(eggHold(kind)).toBeGreaterThan(0.9);
    const width = (lamp: boolean) => {
      const root = new Group(), old = building(), next = building();
      if (lamp) {
        const beam = new Mesh(new BoxGeometry(9, 0.1, 0.1), new MeshStandardMaterial());
        beam.userData.noPick = true;
        old.body.add(beam);
      }
      root.add(old.body, next.body);
      const z = zmorphStart(root, old.body, next.body, 1, new Color(), kind);
      zmorphEnd(z);
      return z.shell.mesh.scale.x;
    };
    expect(width(true)).toBe(width(false));
  }
});
