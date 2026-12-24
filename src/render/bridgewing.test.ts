import { describe, expect, it } from 'vitest';
import { BufferGeometry, Color } from 'three';
import type { GameMap } from '../map';
import { buildMap, MAPS } from '../maps';
import { bridgeWings, bridgeWingSteps, forgetBridgeWings } from './bridgewing';
import { whole } from './slices';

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
    far.chasm![33 * 40 + 30] = 0;
    expect(wingsOf(far)[0].geometry).toBe(a.geometry);
    // A rim tile at its end made chasm: another wing.
    const rim = chasmMap(straight);
    rim.chasm![19 * 40 + 4] = 1;
    const [b] = wingsOf(rim);
    expect(b?.geometry).not.toBe(a.geometry);
    // Ground by its foot, not touching it: its feet spread along it.
    const beside = chasmMap(straight);
    beside.chasm![24 * 40 + 6] = 0;
    expect(wingsOf(beside)[0].geometry).not.toBe(a.geometry);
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

  it('is the same through the cache as built anew when the void two tiles off changes (Codex 22/12: a stale one kept)', () => {
    // A wide bridge, its upper row shorter, along a strip of ground; at that row's end, past a corner of ground, a lone
    // tile of another bridge touching it on a corner only. How far that row is from the void goes through it, so
    // through the void by it (20, 15), two tiles from the bridge.
    const map = chasmMap((x, y) => (y >= 18 && y < 22) || (y === 17 && x < 20) || (x === 20 && y === 16));
    const ground = (x: number, y: number) => (map.chasm![y * 40 + x] = map.arch![y * 40 + x] = 0);
    for (let x = 5; x < 20; x++) ground(x, 16);
    for (const [x, y] of [[19, 15], [21, 15], [21, 16], [20, 17], [21, 17]]) ground(x, y);
    // Coarse, to be quick: the cache does not care.
    const quick = () => bridgeWings(map, 22, new Color(0x8f7d83), new Color(0x463a42), 1.2).map((w) => w.geometry.getAttribute('position').array);
    const fresh = () => (forgetBridgeWings(), quick());
    const before = fresh();
    ground(20, 15);
    const [cached, cold] = [quick(), fresh()];
    expect(cold[0].length === before[0].length && cold[0].every((v, k) => v === before[0][k])).toBe(false); // it does change
    expect(cached.length).toBe(cold.length);
    expect(cached[0].length).toBe(cold[0].length);
    expect(cached[0].every((v, k) => v === cold[0][k])).toBe(true);
  });

  it('has room for all of a long narrow bridge\'s surface: every point a number (Codex 22/12: 8 868 not one)', () => {
    // One tile wide, 71 long, over a chasm 96 tiles across.
    const [W, H] = [100, 100];
    const chasm = new Uint8Array(W * H);
    const arch = new Uint8Array(W * H);
    for (let y = 2; y < 98; y++) for (let x = 2; x < 98; x++) chasm[y * W + x] = 1;
    for (let x = 2; x < 98; x++) arch[50 * W + x] = 1;
    const map: GameMap = { width: W, height: H, level: new Uint8Array(W * H).fill(1), ramp: new Array(W * H).fill(null), rampStep: new Uint8Array(W * H), chasm, arch };
    for (const cell of [0.52, 0.8]) {
      const [w] = bridgeWings(map, 22, new Color(0x8f7d83), new Color(0x463a42), cell);
      for (const name of ['position', 'normal', 'color', 'fuse']) expect(w.geometry.getAttribute(name).array.every(Number.isFinite), `${cell} ${name}`).toBe(true);
    }
  });

  it('is a thin slab with nothing under it over a chasm with a floor (the strange world\'s lake)', () => {
    const map = chasmMap(straight);
    const [w] = whole(bridgeWingSteps(map, 5.5, new Color(0x8f7d83), new Color(0x463a42), 0.36, true));
    const p = w.geometry.getAttribute('position').array;
    let [low, points] = [0, 0];
    for (let i = 0; i < p.length; i += 3) if (p[i] > 9 && p[i] < 31) (low = Math.min(low, p[i + 1] - 1.25)), points++;
    expect(points).toBeGreaterThan(300);
    expect(low).toBeGreaterThan(-2);
    expect([...p].every(Number.isFinite)).toBe(true);
  });
  it('hollows the middle bridge of Les Ponts alone, its arch\'s back and the folds over it all numbers', () => {
    const wings = wingsOf(buildMap(MAPS['les-ponts'], 2, 'violet'));
    expect(wings.map((w) => !!w.back)).toEqual(wings.map((w) => Math.hypot(w.at[0] - 48, w.at[1] - 48) < 2));
    const middle = wings.find((w) => w.back)!;
    for (const g of [middle.geometry, middle.back!]) for (const a of Object.values(g.attributes)) expect(a.count > 0 && Array.from(a.array).every(Number.isFinite)).toBe(true);
    // Some of the rock over the arch lies in a fold.
    const lit = middle.geometry.getAttribute('hollow');
    expect(Array.from({ length: lit.count }, (_, k) => lit.getY(k)).some((v) => v < 0.4)).toBe(true);
  });
});

