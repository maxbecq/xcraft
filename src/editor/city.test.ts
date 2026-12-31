import { expect, it } from 'vitest';
import { MAPS } from '../maps';
import { landed } from '../terrain';
import { BIOMES, decorStreets } from '../render/biome';
import { Decor } from '../render/decor';
import { fromGameFile, toGameMap } from './format2';
import { previewWorld } from './world';

const placed = (id: string, biome: string): string[] => {
  const f = fromGameFile(MAPS[id], biome);
  const b = BIOMES[biome];
  const map = toGameMap(f);
  const { world } = previewWorld(f, map);
  return (new Decor(landed(map), world, b.decorTint, !!b.greyStones, decorStreets(b, world), !!b.space, b.decorSkip, b.decorAdd) as unknown as { placed: { type: string }[] }).placed.map((p) => p.type);
};
const WILD = /^(rocks_|pebbles|gres_|dry_bush|dead_tree|bones)/;

// The editor strewed the planets' rocks and plants over the cities, which the game leaves out. The night city's planet
// on Origine: its own map has slanted ramps, which the editor does not open yet (fromGameFile).
it('shows a city its street furniture and no rock nor plant, as the game does', () => {
  for (const [id, biome] of [['origine-remastered', 'villenuit'], ['origine-remastered', 'ville']]) expect(placed(id, biome).filter((t) => WILD.test(t)), biome).toEqual([]);
  expect(placed('origine-remastered', 'ville')).toContain('streetlamp');
  expect(placed('origine-remastered', 'desert').some((t) => WILD.test(t))).toBe(true);
}, 60_000);

it('draws a city with no free base yet, a map being made', () => {
  const f = fromGameFile(MAPS['origine-remastered'], 'ville');
  f.bases = [];
  const map = toGameMap(f);
  expect(() => decorStreets(BIOMES.ville, previewWorld(f, map).world)).not.toThrow();
}, 60_000);
