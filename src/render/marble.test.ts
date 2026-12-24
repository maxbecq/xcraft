import { Mesh, MeshStandardMaterial, Texture, TextureLoader } from 'three';
import { afterAll, expect, it, vi } from 'vitest';
import { DEFS } from '../data';
import { fableLights, gridMarble } from './models';

const load = vi.spyOn(TextureLoader.prototype, 'load').mockReturnValue(new Texture());
afterAll(() => load.mockRestore());

const lit = (building: boolean, name = 'marbre') => {
  const m = new MeshStandardMaterial({ name });
  fableLights(new Mesh(undefined, m), building);
  const shader = { uniforms: {}, vertexShader: '', fragmentShader: '#include <map_fragment>\n#include <opaque_fragment>' };
  m.onBeforeCompile(shader as never, undefined as never);
  return { tone: m.color.r, capped: shader.fragmentShader.includes('0.55'), key: m.customProgramCacheKey() };
};

it("only the buildings' marble is lightened (point 483), the units' left as it was", () => {
  const [building, unit, hull] = [lit(true), lit(false), lit(false, 'behemoth_marbre')];
  expect(building).toMatchObject({ tone: 1, capped: true });
  expect(unit).toMatchObject({ tone: 0.58, capped: false });
  expect(hull).toMatchObject({ tone: 0.58, capped: false });
  // A program each, or the first one compiled would serve both.
  expect(building.key).not.toBe(unit.key);
  // The extensions' socles wear their building's marble.
  expect(gridMarble.color.r).toBe(1);
});

it('the grid modules are buildings', () => {
  for (const t of ['modconcentrateur', 'modcuvegenetique', 'modlaboratoire', 'modminiportail', 'modrelais', 'modtotem', 'nanoassembleur', 'orbecommandement', 'portail', 'trone']) expect(DEFS[t]?.kind, t).toBe('building');
});
