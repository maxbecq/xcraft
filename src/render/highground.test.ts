import { afterEach, describe, expect, it, vi } from 'vitest';
import '../terrain'; // before biome.ts: they import each other
import { BIOMES } from './biome';
import { HIGH_GROUNDS, highName } from './highground';

// Node's file system, reached at run time (the project carries no Node types).
const fs = 'node:fs';

const stored = (value: string | null) => vi.stubGlobal('localStorage', { getItem: () => value });
afterEach(() => vi.unstubAllGlobals());

describe('grounds of the upper plateaus', () => {
  it('gives the strange world its slate, key or not', () => {
    for (const value of [null, 'lune-mer']) {
      stored(value);
      expect(highName('alien')).toBe('etrange-schiste');
    }
  });
  it('stays off without its key, with an unknown name or on another planet', () => {
    for (const value of [null, '', 'toString', 'lune-mer']) {
      stored(value);
      expect(highName('glace')).toBeNull();
    }
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); } });
    expect(highName('lune')).toBeNull();
  });
  it('gives each planet its own, each with its picture', async () => {
    const { existsSync } = await import(/* @vite-ignore */ fs);
    for (const [name, { biome }] of Object.entries(HIGH_GROUNDS)) {
      stored(name);
      expect(highName(biome)).toBe(name);
      expect(BIOMES[biome].wall?.rubble).toBeTruthy();
      expect(existsSync(`public/textures/sol-haut-${name}.webp`)).toBe(true);
    }
  });
});
