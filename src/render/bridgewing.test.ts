import { describe, expect, it } from 'vitest';
import { BufferGeometry, Color } from 'three';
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
// The share of a wing's surface (by area) whose faces turn against the light's normals at their corners.
function againstLight(g: BufferGeometry) {
  const [p, n] = [g.getAttribute('position').array, g.getAttribute('normal').array];
  let [against, all] = [0, 0];
  for (let a = 0; a < p.length / 3; a += 3) {
    const [b, c] = [a + 1, a + 2];
    const e1 = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]);
    const e2 = [0, 1, 2].map((k) => p[c * 3 + k] - p[a * 3 + k]);
    const f = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const v = [0, 1, 2].map((k) => n[a * 3 + k] + n[b * 3 + k] + n[c * 3 + k]);
    const area = Math.hypot(f[0], f[1], f[2]);
    all += area;
    if (f[0] * v[0] + f[1] * v[1] + f[2] * v[2] < 0) against += area;
  }
  return against / all;
}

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

  it('lights it by its field\'s own normals: few faces turned against them, on a straight bridge and round a U (Codex 21/12)', () => {
    // The grid's normals: 20e-4 and 67e-4 of the surface; the field's: 6e-4 and 27e-4.
    const [a] = wingsOf(chasmMap(straight));
    expect(againstLight(a.geometry)).toBeLessThan(12e-4);
    const u = (x: number, y: number) => ((y === 10 || y === 11 || y === 24 || y === 25) && x <= 20) || ((x === 19 || x === 20) && y >= 10 && y <= 25);
    const [b] = wingsOf(chasmMap(u));
    expect(againstLight(b.geometry)).toBeLessThan(45e-4);
  });
});
