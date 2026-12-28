import { Group, OrthographicCamera } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { DEFS, type UnitDef } from '../data';
import type { GameMap } from '../map';
import { FP } from '../sim/fixed';
import type { Entity, World } from '../sim/world';
import { Overlay } from './overlay';
import { EntityRenderer, ringRadius } from './units';

const map: GameMap = { width: 1, height: 1, level: new Uint8Array(1), ramp: [null], rampStep: new Uint8Array(1) };
afterEach(() => vi.unstubAllGlobals());

/** The life bar drawn over a unit: x, y, width, height (40 px a tile). */
function bar(type: string, touch = false): number[] {
  const fillRect = vi.fn();
  const ctx = { fillRect, setTransform: vi.fn(), clearRect: vi.fn(), setLineDash: vi.fn() };
  vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => ctx }) });
  vi.stubGlobal('window', { innerWidth: 800, innerHeight: 800, devicePixelRatio: 1 });
  const overlay = new Overlay(map);
  overlay.showAll = true;
  overlay.thick = touch;
  const def = DEFS[type] as UnitDef;
  const e = { id: 1, type, def, x: 0, y: 0, px: 0, py: 0, owner: 0, hp: 1, maxHp: 1, shield: 0, maxShield: 0, radius: def.radius * FP } as unknown as Entity;
  const camera = new OrthographicCamera(-10, 10, 10, -10, 0.1, 100);
  camera.position.z = 10;
  camera.updateMatrixWorld();
  overlay.draw({ entities: new Map([[1, e]]) } as World, camera, new Set(), () => true, 1);
  return fillRect.mock.calls[1];
}
const barWidth = (type: string, touch = false) => bar(type, touch)[2];

// Point 477 (the user, 22/12): a tiny bar on a Mastodonte.
it('les grosses unités Z et Humains ont une barre à leur largeur, les petites aussi, le tactile garde la petite', () => {
  for (const type of ['mastodonte', 'octopode', 'hexapode', 'barge', 'scarabee', 'dirigeable', 'ankylosaure']) {
    const e = { type, radius: (DEFS[type] as UnitDef).radius * FP, def: DEFS[type] };
    expect(barWidth(type), type).toBeCloseTo(0.7 * 2 * ringRadius(e) * 40);
    expect(barWidth(type), type).toBeGreaterThan(40);
    expect(barWidth(type, true), type).toBe(26);
  }
  expect(barWidth('legionnaire')).toBeCloseTo(0.65 * 40);
  expect(barWidth('quadripode')).toBeCloseTo(1.5 * 40);
  for (const type of ['drone', 'quadripode', 'coleoptere', 'serf', 'legionnaire', 'bourdon']) expect(barWidth(type, true), type).toBe(26);
});

// The user, 28/12: a Trône's module drawn pulled in to it, its ring with it, its bars left on its tiles.
it('les barres d\'un module du Trône vont avec son dessin et son cercle, celles des autres restent sur leurs cases', () => {
  const at = (type: string) => {
    const model = new Group();
    const seat = new Group();
    seat.name = 'grid_seat';
    seat.position.set(0.4, 0, -0.3);
    model.add(seat);
    return EntityRenderer.prototype.barShift.call({ views: new Map([[1, { type, model }]]), shift: () => [0.1, 0] } as unknown as EntityRenderer, 1);
  };
  expect(at('modporte')).toEqual([0.5, -0.3]);
  expect(at('trone')).toEqual([0.1, 0]);
});

// The user, 28/12: the life bar crossed the Légionnaire. Seen level here: 40 px a tile, the ground at 400.
it('la barre des petites unités Z et Humains se tient juste au-dessus du modèle, le tactile garde sa hauteur', () => {
  const height = (type: string, touch = false) => (400 - bar(type, touch)[1]) / 40;
  expect(height('legionnaire')).toBeCloseTo(1.72);
  expect(height('serf')).toBeCloseTo(1.6);
  expect(height('minechimique')).toBeCloseTo(0.68);
  expect(height('legionnaire', true)).toBeCloseTo(1.05);
});
