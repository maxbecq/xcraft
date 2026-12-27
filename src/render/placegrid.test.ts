import { type Mesh, Scene, type ShaderMaterial } from 'three';
import { expect, it } from 'vitest';
import { createMap } from '../map';
import { PlaceGrid } from './placegrid';

const map = createMap(16);

it('marks a refusal by its shape too where asked (an Isdaris building, on a zone of any colour), never otherwise', () => {
  const scene = new Scene();
  const grid = new PlaceGrid(scene, map);
  const shown = (name: string) => {
    let n = 0;
    scene.traverse((o) => { n += ((o as Mesh).material as ShaderMaterial | undefined)?.uniforms?.[name]?.value === 1 ? 1 : 0; });
    return n;
  };
  grid.cellsAt(8, 8, 4, () => false, true);
  grid.footprint(8, 8, 3, false, null, true);
  expect([shown('hatched'), shown('crossed')]).toEqual([1, 1]);
  grid.footprint(8, 8, 3, true, null, true); // it can stand: no cross
  expect(shown('crossed')).toBe(0);
  grid.cellsAt(8, 8, 4, () => false);
  grid.footprint(8, 8, 3, false, null);
  expect([shown('hatched'), shown('crossed')]).toEqual([0, 0]);
});
