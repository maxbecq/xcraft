import { Box3, type BufferGeometry, CustomBlending, Group, type Material, Mesh, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity } from '../sim/world';
import { artefactFx, hammerDrop, setFxLite } from './unitfx';
import { toGhost, type View } from './views';

// no page here: the flash's round glow is drawn on nothing
vi.mock('./canvas', () => ({ canvas2d: () => [{}, { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }] }));

const fire = (e: Partial<Entity>) => {
  const body = new Group();
  const hammer = new Group();
  hammer.name = 'pilon';
  hammer.position.y = 1;
  body.add(hammer);
  const own = { id: 7, buildLeft: 0, abilityCd: 0, ...e } as Entity;
  const fx = artefactFx(body, own);
  return { e: own, body, hammer, fx, flames: fx.group.children[0] as Mesh<BufferGeometry, Material> };
};

describe('the Artefacterie\'s ring of fire (539)', () => {
  afterEach(() => setFxLite(false));

  it('burns once built, on the low graphics level too, nobody can click it', () => {
    for (const lite of [false, true]) {
      setFxLite(lite);
      const site = { buildLeft: 5 };
      const { fx, flames } = fire(site);
      fx.update(0.016, 1);
      expect(fx.group.visible).toBe(false);
      const built = fire({});
      built.fx.update(0.016, 1);
      expect(built.fx.group.visible).toBe(true);
      expect(flames.userData.noPick).toBe(true);
    }
  });

  it('stands on its bed of embers, none on the marble step', () => {
    const { flames } = fire({});
    const g = flames.geometry, pos = g.getAttribute('position'), size = g.getAttribute('flame'), p = new Vector3();
    for (let i = 0; i < pos.count; i += 4) {
      p.set(0, 0, 0);
      for (let k = 0; k < 4; k++) p.add(new Vector3().fromBufferAttribute(pos, i + k).divideScalar(4));
      expect(Math.hypot(p.x, p.z)).toBeGreaterThan(1.24); // between the kerb and the carved ring
      expect(Math.hypot(p.x, p.z)).toBeLessThan(1.38);
      expect(Math.abs(Math.atan2(p.x, p.z))).toBeGreaterThan(0.19); // the step looks to +Z
      expect(p.y - size.getY(i) / 2).toBeCloseTo(0.15);
    }
  });

  it('drops its hammer on the anvil while an artefact is made, sparks at the blow, and rests raised', () => {
    const { e, fx, hammer } = fire({});
    const blow = fx.group.children[1];
    expect(new Box3().setFromObject(blow).getSize(new Vector3()).length()).toBeLessThan(2); // no wider for its sparks: the damage's fire is laid by it
    const run = (s: number) => Array.from({ length: s * 50 }, () => (fx.update(0.02, 0), [hammer.position.y, blow.visible] as const));
    expect(run(3).every(([y, lit]) => y === 1 && !lit)).toBe(true);
    e.abilityCd = 100;
    const work = run(6);
    expect(Math.min(...work.map(([y]) => y))).toBeCloseTo(0.5, 1);
    expect(work.filter(([, lit], i) => lit && !work[i - 1]?.[1])).toHaveLength(4); // a blow every 1.7 s
    e.abilityCd = 0;
    run(2);
    expect(run(1).every(([y, lit]) => y === 1 && !lit)).toBe(true);
    for (const [s, down] of [[0, 0], [0.36, 1], [1.69, 0]]) expect(hammerDrop(s)).toBeCloseTo(down, 1);
  });

  it('goes out on a building remembered under the fog', () => {
    const { body, flames } = fire({});
    expect(flames.material.blending).toBe(CustomBlending);
    toGhost({ root: body } as unknown as View);
    expect(flames.visible).toBe(false);
  });
});
