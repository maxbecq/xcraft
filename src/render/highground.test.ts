import { afterEach, describe, expect, it, vi } from 'vitest';
import '../terrain'; // before biome.ts: they import each other
import { BIOMES } from './biome';
import { HIGH_GROUNDS, highTrial } from './highground';

// Node's file system, reached at run time (the project carries no Node types).
const fs = 'node:fs';

const stored = (value: string | null) => vi.stubGlobal('localStorage', { getItem: () => value });
afterEach(() => vi.unstubAllGlobals());

describe('trial grounds of the upper plateaus', () => {
  it('stays off without its key, with an unknown name or on another planet', () => {
    for (const value of [null, '', 'toString', 'lune-mer']) {
      stored(value);
      expect(highTrial('glace')).toBeNull();
    }
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); } });
    expect(highTrial('lune')).toBeNull();
  });
  it('gives each planet its own, each with its picture', async () => {
    const { existsSync } = await import(/* @vite-ignore */ fs);
    for (const [name, { biome }] of Object.entries(HIGH_GROUNDS)) {
      stored(name);
      expect(highTrial(biome)).toBe(name);
      expect(BIOMES[biome].wall?.rubble).toBeTruthy();
      expect(existsSync(`public/textures/sol-haut-${name}.webp`)).toBe(true);
    }
  });
});
