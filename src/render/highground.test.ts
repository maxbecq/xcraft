import { MeshStandardMaterial } from 'three';
import { expect, it } from 'vitest';
import '../terrain'; // before biome.ts: they import each other
import { BIOMES } from './biome';
import { HIGH_GROUNDS, highGround } from './highground';

// Node's file system, reached at run time (the project carries no Node types).
const fs = 'node:fs';

it('gives the upper plateaus of three planets a picture that is there, on a planet with rubble along its cliffs', async () => {
  const { existsSync } = await import(/* @vite-ignore */ fs);
  expect(Object.keys(HIGH_GROUNDS).sort()).toEqual(['alien', 'glace', 'lune']);
  for (const planet of Object.keys(HIGH_GROUNDS)) {
    expect(BIOMES[planet].wall?.rubble).toBeTruthy(); // highGround reads rubbleEdge's vStone
    expect(existsSync(`public/textures/sol-haut-${planet}.webp`)).toBe(true);
  }
});

it('leaves the other planets their ground', () => {
  const m = new MeshStandardMaterial(), before = m.onBeforeCompile;
  for (const planet of Object.keys(BIOMES).filter((id) => !(id in HIGH_GROUNDS))) highGround(m, planet, 1);
  expect(m.onBeforeCompile).toBe(before);
});
