import { OrthographicCamera } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFS, MODULES, type UnitDef } from '../data';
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

// The user, 28/12: a Trône's module drawn pulled in to it, its ring with it, its bars left on its tiles; 29/12: the same
// for the modules of the three other buildings.
describe('les barres d\'un module vont avec son dessin et son cercle', () => {
  const at = (type: string) => EntityRenderer.prototype.barShift.call({ views: new Map([[1, { type }]]), shift: () => [0.1, 0] } as unknown as EntityRenderer, 1);

  it('celles du Trône, exactement', () => {
    expect(at('modporte')[0]).toBeCloseTo(0.235);
    expect(at('modporte')[1]).toBeCloseTo(-0.05);
    expect(at('modconcentrateur')[0]).toBeCloseTo(-0.035);
    expect(at('modconcentrateur')[1]).toBeCloseTo(0.05);
    expect(at('modrelais')[0]).toBeCloseTo(-0.035);
    expect(at('modrelais')[1]).toBeCloseTo(-0.05);
  });

  // Where each module is drawn from the middle of its tiles, measured in game on its model (29/12); the Cuve's on its socle, its arm reaching the Portail.
  const DRAWN: Record<string, [number, number]> = {
    modminiportail: [-0.424, 0.2], modcuvegenetique: [0.42, 0.2], modlaboratoire: [0, 0.3],
    modassembleur: [0.424, 0.2], modbalise: [-0.424, 0.2], modtotem: [0, 0.3],
    modautel: [-0.424, 0.2], modpyramide: [0.424, 0.2], modobservatoire: [0, 0.3],
  };
  it('celles du Portail, du Psycho-assembleur et de l\'Orbe, à un dixième de case près à l\'écran', () => {
    const modules = ['portail', 'nanoassembleur', 'orbecommandement'].flatMap((host) => MODULES[host].map(([, type]) => type));
    expect(modules.sort()).toEqual(Object.keys(DRAWN).sort());
    for (const type of modules) {
      const [x, z] = at(type);
      const [dx, dz] = DRAWN[type];
      expect(Math.abs(x - 0.1 - dx - (z - dz)) / Math.SQRT2, type).toBeLessThanOrEqual(0.1); // across the screen, seen from the map's diagonal
    }
  });

  it('celles d\'un bâtiment restent sur ses cases', () => {
    for (const type of ['trone', 'portail', 'nanoassembleur', 'orbecommandement']) expect(at(type), type).toEqual([0.1, 0]);
  });
});

// The user, 28/12: the life bar crossed the Légionnaire. Seen level here: 40 px a tile, the ground at 400.
it('la barre des petites unités Z et Humains se tient juste au-dessus du modèle, le tactile garde sa hauteur', () => {
  const height = (type: string, touch = false) => (400 - bar(type, touch)[1]) / 40;
  expect(height('legionnaire')).toBeCloseTo(1.72);
  expect(height('serf')).toBeCloseTo(1.6);
  expect(height('minechimique')).toBeCloseTo(0.68);
  expect(height('legionnaire', true)).toBeCloseTo(1.05);
});
