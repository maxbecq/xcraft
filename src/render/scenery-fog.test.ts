import { expect, it } from 'vitest';
import { walkedTiles } from '../gateways';
import { buildMap, MAPS, mapFile } from '../maps';
import { FP } from '../sim/fixed';
import { Grid } from '../sim/grid';
import { EXPLORED, UNSEEN, VISIBLE, Vision } from '../sim/vision';
import { createFog, updateFogTexture } from '../terrain';
import { sanctuaryPatches, sceneryFog } from './scenery-fog';

it('discovers the central ruin from the lower passage without granting tactical vision uphill', () => {
  const map = buildMap(mapFile('sanctuaire-grand'), 4);
  const { width } = map;
  const walked = walkedTiles(map);
  const fog = sceneryFog(map, walked, [...sanctuaryPatches(map, walked)]);
  const centre = 72 * width + 72;
  const passage = 68 * width + 72;
  const base = map.sites!.find((site) => site.start)!;
  const highGround = (base.hq[1] + 2) * width + base.hq[0] + 2;
  expect(map.level[centre]).toBe(2);
  expect(walked[centre]).toBe(0);
  expect(map.level[highGround]).toBe(2);
  expect(walked[highGround]).toBe(1);

  const vision = new Vision(new Grid(map));
  expect(fog(vision.tiles)[centre]).toBe(UNSEEN);
  vision.revealAt(72 * FP + FP / 2, 68 * FP + FP / 2, FP, 8);
  expect(vision.tiles[passage]).toBe(VISIBLE);
  expect(vision.tiles[centre]).toBe(UNSEEN);
  const scenery = fog(vision.tiles);
  expect(scenery[passage]).toBe(VISIBLE);
  expect(scenery[centre]).toBe(EXPLORED);
  expect(scenery[highGround]).toBe(UNSEEN);
  expect(vision.tiles[centre]).toBe(UNSEEN);
  const texture = createFog(map);
  updateFogTexture(texture, scenery);
  expect(texture.image.data?.[centre]).toBe(128);
  const version = texture.version;
  updateFogTexture(texture, fog(vision.tiles));
  expect(texture.version).toBe(version);

  vision.begin();
  expect(fog(vision.tiles)[centre]).toBe(EXPLORED);
  updateFogTexture(texture, fog(vision.tiles.map(() => VISIBLE)));
  expect(texture.image.data?.[centre]).toBe(255);
  updateFogTexture(texture, fog(vision.tiles));
  expect(texture.image.data?.[centre]).toBe(128);
  vision.reveal(72, 68, 8, true);
  expect(fog(vision.tiles)[centre]).toBe(VISIBLE);
});

it('leaves nothing black on any map once every tile walked is explored (597)', () => {
  for (const def of Object.values(MAPS)) for (const players of def.players) {
    const map = buildMap(def, players);
    const walked = walkedTiles(map);
    const vision = new Vision(new Grid(map));
    walked.forEach((on, i) => on && vision.reveal(i % map.width, Math.floor(i / map.width), 5));
    vision.begin();
    const before = vision.tiles.slice();
    const scenery = sceneryFog(map, walked)(vision.tiles);
    expect([def.id, players, scenery.indexOf(UNSEEN)]).toEqual([def.id, players, -1]);
    expect(vision.tiles).toEqual(before); // the rules' own sight unchanged
  }
});

it('a crater shows as the ground beside it is explored, not before', () => {
  const map = buildMap(mapFile('carrefour-remastered'), 2);
  const walked = walkedTiles(map);
  const vision = new Vision(new Grid(map));
  const fog = sceneryFog(map, walked);
  expect(fog(vision.tiles).every((v) => v === UNSEEN)).toBe(true);
  const black = () => {
    let n = 0;
    walked.forEach((on, i) => !on && vision.tiles[i] === UNSEEN && fog(vision.tiles)[i] === EXPLORED && n++);
    return n;
  };
  const start = map.sites!.find((site) => site.start)!;
  vision.reveal(start.hq[0] + 2, start.hq[1] + 2, 10);
  const one = black();
  walked.forEach((on, i) => on && vision.reveal(i % map.width, Math.floor(i / map.width), 5));
  expect(black()).toBeGreaterThan(Math.max(200, one));
});

it('a pavilion of the Thermes is in sight whole with the ground at its foot, black until then (593, 594)', () => {
  const map = buildMap(mapFile('thermes'), 2);
  const at = (x: number, y: number) => y * map.width + x;
  const vision = new Vision(new Grid(map));
  const fog = sceneryFog(map, walkedTiles(map), [], true);
  const pavilion = [at(43, 39), at(44, 39), at(43, 40), at(44, 40)].filter((i) => map.level[i] === 3 && fog(vision.tiles)[i] === UNSEEN);
  expect(pavilion.length).toBe(2);
  vision.reveal(44, 38, 6);
  expect(pavilion.map((i) => vision.tiles[i])).toEqual([UNSEEN, UNSEEN]); // the rules' own sight
  expect(pavilion.map((i) => fog(vision.tiles)[i])).toEqual([VISIBLE, VISIBLE]);
  vision.begin();
  expect(pavilion.map((i) => fog(vision.tiles)[i])).toEqual([EXPLORED, EXPLORED]);
});
