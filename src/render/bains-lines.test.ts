import { describe, expect, it } from 'vitest';
import { beside, eightWay, endsApart, evenRuns, noSpur, paving, straighten, unjog, noHook } from './bains-lines';

const straight = (l: [number, number][]) => l.slice(1).every((b, i) => {
  const [dx, dy] = [Math.abs(b[0] - l[i][0]), Math.abs(b[1] - l[i][1])];
  return dx < 1e-9 || dy < 1e-9 || Math.abs(dx - dy) < 1e-9;
});

describe('level 3 lines', () => {
  // A wavy line and a wavy ring: only the eight ways left, the width between its two sides the same all along.
  const wave = Array.from({ length: 200 }, (_, i): [number, number] => [i * 0.1, 5 + Math.sin(i * 0.05) * 3 + Math.sin(i * 0.6) * 0.15]);
  const ring = Array.from({ length: 120 }, (_, i): [number, number] => [20 + Math.cos((i / 60) * Math.PI) * 7, 20 + Math.sin((i / 60) * Math.PI) * 5]);
  for (const [name, raw, loop] of [['open', wave, false], ['loop', ring, true]] as const) it(name, () => {
    const l = eightWay(raw, loop)!;
    expect(l.length).toBeGreaterThan(3);
    expect(straight(l)).toBe(true);
    if (loop) expect(l[0]).toEqual(l[l.length - 1]);
    const s = beside(l, 0.45, loop);
    expect(straight(s)).toBe(true);
    for (let i = 0; i + 1 < l.length; i++) {
      const [a, b, q] = [l[i], l[i + 1], s[i]];
      expect(Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1])).toBeCloseTo(0.45);
    }
  });
});

describe('straighten', () => {
  const key = ([x, y]: [number, number]) => y * 1000 + x;
  // A cliff that steps a tile in and out every other tile, between two held ends.
  const ys = [5, 5, 6, 6, 5, 5, 6, 6, 5, 5, 6, 6, 5, 5];
  const line = ys.map((y, x): [number, number] => [x, y]);
  const edges = line.slice(1).map((q, i): [[number, number], [number, number]] => [line[i], q]);
  it('draws a wavy cliff straight, near its tiles, its corners in order and never one on another', () => {
    const out = straighten(edges, ([x]) => x === 0 || x === 13, key);
    const at = line.map((p) => out.get(key(p)) ?? p);
    expect([at[0], at[13]]).toEqual([line[0], line[13]]);
    expect(new Set(at.slice(2, 12).map((p) => p[1])).size).toBe(1);
    for (let i = 0; i < at.length; i++) {
      expect(Math.hypot(at[i][0] - line[i][0], at[i][1] - line[i][1])).toBeLessThan(1);
      if (i) expect(Math.hypot(at[i][0] - at[i - 1][0], at[i][1] - at[i - 1][1])).toBeGreaterThan(0.3);
    }
  });
  it('never cuts across a tile corner over half a tile from it: the units walk the tiles', () => {
    const wall: [number, number][] = [[20, 20], [21, 21], [22, 20], [23, 19], [24, 19], [24, 20]];
    const out = straighten(wall.slice(1).map((q, i) => [wall[i], q]), ([x, y]) => y === 20 && x !== 22, key);
    const at = wall.map((p) => out.get(key(p)) ?? p);
    const off = (x: number, y: number) => Math.min(...at.slice(1).map((b, i) => {
      const [a, ex, ey] = [at[i], b[0] - at[i][0], b[1] - at[i][1]];
      const t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey)));
      return Math.hypot(x - a[0] - ex * t, y - a[1] - ey * t);
    }));
    for (const [x, y] of wall) expect(off(x, y)).toBeLessThan(0.51);
  });
  it('leaves held corners alone', () => expect(straighten(edges, () => true, key).size).toBe(0));
});

it('unjog: a short step aside between two runs of one way goes, from either end, unless its new corner is refused', () => {
  const line: [number, number][] = [[0, 0], [4, 0], [4, 1], [6, 1], [9, 4]];
  const flat: [number, number][] = [[0, 0], [5, 0], [9, 4]];
  expect(unjog(line, 3, () => true)).toEqual(flat);
  expect(unjog([...line].reverse(), 3, () => true)).toEqual([...flat].reverse());
  expect(unjog(line, 3, () => false)).toEqual(line);
  expect(unjog(line, 0.5, () => true)).toEqual(line);
});

it('evenRuns: a run whose corners bunch up gets even steps, its ends kept; one with room, or not taken, stays', () => {
  const key = ([x, y]: [number, number]) => y * 1000 + x;
  const line: [number, number][] = [[0, 5], [0, 6], [1, 6], [1, 7], [1, 8], [0, 9]];
  const edges = line.slice(1).map((q, i): [[number, number], [number, number]] => [line[i], q]);
  const drawn = () => new Map<number, [number, number]>([[key([0, 6]), [0.5, 5.6]], [key([0, 5]), [0.5, 5]], [key([1, 6]), [0.5, 6.2]], [key([1, 7]), [0.5, 7]], [key([1, 8]), [0.5, 8]]]);
  const m = drawn();
  evenRuns(edges, m, () => false, key, () => true);
  expect([line[1], line[2], line[3], line[4]].map((p) => m.get(key(p))![1])).toEqual([5.75, 6.5, 7.25, 8]);
  for (const [still, on] of [[() => false, () => false], [() => true, () => true]] as const) {
    const n = drawn();
    evenRuns(edges, n, still, key, on);
    expect(n).toEqual(drawn());
  }
});

it('a border does not run down a spur narrower than itself', () => {
  const c: [number, number][] = [[21.5, 20.5], [24.5, 23.5], [24.5, 25], [25.5, 25], [25.5, 23.5], [29.5, 19.5]];
  noSpur(c);
  expect(c).toEqual([[21.5, 20.5], [24.5, 23.5], [25.5, 23.5], [29.5, 19.5]]);
  const bend: [number, number][] = [[0, 0], [5, 0], [5, 3], [9, 3]];
  noSpur(bend);
  expect(bend).toHaveLength(4);
});

it('two ends running past each other side by side each stop where they meet', () => {
  const run = (from: number, to: number, y: number) => Array.from({ length: Math.abs(to - from) + 1 }, (_, i): [number, number] => [from + Math.sign(to - from) * i, y]);
  const [a, b] = [run(0, 30, 0), run(60, 24, 0.5)];
  endsApart([a, b], 10, 0.9);
  expect(a[a.length - 1]).toEqual([23, 0]);
  expect(b[b.length - 1]).toEqual([31, 0.5]);
  expect([a[0], b[0]]).toEqual([[0, 0], [60, 0.5]]);
  const alone = run(0, 30, 5);
  endsApart([alone, a], 10, 0.9);
  expect(alone).toHaveLength(31);
});

it('a fork in a flagged path leaves no gap and no overlap, its border open across the fork, turned across its ends', () => {
  const at: [number, number] = [10, 10];
  const stones = paving([[[0, 10], at], [at, [20, 10]], [at, [10, 20]]], 1, 0.25, 2);
  const area = (p: [number, number][]) => Math.abs(p.reduce((t, a, i) => t + a[0] * p[(i + 1) % p.length][1] - a[1] * p[(i + 1) % p.length][0], 0)) / 2;
  expect(stones.reduce((t, { p }) => t + area(p), 0)).toBeCloseTo(20 * 2 + 9 * 2, 6);
  const inside = ({ p }: { p: [number, number][] }, x: number, y: number) => {
    const s = p.map((a, i) => { const b = p[(i + 1) % p.length]; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); });
    return s.every((v) => v > 0) || s.every((v) => v < 0);
  };
  for (const [x, y, border] of [[10.03, 10.9, false], [9.97, 9.1, true], [0.1, 10.03, true], [10.03, 19.9, true], [5.03, 10.03, false]] as const) {
    const on = stones.filter((s) => inside(s, x, y));
    expect(on.map((s) => s.border)).toEqual([border]);
  }
});

it('keeps long runs on the open floor, and cuts an end that turns off', () => {
  // A line stepping aside by a tile: straight on in one run, unless the straight way is shut.
  const raw: [number, number][] = [[0, 0], [6, 0], [7, 1], [14, 1]];
  expect(eightWay(raw, false, [2], 20, 4)).toHaveLength(2);
  const shut = ([x, y]: [number, number]) => !(x > 9 && x < 11 && y < 1);
  const round = eightWay(raw, false, [2], 20, 2, shut)!;
  for (let i = 1; i < round.length; i++) for (let k = 0; k <= 20; k++) expect(shut([round[i - 1][0] + ((round[i][0] - round[i - 1][0]) * k) / 20, round[i - 1][1] + ((round[i][1] - round[i - 1][1]) * k) / 20])).toBe(true);
  const hooked: [number, number][] = [...Array.from({ length: 20 }, (_, i): [number, number] => [i, 0]), [19, 1], [19, 2]];
  noHook(hooked, 5);
  expect(hooked.every(([, y]) => y === 0)).toBe(true);
  expect(hooked.length).toBeGreaterThan(15);
});
