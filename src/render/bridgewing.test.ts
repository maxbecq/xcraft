import { describe, expect, it } from 'vitest';
import { Color } from 'three';
import type { GameMap } from '../map';
import { bridgeWings } from './bridgewing';

// A chasm 30 tiles wide, plain ground round it; `bridge` marks the arch tiles over it.
function chasmMap(bridge: (x: number, y: number) => boolean): GameMap {
  const [W, H] = [40, 40];
  const chasm = new Uint8Array(W * H);
  const arch = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (x >= 5 && x < 35 && y >= 5 && y < 35) chasm[i] = 1;
      if (chasm[i] && bridge(x, y)) arch[i] = 1;
    }
  return { width: W, height: H, level: new Uint8Array(W * H).fill(1), ramp: new Array(W * H).fill(null), rampStep: new Uint8Array(W * H), chasm, arch };
}
const wingsOf = (map: GameMap) => bridgeWings(map, 22, new Color(0x8f7d83), new Color(0x463a42));
const straight = (_x: number, y: number) => y >= 18 && y < 21;

describe('a natural bridge\'s wing (render/bridgewing.ts)', () => {
  it('is built again only when its bridge or the ground round it changes (Codex 21/12: the editor rebuilt it at every stroke)', () => {
    const [a] = wingsOf(chasmMap(straight));
    expect(a).toBeTruthy();
    // The same map read again, then a tile far from it changed: the same wing.
    expect(wingsOf(chasmMap(straight))[0].geometry).toBe(a.geometry);
    const far = chasmMap(straight);
    far.chasm![30 * 40 + 30] = 0;
    expect(wingsOf(far)[0].geometry).toBe(a.geometry);
    // A rim tile at its end made chasm: another wing.
    const rim = chasmMap(straight);
    rim.chasm![19 * 40 + 4] = 1;
    const [b] = wingsOf(rim);
    expect(b?.geometry).not.toBe(a.geometry);
  });

  it('gives a bridge too short for one no wing, and says which tiles have one', () => {
    const map = chasmMap((x, y) => straight(x, y) || (y >= 8 && y < 10 && x === 34));
    const wings = wingsOf(map);
    expect(wings.length).toBe(1);
    expect(wings[0].tiles.every((i) => Math.floor(i / 40) >= 18 && Math.floor(i / 40) < 21)).toBe(true);
  });
});
