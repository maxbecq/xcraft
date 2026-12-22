import { OrthographicCamera } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { DEFS, type UnitDef } from '../data';
import type { GameMap } from '../map';
import { FP } from '../sim/fixed';
import type { Entity, World } from '../sim/world';
import { Overlay } from './overlay';
import { ringRadius } from './units';

const map: GameMap = { width: 1, height: 1, level: new Uint8Array(1), ramp: [null], rampStep: new Uint8Array(1) };
afterEach(() => vi.unstubAllGlobals());

/** The life bar's width drawn over a unit (40 px a tile). */
function barWidth(type: string, touch = false): number {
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
  return fillRect.mock.calls[1][2];
}

// Point 477 (the user, 22/12): a tiny bar on a Mastodonte.
it('les grosses unités Z et Humains ont une barre à leur largeur, les petites et le tactile gardent la petite', () => {
  for (const type of ['mastodonte', 'octopode', 'hexapode', 'barge', 'scarabee', 'dirigeable', 'ankylosaure']) {
    const e = { type, radius: (DEFS[type] as UnitDef).radius * FP, def: DEFS[type] };
    expect(barWidth(type), type).toBeCloseTo(0.7 * 2 * ringRadius(e) * 40);
    expect(barWidth(type), type).toBeGreaterThan(40);
    expect(barWidth(type, true), type).toBe(26);
  }
  for (const type of ['drone', 'dronecombat', 'quadripode', 'coleoptere', 'zespion', 'serf', 'legionnaire', 'bourdon']) expect(barWidth(type), type).toBe(26);
});
